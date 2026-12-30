/**
 * World Book Minimal Module(Format specification §4 / scanDesign):Profile + world rules.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { WorldBookMinimalModule } from '../derive/design'
import { canonicalizePath, isInsideCanonicalRoot } from '../gate/canonical'
import { writeFileAtomic, type FileOp } from '../repo/atomic'
import { parseDocument, serializeDocument } from '../repo/frontmatter'
import { assertSegment } from '../repo/paths'
import { bookWriter } from '../repo/atomic'
import { WORLDBOOK_INPUT_FIELDS, WORLDBOOK_NATURES, WORLDBOOK_STATES } from '../repo/document-fields'
import { parseWorldbookHistory } from './worldbook-history'

export type WorldBookNature = typeof WORLDBOOK_NATURES[number]
export type WorldBookStatus = typeof WORLDBOOK_STATES[number]

export interface WorldbookEntryInput {
  readonly Type?: string
  readonly Nature?: WorldBookNature
  readonly Status?: WorldBookStatus
  readonly Source_2?: string
  readonly Alias?: string
  readonly Text_2?: string
}

export interface WorldbookEntryFields {
  readonly Name_2: string
  readonly Alias?: string
  readonly Type: string
  readonly Nature: WorldBookNature
  readonly Status: string
  readonly Source_2: string
  readonly [k: string]: unknown
}

function ensureModulesDeclaredLocked(bookRoot: string, extra: readonly string[] = []): void {
  const abs = path.join(bookRoot, 'world book/module declaration.md')
  let existing = ''
  try {
    existing = fs.readFileSync(abs, 'utf-8')
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err
    existing = '# module declaration\n'
  }
  const names = [...new Set([...WorldBookMinimalModule, ...extra])]
  for (const name of names) assertSegment(name, 'ModuleName')
  const lines = existing.replace(/\r\n/g, '\n').split('\n')
  for (const name of names) {
    if (!lines.some(line => line.trim() === `- ${name}`)) lines.push(`- ${name}`)
  }
  const body = `${lines.join('\n').replace(/\n+$/, '')}\n`
  if (body !== existing) writeFileAtomic(bookRoot, 'world book/module declaration.md', body)
}

export const ensureModulesDeclared = bookWriter(ensureModulesDeclaredLocked)

function readEntry(bookRoot: string, relPath: string): string | undefined {
  const root = canonicalizePath(bookRoot)
  const target = path.join(root, relPath)
  if (!isInsideCanonicalRoot(root, target)) throw new Error(`World Book Path Escape Book Warehouse:${relPath}`)
  let current = root
  const parts = relPath.split('/')
  for (const [i, part] of parts.entries()) {
    current = path.join(current, part)
    try {
      const stat = fs.lstatSync(current)
      if (stat.isSymbolicLink()) throw new Error(`The world book path cannot be a link:${relPath}`)
      if (i < parts.length - 1 ? !stat.isDirectory() : !stat.isFile() || stat.nlink !== 1) {
        throw new Error(`The world bibliography target must be a stand-alone ordinary file, and the parent path must be a directory:${relPath}`)
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }
  try { return fs.readFileSync(target, 'utf8') }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined; throw error }
}

function checkInput(fields: WorldbookEntryInput): void {
  for (const [key, value] of Object.entries(fields)) {
    if (!Object.hasOwn(WORLDBOOK_INPUT_FIELDS, key)) throw new Error(`World Book Confirmation does not accept fields:${key}`)
    if (value === undefined) continue
    const contract = WORLDBOOK_INPUT_FIELDS[key as keyof typeof WORLDBOOK_INPUT_FIELDS]
    if (typeof value !== 'string') throw new Error(`WorldBook${key}Must be a string, fields cannot be deleted with null values`)
    if (contract.type === 'single-line-text' && /[\r\n]/.test(value)) throw new Error(`WorldBook${key}Must be a single line of text`)
    if (!contract.allowEmpty && !value.trim()) throw new Error(`WorldBook${key}cannot be empty`)
    if ('values' in contract && !(contract.values as readonly string[]).includes(value)) {
      throw new Error(`WorldBook${key}Must be${contract.values.join('/')}`)
    }
  }
}

/** Line numbers include frontmatter; slicing raw bytes avoids normalizing the fact tail. */
function atLine(text: string, line: number): number {
  let offset = 0
  for (let i = 1; i < line; i++) offset = text.indexOf('\n', offset) + 1
  return offset
}

