import * as fs from 'node:fs'
import * as path from 'node:path'
import { parseDocument } from '../repo/frontmatter'
import { DOCUMENT_FIELDS, TIMELINE_FIELD_KEYS } from '../repo/document-fields'
import { currentBookMemoryDocument } from '../repo/book-memory-contract'
import { ACTIVE_CLUE_STATES, CLUE_FIELDS, LEDGER_FIELD_KEYS } from '../repo/ledger-field-contract'
import { FIELD_RE } from './clue'
import { canonicalFieldName } from '../repo/field-labels'
import {
  CN_NUMERAL,
  LEDGER_NAMES,
  type MemoryKind,
  type LedgerName,
  paths,
  LEDGER_KINDS,
} from '../repo/paths'

export type LedgerEntryFilter = {
  readonly Classification?: LedgerName
  readonly Name_2?: string
  readonly Status?: string
  readonly Source_2?: string
  /** The world has happenedborder;passedfiltersendgive birth toinSame nameentryFold itbefore. */
  readonly ChapterCap?: number
}

export interface LedgerEntry {
  readonly Classification: LedgerName
  readonly Name_2: string
  readonly Field: Readonly<Record<string, string>>
  readonly Text_2: string
  readonly SourceFile: string
  readonly LineNumber: number
}

export interface MemoryEntry {
  readonly Class: MemoryKind
  readonly Name_2: string
  readonly Field: Readonly<Record<string, string>>
  readonly Text_2: string
  readonly SourceFile: string
  readonly LineNumber: number
}

export type LedgerQueryResult =
  | { readonly ok: true; readonly entries: readonly LedgerEntry[]; readonly files: readonly string[] }
  | {
      readonly ok: false
      readonly kind: 'missing' | 'parse-error'
      readonly reason: string
      readonly file?: string
      readonly entries: readonly LedgerEntry[]
      readonly files: readonly string[]
    }

export type MemoryQueryResult =
  | { readonly ok: true; readonly entries: readonly MemoryEntry[]; readonly files: readonly string[] }
  | {
      readonly ok: false
      readonly kind: 'missing' | 'parse-error'
      readonly reason: string
      readonly file?: string
      readonly entries: readonly MemoryEntry[]
      readonly files: readonly string[]
    }

export interface ReconciliationItem {
  readonly Name_2: string
  readonly Source_2: string
  readonly Status?: string
  readonly PlanningSection?: string
}

/**
 * Chapter level plan items to be checked(Task21, B1):「No.NChapter ..."formPlan itemprecisenameNot yetmatchtime,
 * Correlate the facts in the same chapter according to the chapter number in the book for verification--The recording of any event in the same chapter does not mean the fulfillment of the plan.,
 * Different chapter numbers are not related;If there is insufficient evidence, keep it for verification.,Nodisappear intoNo deviation.
 */
export interface ChapterLevelPendingItem {
  readonly PlanItem: ReconciliationItem
  readonly ChapterNumber: number
  readonly ChapterFacts: readonly ReconciliationItem[]
}

export interface LedgerReconciliation {
  readonly Volume: number
  readonly Plan_2: readonly ReconciliationItem[]
  readonly Facts: readonly ReconciliationItem[]
  readonly Matched: readonly ReconciliationItem[]
  readonly ThePlanDidNotMaterialize: readonly ReconciliationItem[]
  readonly TheFactIsNotPlanned: readonly ReconciliationItem[]
  /** Rows that fall within the planning section but are not in event form:reportAndNotsilencediscard. */
  readonly UncategorizedScheduleLine: readonly ReconciliationItem[]
  /** Checklist associated with chapter level plan by chapter number(No consumer shall report no deviation when it is not empty/Cashed). */
  readonly ChapterLevelToBeVerified: readonly ChapterLevelPendingItem[]
  readonly SuspectedSpaceOccupancyAwaitsVerification?: readonly ReconciliationItem[]
  readonly Status: 'No deviation' | 'ToBeVerified' | 'There is a deviation'
}

export type LedgerReconciliationResult =
  | { readonly ok: true; readonly report: LedgerReconciliation }
  | { readonly ok: false; readonly kind: 'missing' | 'parse-error'; readonly reason: string; readonly file?: string }

export interface DueLedgerItem {
  readonly Name_2: string
  readonly Status: string
  readonly ExpectedRedemptionRange: string
  readonly PlanSource: string
  readonly SourceFile: string
  readonly LineNumber: number
  /** currentChapterAlreadyexceedintervalonboundary.volumelevel intervalNoneonboundary,Hengwei false. */
  readonly Overdue_2: boolean
  /** The number of chapters exceeding the upper limit when overdue(Chapter level interval).Not yetOverdueorNoneonboundarytimeDefault. */
  readonly ExceedRange?: number
}

