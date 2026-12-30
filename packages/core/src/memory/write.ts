import * as fs from 'node:fs'
import * as path from 'node:path'
import { createHash } from 'node:crypto'
import { parseDocument, serializeDocument } from '../repo/frontmatter'
import { assertSegment, type MemoryKind } from '../repo/paths'
import { isMemoryKind } from '../repo/book-memory-contract'
import { memoryIndexLink, memoryIndexText, parseMemoryIndexLinks } from '../repo/memory-index-links'

export class MemoryWriteError extends Error {}

export interface MemoryMutation {
  readonly Operation?: 'New' | 'update'
  /** completeAlreadyreadentry;bycallSquareAs ismentionsupply,Don'tAsk formodelCalculateHash. */
  readonly OriginalText?: string
  /** onlysupplyFinalizeChecklistUse;NocanbydirectmemoryToolspass-through. */
  readonly BaselineHash?: string
}

export interface MemoryDocument {
  readonly relPath: string
  readonly text: string
  readonly fields: Record<string, unknown>
  readonly body: string
}

export interface PreparedMemory {
  readonly relPath: string
  readonly content: string
  readonly changed: boolean
  readonly updated: boolean
  /** AlreadyConclusion,ButNoThis timeRequestofchasewordproduct,NoMake up for it Git. */
  readonly duplicate?: true
}

export const normalizeMemoryText = (text: string): string => text.replace(/\r\n/g, '\n').replace(/\n+$/, '')
export const memoryTextHash = (text: string): string => createHash('sha256').update(normalizeMemoryText(text)).digest('hex')

/** Check every existing component before reading or planning a write. */
export function memoryPath(root: string, relative: string, directory = false): string {
  const parts = relative.split('/')
  for (const part of parts) assertSegment(part, 'memory path')
  let current = root
  for (const [i, part] of parts.entries()) {
    current = path.join(current, part)
    try {
      const stat = fs.lstatSync(current)
      if (stat.isSymbolicLink()) throw new MemoryWriteError(`Memory paths cannot be links:${relative}`)
      if (i < parts.length - 1 || directory) {
        if (!stat.isDirectory()) throw new MemoryWriteError(`The memory directory is not a directory:${relative}`)
      } else if (!stat.isFile() || stat.nlink !== 1) throw new MemoryWriteError(`The memory target is not a separate ordinary file:${relative}`)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }
  return current
}

export function readMemoryText(root: string, relative: string): string | undefined {
  const file = memoryPath(root, relative)
  try { return fs.readFileSync(file, 'utf8') }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined; throw error }
}

export function memoryDocuments(root: string, directory: string): MemoryDocument[] {
  const dir = memoryPath(root, directory, true)
  let names: string[]
  try { names = fs.readdirSync(dir) }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []; throw error }
  return names.filter(name => name.endsWith('.md') && name !== 'Index.md').sort().map(name => {
    const relPath = `${directory}/${name}`
    const text = readMemoryText(root, relPath)
    if (text === undefined) throw new MemoryWriteError(`The memory entry has changed during reading:${relPath}`)
    const parsed = parseDocument(text)
    if (!parsed.ok) throw new MemoryWriteError(`Memory entry parsing failed:${relPath};${parsed.detail}`)
    return { relPath, text, fields: { ...parsed.data.fields }, body: parsed.data.body }
  })
}

