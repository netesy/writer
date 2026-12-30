import * as fs from 'node:fs'
import { currentSceneRecord, proseParagraphs, readSceneRecords, sceneBodyHash, sceneChunks } from './scenes'
import * as path from 'node:path'
import { createHash } from 'node:crypto'
import { authorDocumentPath, validateAuthorRelativePath } from '../revise/document'
import { canonicalizePath, stripDevicePrefix } from '../gate/canonical'
import { parseDocument } from '../repo/frontmatter'
import { splitCandidateFacts } from '../repo/drafts'
import { TRANSACTION_DIR } from '../repo/lock'
import { SearchError, type SearchChunk, type SearchDocument, type SearchIssue, type SearchSnapshot } from './types'

export const CHUNK_VERSION = 'paragraph-800-overlap-256-v1'
const MAX_DOCUMENT_BYTES = 16 * 1024 * 1024
export const digest = (text: string | Buffer): string => createHash('sha256').update(text).digest('hex')

/** Pin the checked file while reading, so a replaced path cannot supply outside bytes. */
async function readCheckedFinalized(base: string, relative: string, signal?: AbortSignal): Promise<{ bytes: Buffer; absolutePath: string }> {
  signal?.throwIfAborted()
  validateAuthorRelativePath(relative)
  const filename = path.join(base, relative)
  // base is canonical for this scan. Exact physical equality rejects links in
  // every descendant component without resolving the same root 16 times/file.
  const checkPhysicalPath = () => {
    if (stripDevicePrefix(fs.realpathSync.native(filename)) !== filename) throw new SearchError('unsafe-source', 'Final path contains links or aliases')
  }
  checkPhysicalPath()
  const initial = await fs.promises.lstat(filename)
  if (!initial.isFile() || initial.isSymbolicLink() || initial.nlink !== 1) {
    throw new SearchError('unsafe-source', 'Final documents must not be linked or share hard links')
  }
  if (initial.size > MAX_DOCUMENT_BYTES) throw new SearchError('invalid-document', 'The final document exceeds 16 MiB,Not yetTruncateIndex')
  const handle = await fs.promises.open(filename, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0))
  try {
    const opened = await handle.stat()
    if (opened.dev !== initial.dev || opened.ino !== initial.ino || opened.nlink !== 1) {
      throw new SearchError('unsafe-source', 'The final file was replaced when opening, please search again')
    }
    const bytes = await handle.readFile({ signal })
    checkPhysicalPath()
    const current = await fs.promises.lstat(filename)
    const finished = await handle.stat()
    if (!current.isFile() || current.nlink !== 1 || current.dev !== opened.dev || current.ino !== opened.ino
      || finished.size !== opened.size || finished.mtimeMs !== opened.mtimeMs || finished.ctimeMs !== opened.ctimeMs) {
      throw new SearchError('source-changed', 'The final version has changed during reading, please search again.')
    }
    if (bytes.length > MAX_DOCUMENT_BYTES || bytes.includes(0)) throw new SearchError('invalid-document', 'Final file size or text format is not supported')
    return { bytes, absolutePath: filename }
  } finally { await handle.close() }
}

export async function readFinalizedBytes(root: string, relative: string, signal?: AbortSignal): Promise<Buffer> {
  return (await readCheckedFinalized(canonicalizePath(root), relative, signal)).bytes
}

