import * as fs from 'node:fs'
import * as path from 'node:path'
import { createHash } from 'node:crypto'
import { canonicalizePath, stripDevicePrefix } from '../gate/canonical'
import { parseDocument } from '../repo/frontmatter'
import type { SupplementSource } from './sections'

export const materialHash = (text: string | Buffer): string => createHash('sha256').update(text).digest('hex')

/** Same physical-file guarantees as finalized retrieval, synchronous for book transactions. */
export function readMaterialFile(base: string, relative: string): { text: string; hash: string } {
  const parts = relative.split('/')
  if (!relative || path.isAbsolute(relative) || relative.includes('\\') || parts.some(part => !part || part.startsWith('.') || part === 'node_modules' || /[\x00-\x1f:]/.test(part) || /[. ]$/.test(part))) throw new Error(`The material path is illegal:${relative}`)
  const target = path.join(base, ...parts)
  const checkPath = () => {
    if (stripDevicePrefix(fs.realpathSync.native(target)) !== target) throw new Error(`Material paths contain links or aliases:${relative}`)
  }
  checkPath()
  const initial = fs.lstatSync(target)
  if (!initial.isFile() || initial.isSymbolicLink() || initial.nlink !== 1) throw new Error(`The material is not a stand-alone ordinary file:${relative}`)
  const fd = fs.openSync(target, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0))
  try {
    const opened = fs.fstatSync(fd)
    if (opened.dev !== initial.dev || opened.ino !== initial.ino || opened.nlink !== 1) throw new Error(`Material is replaced when read:${relative}`)
    const bytes = fs.readFileSync(fd)
    checkPath()
    const after = fs.fstatSync(fd)
    const current = fs.lstatSync(target)
    if (after.size !== opened.size || after.mtimeMs !== opened.mtimeMs || after.ctimeMs !== opened.ctimeMs
      || current.dev !== opened.dev || current.ino !== opened.ino || current.nlink !== 1) throw new Error(`The material has changed when it is read:${relative}`)
    if (bytes.includes(0)) throw new Error(`The material is notUTF-8text:${relative}`)
    return { text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes), hash: materialHash(bytes) }
  } finally { fs.closeSync(fd) }
}

export function readSupplementSource(bookRoot: string, source: SupplementSource, chapter: number) {
  if (!source || (source.Domain !== 'book' && source.Domain !== 'study room') || typeof source.Path !== 'string') throw new Error('Supplementary source format is invalid')
  if (!/\.(md|txt)$/i.test(source.Path) || path.posix.basename(source.Path).toLowerCase() === 'Index.md'
    || /^Draft area\/(Material package|review|Final preparation|batch)\//.test(source.Path)) throw new Error(`Supplements must cite the original text and cannot use indexes or machine artifacts as evidence:${source.Path}`)
  const root = canonicalizePath(bookRoot)
  // R20: books and the shared study room are siblings in the selected workspace.
  const base = source.Domain === 'book' ? root : path.join(path.dirname(root), 'study room')
  const read = readMaterialFile(base, source.Path)
  const lines = read.text.match(/[^\n]*\n|[^\n]+$/g) ?? []
  if (!lines.length) throw new Error(`Supplementary source is empty:${source.Path}`)
  const start = source.SetOff ?? 1
  const end = source.FinalTrip ?? lines.length
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < start || end > lines.length) throw new Error(`Supplementary original line range is invalid:${source.Path}`)
  if (source.Domain === 'book') {
    const pathChapter = /(?:Finalize\/volume\d+|Chapter details)\/(\d{4})-/.exec(source.Path)?.[1]
    const parsed = parseDocument(read.text)
    const identity = parsed.ok ? parsed.data.fields['Identity'] : undefined
    const fieldChapter = identity && typeof identity === 'object' ? (identity as Record<string, unknown>)['Chapter'] : undefined
    const explicitChapter = typeof fieldChapter === 'number' || (typeof fieldChapter === 'string' && /^\d+$/.test(fieldChapter)) ? Number(fieldChapter) : 0
    const origin = parsed.ok && typeof parsed.data.fields['Source_2'] === 'string' ? parsed.data.fields['Source_2'] : ''
    const originChapter = /Finalize\/volume\d+\/(\d{4})-/.exec(origin)?.[1]
    if ((pathChapter && Number(pathChapter) > chapter) || explicitChapter > chapter || (originChapter && Number(originChapter) > chapter)) throw new Error(`Supplementary source later than target chapter:${source.Path}`)
    let activeFactChapter = 0
    for (let i = 0; i < end; i++) {
      const fact = /^###\s+facts@No\.\s*(\d+)\s*Chapter\s*$/.exec(lines[i]!.trim())
      if (fact) activeFactChapter = Number(fact[1])
      else if (/^#{2,3}\s+/.test(lines[i]!.trim()) && !/^#{2,3}\s+Text\s*$/.test(lines[i]!.trim())) activeFactChapter = 0
      const provenance = /^\s*(?:[-*]\s*)?(?:Source|Finalization point)[::].*?Finalize\/volume\d+\/(\d{4})-/.exec(lines[i]!)
      if (provenance) activeFactChapter = Math.max(activeFactChapter, Number(provenance[1]))
      if (i >= start - 1 && activeFactChapter > chapter) throw new Error(`Supplementary scope includes future facts:${source.Path}:${i + 1}`)
    }
  }
  return { text: lines.slice(start - 1, end).join(''), source: { ...source, SetOff: start, FinalTrip: end, ReadHash: read.hash }, sourceHash: read.hash }
}