export type DueLedgerResult =
  | {
      readonly ok: true
      readonly Expiration: readonly DueLedgerItem[]
      readonly Overdue_2: readonly DueLedgerItem[]
      readonly UnknownInterval: readonly DueLedgerItem[]
    }
  | {
      readonly ok: false
      readonly kind: 'missing' | 'parse-error'
      readonly reason: string
      readonly file?: string
      readonly Expiration: readonly DueLedgerItem[]
      readonly Overdue_2: readonly DueLedgerItem[]
      readonly UnknownInterval: readonly DueLedgerItem[]
    }

export interface BookLedgerReconciliation {
  readonly Volumes_2: readonly LedgerReconciliation[]
  readonly UnattributedFact: readonly ReconciliationItem[]
  readonly Status: 'No deviation' | 'ToBeVerified' | 'There is a deviation'
}

export type BookLedgerReconciliationResult =
  | { readonly ok: true; readonly report: BookLedgerReconciliation }
  | { readonly ok: false; readonly kind: 'missing' | 'parse-error'; readonly reason: string; readonly file?: string }

const GENERIC_PLAN_HEADINGS = new Set(['window overlay', 'anchor point outside window', 'Plan_2', 'Timeline'])
const PLAN_SECTIONS = ['window overlay', 'anchor point outside window']
/**
 * Note lines within planning section(Format specification §3.2:successively/Parallel/The interval should be written in the event line (...) within).
 * Only recognize the whole sentence annotation form,Do not judge by the first letter of the event name--「Break with Master""The lamb to be slaughtered appears"YeseventNoNote.
 */
const PLAN_NOTE_RE = /^(?:with[^,. ;;]*(?:Parallel|At the same time)|Parallel|interval|Time of this volume|Remarks|Description|Wait[^,. ;;]*Confirm)/
const STRUCTURED_FIELDS = new Set([
  ...LEDGER_FIELD_KEYS, ...CLUE_FIELDS, 'Event', 'ChapterNumber', 'Class',
])
const TIMELINE_STRUCTURED_FIELDS = new Set([...STRUCTURED_FIELDS, ...TIMELINE_FIELD_KEYS])

function read(root: string, relPath: string, label: string): { readonly ok: true; readonly text: string } | { readonly ok: false; readonly kind: 'missing'; readonly reason: string } {
  try {
    return { ok: true, text: fs.readFileSync(path.join(root, relPath), 'utf-8') }
  } catch {
    return { ok: false, kind: 'missing', reason: `${label}does not exist:${relPath}` }
  }
}

interface ParsedEntry<T extends string> {
  readonly Classification: T
  readonly Name_2: string
  readonly Field: Readonly<Record<string, string>>
  readonly Text_2: string
  readonly SourceFile: string
  readonly LineNumber: number
}

function parseEntries<T extends string>(text: string, category: T, source: string): ParsedEntry<T>[] | { readonly reason: string; readonly line: number } {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const acceptedFields = category === 'Timeline' ? TIMELINE_STRUCTURED_FIELDS : STRUCTURED_FIELDS
  const entries: ParsedEntry<T>[] = []
  let title: string | null = null
  let titleLine = 0
  let body: Array<{ readonly line: number; readonly text: string; readonly fenced: boolean }> = []
  let fence: { char: string; length: number } | undefined

  const flush = (): void => {
    if (title === null) return
    const fields: Record<string, string> = {}
    const prose: string[] = []
    let inBody = false
    for (const item of body) {
      if (!item.fenced && /^###\s+Text\s*$/.test(item.text.trim())) {
        inBody = true
        continue
      }
      const match = FIELD_RE.exec(item.text)
      const rawField = match?.[1]?.trim()
      const field = rawField === undefined ? undefined : canonicalFieldName(rawField)
      const value = match?.[2]?.trim()
      if (!inBody && !item.fenced && field !== undefined && value !== undefined && acceptedFields.has(field)) {
        if (fields[field] !== undefined) {
          throw new ParseEntryError(`Duplicate fields:${field}`, item.line)
        }
        fields[field] = value
        continue
      }
      prose.push(item.text)
    }
    const bodyText = prose.join('\n').trim()
    entries.push({ Classification: category, Name_2: title, Field: fields, Text_2: bodyText, SourceFile: source, LineNumber: titleLine })
    body = []
  }

  try {
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index] ?? ''
      const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
      const fenced = !!fence || !!marker
      if (fence) {
        if (marker && marker[1]![0] === fence.char && marker[1]!.length >= fence.length && !marker[2]!.trim()) fence = undefined
      } else if (marker) fence = { char: marker[1]![0]!, length: marker[1]!.length }
      const heading = !fenced ? /^##\s+(.+?)\s*$/.exec(line.trim()) : null
      if (heading !== null) {
        flush()
        const nextTitle = heading[1]!.trim()
        if (nextTitle === '') throw new Error('Entry name is empty')
        title = nextTitle
        titleLine = index + 1
        continue
      }
      if (title !== null) body.push({ line: index + 1, text: line, fenced })
    }
    flush()
  } catch (err) {
    if (err instanceof ParseEntryError) return { reason: err.message, line: err.line }
    return { reason: err instanceof Error ? err.message : String(err), line: titleLine }
  }
  return entries
}

