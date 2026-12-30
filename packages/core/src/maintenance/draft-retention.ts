import { commitWithIsolatedIndex } from '../commit/git'
import { formatCommitMessage } from '../commit/message'
import { archiveReceiptOp, contentHash, makeDraftRetentionReceipt, receiptRelative, stableJson, verifyArchiveBeforeCommit,
  type DraftRetentionReceipt } from '../commit/receipt'
import type { ChapterKey } from '../derive/scan'
import { writeBatchAtomic } from '../repo/atomic'
import { assertDraftRetentionAnchor, captureDraftRetention, draftRetentionDigest, verifyDraftRetention } from '../repo/draft-retention'
import { parseDocument } from '../repo/frontmatter'
import { withBookLock } from '../repo/lock'
import { paths, validateSegment } from '../repo/paths'
import { addDraftRetentionAnchor } from '../repo/retention-anchor'
import { OpeningCommitProof, openingGit, readOpeningGitState } from './opening-git'
import { currentChapterProven, finalizedSource, missingRetentionNotices, proveChapterBeforeRetention, readArchiveReceiptsSnapshot, trustedDraftRetention, verifyRetentionOrigin, retentionReceiptAbsent } from './retention-history'
import { RetentionReader, bookRootIdentity } from './retention-reader'
import { uniqueMaintenanceIssues, type MaintenanceIssue } from './types'
import type { DraftRetentionContext, DraftRetentionPreview, DraftRetentionResult } from './draft-retention-types'

type ConfirmationReceipt = Extract<DraftRetentionReceipt, { readonly kind: 'retention' }>
interface PreparedRetention {
  readonly preview: DraftRetentionPreview
  readonly receipt?: ConfirmationReceipt
}

const message = (error: unknown): string => error instanceof Error ? error.message : String(error)
const normalized = (text: string): string => text.replace(/\r\n/g, '\n')
const failure = (reason: string, operationId?: string, code = 'DRAFT_RETENTION_BLOCKED'): DraftRetentionResult => ({
  ok: false, state: 'blocked', code, reason, ...(operationId === undefined ? {} : { operationId }),
})

function chapterKey(value: ChapterKey): ChapterKey {
  if (!value || !Number.isSafeInteger(value.Volume) || value.Volume <= 0 || !Number.isSafeInteger(value.Chapter) || value.Chapter <= 0
    || typeof value.ChapterName !== 'string' || validateSegment(value.ChapterName).length) throw new Error('File confirmation requires a clear positive integer volume, chapter and legal chapter name.')
  return { Volume: value.Volume, Chapter: value.Chapter, ChapterName: value.ChapterName }
}

function runtimeReady(reader: RetentionReader): void {
  for (const entry of reader.listDirectory('.webnovel') ?? []) {
    const relative = `.webnovel/${entry.name}`
    if (['book.lock', 'writer.lock', 'acquire.lock'].includes(entry.name) || /^\.writer-.+\.stage$/.test(entry.name)) {
      throw new Error('There is a write lock or interrupt lock in the book warehouse, please check the ownership first; the lock will not be recovered in the file preview')
    }
    if (entry.name === 'transactions' || entry.name === 'quarantine') {
      if (entry.kind !== 'directory' || (reader.listDirectory(relative)?.length ?? 0) !== 0) throw new Error('There are pending transactions or quarantined evidence in the book warehouse. These evidences will not be restored or deleted by leaving a file to confirm.')
    }
  }
}

function indexReady(root: string): void {
  const flags = openingGit(root, ['ls-files', '-v', '-z'])
  if (flags.status !== 0 || flags.stdout.split('\0').filter(Boolean).some(row => /^[a-zS]/.test(row))) throw new Error('GitIndexContainsskipCheckmarkorNot readable,NoCan be verifiedConfirmbeforeoftrueFile')
  const entries = openingGit(root, ['ls-files', '--stage', '-z'])
  if (entries.status !== 0 || entries.stdout.split('\0').filter(Boolean).some(row => !/^100(?:644|755) [a-f0-9]+ 0\t/.test(row))) throw new Error('GitIndexContainsconflictorNotOrdinaryFile,NocanexecuteLeave a file for confirmation')
}

