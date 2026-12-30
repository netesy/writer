import * as fs from 'node:fs'
import * as path from 'node:path'
import { diffLines } from 'diff'
import {
  AuthorDocumentError, authorDocumentPath, authorReadOnlyReason, documentHash, saveAuthorDocument, readAuthorSave,
  parseDocument, listChapters, scanChapter, deriveChapterFacts, paths, retryAuthorSaveCommit, withBookWrite,
  canonicalizePath, isFullyQualifiedPath, findPendingReviewDraft, isNumberedDraftPath, createChapterSealLookup, draftFidelityRisks,
  authorDraftEditState, isDraftMarkdownFile, extractVersionFields,
  inspectBookDocuments, type OperationProvenance, type AuthorSaveResult,
} from '@webnovel/core'
import { scanBooks } from '../bookshelf'
import { progressLineOf } from '../status-context'
import type { ChapterView, DraftReviewStatus, FileRef, StudyDocument, StudySave, StudyShelf, TreeEntry } from './types'
import type { IndexBook } from '../indexing/manager'
import { readStoryGraph } from './graph'
import { readGraphFile, scanGraphFiles } from './graph-source'
import { GRAPH_PROMPT_VERSION, overlayExtractions } from './graph-extraction'
import { graphCacheSignature, readGraphCache, readGraphState } from '../indexing/graph-storage'
import type { StoryGraph } from './graph-types'

const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024
const ROOT_ORDER = ['work contract', 'Conception', 'outline', 'world book', 'Finalize', 'ledger', 'book memory', 'Draft area']
const readerSnapshots = new Map<string, { fingerprint: string; graph: StoryGraph; cache: ReturnType<typeof readGraphCache> }>()