class ParseEntryError extends Error {
  readonly line: number

  constructor(message: string, line: number) {
    super(message)
    this.name = 'ParseEntryError'
    this.line = line
  }
}

function matches(entry: LedgerEntry, filter: LedgerEntryFilter | undefined): boolean {
  if (filter === undefined) return true
  if (filter.Classification !== undefined && entry.Classification !== filter.Classification) return false
  if (filter.Name_2 !== undefined && entry.Name_2 !== filter.Name_2) return false
  if (filter.Status !== undefined && entry.Field['Status'] !== filter.Status) return false
  if (filter.Source_2 !== undefined && entry.Field['Source_2'] !== filter.Source_2) return false
  return true
}

/** parseledger entriesofEffective sealNo.;Unable to judgetimeReturn null,bycallSquareexplicitmarkNoteNocertainty. */
export function entryChapterNo(entry: Pick<LedgerEntry, 'Field'>): number | null {
  const direct = entry.Field['ChapterNumber']
  if (direct !== undefined) {
    const match = /^(?:No\.\s*)?(\d{1,4})(?:\s*Chapter)?$/.exec(direct.trim())
    if (match !== null) return Number(match[1])
  }
  for (const key of ['ActualLandingPoint', 'Source_2', 'EmbeddingPoint'] as const) {
    const value = entry.Field[key]
    if (value === undefined) continue
    const finalPath = /Finalize[\\/]volume\d+[\\/](\d{4})-/.exec(value)
    if (finalPath !== null) return Number(finalPath[1])
    const chapter = /No\.\s*(\d{1,4})\s*Chapter/.exec(value)
    if (chapter !== null) return Number(chapter[1])
    const shortPath = /^(\d{1,4})-/.exec(value.trim())
    if (shortPath !== null) return Number(shortPath[1])
  }
  return null
}

function memoryMatches(entry: MemoryEntry, filter: { readonly Class?: MemoryKind; readonly Name_2?: string; readonly Status?: string } | undefined): boolean {
  if (filter === undefined) return true
  if (filter.Class !== undefined && entry.Class !== filter.Class) return false
  if (filter.Name_2 !== undefined && entry.Name_2 !== filter.Name_2) return false
  if (filter.Status !== undefined && entry.Field['Status'] !== filter.Status) return false
  return true
}

function normalizeName(name: string): string {
  return name.trim().replace(/[\s""()()::,,. ! ?!?]/g, '').toLowerCase()
}

function currentEntries<T extends { readonly Name_2: string }>(entries: readonly T[], keyFor: (entry: T) => string = (entry) => normalizeName(entry.Name_2)): T[] {
  const latest = new Map<string, T>()
  for (const entry of entries) latest.set(keyFor(entry), entry)
  const seen = new Set<string>()
  const result: T[] = []
  for (const entry of entries) {
    const key = keyFor(entry)
    if (seen.has(key) || latest.get(key) !== entry) continue
    seen.add(key)
    result.push(entry)
  }
  return result
}

/** Queryfiveclassstoryledger,read onlyanddistinguishMissingwithParsing failed. */
export function parseLedgerHistory(text: string, category: LedgerName, source: string): LedgerQueryResult {
  const parsed = parseEntries(text, category, source)
  if (!Array.isArray(parsed)) return { ok: false, kind: 'parse-error', reason: `${source}:${parsed.line}:${parsed.reason}`, file: source, entries: [], files: [] }
  return { ok: true, entries: parsed, files: [source] }
}