/** Reconstruct only the exact insertion this operation can have written, including its original newlines. */
function beforeConfirmation(after: string, digest: string): string {
  const header = /^(\uFEFF?---\r?\n)([\s\S]*?)(\r?\n---\r?\n)/.exec(after)
  if (!header) throw new Error('The metadata of the final draft to be submitted cannot be verified.')
  const eol = header[1]!.endsWith('\r\n') ? '\r\n' : '\n'
  const insertion = `${eol}Draft summary: "${digest}"`
  const end = header[1]!.length + header[2]!.length
  if (!after.slice(0, end).endsWith(insertion)) throw new Error('The final version to be submitted is no longer an accurate output of the original document confirmation')
  const before = after.slice(0, end - insertion.length) + after.slice(end)
  if (addDraftRetentionAnchor(before, digest) !== after) throw new Error('The metadata to be submitted is inconsistent with the original confirmation')
  return before
}

function localEvidence(root: string, files: readonly string[]): void {
  const tracked = openingGit(root, ['ls-files', '--cached', '-z', '--', ...files])
  if (tracked.status !== 0 || tracked.stdout !== '') {
    throw new Error('draftandLeave a filereceiveAccording toMustatatExisting untracked ignore scope;PreviewNoWillModifyGitConfiguration')
  }
  const ignored = openingGit(root, ['check-ignore', '--no-index', '--stdin', '-z'], files.join('\0') + '\0')
  // Exit 0 means at least one path matched, not that the complete inventory is ignored.
  const matches = new Set(ignored.stdout.split('\0').filter(Boolean))
  if (ignored.status !== 0 || files.some(file => !matches.has(file))) {
    throw new Error('draftandLeave a filereceiveAccording toMustatatExisting untracked ignore scope;PreviewNoWillModifyGitConfiguration')
  }
}

