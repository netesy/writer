/** This book remembers every event and file;explicitNew/update,entrywithIndexSamebatchPlace the order. */
import * as path from 'node:path'
import { writeBatchAtomic, writeFileAtomic, type FileOp, bookWriter } from '../repo/atomic'
import { paths, type MemoryKind } from '../repo/paths'
import { parseDocument } from '../repo/frontmatter'
import { currentBookMemoryDocument, isMemoryKind } from '../repo/book-memory-contract'
import {
  memoryDocuments, memoryIndex, memoryPath, prepareMemory, readMemoryText, type MemoryMutation, type PreparedMemory, MemoryWriteError,
} from './write'

export interface BookMemoryInput extends MemoryMutation {
  readonly Class: MemoryKind
  readonly Name_2: string
  readonly Description?: string
  readonly Text_2: string
  readonly Source_2: string
  readonly RecordOfDecision: string
  readonly Label?: readonly string[]
}

export interface BookMemoryEntryView {
  readonly Class: MemoryKind
  readonly Name_2: string
  readonly Description?: string
  readonly Status: string
  readonly Source_2: string
  readonly relPath: string
  readonly Text_2: string
}

function bookMemoryDocuments(bookRoot: string) {
  const documents = memoryDocuments(bookRoot, 'book memory')
  return documents.filter(document => {
    const shape = currentBookMemoryDocument(document.fields)
    if (!shape.ok) throw new MemoryWriteError(`Memory entry parsing failed:${document.relPath};${shape.reason}`)
    return true
  })
}

export function listBookMemoryEntries(bookRoot: string): readonly BookMemoryEntryView[] {
  return bookMemoryDocuments(bookRoot).flatMap(({ fields, relPath, body }) => !isMemoryKind(fields['Class']) ? [] : [{
    Class: fields['Class'],
    Name_2: typeof fields['Name_2'] === 'string' ? fields['Name_2'] : path.basename(relPath, '.md'),
    ...(typeof fields['Description'] === 'string' ? { Description: fields['Description'] } : {}),
    Status: typeof fields['Status'] === 'string' ? fields['Status'] : '',
    Source_2: typeof fields['Source_2'] === 'string' ? fields['Source_2'] : '',
    relPath, Text_2: body,
  }])
}

export const rebuildBookMemoryIndex = bookWriter((bookRoot: string): string => {
  const relPath = paths.BookMemoryIndex()
  memoryPath(bookRoot, relPath)
  writeFileAtomic(bookRoot, relPath, memoryIndex('Book memory index', bookMemoryDocuments(bookRoot), [], readMemoryText(bookRoot, relPath)))
  return relPath
})

function prepareBookMemories(bookRoot: string, inputs: readonly BookMemoryInput[]): { ops: FileOp[]; results: PreparedMemory[] } {
  const docs = bookMemoryDocuments(bookRoot)
  const originalDocs = [...docs]
  const results: PreparedMemory[] = []
  const names = new Set<string>()
  memoryPath(bookRoot, paths.BookMemoryIndex())
  for (const input of inputs) {
    const identity = process.platform === 'win32' ? input.Name_2.trim().toLowerCase() : input.Name_2.trim()
    if (names.has(identity)) throw new MemoryWriteError(`Memorize candidate duplicate names:${input.Name_2}`)
    names.add(identity)
    if (input.Description !== undefined && (!input.Description.trim() || /[\r\n]/.test(input.Description))) throw new MemoryWriteError('Memory description must be a non-empty single line')
    if (!input.Source_2.trim()) throw new MemoryWriteError('Memory source required')
    const prepared = prepareMemory(bookRoot, 'book memory', input, {
      ...(input.Description === undefined ? {} : { Description: input.Description.trim() }),
      ...(input.Label === undefined ? {} : { Label: input.Label.map(t => t.trim()).filter(Boolean) }),
      Status: 'Confirmed', Source_2: input.Source_2.trim(), RecordOfDecision: input.RecordOfDecision, ScopeOfApplication: 'book',
    }, docs)
    results.push(prepared)
    if (prepared.changed) {
      const parsed = parseDocument(prepared.content)
      if (!parsed.ok) throw new MemoryWriteError(parsed.detail)
      docs.push({ relPath: prepared.relPath, text: prepared.content, fields: { ...parsed.data.fields }, body: parsed.data.body })
    }
  }
  const ops: FileOp[] = results.filter(item => item.changed).map(item => ({ relPath: item.relPath, content: item.content }))
  if (ops.length) ops.push({ relPath: paths.BookMemoryIndex(), content: memoryIndex('Book memory index', originalDocs, results, readMemoryText(bookRoot, paths.BookMemoryIndex())) })
  return { ops, results }
}

export function bookMemoryOps(bookRoot: string, inputs: readonly BookMemoryInput[]): readonly FileOp[] {
  return prepareBookMemories(bookRoot, inputs).ops
}

function writeBookMemoryLocked(bookRoot: string, input: BookMemoryInput) {
  const { ops, results } = prepareBookMemories(bookRoot, [input])
  writeBatchAtomic(bookRoot, ops)
  const result = results[0]!
  return { ok: true as const, relPath: result.relPath, changed: result.changed, updated: result.updated,
    ...(result.duplicate ? { duplicate: true as const } : {}) }
}

export const writeBookMemory = bookWriter((root: string, input: BookMemoryInput) => {
  try { return writeBookMemoryLocked(root, input) }
  catch (error) {
    if (error instanceof MemoryWriteError) return { ok: false as const, reason: error.message }
    throw error
  }
})