/** Reading views include semantic fields that no longer live inside the prose. */
export function renderTimelineContent(entry: Pick<LedgerEntry, 'Field' | 'Text_2'>): string {
  return [
    ...[DOCUMENT_FIELDS.timelineEvent.name, DOCUMENT_FIELDS.storyTime.name].flatMap(field => {
      const value = entry.Field[field]
      return value === undefined || value === '' ? [] : [`${field}:${value}`]
    }),
    entry.Text_2,
  ].filter(Boolean).join('\n')
}

/** Only the current structural time field supplies story time. */
export function timelineStoryTime(entry: Pick<LedgerEntry, 'Field' | 'Text_2'>): string | undefined {
  return entry.Field['TimePoint']
}

/** Query current state; history consumers use the same parser without folding it first. */
export function queryLedger(bookRoot: string, filter?: LedgerEntryFilter): LedgerQueryResult {
  const entries: LedgerEntry[] = []
  const files: string[] = []
  const missing: string[] = []
  const failures: string[] = []
  let firstFailure: string | undefined
  for (const category of LEDGER_NAMES) {
    const source = paths.Ledger(category)
    const result = read(bookRoot, source, 'Ledger file')
    if (!result.ok) {
      missing.push(source)
      continue
    }
    const parsed = parseEntries(result.text, category, source)
    if (!Array.isArray(parsed)) {
      const detail = `${source}:${parsed.line}:${parsed.reason}`
      failures.push(detail)
      firstFailure ??= source
      continue
    }
    files.push(source)
    entries.push(...parsed.map((entry) => ({
      Classification: entry.Classification,
      Name_2: entry.Name_2,
      Field: entry.Field,
      Text_2: entry.Text_2,
      SourceFile: entry.SourceFile,
      LineNumber: entry.LineNumber,
    })))
  }
  // Apply the world-happened boundary before current-state folding. Folding
  // first would let a future update hide an earlier state needed by a past
  // chapter (for example, chapter 50 planted then chapter 199 collected).
  const bounded = filter?.ChapterCap === undefined
    ? entries
    : entries.filter((entry) => {
      const chapter = entryChapterNo(entry)
      return chapter === null || chapter <= filter.ChapterCap!
    })
  const current = currentEntries(bounded, (entry) => `${entry.Classification}:${normalizeName(entry.Name_2)}`).filter((entry) => matches(entry, filter))
  if (failures.length > 0) {
    return { ok: false, kind: 'parse-error', reason: failures.join(';'), file: firstFailure, entries: current, files }
  }
  if (missing.length > 0) {
    return { ok: false, kind: 'missing', reason: `Ledger file is missing:${missing.join(',')}`, file: missing[0], entries: current, files }
  }
  return { ok: true, entries: current, files }
}

/**
 * Querybook memory,read onlyanddistinguishMissingwithParsing failed.
 * One thing per document (`book memory/<Item name>.md`, with class in frontmatter); empty category scaffolding is reserved.
 */
export function queryMemory(
  bookRoot: string,
  filter?: { readonly Class?: MemoryKind; readonly Name_2?: string; readonly Status?: string },
): MemoryQueryResult {
  const collected: MemoryEntry[] = []
  const files: string[] = []
  const missing: string[] = []
  const failures: string[] = []
  let firstFailure: string | undefined
  const dir = path.join(bookRoot, 'book memory')
  let names: string[] = []
  try {
    names = fs.readdirSync(dir).filter((n) => n.endsWith('.md') && n !== 'Index.md').sort()
  } catch (error) {
    const absent = (error as NodeJS.ErrnoException).code === 'ENOENT'
    return { ok: false, kind: absent ? 'missing' : 'parse-error', reason: absent ? 'The memory of this book does not exist' : `Failed to read the book memory directory:${error instanceof Error ? error.message : String(error)}`, file: 'book memory', entries: [], files: [] }
  }
  for (const name of names) {
    const source = paths.BookMemoryEntries(name.replace(/\.md$/, ''))
    let text: string
    try {
      text = fs.readFileSync(path.join(bookRoot, source), 'utf-8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') missing.push(source)
      else {
        failures.push(`${source}:Failed to read book memory file--${error instanceof Error ? error.message : String(error)}`)
        firstFailure ??= source
      }
      continue
    }
    const parsedDoc = parseDocument(text)
    if (!parsedDoc.ok) {
      failures.push(`${source}:Memory parsing of this book failed--${parsedDoc.detail}`)
      firstFailure ??= source
      continue
    }
    const doc = parsedDoc.data
    const shape = currentBookMemoryDocument(doc.fields)
    if (!shape.ok) {
      failures.push(`${source}:${shape.reason}`)
      firstFailure ??= source
      continue
    }
    const fields: Record<string, string> = {}
    for (const [k, v] of Object.entries(doc.fields)) {
      if (typeof v === 'string') fields[k] = v
    }
    files.push(source)
    collected.push({
      Class: shape.memoryKind,
      Name_2: typeof doc.fields['Name_2'] === 'string' ? doc.fields['Name_2'] : name.replace(/\.md$/, ''),
      Field: fields,
      Text_2: doc.body,
      SourceFile: source,
      LineNumber: 0,
    })
  }
  const current = currentEntries(collected, (entry) => `${entry.Class}:${normalizeName(entry.Name_2)}`)
    .filter((entry) => memoryMatches(entry, filter))
  if (failures.length > 0) {
    return { ok: false, kind: 'parse-error', reason: failures.join(';'), file: firstFailure, entries: current, files }
  }
  if (missing.length > 0) {
    return { ok: false, kind: 'missing', reason: `The memory file of this book is missing:${missing.join(',')}`, file: missing[0], entries: current, files }
  }
  if (files.length === 0) {
    return { ok: false, kind: 'missing', reason: 'The memory of this book does not exist', entries: current, files }
  }
  return { ok: true, entries: current, files }
}