export function routeForDocument(ref: FileRef): string {
  if (ref.space === 'shared') return 'Shared data update: only relevant ideas, inspirations or author memories will be processed, and all books will not be reviewed by default'
  if (/^Draft area\/draft\//.test(ref.path)) return 'Author\'s revision: Calibrate chapter status, retain the author\'s original text, and review affected items'
  if (/Chapter details/.test(ref.path)) return 'Detailed outline and material preparation: Check changes and downstream material impact'
  if (/^(outline|world book|work contract)\//.test(ref.path)) return 'Design changes: Check and report the impact of this modification; when downstream modifications are required, only submit the proposal and wait for the author\'s decision'
  if (/^Finalize\//.test(ref.path)) return 'Correction to the final draft: enter the book-eating compensation and do not directly cover the final draft'
  if (/^ledger\//.test(ref.path)) return 'Ledger and timing reconciliation: Check factual consistency and affected chapters'
  return 'Calibrate the current status of the work, and then select the corresponding node according to the modification content'
}

function textOf(target: string): string {
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) throw new AuthorDocumentError('not-found', 'File does not exist')
  if (fs.statSync(target).size > MAX_DOCUMENT_BYTES) throw new AuthorDocumentError('read-only', 'File exceeds 4 MiB,NocaninEditorinopen;contentNot yetTruncate')
  const bytes = fs.readFileSync(target)
  if (bytes.includes(0)) throw new AuthorDocumentError('read-only', 'The file is not a text file')
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes) } catch {
    throw new AuthorDocumentError('read-only', 'Only supports UTF-8 Documentation')
  }
}

function fieldLabel(parsed: ReturnType<typeof parseDocument>, numberedDraft: boolean): { badge?: string; version: string | number | null } {
  if (!parsed.ok) return { badge: 'AbnormalFormat', version: null }
  const fields = parsed.data.fields
  const badge = fields['Role'] === 'ManuscriptToBeReviewed' ? 'ManuscriptToBeReviewed'
    : numberedDraft ? 'alternative draft' : typeof fields['Status'] === 'string' ? fields['Status']
      : fields['GenerateModule'] === 'AuthorSHandModification' ? 'AuthorSHandModification' : undefined
  const version = typeof fields['Version'] === 'number' || typeof fields['Version'] === 'string' ? fields['Version'] : null
  return { badge, version }
}

export class StudyService {
  readonly workspace: string
  constructor(workspace: string) {
    if (!isFullyQualifiedPath(workspace)) throw new AuthorDocumentError('invalid-path', 'The working scope must be an absolute path')
    this.workspace = canonicalizePath(workspace)
    if (!fs.existsSync(this.workspace) || !fs.statSync(this.workspace).isDirectory()) throw new AuthorDocumentError('not-found', 'Working scope directory does not exist')
  }

  private source(space: string): { root: string; owner: string; bookId?: string } {
    if (space === 'shared') {
      const root = authorDocumentPath(this.workspace, 'study room')
      if (!fs.existsSync(root)) throw new AuthorDocumentError('not-found', 'There is no shared information yet in the current work scope')
      if (fs.existsSync(path.join(root, paths.Contract()))) throw new AuthorDocumentError('read-only', 'The shared directory overlaps with the book warehouse, please access through the bibliographic entrance; shared writing is closed')
      return { root, owner: 'Share information' }
    }
    const books = scanBooks(this.workspace).filter(book => book.bookId && 'book:' + book.bookId === space)
    if (books.length !== 1) throw new AuthorDocumentError('not-found', 'The bibliography does not exist or the bookidNot unique')
    const book = books[0]!
    const root = authorDocumentPath(this.workspace, path.relative(this.workspace, book.root))
    return { root, owner: book.name, bookId: book.bookId }
  }

  shelf(): StudyShelf {
    const scanned = scanBooks(this.workspace)
    const books = scanned.map(book => ({
      id: book.bookId ? 'book:' + book.bookId : 'invalid:' + book.name,
      name: book.name,
      absolutePath: book.root,
      progress: book.bookId ? progressLineOf(book.root) : 'The bibliography is missing a valid bookid',
      ...(!book.bookId || scanned.filter(other => other.bookId === book.bookId).length > 1
        ? { error: 'bookidMissingorRepeat,pleaseCheckwork contract' } : {}),
    }))
    let shared = false
    let sharedError: string | undefined
    try { shared = fs.statSync(this.source('shared').root).isDirectory() } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT' && !(error instanceof AuthorDocumentError && error.code === 'not-found')) sharedError = error instanceof Error ? error.message : 'Shared data is inaccessible'
    }
    return { workspace: this.workspace, books, shared, ...(sharedError ? { sharedError } : {}) }
  }

  indexBook(space: string): IndexBook {
    if (space === 'shared') throw new AuthorDocumentError('invalid-path', 'The index only applies to the specified book warehouse')
    const source = this.source(space)
    if (!source.bookId) throw new AuthorDocumentError('not-found', 'The bibliography is missing a valid bookid')
    return { root: source.root, name: source.owner, bookId: source.bookId, workspace: this.workspace }
  }

  graphSource(space: string) {
    const source = this.source(space)
    if (!source.bookId) throw new AuthorDocumentError('invalid-path', 'The map is only applicable to specific works')
    return readStoryGraph({ bookId: source.bookId, bookName: source.owner,
      contract: textOf(authorDocumentPath(source.root, paths.Contract())),
      maxChapter: Math.max(0, ...listChapters(source.root).map(item => item.Chapter)),
      // Graph parsing supplies its own metadata. Avoid reading/parsing every file
      // once for tree badges and a second time for the evidence itself.
      list: relative => {
        const directory = authorDocumentPath(source.root, relative, true)
        if (!fs.existsSync(directory)) throw new AuthorDocumentError('not-found', 'Directory does not exist')
        return fs.readdirSync(directory, { withFileTypes: true }).filter(entry => !entry.name.startsWith('.') && entry.name !== 'node_modules')
          .map(entry => ({ name: entry.name, directory: entry.isDirectory(), draft: false, ref: { space, path: path.posix.join(relative, entry.name) },
            ...(entry.isSymbolicLink() || !entry.isDirectory() && !entry.isFile() ? { error: 'The entry is not a safe ordinary file or directory' } : {}) }))
      },
      read: relative => {
        try { return readGraphFile(source.root, relative) }
        catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new AuthorDocumentError('not-found', 'File does not exist')
          throw error
        }
      },
    })
  }

  graph(space: string) {
    const graph = this.graphSource(space), source = this.indexBook(space)
    const cache = readGraphCache(source.root, source.bookId)
    let state
    try { state = readGraphState(source.root, source.bookId) }
    catch (error) { return { ...graph, index: { cache: 'invalid' as const, error: error instanceof Error ? error.message : 'The map control record is not readable' } } }
    const projected = overlayExtractions(graph, cache.extractions)
    const stale = cache.fingerprint !== graph.fingerprint || cache.extractions.some(item => item.version !== GRAPH_PROMPT_VERSION)
    return { ...projected, index: { state, cache: cache.status === 'ready' && stale ? 'stale' as const : cache.status, error: cache.error } }
  }

  async graphForReader(space: string, signal?: AbortSignal) {
    const source = this.source(space)
    if (!source.bookId) throw new AuthorDocumentError('invalid-path', 'The map is only applicable to specific works')
    const files = await scanGraphFiles(source.root, space, signal)
    signal?.throwIfAborted()
    const current = this.source(space)
    if (current.root !== source.root || current.bookId !== source.bookId) throw new AuthorDocumentError('conflict', 'The identity of the work has changed')
    const maxChapter = listChapters(source.root).reduce((max, item) => Math.max(max, item.Chapter), 0)
    let cacheSignature: string
    try { cacheSignature = graphCacheSignature(source.root) } catch { cacheSignature = 'unsafe' }
    const fingerprint = JSON.stringify([source.bookId, files.fingerprint, maxChapter, cacheSignature, GRAPH_PROMPT_VERSION])
    let saved = readerSnapshots.get(source.root)
    if (!saved || saved.fingerprint !== fingerprint || cacheSignature === 'unsafe') {
      const sourceGraph = readStoryGraph({ bookId: source.bookId, bookName: source.owner, maxChapter, contract: files.read('work contract/contract.md'), ...files })
      const cache = readGraphCache(source.root, source.bookId)
      saved = { fingerprint, graph: overlayExtractions(sourceGraph, cache.extractions), cache }
      readerSnapshots.delete(source.root); readerSnapshots.set(source.root, saved)
      while (readerSnapshots.size > 2) readerSnapshots.delete(readerSnapshots.keys().next().value!)
    }
    const { graph, cache } = saved
    let state
    try { state = readGraphState(source.root, source.bookId) }
    catch (error) { return { ...graph, index: { cache: 'invalid' as const, error: error instanceof Error ? error.message : 'The map control record is not readable' } } }
    const stale = cache.fingerprint !== graph.fingerprint || cache.extractions.some(item => item.version !== GRAPH_PROMPT_VERSION)
    return { ...graph, index: { state, cache: cache.status === 'ready' && stale ? 'stale' as const : cache.status, error: cache.error } }
  }

  inspect(space: string) { return inspectBookDocuments(this.indexBook(space).root) }

  tree(ref: FileRef): readonly TreeEntry[] {
    const source = this.source(ref.space)
    return this.treeAt(source, ref)
  }

  private treeAt(source: { root: string }, ref: FileRef): readonly TreeEntry[] {
    const directory = authorDocumentPath(source.root, ref.path, true)
    if (!fs.existsSync(directory) || !fs.statSync(directory).isDirectory()) throw new AuthorDocumentError('not-found', 'Directory does not exist')
    const seal = ref.space === 'shared' ? undefined : createChapterSealLookup(source.root)
    return fs.readdirSync(directory, { withFileTypes: true })
      .filter(entry => !entry.name.startsWith('.') && entry.name !== 'node_modules')
      .map(entry => {
        const relative = path.posix.join(ref.path, entry.name)
        const item: TreeEntry = { ref: { space: ref.space, path: relative }, name: entry.name, directory: entry.isDirectory(), draft: ref.space !== 'shared' && relative.startsWith('Draft area') }
        try {
          const target = authorDocumentPath(source.root, relative)
          const info = fs.statSync(target)
          if (!info.isDirectory() && !info.isFile()) return { ...item, error: 'Unsupported file types' }
          const draft = ref.space !== 'shared' && isNumberedDraftPath(relative)
          const badge = seal?.(relative) ? 'Filed' : info.isFile() && (draft || entry.name.endsWith('.md')) && info.size <= MAX_DOCUMENT_BYTES
            ? fieldLabel(parseDocument(textOf(target)), draft).badge : undefined
          return { ...item, absolutePath: target, directory: info.isDirectory(), ...(badge ? { badge } : {}) }
        } catch (error) {
          return { ...item, error: error instanceof Error ? error.message : 'Unable to access' }
        }
      }).sort((left, right) => {
        if (ref.path === '' && ref.space !== 'shared') {
          const a = ROOT_ORDER.indexOf(left.name), b = ROOT_ORDER.indexOf(right.name)
          if (a !== b) return (a < 0 ? 99 : a) - (b < 0 ? 99 : b)
        }
        return Number(right.directory) - Number(left.directory) || left.name.localeCompare(right.name, 'zh-CN', { numeric: true })
      })
  }

  read(ref: FileRef): StudyDocument {
    return this.readAt(this.source(ref.space), ref)
  }

  private readAt(source: { root: string; owner: string }, ref: FileRef): StudyDocument {
    const absolutePath = authorDocumentPath(source.root, ref.path)
    ref = { ...ref, path: path.relative(canonicalizePath(source.root), absolutePath).split(path.sep).join('/') }
    const text = textOf(absolutePath)
    const parsed = parseDocument(text)
    const draft = ref.space !== 'shared' && isNumberedDraftPath(ref.path)
    const metadata = fieldLabel(parsed, draft)
    const sealed = ref.space === 'shared' ? undefined : createChapterSealLookup(source.root)(ref.path)
    const readOnly = sealed ?? (parsed.ok ? authorReadOnlyReason(ref.path, ref.space === 'shared') : 'The document format is abnormal and is read-only.')
    return {
      ref, owner: source.owner, name: path.basename(ref.path), absolutePath,
      body: parsed.ok ? parsed.data.body : text, hash: documentHash(text),
      ...(parsed.ok ? { prefix: text.replace(/\r\n/g, '\n').slice(0, text.replace(/\r\n/g, '\n').length - parsed.data.body.length) } : {}),
      ...metadata, ...(draft && parsed.ok ? {
        reviewRisks: draftFidelityRisks(parsed.data.fields),
      } : {}), ...(sealed ? { badge: 'Filed' } : {}), ...(readOnly ? { readOnly } : {}),
    }
  }

  draftReviewStatus(ref: FileRef, expectedHash: string): DraftReviewStatus {
    const source = this.source(ref.space)
    const document = this.readAt(source, ref)
    if (document.readOnly) return { eligible: false, reason: document.readOnly }
    if (document.hash !== expectedHash) return { eligible: false, reason: 'The manuscript has changed, please check the disk version first' }
    if (ref.space === 'shared' || !isNumberedDraftPath(document.ref.path) || document.badge !== 'alternative draft') {
      return { eligible: false, reason: 'Only alternative drafts can be submitted for review from here' }
    }
    const directory = path.posix.dirname(document.ref.path)
    const chapter = /^volume(\d+)-(.+)$/.exec(path.posix.basename(directory))
    if (!chapter || paths.DraftDirectory(Number(chapter[1]), chapter[2]!) !== directory) return { eligible: false, reason: 'Unable to determine which chapter the draft belongs to' }
    const peers = fs.readdirSync(authorDocumentPath(source.root, directory)).filter(file => file !== document.name && isDraftMarkdownFile(file)).map(file => {
      const relPath = path.posix.join(directory, file)
      const parsed = parseDocument(textOf(authorDocumentPath(source.root, relPath)))
      const fields = parsed.ok ? parsed.data.fields : {}
      return { relPath, Role: typeof fields['Role'] === 'string' ? fields['Role'] : null, Version: extractVersionFields(fields).Version }
    })
    const state = authorDraftEditState(peers, document.ref.path, typeof document.version === 'number' ? document.version : null, false)
    return state.conflict ? { eligible: false, reason: state.conflict } : { eligible: true }
  }

  resolve(absolutePath: string): StudyDocument | null {
    if (!isFullyQualifiedPath(absolutePath)) {
      const explicit = /^(?:book:)?([^:]+):(.+)$/.exec(absolutePath)
      if (explicit) {
        try { return this.read({ space: 'book:' + explicit[1], path: explicit[2]! }) } catch { return null }
      }
      absolutePath = path.resolve(this.workspace, absolutePath)
    }
    const spaces = this.shelf().books.filter(book => !book.error).map(book => book.id)
    spaces.push('shared')
    for (const space of spaces) {
      try {
        const source = this.source(space)
        const relative = path.relative(source.root, absolutePath).split(path.sep).join('/')
        return this.read({ space, path: relative })
      } catch { /* A link outside an owned tree remains a native DSH file link. */ }
    }
    return null
  }

  search(query: string): { entries: readonly TreeEntry[]; limited: boolean } {
    if (!query.trim()) return { entries: [], limited: false }
    const entries: TreeEntry[] = []
    const scanned = scanBooks(this.workspace)
    const spaces = scanned.filter(book => book.bookId && scanned.filter(other => other.bookId === book.bookId).length === 1).map(book => 'book:' + book.bookId)
    try { if (fs.statSync(this.source('shared').root).isDirectory()) spaces.push('shared') } catch { /* Report unavailable shared roots in the shelf view. */ }
    const term = query.trim().toLocaleLowerCase()
    const visited = new Set<string>()
    let inspected = 0
    const walk = (source: { root: string; owner: string }, ref: FileRef): void => {
      if (entries.length >= 100 || inspected >= 10000) return
      const canonical = authorDocumentPath(source.root, ref.path, true)
      if (visited.has(canonical)) return
      visited.add(canonical)
      for (const entry of this.treeAt(source, ref)) {
        inspected++
        if (entry.error) continue
        if (!entry.directory && (source.owner + '/' + entry.ref.path).toLocaleLowerCase().includes(term)) entries.push(entry)
        if (entry.directory) walk(source, entry.ref)
        if (entries.length >= 100 || inspected >= 10000) return
      }
    }
    for (const space of spaces) walk(this.source(space), { space, path: '' })
    return { entries, limited: entries.length >= 100 || inspected >= 10000 }
  }

  private saveView(ref: FileRef, result: AuthorSaveResult): Omit<StudySave, 'notification' | 'notificationError'> {
    const document = this.read({ ...ref, path: result.path })
    const pending = result.pendingDraftPath
    const downstream = pending ? `Manuscripts to be saved for review and package preparation:${pending}.` : pending === null ? 'There are no manuscripts pending review when saving.' : ''
    return {
      operationId: result.operationId,
      document, changed: result.changed, previousPath: result.previousPath,
      ...(pending === undefined ? {} : { pendingDraftPath: pending }),
      changes: result.changed ? diffLines(result.previousBody, result.body).filter(part => part.added || part.removed)
        .map(part => ({ value: part.value, ...(part.added ? { added: true } : {}), ...(part.removed ? { removed: true } : {}) })) : [],
      commit: result.commit ? result.commit.ok ? 'saved' : 'failed' : 'not-required',
      ...(result.commit && !result.commit.ok ? { commitError: result.commit.reason } : {}),
      route: document.badge === 'alternative draft' ? `It has been saved as an alternative draft and has not replaced the draft to be reviewed.${downstream}To review this version, please explicitly submit for review in the editor.` : routeForDocument(ref),
    }
  }

  save(ref: FileRef, expectedHash: string, body: string, provenance: OperationProvenance, operationId?: string, submitForReview = false): Omit<StudySave, 'notification' | 'notificationError'> {
    if (Buffer.byteLength(body, 'utf8') > MAX_DOCUMENT_BYTES) throw new AuthorDocumentError('invalid-document', 'Text exceeds 4 MiB,not saved')
    const source = this.source(ref.space)
    const result = saveAuthorDocument(source.root, { path: ref.path, expectedHash, body, shared: ref.space === 'shared', provenance, operationId, submitForReview })
    return this.saveView(ref, result)
  }

  saved(ref: FileRef, hash: string, operationId: string, sessionId: string): Omit<StudySave, 'notification' | 'notificationError'> {
    const source = this.source(ref.space)
    return withBookWrite(source.root, () => {
      const result = readAuthorSave(source.root, operationId, sessionId, ref.space === 'shared')
      if (result.path !== ref.path || result.hash !== hash || this.read(ref).hash !== hash) throw new AuthorDocumentError('conflict', 'The document has changed, please check the disk version first')
      return this.saveView(ref, result)
    })
  }

  retryCommit(ref: FileRef, hash: string, operationId: string, sessionId: string) {
    const root = this.source(ref.space).root
    return withBookWrite(root, () => {
      const { document } = this.saved(ref, hash, operationId, sessionId)
      if (ref.space === 'shared' || ref.path.startsWith('Draft area/') || document.readOnly) throw new AuthorDocumentError('read-only', 'This document is not suitable for supplementary submission')
      return retryAuthorSaveCommit(root, operationId, hash, sessionId).commit
    })
  }

  chapters(space: string): ChapterView {
    const source = this.source(space)
    if (!source.bookId) throw new AuthorDocumentError('invalid-path', 'Shared information has no chapters')
    return {
      bookId: source.bookId, bookName: source.owner,
      chapters: listChapters(source.root).map(key => {
        const facts = scanChapter(source.root, key)
        const status = deriveChapterFacts(facts)
        const pending = findPendingReviewDraft(source.root, key)
        const candidates = [paths.FinalChapter(key.Volume, key.Chapter, key.ChapterName), ...(pending ? [pending.relPath] : []), paths.ConfirmDetails(key.Volume, key.Chapter, key.ChapterName), paths.CandidateOutline(key.Volume, key.ChapterName)]
        const relative = candidates.find(candidate => fs.existsSync(path.join(source.root, candidate)))
        return { volume: key.Volume, chapter: key.Chapter, title: key.ChapterName, status: status.Suggestions.Link, finalized: facts.Finalized, ...(relative ? { source: { space, path: relative } } : {}) }
      }),
    }
  }
}
