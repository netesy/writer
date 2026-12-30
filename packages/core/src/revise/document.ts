import * as fs from 'node:fs'
import * as path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { withBookWrite, writeBatchAtomic } from '../repo/atomic'
import { parseDocument, serializeDocument } from '../repo/frontmatter'
import { applyVersionFields, bumpVersion, extractVersionFields, initialVersion } from '../provenance'
import { canonicalizePath, isInsidePath } from '../gate/canonical'
import { checkCommitPath } from '../commit/paths'
import { commitConfirmed, type CommitConfirmedResult } from '../commit/design'
import { listChapters } from '../derive/scan'
import { paths } from '../repo/paths'
import { sealedChapterReason } from '../repo/chapter-seal'
import { nextDraftFileName, listChapterDrafts, isNumberedDraftPath, DraftFieldOrder, type DraftFile } from '../repo/drafts'
import type { OperationProvenance } from '../repo/transaction'
import { referenceLocked } from '../reference/storage'
import { prepareReferenceAuthorEdit } from '../reference/report'

export class AuthorDocumentError extends Error {
  constructor(readonly code: 'invalid-path' | 'not-found' | 'read-only' | 'conflict' | 'invalid-document', message: string) {
    super(message)
    this.name = 'AuthorDocumentError'
  }
}

