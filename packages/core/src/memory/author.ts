/**
 * AuthorlayermemoryonlysaveclearacrossbookofConclusion;entrywithderivedIndexSamebatchwrite.
 */
import * as path from 'node:path'
import { withBookWrite, writeBatchAtomic, writeFileAtomic } from '../repo/atomic'
import type { MemoryKind } from '../repo/paths'
import {
  memoryDocuments, memoryIndex, memoryPath, prepareMemory, type MemoryMutation, MemoryWriteError,
} from './write'

export const AuthorMemoryRelativeDirectory = 'study room/author memory'
export const AuthorMemoryCategory = ['style of writing', 'decision making', 'dialogue', 'inspiration'] as const
export type AuthorMemoryClass = MemoryKind

export interface AuthorMemoryInput extends MemoryMutation {
  readonly Name_2: string
  readonly Description: string
  readonly Class: AuthorMemoryClass
  readonly Label?: readonly string[]
  readonly Source_2: string
  readonly Text_2: string
}

export type AuthorMemoryResult =
  | { readonly ok: true; readonly relPath: string; readonly updated: boolean; readonly changed: boolean; readonly duplicate?: true }
  | { readonly ok: false; readonly reason: string }

function writeAuthorMemoryLocked(workspaceRoot: string, input: AuthorMemoryInput): AuthorMemoryResult {
  if (!input.Description.trim() || /[\r\n]/.test(input.Description)) return { ok: false, reason: 'Memory description must be a non-empty single line' }
  if (!input.Source_2.trim()) return { ok: false, reason: 'Memory source required' }
  const docs = memoryDocuments(workspaceRoot, AuthorMemoryRelativeDirectory)
  const index = `${AuthorMemoryRelativeDirectory}/Index.md`
  memoryPath(workspaceRoot, index)
  const prepared = prepareMemory(workspaceRoot, AuthorMemoryRelativeDirectory, input, {
    Description: input.Description.trim(), Source_2: input.Source_2.trim(), ScopeOfApplication: 'Author',
    ...(input.Label === undefined ? {} : { Label: input.Label.map(t => t.trim()).filter(Boolean) }),
  }, docs)
  if (prepared.changed) writeBatchAtomic(path.join(workspaceRoot, 'study room'), [
    { relPath: prepared.relPath.slice('study room/'.length), content: prepared.content },
    { relPath: index.slice('study room/'.length), content: memoryIndex('Author memory index', docs, [prepared]) },
  ])
  return { ok: true, relPath: prepared.relPath, updated: prepared.updated, changed: prepared.changed, ...(prepared.duplicate ? { duplicate: true } : {}) }
}

export function authorMemoryWriteRoot(root: string): string {
  return memoryPath(root, 'study room', true)
}

export const writeAuthorMemory = (root: string, input: AuthorMemoryInput): AuthorMemoryResult => withBookWrite(authorMemoryWriteRoot(root), () => {
  try { return writeAuthorMemoryLocked(root, input) }
  catch (error) {
    if (error instanceof MemoryWriteError) return { ok: false, reason: error.message }
    throw error
  }
})

export function AuthorSMemoryDirectory(workspaceRoot: string): string {
  return path.join(workspaceRoot, ...AuthorMemoryRelativeDirectory.split('/'))
}

export interface AuthorMemoryEntry {
  readonly Name_2: string
  readonly Description: string
  readonly Class: string
  readonly Label: readonly string[]
  readonly ScopeOfApplication?: string
  readonly relPath: string
  readonly Text_2: string
}

export function listAuthorMemory(workspaceRoot: string): readonly AuthorMemoryEntry[] {
  const docs = memoryDocuments(workspaceRoot, AuthorMemoryRelativeDirectory)
  return docs.map(({ relPath, fields, body }) => ({
    Name_2: typeof fields['Name_2'] === 'string' ? fields['Name_2'] : path.basename(relPath, '.md'),
    Description: typeof fields['Description'] === 'string' ? fields['Description'] : '',
    Class: typeof fields['Class'] === 'string' ? fields['Class'] : '',
    Label: Array.isArray(fields['Label']) ? fields['Label'].map(String) : [],
    ...(typeof fields['ScopeOfApplication'] === 'string' ? { ScopeOfApplication: fields['ScopeOfApplication'] } : {}),
    relPath, Text_2: body,
  }))
}

export const rebuildAuthorMemoryIndex = (workspaceRoot: string): string => withBookWrite(authorMemoryWriteRoot(workspaceRoot), () => {
  const relPath = `${AuthorMemoryRelativeDirectory}/Index.md`
  memoryPath(workspaceRoot, relPath)
  writeFileAtomic(path.join(workspaceRoot, 'study room'), relPath.slice('study room/'.length), memoryIndex('Author memory index', memoryDocuments(workspaceRoot, AuthorMemoryRelativeDirectory), []))
  return path.join(workspaceRoot, relPath)
})