interface PlanParse {
  readonly items: readonly ReconciliationItem[]
  readonly Uncategorized: readonly ReconciliationItem[]
}

function parsePlanItems(text: string, source: string): PlanParse {
  const items: ReconciliationItem[] = []
  const Uncategorized: ReconciliationItem[] = []
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  let section = ''
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!.trim()
    const heading = /^##\s+(.+?)\s*$/.exec(line)
    if (heading !== null) {
      section = heading[1]!.trim()
      continue
    }
    if (!PLAN_SECTIONS.includes(section)) continue
    const bullet = /^[-*]\s+(.+?)\s*$/.exec(line)
    const named = /^(?:Name|event)[::]\s*(.+?)\s*$/.exec(line)
    const value = bullet?.[1] ?? named?.[1]
    if (value === undefined) continue
    const clean = value
      .replace(/^event[::]\s*/, '')
      .replace(/\s*[[((].*?[〕))]\s*$/, '')
      .trim()
    // Blank lines and placeholders reserved by the writer do not count as content.,No need to report
    if (clean === '' || clean === '[leave blank]' || GENERIC_PLAN_HEADINGS.has(clean)) continue
    const item: ReconciliationItem = { Name_2: clean, Source_2: `${source}#${index + 1}`, PlanningSection: section }
    if (PLAN_NOTE_RE.test(clean)) Uncategorized.push(item)
    else items.push(item)
  }
  return { items, Uncategorized }
}

/**
 * scan `outline/Volume planning/volumeNN`.
 * `requirePlan` forwhole bookReconciliationsendCurrent collection(MustYesplanning timeline);OtherwiseJust planningDirectory,supplySinglevolumeKeep everything in mind.
 */
function listVolumeNumbers(bookRoot: string, requirePlan: boolean): number[] {
  const base = path.join(bookRoot, 'outline', 'Volume planning')
  let ents: fs.Dirent[]
  try {
    ents = fs.readdirSync(base, { withFileTypes: true })
  } catch {
    return []
  }
  const volumes = new Set<number>()
  for (const ent of ents) {
    if (!ent.isDirectory() || !ent.name.startsWith('Volume')) continue
    const digits = ent.name.slice(1)
    if (!/^\d+$/.test(digits)) continue
    const volume = Number(digits)
    if (!Number.isInteger(volume) || volume <= 0) continue
    if (requirePlan && !fs.existsSync(path.join(base, ent.name, 'planning timeline.md'))) continue
    volumes.add(volume)
  }
  return [...volumes].sort((a, b) => a - b)
}

function listPlannedVolumes(bookRoot: string): number[] {
  return listVolumeNumbers(bookRoot, true)
}

function listVolumeDirs(bookRoot: string): number[] {
  return listVolumeNumbers(bookRoot, false)
}

function parseDraftVolume(value: string | undefined): number | undefined {
  if (value === undefined || value === '') return undefined
  const marker = 'Finalize/volume'
  const start = value.indexOf(marker)
  if (start < 0) return undefined
  const rest = value.slice(start + marker.length)
  const slash = rest.indexOf('/')
  if (slash <= 0) return undefined
  const digits = rest.slice(0, slash)
  if (!/^\d+$/.test(digits)) return undefined
  const volume = Number(digits)
  return Number.isInteger(volume) && volume > 0 ? volume : undefined
}