export function documentHash(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

export function authorDraftEditState(drafts: readonly Pick<DraftFile, 'relPath' | 'Role' | 'Version'>[], relative: string, version: number | null, wasPending: boolean) {
  const pending = drafts.filter(draft => draft.Role === 'ManuscriptToBeReviewed')
  const pendingPath = pending[0]?.relPath
  if (pending.length > 1) return { conflict: `The manuscript to be reviewed is not unique:${pending.length} portion,pleasefirstCheckChapterStatus` }
  if (wasPending && pendingPath !== relative) return { conflict: 'The current manuscript to be reviewed has changed and the new manuscript cannot be overwritten.' }
  if (pendingPath !== relative && drafts.some(draft => draft.relPath !== relative && draft.Version !== null && draft.Version > (version ?? 0))) {
    return { conflict: 'There is an updated version of this chapter, please open the latest version and continue to modify it.' }
  }
  return { pendingPath }
}

/** Shared lexical boundary for author documents and finalized source scans. */
export function validateAuthorRelativePath(relative: string, allowRoot = false): string[] {
  const parts = relative.split(/[\\/]/)
  if ((!allowRoot && relative === '') || path.isAbsolute(relative) || /^[A-Za-z]:/.test(relative)
    || parts.some(part => part === '..' || part === '.' || part.startsWith('.') || part.toLowerCase() === 'node_modules' || /[\x00-\x1f:]/.test(part) || /[. ]$/.test(part))
    || (relative !== '' && parts.some(part => part === ''))) {
    throw new AuthorDocumentError('invalid-path', 'File path is illegal')
  }
  return parts
}

/** Validate both the logical path and every resolved ancestor before file access. */
export function authorDocumentPath(root: string, relative: string, allowRoot = false): string {
  const parts = validateAuthorRelativePath(relative, allowRoot)
  const base = canonicalizePath(root)
  let ancestor = base
  for (const part of parts.filter(Boolean)) {
    ancestor = path.join(ancestor, part)
    try {
      if (fs.lstatSync(ancestor).isSymbolicLink()) throw new AuthorDocumentError('invalid-path', 'The link or alias in the manuscript table of contents is inaccessible')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }
  const target = canonicalizePath(path.resolve(base, relative))
  if (target !== base && !isInsidePath(base, target)) throw new AuthorDocumentError('invalid-path', 'The file path exceeds the directory it belongs to')
  if (!allowRoot && target === base) throw new AuthorDocumentError('invalid-path', 'The directory itself cannot be edited')
  const resolvedParts = path.relative(base, target).split(path.sep)
  if (resolvedParts.some(part => part.startsWith('.') || part === 'node_modules')) {
    throw new AuthorDocumentError('invalid-path', 'The runtime file does not belong to the manuscript')
  }
  return target
}

export function authorReadOnlyReason(relative: string, shared = false, root?: string): string | undefined {
  const posix = relative.replace(/\\/g, '/')
  if (!/\.(md|txt)$/i.test(posix)) return 'Structured artifacts are maintained by business tools and are read-only'
  if (shared) return undefined
  if (root) {
    const sealed = sealedChapterReason(root, [relative])
    if (sealed) return sealed
  }
  if (posix.startsWith('Finalize/')) return 'Corrections to the final draft will be processed through the Qishu compensation process'
  if (posix.startsWith('Conception/')) return 'Book creation idea snapshot has been frozen'
  if (/^Draft area\/(Material package|review|Final preparation|batch)\//.test(posix)) return 'Process artifacts are maintained by business tools and are read-only'
  if (!posix.startsWith('Draft area/') && !checkCommitPath('', posix).ok) return 'Not an editable bookstore document'
  return undefined
}

export interface AuthorSaveInput {
  readonly path: string
  readonly expectedHash: string
  readonly body: string
  readonly shared?: boolean
  readonly provenance?: OperationProvenance
  readonly operationId?: string
  readonly submitForReview?: boolean
}

export interface AuthorSaveResult {
  readonly operationId: string
  readonly path: string
  readonly previousPath: string
  readonly hash: string
  readonly body: string
  readonly previousBody: string
  readonly version: string | number | null
  readonly changed: boolean
  readonly pendingDraftPath?: string | null
  readonly commit?: CommitConfirmedResult
}

interface AuthorSaveReceipt {
  readonly schema: 1
  readonly sessionId?: string
  readonly inputHash: string
  readonly result: AuthorSaveResult
}

function receiptPath(root: string, operationId: string, shared = false): string {
  if (!/^[a-zA-Z0-9-]{16,80}$/.test(operationId)) throw new AuthorDocumentError('invalid-document', 'The saved number is illegal')
  const relative = `${shared ? '' : 'Draft area/'}.author-edits/${operationId}.json`
  if (!isInsidePath(root, path.join(root, relative))) throw new AuthorDocumentError('invalid-path', 'Save records beyond the directory they belong to')
  return relative
}

/** Receipts describe author edits, not a second copy of conversation or book state. */
export function readAuthorSave(root: string, operationId: string, sessionId?: string, shared = false): AuthorSaveResult {
  const target = path.join(root, receiptPath(root, operationId, shared))
  if (!fs.existsSync(target)) throw new AuthorDocumentError('not-found', 'No record found for this save')
  const receipt = JSON.parse(fs.readFileSync(target, 'utf8')) as AuthorSaveReceipt
  if (receipt.schema !== 1 || receipt.sessionId !== sessionId || receipt.result?.operationId !== operationId) {
    throw new AuthorDocumentError('invalid-document', 'The saved record does not belong to the current session')
  }
  return receipt.result
}

function commitSaved(root: string, result: AuthorSaveResult, shared: boolean | undefined, provenance?: OperationProvenance): AuthorSaveResult {
  if (shared || result.path.startsWith('Draft area/') || !result.changed) return result
  const commit = commitConfirmed({ bookRoot: root, paths: [result.path], prefix: 'fix', summary: 'Modified by the author ' + path.posix.basename(result.path), provenance })
  const saved = { ...result, commit }
  const relative = receiptPath(root, result.operationId)
  const receipt = JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8')) as AuthorSaveReceipt
  writeBatchAtomic(root, [{ relPath: relative, content: JSON.stringify({ ...receipt, result: saved }) + '\n' }], { provenance })
  return saved
}

export function retryAuthorSaveCommit(root: string, operationId: string, hash: string, sessionId: string): AuthorSaveResult {
  return withBookWrite(root, () => {
    const result = readAuthorSave(root, operationId, sessionId)
    const target = authorDocumentPath(root, result.path)
    if (result.hash !== hash || documentHash(fs.readFileSync(target, 'utf8')) !== hash) throw new AuthorDocumentError('conflict', 'The disk version has changed, please check again')
    if (result.path.startsWith('Draft area/') || authorReadOnlyReason(result.path)) throw new AuthorDocumentError('read-only', 'This document is not suitable for supplementary submission')
    return commitSaved(root, result, false, { sessionId, toolName: 'author-editor' })
  })
}

/** Trusted author UI writer. This is not exposed as an LLM approval parameter. */
export function saveAuthorDocument(root: string, input: AuthorSaveInput): AuthorSaveResult {
  const reference = input.shared && /^Reference books\/(ref-[a-f0-9]{20,64})\/mechanism\/(m-[a-f0-9]{20,64})\.md$/.exec(input.path.replace(/\\/g, '/'))
  if (reference) return referenceLocked(path.dirname(root), reference[1]!, () => saveAuthorDocumentInner(root, input))
  return saveAuthorDocumentInner(root, input)
}

function saveAuthorDocumentInner(root: string, input: AuthorSaveInput): AuthorSaveResult {
  return withBookWrite(root, () => {
    const target = authorDocumentPath(root, input.path)
    const relative = path.relative(canonicalizePath(root), target).split(path.sep).join('/')
    input = { ...input, path: relative }
    if (input.shared && fs.existsSync(path.join(root, paths.Contract()))) {
      throw new AuthorDocumentError('read-only', 'The shared directory overlaps with the book warehouse and shared writing is refused; please access through the bibliographic portal')
    }
    const operationId = input.operationId ?? randomUUID()
    const receiptRelative = receiptPath(root, operationId, input.shared)
    const inputHash = documentHash(JSON.stringify([input.path, input.expectedHash, input.body, !!input.shared, ...(input.submitForReview ? ['submit-for-review'] : [])]))
    if (fs.existsSync(path.join(root, receiptRelative))) {
      const receipt = JSON.parse(fs.readFileSync(path.join(root, receiptRelative), 'utf8')) as AuthorSaveReceipt
      const result = readAuthorSave(root, operationId, input.provenance?.sessionId, input.shared)
      if (receipt.inputHash !== inputHash) throw new AuthorDocumentError('conflict', 'Save number is already used for another edit')
      const savedTarget = authorDocumentPath(root, result.path)
      if (documentHash(fs.readFileSync(savedTarget, 'utf8')) !== result.hash) throw new AuthorDocumentError('conflict', 'This modification has been saved, but the file has been changed later. Please check the disk version.')
      return commitSaved(root, result, input.shared, input.provenance)
    }
    const readonly = authorReadOnlyReason(input.path, input.shared, root)
    if (readonly) throw new AuthorDocumentError('read-only', readonly)
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) throw new AuthorDocumentError('not-found', 'Source file does not exist')
    const original = fs.readFileSync(target, 'utf8')
    if (documentHash(original) !== input.expectedHash) {
      throw new AuthorDocumentError('conflict', 'The file has been modified, please compare the disk version before saving; your edits will still be retained')
    }
    const parsed = parseDocument(original)
    if (!parsed.ok) throw new AuthorDocumentError('invalid-document', parsed.detail)
    const body = input.body.replace(/\r\n/g, '\n').replace(/\n*$/, '\n')
    const version = extractVersionFields(parsed.data.fields).Version
    const isDraft = !input.shared && isNumberedDraftPath(relative)
    if (input.submitForReview && !isDraft) throw new AuthorDocumentError('invalid-document', 'Only numbered drafts can be submitted for review')
    if (body === parsed.data.body.replace(/\r\n/g, '\n').replace(/\n*$/, '\n') && !(input.submitForReview && parsed.data.fields['Role'] !== 'ManuscriptToBeReviewed')) {
      return { operationId, path: input.path, previousPath: input.path, hash: input.expectedHash, body, previousBody: parsed.data.body, version, changed: false }
    }
    if (!body.trim() && !input.shared) throw new AuthorDocumentError('invalid-document', 'The text of the manuscript cannot be empty')
    const posix = input.path.replace(/\\/g, '/')
    let destination = posix
    let pendingDraftPath: string | null | undefined
    let fields = { ...parsed.data.fields }
    const operations: Array<{ relPath: string; content: string }> = []
    if (input.shared) {
      const referenceEdit = prepareReferenceAuthorEdit(root, posix, original, body)
      if (referenceEdit) { fields = referenceEdit.fields; operations.push(...referenceEdit.operations) }
      if (/^author memory\/[^/]+\.md$/.test(posix) && posix !== 'author memory/Index.md') fields['GenerateModule'] = 'AuthorSHandModification'
    }
    if (!input.shared) {
      const protocol = version === null ? initialVersion('AuthorSHandModification') : bumpVersion(version, 'AuthorSHandModification', fields['SourceSnapshot'])
      fields = applyVersionFields(fields, protocol)
    }
    if (isDraft) {
      const key = listChapters(root).find(chapter => paths.DraftDirectory(chapter.Volume, chapter.ChapterName) === path.posix.dirname(posix))
      if (!key) throw new AuthorDocumentError('invalid-document', 'Unable to determine which chapter the draft belongs to')
      const drafts = listChapterDrafts(root, key)
      const state = authorDraftEditState(drafts, posix, version, parsed.data.fields['Role'] === 'ManuscriptToBeReviewed')
      if (state.conflict) throw new AuthorDocumentError('conflict', state.conflict)
      destination = path.posix.join(path.posix.dirname(posix), nextDraftFileName(root, key))
      authorDocumentPath(root, destination)
      if (fs.existsSync(path.join(root, destination))) throw new AuthorDocumentError('conflict', 'The target manuscript already exists')
      const forReview = state.pendingPath === posix || input.submitForReview === true
      const selected = forReview || (state.pendingPath === undefined && parsed.data.fields['Selected'] === true)
      pendingDraftPath = forReview ? destination : state.pendingPath ?? null
      const nextVersion = drafts.reduce((highest, draft) => Math.max(highest, draft.Version ?? 0), version ?? 0) + 1
      fields = { ...fields, Version: nextVersion, Role: forReview ? 'ManuscriptToBeReviewed' : 'Draft', Selected: selected,
        ...(input.submitForReview ? { FidelityRisk: [] } : {}) }
      for (const draft of drafts) {
        const demote = forReview ? draft.Selected || draft.Role === 'ManuscriptToBeReviewed' : selected && draft.relPath === posix
        if (!demote) continue
        authorDocumentPath(root, draft.relPath)
        const old = parseDocument(draft.text)
        if (!old.ok) throw new AuthorDocumentError('invalid-document', old.detail)
        operations.push({ relPath: draft.relPath, content: serializeDocument({ ...old.data.fields, ...(draft.Role === 'ManuscriptToBeReviewed' ? { Role: 'Draft' } : {}), Selected: false }, old.data.body, DraftFieldOrder) })
      }
    }
    const next = serializeDocument(fields, body, isDraft ? DraftFieldOrder : undefined)
    operations.push({ relPath: destination, content: next })
    const result: AuthorSaveResult = {
      operationId,
      path: destination, previousPath: posix, hash: documentHash(next), body,
      ...(pendingDraftPath === undefined ? {} : { pendingDraftPath }),
      previousBody: parsed.data.body, version: typeof fields['Version'] === 'string' || typeof fields['Version'] === 'number' ? fields['Version'] : null, changed: true,
    }
    const receipt: AuthorSaveReceipt = { schema: 1, sessionId: input.provenance?.sessionId, inputHash, result }
    operations.push({ relPath: receiptRelative, content: JSON.stringify(receipt) + '\n' })
    writeBatchAtomic(root, operations, { provenance: input.provenance })
    return commitSaved(root, result, input.shared, input.provenance)
  }, input.provenance)
}