/** Do not recover or consume half a source transaction from a read operation. */
export function assertSourceSettled(root: string): void {
  const directory = path.join(root, TRANSACTION_DIR)
  try {
    if (fs.lstatSync(directory).isSymbolicLink() || fs.readdirSync(directory).length > 0) {
      throw new SearchError('recovery-required', 'There are pending transactions in the book warehouse. Please complete the existing recovery before retrieving.')
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
}

function chunksOf(relative: string, hash: string, body: string, precedingLines: number): SearchChunk[] {
  const chunks: SearchChunk[] = []
  let start = 0
  while (start < body.length) {
    let end = Math.min(body.length, start + 800)
    if (end < body.length) {
      const paragraph = body.lastIndexOf('\n\n', end)
      if (paragraph > start + 400) end = paragraph + 2
      if (/^[\uDC00-\uDFFF]$/.test(body[end]!)) end--
    }
    const text = body.slice(start, end)
    if (text.trim()) chunks.push({
      id: digest(`${relative}\0${hash}\0${start}\0${CHUNK_VERSION}`), path: relative, start, end, text,
      startLine: precedingLines + body.slice(0, start).split('\n').length,
      endLine: precedingLines + body.slice(0, end).replace(/\n$/, '').split('\n').length,
    })
    if (end === body.length) break
    start = end - 256
    if (/^[\uDC00-\uDFFF]$/.test(body[start]!)) start--
  }
  return chunks
}

export async function scanFinalized(root: string, signal?: AbortSignal): Promise<SearchSnapshot> {
  root = canonicalizePath(root)
  assertSourceSettled(root)
  signal?.throwIfAborted()
  const documents: SearchDocument[] = []
  const issues: SearchIssue[] = []
  const observations: string[] = []
  const scenes = readSceneRecords(root)
  const issue = (relative: string, code: SearchIssue['code'], message: string) => {
    issues.push({ path: relative, code, message }); observations.push(`${relative}\0${code}`)
  }
  const walk = async (relative: string): Promise<void> => {
    signal?.throwIfAborted()
    let entries: fs.Dirent[]
    try { entries = await fs.promises.readdir(authorDocumentPath(root, relative), { withFileTypes: true }) }
    catch (error) {
      if (relative === 'Finalize' && (error as NodeJS.ErrnoException).code === 'ENOENT') return
      issue(relative, 'read-error', 'The final table of contents cannot be read.'); return
    }
    entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
    for (const entry of entries) {
      signal?.throwIfAborted()
      if (entry.name.startsWith('.')) continue
      const rel = path.posix.join(relative, entry.name)
      if (entry.isSymbolicLink()) { issue(rel, 'unsafe-path', 'Links in the finalized directory will not be included in the search'); continue }
      if (relative === 'Finalize') {
        if (entry.isDirectory() && /^volume\d+$/.test(entry.name)) await walk(rel)
        continue
      }
      const key = /^Finalize\/volume(\d+)\/(\d{4,})-(.+)\.md$/.exec(rel)
      if (!key || !entry.isFile()) continue
      if (![Number(key[1]), Number(key[2])].every(value => Number.isSafeInteger(value) && value > 0)) {
        issue(rel, 'invalid-document', 'The final volume number or chapter number is not a valid positive integer'); continue
      }
      try {
        const { absolutePath, bytes } = await readCheckedFinalized(root, rel, signal)
        let raw: string
        try { raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes) }
        catch { issue(rel, 'invalid-document', 'The finalized document is not valid UTF-8'); continue }
        const hash = digest(bytes)
        observations.push(`${rel}\0${hash}`)
        const parsed = parseDocument(raw)
        if (!parsed.ok) { issue(rel, 'invalid-document', 'Finalize frontmatter Parsing failed'); continue }
        if (parsed.data.fields['Role'] !== undefined && parsed.data.fields['Role'] !== 'Finalized') {
          issue(rel, 'invalid-document', 'Document role in finalization directory is not finalized'); continue
        }
        const normalized = raw.replace(/\r\n/g, '\n')
        const prose = splitCandidateFacts(parsed.data.body).prose
        const bodyHash = sceneBodyHash(prose)
        const scene = currentSceneRecord(scenes, bodyHash, proseParagraphs(prose).length)
        if (scene) observations.push(rel + '\0scene\0' + JSON.stringify(scene))
        const offset = normalized.length - parsed.data.body.length + parsed.data.body.indexOf(prose)
        const precedingLines = normalized.slice(0, offset).split('\n').length - 1
        const version = parsed.data.fields['Version']
        documents.push({
          path: rel, absolutePath, hash, volume: Number(key[1]), chapter: Number(key[2]), title: key[3]!,
          version: typeof version === 'number' && Number.isFinite(version) || typeof version === 'string' && version.trim() ? version as string | number : 'unknown',
          prose, bodyHash, sceneStatus: scene?.status, sceneReason: scene?.reason,
          chunks: scene?.status === 'ready' ? sceneChunks(rel, hash, prose, precedingLines, scene) : chunksOf(rel, hash, prose, precedingLines),
        })
      } catch (error) {
        signal?.throwIfAborted()
        if (error instanceof SearchError) {
          if (error.code === 'source-changed') throw error
          if (error.code === 'unsafe-source') { issue(rel, 'unsafe-path', error.message); continue }
          if (error.code === 'invalid-document') { issue(rel, 'invalid-document', error.message); continue }
        }
        issue(rel, 'read-error', 'The final file cannot be read or the path is unsafe')
      }
    }
  }
  await walk('Finalize')
  documents.sort((a, b) => a.chapter - b.chapter || a.volume - b.volume || a.path.localeCompare(b.path, 'zh-CN'))
  return { documents, issues, fingerprint: digest(observations.sort().join('\n')) }
}