export function prepareEntry(
  bookRoot: string,
  Module: string,
  Name_2: string,
  fields: WorldbookEntryInput,
): FileOp {
  assertSegment(Module, 'ModuleName')
  assertSegment(Name_2, 'Item name')
  checkInput(fields)
  const relPath = path.posix.join('world book', Module, `${Name_2}.md`)
  const previous = readEntry(bookRoot, relPath)
  const parsed = parseWorldbookHistory(previous ?? '')
  if (!parsed.ok) throw new Error(`${relPath} Parsing failed:${parsed.detail}`)
  const history = parsed.data
  const old = history.Field
  if (Object.hasOwn(old, 'Name_2') && old['Name_2'] !== Name_2) throw new Error(`The world book title is inconsistent with the goal:${relPath}`)
  if (Object.hasOwn(old, 'Nature') && !(WORLDBOOK_NATURES as readonly unknown[]).includes(old['Nature'])) {
    throw new Error(`The existing nature of the World Book is invalid, and the original document is retained:${relPath}`)
  }
  if (Object.hasOwn(old, 'Status') && !(WORLDBOOK_STATES as readonly unknown[]).includes(old['Status'])) {
    throw new Error(`The existing status of the World Book is invalid and the original file is retained:${relPath}`)
  }
  const fm: Record<string, unknown> = { ...old, Name_2 }
  for (const [k, v] of Object.entries(fields)) {
    if (k !== 'Text_2' && v !== undefined) fm[k] = v
  }
  for (const [key, contract] of Object.entries(WORLDBOOK_INPUT_FIELDS)) {
    if (contract.requiredOnCreate && (typeof fm[key] !== 'string' || !(fm[key] as string).trim())) {
      throw new Error(`WorldBook${key}Required: New must be provided, updates must retain valid old values`)
    }
  }
  const tailAt = history.Append[0]?.LineNumber
  const tail = previous !== undefined && tailAt !== undefined ? previous.slice(atLine(previous, tailAt)) : ''
  const head = previous === undefined ? '' : tail ? previous.slice(0, atLine(previous, tailAt!)) : previous
  const headDoc = parseDocument(head)
  if (!headDoc.ok) throw new Error(`${relPath} first paragraphParsing failed:${headDoc.detail}`)
  const body = fields.Text_2 ?? (previous === undefined ? `# ${Name_2}\n` : headDoc.data.body)
  // Compare both dimensions before serialization so retries retain comments, CRLF and trailing bytes.
  if (previous !== undefined && isDeepStrictEqual(fm, old)
    && serializeDocument({}, body) === serializeDocument({}, headDoc.data.body)) return { relPath, content: previous }
  if (history.UnclosedFence) throw new Error('The fence of the old text of World Book is not closed, and the actual boundary cannot be proved; keep the original text, please check and repair it first')
  if (old['Nature'] === 'Facts' || old['GenerateModule'] === 'CompensationForEatingBooks' || (history.Append.length > 0 && old['Nature'] !== 'Plan_2')) {
    throw new Error('world book factsOnly increase but not change,ModifyMustgofact correction/Eat books')
  }
  if (fm['Nature'] !== 'Plan_2') throw new Error('World Book facts must be written in the final draft and cannot be confirmed by design, newly created or converted.')
  // Serialize metadata alone when the caller omitted prose; do not rewrite the raw existing body.
  const normalizedHead = head.replace(/\r\n/g, '\n')
  const bodyLine = normalizedHead.slice(0, normalizedHead.length - headDoc.data.body.length).split('\n').length
  const rawBody = head.slice(atLine(head, bodyLine))
  const content = fields.Text_2 === undefined && previous !== undefined
    ? serializeDocument(fm, '').slice(0, -1) + rawBody + tail
    : serializeDocument(fm, body) + (tail ? `\n${tail}` : '')
  const assembled = parseWorldbookHistory(content)
  if (!assembled.ok || assembled.data.UnclosedFence || !isDeepStrictEqual(assembled.data.Append.map(({ LineNumber: _line, ...fact }) => fact),
    history.Append.map(({ LineNumber: _line, ...fact }) => fact))) {
    throw new Error('world bookplanfirst paragraphNot allowedNewfactsTitleorchangeChangeYesfactual boundaries,pleaseCheck Markdown fence')
  }
  return { relPath, content }
}

function writeEntryLocked(bookRoot: string, Module: string, Name_2: string, fields: WorldbookEntryInput): void {
  const op = prepareEntry(bookRoot, Module, Name_2, fields)
  writeFileAtomic(bookRoot, op.relPath, op.content)
}

export const writeEntry = bookWriter(writeEntryLocked)

export function checkWorldbookMinComplete(bookRoot: string):
  | { readonly ok: true }
  | { readonly ok: false; readonly gaps: readonly string[] } {
  const StatementAbs = path.join(bookRoot, 'world book/module declaration.md')
  let Statement: string
  try {
    Statement = fs.readFileSync(StatementAbs, 'utf-8')
  } catch {
    return { ok: false, gaps: ['Module declaration does not exist'] }
  }
  const gaps: string[] = []
  for (const Name of WorldBookMinimalModule) {
    if (!Statement.includes(Name)) {
      gaps.push(`Module not declared:${Name}`)
      continue
    }
    if (!moduleHasConfirmedEntry(bookRoot, Name)) gaps.push(`Module has no confirmed entries:${Name}`)
  }
  return gaps.length === 0 ? { ok: true } : { ok: false, gaps }
}

function moduleHasConfirmedEntry(root: string, Module: string): boolean {
  const dir = path.join(root, 'world book', Module)
  let names: string[]
  try { names = fs.readdirSync(dir) } catch { return false }
  return names.some((name) => {
    if (!name.endsWith('.md')) return false
    try {
      const text = fs.readFileSync(path.join(dir, name), 'utf-8')
      const r = parseDocument(text)
      return r.ok && r.data.fields['Status'] === 'Confirmed'
    } catch {
      return false
    }
  })
}