function attributeFactVolume(entry: LedgerEntry, volumeDirs: readonly number[]): number | undefined {
  const attributed = parseDraftVolume(entry.Field['ActualLandingPoint']) ?? parseDraftVolume(entry.Field['Source_2'])
  if (attributed !== undefined) return attributed
  if (volumeDirs.length === 1) return volumeDirs[0]!
  return undefined
}

function isUnattributedFact(entry: LedgerEntry, planned: readonly number[], volumeDirs: readonly number[]): boolean {
  const volume = attributeFactVolume(entry, volumeDirs)
  return volume === undefined || !planned.includes(volume)
}

function asFact(entry: LedgerEntry): ReconciliationItem {
  return {
    Name_2: entry.Name_2,
    Source_2: `${entry.SourceFile}#${entry.LineNumber}`,
    Status: entry.Field['Status'],
  }
}

/** Chapter number analysis(Chapter plan form,Task21 B1):Arabic numerals or English numerals(one to ninety-nine),Illegal return null. */
function chapterNoOf(text: string): number | null {
  if (/^\d{1,4}$/.test(text)) return Number(text)
  const chars = [...text]
  if (chars.length === 0 || chars.length > 3) return null
  const values = chars.map((c) => CN_NUMERAL[c])
  if (values.some((v) => v === undefined)) return null
  if (chars.length === 1) return values[0]!
  if (chars.length === 2) {
    if (chars[0] === 'Ten') return 10 + values[1]!
    if (chars[1] === 'Ten') return values[0]! * 10
    return null
  }
  if (chars[1] === 'Ten') return values[0]! * 10 + values[2]!
  return null
}

function timelineEntries(ledger: LedgerQueryResult): readonly LedgerEntry[] {
  return ledger.entries.filter((entry) => entry.Classification === 'Timeline')
}

function englishToNumber(text: string): number | undefined {
  return CN_NUMERAL[text]
}

type DueInterval =
  | { readonly kind: 'chapter'; readonly from: number; readonly to: number }
  | { readonly kind: 'volume'; readonly from: number }

function parseDueInterval(raw: string): DueInterval | null {
  const text = raw.trim()
  if (text.startsWith('No.') && text.endsWith('Chapter')) {
    const inner = text.slice(3, -'Chapter'.length).trim()
    // The upper bound of a single chapter interval is equal to the lower bound
    if (/^\d+$/.test(inner)) return { kind: 'chapter', from: Number(inner), to: Number(inner) }
    for (const sep of ['-', '—', '~'] as const) {
      const index = inner.indexOf(sep)
      if (index <= 0) continue
      const left = inner.slice(0, index).trim()
      const right = inner.slice(index + sep.length).trim()
      if (/^\d+$/.test(left) && /^\d+$/.test(right)) {
        return { kind: 'chapter', from: Number(left), to: Number(right) }
      }
    }
  }
  if (text.startsWith('No.') && text.endsWith('Volume')) {
    const inner = text.slice(3, -'Volume'.length).trim()
    if (/^\d+$/.test(inner)) return { kind: 'volume', from: Number(inner) }
    const from = englishToNumber(inner)
    if (from !== undefined) return { kind: 'volume', from }
  }
  if (text.startsWith('Volume')) {
    const inner = text.slice(1)
    if (/^\d+$/.test(inner)) return { kind: 'volume', from: Number(inner) }
    const from = englishToNumber(inner)
    if (from !== undefined) return { kind: 'volume', from }
  }
  return null
}

function isDueAt(parsed: DueInterval, key: { readonly Volume: number; readonly Chapter: number }): boolean {
  return parsed.kind === 'chapter' ? key.Chapter >= parsed.from : key.Volume >= parsed.from
}

/**
 * SuperoutonboundaryofAmplitude.
 *
 * Chapter numbers are consecutive throughout the book(Format specification §2.2),The chapter level range can be directly compared with the current chapter number;
 * volumelevel interval onlyStatementfrompoint,Noonboundary,Not considered overdue.
 */
function overdueBy(parsed: DueInterval, key: { readonly Volume: number; readonly Chapter: number }): number | null {
  if (parsed.kind !== 'chapter') return null
  return key.Chapter > parsed.to ? key.Chapter - parsed.to : null
}

function dueItem(entry: LedgerEntry, status: string, overdue: number | null): DueLedgerItem {
  return {
    Name_2: entry.Name_2,
    Status: status,
    ExpectedRedemptionRange: entry.Field['ExpectedRedemptionRange'] ?? '',
    PlanSource: entry.Field['PlanSource'] ?? '',
    SourceFile: entry.SourceFile,
    LineNumber: entry.LineNumber,
    Overdue_2: overdue !== null,
    ...(overdue === null ? {} : { ExceedRange: overdue }),
  }
}