export function prepareMemory(
  root: string,
  directory: string,
  input: MemoryMutation & { readonly Name_2: string; readonly Class: MemoryKind; readonly Text_2: string },
  fields: Record<string, unknown>,
  documents: readonly MemoryDocument[],
): PreparedMemory {
  const name = input.Name_2.trim()
  if (!name || name === 'Index') throw new MemoryWriteError('Memory name is required and cannot be "index"')
  assertSegment(name, 'memory name')
  if (!isMemoryKind(input.Class)) throw new MemoryWriteError('Memory category must be Style, Decision, Conversation, or Inspiration')
  if (!input.Text_2.trim()) throw new MemoryWriteError(`memory "${name}"The text is empty`)
  const operation = input.Operation ?? 'New'
  if (operation !== 'New' && operation !== 'update') throw new MemoryWriteError('The memory operation must be add or update')
  if (operation === 'New' && (input.OriginalText !== undefined || input.BaselineHash !== undefined)) throw new MemoryWriteError('New memories will not be accepted to update the original text.')
  const relPath = `${directory}/${name}.md`
  const current = readMemoryText(root, relPath)
  const parseExisting = (text: string) => {
    const parsed = parseDocument(text)
    if (!parsed.ok || parsed.data.fields['Name_2'] !== name || parsed.data.fields['Class'] !== input.Class) {
      throw new MemoryWriteError(`Memory target conflicts with an unknown entry, retain original file:${relPath}`)
    }
    return parsed.data
  }
  const prior = current === undefined ? undefined : parseExisting(current)
  const render = (old?: Record<string, unknown>) => serializeDocument({
    ...old, ...fields, Name_2: name, Class: input.Class,
    GenerateModule: old?.['GenerateModule'] ?? fields['GenerateModule'] ?? 'model',
  }, input.Text_2)
  if (operation === 'update') {
    if (current === undefined) throw new MemoryWriteError(`Update target does not exist:${relPath};Cannot change update to new`)
    if (input.OriginalText === undefined && input.BaselineHash === undefined) throw new MemoryWriteError(`To update the memory, you must first read and provide the complete original text:${relPath}`)
    const matches = input.OriginalText !== undefined
      ? normalizeMemoryText(current) === normalizeMemoryText(input.OriginalText)
      : /^[a-f0-9]{64}$/.test(input.BaselineHash!) && memoryTextHash(current) === input.BaselineHash
    if (!matches) {
      // An identical completed update may only be retried if its exact output still exists.
      if (input.OriginalText !== undefined && normalizeMemoryText(render({ ...parseExisting(input.OriginalText).fields })) === normalizeMemoryText(current)) {
        return { relPath, content: current, changed: false, updated: true }
      }
      throw new MemoryWriteError(`The original memory text has changed:${relPath};Please re-read and check before updating`)
    }
  }
  const content = render(operation === 'New' || prior === undefined ? undefined : { ...prior.fields })
  if (current !== undefined) {
    if (normalizeMemoryText(current) === normalizeMemoryText(content)) return { relPath, content: current, changed: false, updated: true }
    if (operation === 'New') {
      if (normalizeMemoryText(prior!.body) === normalizeMemoryText(input.Text_2)) {
        return { relPath, content: current, changed: false, updated: true, duplicate: true }
      }
      throw new MemoryWriteError(`memory "${name}" already exists; read the original text first, then explicitly update it, and cannot overwrite it with new ones.`)
    }
  } else {
    const duplicate = documents.find(doc => doc.fields['Class'] === input.Class && normalizeMemoryText(doc.body) === normalizeMemoryText(input.Text_2))
    if (duplicate) return { relPath: duplicate.relPath, content: duplicate.text, changed: false, updated: false, duplicate: true }
  }
  return { relPath, content, changed: true, updated: current !== undefined }
}

/** Index entries retain the actual filenames. */
export function memoryIndex(title: string, documents: readonly MemoryDocument[], changes: readonly PreparedMemory[], originalIndex?: string): string {
  const files = new Map(documents.map(doc => [doc.relPath, doc.text]))
  for (const change of changes) if (change.changed) files.set(change.relPath, change.content)
  const lines: string[] = []
  for (const rel of [...files.keys()].sort()) {
    const parsed = parseDocument(files.get(rel)!)
    if (!parsed.ok) throw new MemoryWriteError(`Memory entry parsing failed:${rel}`)
    const f = parsed.data.fields
    const filename = path.posix.basename(rel)
    const name = typeof f['Name_2'] === 'string' ? f['Name_2'] : filename.replace(/\.md$/, '')
    const details = [typeof f['Description'] === 'string' ? f['Description'] : undefined,
      typeof f['Class'] === 'string' ? `class:${f['Class']}` : 'unknown memory entry',
      typeof f['Source_2'] === 'string' ? `Source:${f['Source_2']}` : undefined].filter((detail): detail is string => detail !== undefined && detail !== '')
    lines.push(`- ${memoryIndexLink(name, filename)} - ${details.map(memoryIndexText).join('|')}`)
  }
  const newline = originalIndex?.includes('\r\n') ? '\r\n' : '\n'
  let retained = `# ${title}${newline}${newline}`
  if (originalIndex?.trim()) {
    const parsedIndex = parseMemoryIndexLinks(originalIndex)
    if (parsedIndex.problems.length) {
      const details: string[] = []
      for (const [index, line] of originalIndex.replace(/\r\n/g, '\n').split('\n').entries()) {
        if (!parseMemoryIndexLinks(line).problems.length) continue
        details.push(`No.${index + 1}Row link is invalid or unclear`)
      }
      throw new MemoryWriteError(`memoryIndex parsing failed:book memory/Index.md(${details.join(',')};Please check the original text first and check the book warehouse. The index has not been rebuilt.)`)
    }
    // Replace filename rows only; category notes retained by C5 and author prose survive.
    retained = (originalIndex.match(/[^\n]*\n|[^\n]+$/g) ?? []).filter(line => !parseMemoryIndexLinks(line).filenames.length).join('')
  }
  return retained + (retained.endsWith('\n') ? '' : newline) + (lines.length ? lines.join(newline) + newline : '')
}
