/**
 * The work sets the tone(PRD §3.4 / Format specification §3.1):Contract Part SixTemplatewithCompletepredicate.
 * Author's review M0 = All six parts have been confirmed;NoAnotherSetsignnameFile.
 * N1 Repair:Letter of retention when updating divisionsid frontmatter withThe restbranchTextcontent.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { ContractPartSix, parseLabeledStates } from '../derive/design'
import { writeFileAtomic, type FileOp } from '../repo/atomic'
import { parseDocument, serializeDocument } from '../repo/frontmatter'
import { paths } from '../repo/paths'
import { bookWriter } from '../repo/atomic'
import { parseChapterLength } from './chapter-length'
import { BOOK_FORMAT_VERSION_FIELD } from '../repo/book-format'

export type ContractPartState = 'Confirmed' | 'Tentative' | 'LeaveBlank'

export interface ContractPart {
  readonly state: ContractPartState
  readonly body?: string
}

export type ContractParts = Partial<Record<(typeof ContractPartSix)[number], ContractPart>>

export function contractTemplate(parts: ContractParts = {}, fields: Record<string, unknown> = {}): string {
  const lines: string[] = ['# work contract', '']
  for (const name of ContractPartSix) {
    const part = parts[name]
    const state = part?.state ?? 'LeaveBlank'
    lines.push(`## ${name} [${state}〕`, '')
    if (part?.body !== undefined && part.body.trim() !== '' && state !== 'LeaveBlank') {
      lines.push(part.body.trim(), '')
    }
  }
  return serializeDocument(fields, lines.join('\n').trimEnd() + '\n')
}

/** Read the divisions of the current existing contract and frontmatter dictionary */
export function readExistingContract(bookRoot: string): {
  readonly fields: Record<string, unknown>
  readonly parts: ContractParts
} {
  const abs = path.join(bookRoot, paths.Contract())
  let text: string
  try {
    text = fs.readFileSync(abs, 'utf-8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { fields: {}, parts: {} }
    throw error
  }
  const doc = parseDocument(text)
  if (!doc.ok) throw new Error(`Contract parsing failed:${doc.detail}`)
  const labeled = parseLabeledStates(doc.data.body)
  const bodies = extractContractSectionBodies(doc.data.body)
  const parts: ContractParts = {}
  for (const item of labeled) {
    if ((ContractPartSix as readonly string[]).includes(item.name)) {
      const name = item.name as (typeof ContractPartSix)[number]
      parts[name] = {
        state: item.state === 'Confirmed' || item.state === 'Tentative' ? item.state : 'LeaveBlank',
        body: bodies[name] ?? '',
      }
    }
  }
  return { fields: doc.data.fields, parts }
}

/** Extract each of the contracts ## The text of the division */
function extractContractSectionBodies(body: string): Record<string, string> {
  const out: Record<string, string> = {}
  const lines = body.split('\n')
  let currentHeader: string | null = null
  let currentLines: string[] = []

  for (const line of lines) {
    const m = /^##\s+(.+?)(?:\s*[[(](.+?)[〕)])?\s*$/.exec(line)
    if (m) {
      if (currentHeader !== null) {
        out[currentHeader] = currentLines.join('\n').trim()
      }
      currentHeader = m[1]!.trim()
      currentLines = []
    } else if (currentHeader !== null) {
      currentLines.push(line)
    }
  }
  if (currentHeader !== null) {
    out[currentHeader] = currentLines.join('\n').trim()
  }
  return out
}

/** safeupdatecontract division(mergenowYes frontmatter andNot yetupdateofbranch,guard againstStop N1 erasure bookid withText) */
export function prepareContract(bookRoot: string, parts: ContractParts = {}, extraFields: Record<string, unknown> = {}): FileOp {
  if (Object.hasOwn(extraFields, BOOK_FORMAT_VERSION_FIELD)) {
    throw new Error('The book warehouse format version is set when a book is built; ordinary contract updates cannot set it.')
  }
  const existing = readExistingContract(bookRoot)
  const mergedFields = { ...existing.fields, ...extraFields }
  const mergedParts: ContractParts = { ...existing.parts }
  for (const name of ContractPartSix) {
    if (parts[name] !== undefined) {
      mergedParts[name] = parts[name]
    }
  }
  const content = contractTemplate(mergedParts, mergedFields)
  const length = parseChapterLength(content)
  if (length.Status === 'Configuration error') throw new Error(length.Reason)
  return { relPath: paths.Contract(), content }
}

function writeContractLocked(bookRoot: string, parts: ContractParts = {}, extraFields: Record<string, unknown> = {}): void {
  const op = prepareContract(bookRoot, parts, extraFields)
  writeFileAtomic(bookRoot, op.relPath, op.content)
}

export const writeContract = bookWriter(writeContractLocked)

export function checkContractComplete(bookRoot: string):
  | { readonly ok: true }
  | { readonly ok: false; readonly gaps: readonly string[] } {
  const abs = path.join(bookRoot, paths.Contract())
  let text: string
  try {
    text = fs.readFileSync(abs, 'utf-8')
  } catch {
    return { ok: false, gaps: ['The contract does not exist'] }
  }
  const r = parseDocument(text)
  if (!r.ok) return { ok: false, gaps: [`Contract parsing failed:${r.detail}`] }
  const labeled = parseLabeledStates(r.data.body)
  const gaps = ContractPartSix.filter((name) => !labeled.some((e) => e.name === name && e.state === 'Confirmed'))
  return gaps.length === 0 ? { ok: true } : { ok: false, gaps }
}