/**
 * Query the buried items that have expired in the current chapter/clues shown,Intervals that cannot be parsed are listed separately,NoproducewriteOperation.
 *
 * Exceeding the upper bound is still considered expiration(until received/abandoned),But at the same time mark `Overdue` with `exceed range`--
 * "JustArriveNo. 8 Chapter"and「AlreadybyNo. 40 ChapterNot yetreceive"YesAuthorYescompletelyNoSameofurgentdegree.`Overdue` Yes `Expiration` ofsonset.
 */
export function queryDueLedger(bookRoot: string, key: { readonly Volume: number; readonly Chapter: number }): DueLedgerResult {
  const ledger = queryLedger(bookRoot, { Classification: 'Clues', ChapterCap: key.Chapter })
  const Expiration: DueLedgerItem[] = []
  const Overdue_2: DueLedgerItem[] = []
  const UnknownInterval: DueLedgerItem[] = []
  for (const entry of ledger.entries) {
    const status = entry.Field['Status']
    if (status === undefined || !(ACTIVE_CLUE_STATES as readonly string[]).includes(status)) continue
    const parsed = parseDueInterval(entry.Field['ExpectedRedemptionRange'] ?? '')
    if (parsed === null) {
      UnknownInterval.push(dueItem(entry, status, null))
      continue
    }
    if (!isDueAt(parsed, key)) continue
    const item = dueItem(entry, status, overdueBy(parsed, key))
    Expiration.push(item)
    if (item.Overdue_2) Overdue_2.push(item)
  }
  if (!ledger.ok) {
    return { ok: false, kind: ledger.kind, reason: ledger.reason, file: ledger.file, Expiration, Overdue_2, UnknownInterval }
  }
  return { ok: true, Expiration, Overdue_2, UnknownInterval }
}

/** Reconciliationplanning timelinewithYesBelongBenvolumeofFinalizefactual timeline,NoproducewriteOperation. */
export function reconcileLedger(bookRoot: string, volume: number, suppliedLedger?: LedgerQueryResult): LedgerReconciliationResult {
  const planPath = paths.PlanningTimeline(volume)
  const planText = read(bookRoot, planPath, 'PlanningTimeline')
  if (!planText.ok) return planText
  const plan = parsePlanItems(planText.text, planPath)

  const actual = suppliedLedger === undefined ? queryLedger(bookRoot, { Classification: 'Timeline' }) : suppliedLedger
  if (!actual.ok) return actual
  const volumeDirs = listVolumeDirs(bookRoot)
  const factPairs: { readonly item: ReconciliationItem; readonly ChapterNumber: number | null }[] = timelineEntries(actual)
    .filter((entry) => attributeFactVolume(entry, volumeDirs) === volume)
    .map((entry) => ({ item: asFact(entry), ChapterNumber: entryChapterNo(entry) }))
  const facts: ReconciliationItem[] = factPairs.map((p) => p.item)
  const plannedByName = new Map(plan.items.map((item) => [normalizeName(item.Name_2), item]))
  const factByName = new Map(facts.map((item) => [normalizeName(item.Name_2), item]))
  const matched: ReconciliationItem[] = []
  const plannedOnly: ReconciliationItem[] = []
  const actualOnly: ReconciliationItem[] = []
  const ChapterLevelToBeVerified: ChapterLevelPendingItem[] = []
  const SuspectedSpaceOccupancyAwaitsVerification: ReconciliationItem[] = []
  for (const item of plan.items) {
    if (factByName.has(normalizeName(item.Name_2))) { matched.push(item); continue }
    // Chapter level form plan item(Task21, B1):Correlate the facts in the same chapter according to the chapter number in the book for verification,The plan has not been fulfilled;
    // The recording of any event in the same chapter does not mean the content is fulfilled,Different chapter numbers are not related.
    const m = /^No\.\s*([0-9]{1,4}|[One, two, three, four, five, six, seven, eight, ninety taels]{1,3})\s*Chapter/.exec(item.Name_2)
    const ChapterNumber = m === null ? null : chapterNoOf(m[1]!)
    if (ChapterNumber !== null) {
      ChapterLevelToBeVerified.push({ PlanItem: item, ChapterNumber, ChapterFacts: factPairs.filter((p) => p.ChapterNumber === ChapterNumber).map((p) => p.item) })
      continue
    }
    plannedOnly.push(item)
  }
  for (const item of facts) {
    if (!plannedByName.has(normalizeName(item.Name_2))) actualOnly.push(item)
  }
  return {
    ok: true,
    report: {
      Volume: volume,
      Plan_2: plan.items,
      Facts: facts,
      Matched: matched,
      ThePlanDidNotMaterialize: plannedOnly,
      TheFactIsNotPlanned: actualOnly,
      UncategorizedScheduleLine: plan.Uncategorized,
      ChapterLevelToBeVerified,
      SuspectedSpaceOccupancyAwaitsVerification,
      Status: plannedOnly.length > 0 || actualOnly.length > 0 ? 'There is a deviation' : ChapterLevelToBeVerified.length > 0 || SuspectedSpaceOccupancyAwaitsVerification.length > 0 ? 'ToBeVerified' : 'No deviation',
    },
  }
}