function prepareDraftRetention(root: string, input: ChapterKey, ownedOperation?: string): PreparedRetention {
  const reader = new RetentionReader(root, new Map(), ownedOperation)
  let bookId: string | undefined, operationId: string | undefined
  let chapter = input
  const notices: MaintenanceIssue[] = []
  try {
    chapter = chapterKey(input)
    const rootIdentity = bookRootIdentity(root)
    const contractText = reader.readFile(paths.Contract())
    const contract = contractText === undefined ? undefined : parseDocument(contractText)
    const id = contract?.ok ? contract.data.fields['Bookid'] : undefined
    if (typeof id !== 'string' || id.trim() !== id || id === '' || /[\x00-\x1f]/.test(id)) throw new Error('The identity of the book in the work contract cannot be verified')
    bookId = id
    operationId = contentHash(stableJson({ kind: 'draft-retention-v1', bookId, chapter }))
    runtimeReady(reader)
    const git = readOpeningGitState(reader)
    if (!git?.head || git.pending) throw new Error(git?.pending ?? 'Unable to verify Bookstore\'s ownGithistory,Not yetgenerateExecutableConfirm')
    indexReady(root)
    const config = openingGit(root, ['config', '--null', '--list', '--show-origin'])
    if (config.status !== 0) throw new Error('Unable to read-only checkGitConfiguration')
    const finalPath = paths.FinalChapter(chapter.Volume, chapter.Chapter, chapter.ChapterName)
    const summaryPath = paths.ChapterSummary(chapter.Volume, chapter.Chapter, chapter.ChapterName)
    const finalText = reader.readFile(finalPath), summaryText = reader.readFile(summaryPath)
    const final = finalText === undefined ? undefined : parseDocument(finalText)
    const summary = summaryText === undefined ? undefined : parseDocument(summaryText)
    if (finalText === undefined || !final?.ok || final.data.body.trim() === '' || summaryText === undefined || !summary?.ok || summary.data.body.trim() === '') throw new Error('Lack of readable final draft or chapter summary, unable to confirm historical archives')
    const proof = new OpeningCommitProof(root, git.head)
    const receipts = readArchiveReceiptsSnapshot(reader)
    const committed = new Map(receipts.map(receipt => [receipt.scope, proof.receiptCommit(receipt)]))
    for (const receipt of receipts) {
      const commit = committed.get(receipt.scope)
      if (commit && receipt.schema === 3 && !verifyRetentionOrigin(proof, receipt, receipts, commit)) throw new Error('The original seal completion and source history of existing archived receipts cannot be verified.')
      if (!commit && !(receipt.schema === 3 && receipt.kind === 'retention' && receipt.scope === operationId)) throw new Error(`There are archived receipts that have not yet been verified for submission:${receiptRelative(receipt.scope)};Process the original operation first`)
    }
    const stored = receipts.find((receipt): receipt is ConfirmationReceipt => receipt.schema === 3 && receipt.kind === 'retention' && receipt.scope === operationId)
    const pending = stored !== undefined && committed.get(stored.scope) === undefined ? stored : undefined
    if (git.status.split('\0').filter(Boolean).some(row => pending === undefined || row.slice(3) !== finalPath)) throw new Error('Documentation confirmation requirementsGitclean;RenewonlyalloworiginalFinalizemetadataoutputShangNot submitted,Other changesMustfirstCheck')
    const trusted = pending === undefined && !retentionReceiptAbsent(finalPath, final.data.fields, receipts) ? trustedDraftRetention(proof, chapter, finalText, bookId, receipts) : undefined
    let preview: DraftRetentionPreview
    if (trusted !== undefined) {
      if (!trusted.currentConfirmation && !currentChapterProven(proof, chapter, receipts)) throw new Error('The current final version is inconsistent with the verified archive, and it cannot be claimed that the archive confirmation has been completed.')
      const verified = verifyDraftRetention(root, trusted.manifest, { allowMissingRetained: true, reader })
      reader.issues.push(...verified.issues)
      notices.push(...missingRetentionNotices(verified.missingRetained, trusted.manifest.sourceDraft))
      preview = { ok: true, state: 'unchanged', bookId, chapter, operationId: trusted.receipt.scope, commit: trusted.commit, manifest: trusted.manifest, issues: [], notices }
    } else {
      if (pending === undefined && Object.hasOwn(final.data.fields, 'DraftSummary')) {
        throw new Error(retentionReceiptAbsent(finalPath, final.data.fields, receipts)
          ? 'The final draft of this chapter has a summary, but there is no corresponding local receipt (this happens when you change the machine and clone it or clean the draft area). The opening of the chapter will be checked according to the rules when the file is not recorded; the file confirmation cannot overwrite the submitted abstract.'
          : 'There is already a summary on file but the evidence is incomplete and cannot be overwritten or re-sealed.')
      }
      const manifest = pending?.retention ?? captureDraftRetention(root, { bookId, chapter, sourceDraft: finalizedSource(final.data.fields) ?? '' }).manifest
      if (manifest.bookId !== bookId || stableJson(manifest.chapter) !== stableJson(chapter)) throw new Error('The original receipt is inconsistent with the current book or chapter')
      const verified = verifyDraftRetention(root, manifest, { reader })
      reader.issues.push(...verified.issues)
      if (!proveChapterBeforeRetention(proof, chapter, receipts, { path: manifest.sourceDraft, proseSha256: manifest.sourceProseSha256 })) throw new Error('It is impossible to prove in the pre-confirmation history that the original chapter has been archived and its source draft, and the existing final draft alone cannot be used to ratify and retain the archive.')
      const beforeBlob = proof.blob(git.head, finalPath), summaryBlob = proof.blob(git.head, summaryPath)
      if (!beforeBlob || !summaryBlob || normalized(proof.text(summaryBlob)) !== normalized(summaryText)) throw new Error('Summary of the original chapter and currentGitInconsistent antecedent')
      let before: string, after: string
      if (pending === undefined) {
        if (Object.hasOwn(final.data.fields, 'DraftSummary')) throw new Error('There is already a summary on file but the evidence is incomplete and cannot be overwritten or re-sealed.')
        before = finalText
        if (normalized(proof.text(beforeBlob)) !== normalized(before)) throw new Error('The current finalized bytes are inconsistent with the submitted original text')
        after = addDraftRetentionAnchor(before, draftRetentionDigest(manifest))
      } else {
        verifyArchiveBeforeCommit(root, pending)
        assertDraftRetentionAnchor(finalText, manifest)
        const output = pending.outputs[0]
        if (!output || output.relPath !== finalPath || output.sha256 !== contentHash(finalText)) throw new Error('The final version to be submitted conflicts with the original receipt output. Keep the current file.')
        before = beforeConfirmation(finalText, draftRetentionDigest(manifest))
        if (normalized(before) !== normalized(proof.text(pending.origin.chapterGitBlob))) throw new Error('The original chapter text or other metadata has been changed after submission confirmation, and the original receipt cannot be used.')
        after = finalText
      }
      localEvidence(root, [...manifest.files.map(file => file.relPath), receiptRelative(operationId)])
      const change = { relPath: finalPath, before, after }
      const fingerprint = contentHash(stableJson({ rootIdentity, bookId, chapter, operationId, action: pending === undefined ? 'confirm' : 'resume',
        git, gitConfig: contentHash(config.stdout), contract: contentHash(contractText!), ignore: reader.readFile('.gitignore'), attributes: reader.readFile('.gitattributes'),
        receipts: receipts.map(receipt => [receipt.scope, contentHash(reader.readFile(receiptRelative(receipt.scope))!)]).sort(([left], [right]) => left! < right! ? -1 : 1),
        manifest, change, summary: contentHash(summaryText) }))
      preview = { ok: true, state: 'ready', action: pending === undefined ? 'confirm' : 'resume', bookId, chapter, operationId, fingerprint,
        baseHead: git.head, manifest, change, issues: [], notices }
    }
    const afterGit = readOpeningGitState(reader)
    if (stableJson(git) !== stableJson(afterGit)) throw new Error('During previewGitStatussendgive birth tochange,pleaseheavynewCheck')
    if (!reader.finish().Stable || reader.issues.length) throw new Error('There was a problem with the archived evidence or it changed during reading, and no executable confirmation was generated.')
    return { preview, ...(pending === undefined ? {} : { receipt: pending }) }
  } catch (error) {
    reader.finish()
    return { preview: { ok: false, state: 'blocked', chapter, ...(bookId === undefined ? {} : { bookId }), ...(operationId === undefined ? {} : { operationId }),
      issues: uniqueMaintenanceIssues([...reader.issues, { Code: 'DRAFT_RETENTION_BLOCKED', Path: '.', Description_2: message(error) }]), notices } }
  }
}