/** Reconciliationwhole bookVolumesplanwithYesBelongfacts,NoproducewriteOperation. */
export function reconcileBookLedger(bookRoot: string): BookLedgerReconciliationResult {
  const ledger = queryLedger(bookRoot)
  const volumes = listPlannedVolumes(bookRoot)
  const volumeDirs = listVolumeDirs(bookRoot)
  const reports: LedgerReconciliation[] = []
  for (const volume of volumes) {
    const result = reconcileLedger(bookRoot, volume, ledger)
    if (!result.ok) return result
    reports.push(result.report)
  }
  if (!ledger.ok) return { ok: false, kind: ledger.kind, reason: ledger.reason, file: ledger.file }
  const unattributed = timelineEntries(ledger)
    .filter((entry) => isUnattributedFact(entry, volumes, volumeDirs))
    .map(asFact)
  const drifted = reports.some((report) => report.Status === 'There is a deviation') || unattributed.length > 0
  const pendingAny = reports.some((report) => report.Status === 'ToBeVerified')
  return {
    ok: true,
    report: {
      Volumes_2: reports,
      UnattributedFact: unattributed,
      Status: drifted ? 'There is a deviation' : pendingAny ? 'ToBeVerified' : 'No deviation',
    },
  }
}


export interface ThreadSnapshotItem {
  readonly name: string
  readonly kind: string
  readonly status: string
  readonly chapter: number | null
  readonly embeddingPoint: string
  readonly expectedRedemptionRange?: string
}

export interface ThreadLedgerSnapshot {
  readonly ok: boolean
  readonly reason?: string
  readonly files: readonly string[]
  readonly open: readonly ThreadSnapshotItem[]
  readonly closed: readonly ThreadSnapshotItem[]
  readonly abandoned: readonly ThreadSnapshotItem[]
}

const OPEN_THREAD_STATUSES = new Set(['In progress', 'Buried', 'Shown'])
const CLOSED_THREAD_STATUSES = new Set(['Cashed', 'Received'])
const ABANDONED_THREAD_STATUSES = new Set(['ended', 'Abandoned', 'abandoned'])

const THREAD_KINDS = new Set<string>(LEDGER_KINDS as readonly string[])

function compactItem(entry: LedgerEntry): ThreadSnapshotItem {
  return {
    name: entry.Name_2,
    kind: entry.Classification,
    status: entry.Field['Status'] ?? '',
    chapter: entryChapterNo(entry),
    embeddingPoint: String(entry.Field['EmbeddingPoint'] ?? (entry.Text_2 ?? '').split('\n')[0] ?? '').trim().slice(0, 160),
    expectedRedemptionRange: entry.Field['ExpectedRedemptionRange'],
  }
}

export function threadLedgerSnapshot(
  bookRoot: string,
  filter?: { readonly ChapterCap?: number },
): ThreadLedgerSnapshot {
  const res = queryLedger(bookRoot, filter?.ChapterCap === undefined ? undefined : { ChapterCap: filter.ChapterCap })
  const threadEntries = res.entries.filter((e) => THREAD_KINDS.has(e.Classification))
  const items = threadEntries.map(compactItem)
  const open = items.filter((i) => OPEN_THREAD_STATUSES.has(i.status))
  // closed/abandoned are compact: drop the expected redemption range to save tokens
  const closed = items
    .filter((i) => CLOSED_THREAD_STATUSES.has(i.status))
    .map(({ expectedRedemptionRange: _ignored, ...rest }) => rest)
  const abandoned = items
    .filter((i) => ABANDONED_THREAD_STATUSES.has(i.status))
    .map(({ expectedRedemptionRange: _ignored, ...rest }) => rest)
  return {
    ok: res.ok,
    reason: res.ok ? undefined : res.reason,
    files: res.files,
    open,
    closed,
    abandoned,
  }
}