/** A read-only proposal for a current confirmation; it does not reconstruct past author approval. */
export function previewDraftRetention(root: string, chapter: ChapterKey): DraftRetentionPreview {
  return prepareDraftRetention(root, chapter).preview
}

function validateContext(options: DraftRetentionContext): void {
  if (options.signal?.aborted) throw new Error('This file retention confirmation has been cancelled, and no further writing has been done.')
  if (options.validateIdentity && !options.validateIdentity()) throw new Error('bookidBelongorScope of workchanged,pleaseheavynewCheckandPreview')
}

/** The bundle obtains author approval before entering this exact, locked operation. */
export function confirmDraftRetention(root: string, options: DraftRetentionContext): DraftRetentionResult {
  let operationId: string | undefined
  try {
    validateContext(options)
    if (!/^[a-f0-9]{64}$/.test(options.fingerprint)) throw new Error('Leave a file to confirm that the original preview fingerprint is missing')
    const before = prepareDraftRetention(root, options.chapter)
    const preview = before.preview
    operationId = preview.operationId
    if (preview.bookId !== options.bookId) return failure('The identity of the current book is inconsistent with the approved object', operationId, 'DRAFT_RETENTION_STALE')
    if (preview.state === 'unchanged') return { ok: true, state: 'already-committed', operationId, commit: preview.commit, notices: preview.notices }
    if (!preview.ok || preview.state !== 'ready' || preview.fingerprint !== options.fingerprint || operationId === undefined) return failure('The file preview has changed or the conditions are not met; please re-preview and report to the author', operationId, 'DRAFT_RETENTION_STALE')
    const provenance = { ...options.provenance, operationId, toolName: 'draft-retention', bookRootIdentity: bookRootIdentity(root) }
    return withBookLock(root, () => {
      validateContext(options)
      const current = prepareDraftRetention(root, options.chapter, operationId)
      const plan = current.preview
      if (!plan.ok || plan.state !== 'ready' || plan.bookId !== options.bookId || plan.fingerprint !== options.fingerprint || !plan.change || !plan.manifest || !plan.baseHead) {
        return failure('The evidence in the lock is inconsistent with the archive preview approved by the author and has not been written.', operationId, 'DRAFT_RETENTION_STALE')
      }
      let receipt = current.receipt
      if (receipt === undefined) {
        const proof = new OpeningCommitProof(root, plan.baseHead)
        const summaryPath = paths.ChapterSummary(plan.chapter.Volume, plan.chapter.Chapter, plan.chapter.ChapterName)
        receipt = makeDraftRetentionReceipt(root, { scope: operationId!, request: plan.fingerprint!, message: formatCommitMessage({ prefix: 'fix', summary: `Confirm No.${plan.chapter.Chapter}Chapter "${plan.chapter.ChapterName}"Leave a draft in your file` }) },
          { relPath: plan.change.relPath, content: plan.change.after }, plan.manifest, {
            head: plan.baseHead, chapterGitBlob: proof.blob(plan.baseHead, plan.change.relPath)!, summaryPath, summaryGitBlob: proof.blob(plan.baseHead, summaryPath)!,
          })
        validateContext(options)
        try { writeBatchAtomic(root, [{ relPath: plan.change.relPath, content: plan.change.after }, archiveReceiptOp(receipt)], { provenance }) }
        catch (error) { return failure(`Leave a file to confirm that the transaction is not completed:${message(error)}. Keep original documents and transaction evidence, and check on-site first`, operationId, 'DRAFT_RETENTION_TRANSACTION') }
      }
      const pendingResult = (reason: string): DraftRetentionResult => ({ ok: false, state: 'written-pending-commit', operationId, paths: [plan.change!.relPath], code: 'DRAFT_RETENTION_COMMIT_UNVERIFIED',
        reason: `The retention metadata and original receipt have been written, but the submission has not yet been verified:${reason}. Preview this chapter again after handling the reasons, and renew according to the original receipt` })
      try {
        validateContext(options)
        const ready = prepareDraftRetention(root, options.chapter, operationId)
        if (ready.preview.state === 'unchanged') return { ok: true, state: 'already-committed', operationId, commit: ready.preview.commit, notices: ready.preview.notices }
        if (ready.preview.state !== 'ready' || ready.preview.action !== 'resume' || !ready.receipt || stableJson(ready.receipt) !== stableJson(receipt)) throw new Error('The original confirmed output or archived workpiece has changed and has not been submitted further.')
        verifyArchiveBeforeCommit(root, receipt)
        const result = commitWithIsolatedIndex(root, receipt.outputs.map(output => output.relPath), receipt.message)
        const verified = prepareDraftRetention(root, options.chapter, operationId).preview
        if (verified.state !== 'unchanged' || !verified.commit) return pendingResult(result.stderr || 'Complete proof of same submission not yet available')
        return { ok: true, state: 'committed', operationId, commit: verified.commit, paths: receipt.outputs.map(output => output.relPath), notices: verified.notices }
      } catch (error) { return pendingResult(message(error)) }
    }, provenance)
  } catch (error) { return failure(message(error), operationId) }
}
