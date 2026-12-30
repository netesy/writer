import * as fs from 'node:fs'
import * as path from 'node:path'
import type { ChapterKey } from '../derive/scan'
import type { FileOp } from '../repo/atomic'
import { parseDocument, serializeDocument } from '../repo/frontmatter'
import { applyVersionFields, bumpVersion, extractVersionFields, initialVersion } from '../provenance'
import { assertSegment, LEDGER_KINDS, MEMORY_KINDS, paths } from '../repo/paths'
import { bookMemoryOps, type BookMemoryInput } from '../memory/book'
import { memoryTextHash, normalizeMemoryText, readMemoryText } from '../memory/write'
import { MACHINE_SCHEMA_VERSION, parseMachineJson } from '../repo/schema'
import { leadingFields, FIELD_RE, type LeadingField } from '../ledger/clue'
import { canonicalFieldName, LEDGER_FIELD_LABELS, TIMELINE_FIELD_LABELS } from '../repo/field-labels'
import { CLUE_FIELDS, CLUE_STATES, LEDGER_FIELD_KEYS, LEDGER_STATES, type LedgerField } from '../repo/ledger-field-contract'
import { DOCUMENT_FIELDS, isDocumentFieldValue, TIMELINE_FIELD_KEYS } from '../repo/document-fields'
import { parseLedgerHistory } from '../ledger'

export const ledgerKinds = LEDGER_KINDS
export const memoryKinds = MEMORY_KINDS
type LedgerKind = (typeof ledgerKinds)[number]
type MemoryKind = (typeof memoryKinds)[number]

export interface SettlementApproval {
  readonly Chapter_2: ChapterKey
  readonly Approve: boolean
  readonly RecordOfDecision: string
}

export interface SettlementPlan {
  readonly ok: true
  readonly ops: readonly FileOp[]
  readonly ThereAreCandidates: boolean
}

export type SettlementPlanResult = SettlementPlan | { readonly ok: false; readonly reason: string }

interface Section {
  readonly title: string
  readonly body: string
}

export interface LedgerSection extends Section {
  readonly kind: LedgerKind
}

export interface MemorySection extends Section {
  readonly kind: MemoryKind
}

const candidateFiles = {
  facts: 'change of facts.md',
  timeline: 'Timeline changes.md',
  ledger: 'Ledger changes.md',
  memory: 'Book layer memory candidate.md',
} as const

const placeholderText = new Set([
  '(no change of facts)',
  '(No timeline changes)',
  '(No changes to the ledger)',
  '(no memory candidate)',
])

const normal = (text: string): string => text.replace(/\r\n/g, '\n').replace(/\n+$/, '')

function readOptional(packageAbs: string, file: string): string {
  try {
    return fs.readFileSync(path.join(packageAbs, file), 'utf-8')
  } catch {
    return ''
  }
}

/**
 * candidateYesNoNo content.
 *
 * Only file-level headers(`# Ledger changes`)There is no content with the placeholder text;Classification/Entry title(`##` / `###`)
 * is a structure that the author has already written down,Even if there is no text, it must be analyzed fail-closed--
 * Be silentemptyWillletAuthortoforprecipitationhas occurred.Report an errortextcasebringArriveClassification/entry,convenientatuseUniversalToolsreadOriginal textConfirm.
 */
function bodyIsEmpty(text: string): boolean {
  return normal(text).split('\n').every((line) => {
    const t = line.trim()
    if (t === '' || placeholderText.has(t)) return true
    return /^#(?!#)/.test(t)
  })
}

/**
 * candidateparseError.textcaseFormatfixed to「Section nameNo. N OK:question;legal value:...;Correction method:...",
 * letcallSquareoncecanPositioningandchangeYes;Toolslayerpress「No. N OK:"returnfor parse-error.
 */
export class SettlementParseError extends Error {
  constructor(
    readonly section: string,
    readonly line: number | null,
    problem: string,
    fix: string,
    legal?: readonly string[],
  ) {
    const where = line === null ? section : `${section}No. ${line} OK`
    const legalText = legal !== undefined && legal.length > 0 ? `;Legal value:${legal.join(',')}` : ''
    super(`${where}:${problem}${legalText};Correction method:${fix}`)
    this.name = 'SettlementParseError'
  }
}

/** parseoutofentryincandidate articleBeninTitleLine number(Noenterentryobject,avoid impactserializationwithcompare). */
const sectionLine = new WeakMap<object, number>()

function parseFail(section: string, line: number | null, problem: string, fix: string, legal?: readonly string[]): never {
  throw new SettlementParseError(section, line, problem, fix, legal)
}

function assertNoPreamble(lines: readonly string[], label: string): void {
  const firstSection = lines.findIndex((line) => /^##\s+/.test(line.trim()))
  const end = firstSection < 0 ? lines.length : firstSection
  for (let index = 0; index < end; index++) {
    const line = (lines[index] ?? '').trim()
    if (line !== '' && !line.startsWith('#')) {
      parseFail(label, index + 1, `There is uncategorized text "${line.slice(0, 20)}", do not guess the classification`, 'Move this line to a `## ` Classificationdown;wholesegmentNochangetimeDelete placeholder text,Only stayTitleOK')
    }
  }
}

export function parseLedgerSections(text: string): LedgerSection[] {
  const lines = normal(text).split('\n')
  const sections: LedgerSection[] = []
  let kind: LedgerKind | null = null
  let title: string | null = null
  let body: string[] = []
  let itemLine = 0

  const flush = (): void => {
    if (kind !== null && title !== null) {
      const value = body.join('\n').trim()
      if (value === '') parseFail('LedgerChanges', itemLine, `Entry "${kind}/${title}"The text is empty`, 'Write a status line and a sentence or two description under the entry; delete the entire entry if there are no changes.')
      { const section = { kind, title, body: value }; sectionLine.set(section, itemLine); sections.push(section) }
    }
    body = []
  }

  assertNoPreamble(lines, 'LedgerChanges')
  for (const [index, line] of lines.entries()) {
    const lineNo = index + 1
    const category = line.match(/^##\s+(.+?)\s*$/)?.[1]?.trim()
    const item = line.match(/^###\s+(.+?)\s*$/)?.[1]?.trim()
    if (category !== undefined) {
      flush()
      if (!(ledgerKinds as readonly string[]).includes(category)) {
        parseFail('LedgerChanges', lineNo, `Category unknown "${category}"`, 'Put this line `## ` afterofClassificationchangeintolegal valueofone,oneOKonlywriteone', ledgerKinds)
      }
      kind = category as LedgerKind
      title = null
      continue
    }
    if (item !== undefined) {
      flush()
      if (kind === null) parseFail('LedgerChanges', lineNo, `Entry "${item}"Missing classification`, 'Add a line before it `## <Classification>`', ledgerKinds)
      title = item
      itemLine = lineNo
      continue
    }
    if (title !== null) body.push(line)
    else if (line.trim() !== '' && !line.trim().startsWith('#')) {
      parseFail('LedgerChanges', lineNo, 'There is uncategorized text and no classification is guessed.', 'Move this line to a `### entry` down;wholesegmentNochangetimeDelete placeholder text')
    }
  }
  flush()
  return sections
}

export function parseMemorySections(text: string): MemorySection[] {
  const lines = normal(text).split('\n')
  const sections: MemorySection[] = []
  let kind: MemoryKind | null = null
  let title: string | null = null
  let body: string[] = []
  let itemLine = 0

  const flush = (): void => {
    if (kind !== null && title !== null) {
      const value = body.join('\n').trim()
      if (value === '') parseFail('Book layer memory candidate', itemLine, `Entry "${kind}/${title}"The text is empty`, 'Write status, description and text under the entry; delete the entire entry if there are no candidates')
      { const section = { kind, title, body: value }; sectionLine.set(section, itemLine); sections.push(section) }
    }
    body = []
  }

  assertNoPreamble(lines, 'Book layer memory candidate')
  for (const [index, line] of lines.entries()) {
    const lineNo = index + 1
    const category = line.match(/^##\s+(.+?)\s*$/)?.[1]?.trim()
    const item = line.match(/^###\s+(.+?)\s*$/)?.[1]?.trim()
    if (category !== undefined) {
      flush()
      if (!(memoryKinds as readonly string[]).includes(category)) {
        parseFail('Book layer memory candidate', lineNo, `Category unknown "${category}"`, 'Put this line `## ` afterofClassificationchangeintolegal valueofone,oneOKonlywriteone', memoryKinds)
      }
      kind = category as MemoryKind
      title = null
      continue
    }
    if (item !== undefined) {
      flush()
      if (kind === null) parseFail('Book layer memory candidate', lineNo, `Entry "${item}"Missing classification`, 'Add a line before it `## <Classification>`', memoryKinds)
      title = item
      itemLine = lineNo
      continue
    }
    if (title !== null) body.push(line)
    else if (line.trim() !== '' && !line.trim().startsWith('#')) {
      parseFail('Book layer memory candidate', lineNo, 'There is uncategorized text and no classification is guessed.', 'Move this line to a `### entry` down;wholesegmentNocandidatetimeDelete placeholder text')
    }
  }
  flush()
  return sections
}

export function parseTimelineSections(text: string): Section[] {
  const lines = normal(text).split('\n')
  const sections: Section[] = []
  let title: string | null = null
  let body: string[] = []
  let itemLine = 0

  const flush = (): void => {
    if (title !== null) {
      const value = body.join('\n').trim()
      if (value === '') parseFail('TimelineChanges', itemLine, `Event "${title}"The text is empty`, 'intheeventdownwrite「- event:<a word>"and「- time point:<time point>"')
      const lead = leadingFields(value.split('\n'), TIMELINE_FIELD_KEYS)
      for (const field of TIMELINE_FIELD_KEYS) {
        if (lead.filter(item => item.field === field).length > 1) parseFail('TimelineChanges', itemLine, `Event "${title}"of${field}Repeat`, `onlyReserveoneOK「- ${field}:...",Description textwriteinFieldOKofafter`)
      }
      if (!isDocumentFieldValue(DOCUMENT_FIELDS.timelineEvent, leadingValue(lead, DOCUMENT_FIELDS.timelineEvent.name))) {
        if (!lead.some(item => item.field === 'Event') && extractField(value, 'Event') !== null) parseFail('TimelineChanges', itemLine, `Event "${title}" event field is not in the field row at the beginning of the event`, 'put「- event:<a word>"MoveArrivetime point,SourceWaitFieldOKnext to,writeinDescription textofbefore')
        parseFail('TimelineChanges', itemLine, `Event "${title}"Missing event field`, 'intheeventdownaddoneOK「- event:<a word>"')
      }
      sections.push({ title, body: value })
    }
    body = []
  }

  assertNoPreamble(lines, 'TimelineChanges')
  for (const [index, line] of lines.entries()) {
    const lineNo = index + 1
    const item = line.match(/^##\s+(.+?)\s*$/)?.[1]?.trim()
    if (item !== undefined) {
      flush()
      title = item
      itemLine = lineNo
      continue
    }
    if (title !== null) body.push(line)
    else if (line.trim() !== '' && !line.trim().startsWith('#')) {
      parseFail('TimelineChanges', lineNo, 'There is uncategorized text and no classification is guessed.', 'Move this line to a `## <event name>` down;wholesegmentNochangetimeDelete placeholder text')
    }
  }
  flush()
  return sections
}

function append(existing: string, block: string): string {
  const base = normal(existing)
  return `${base === '' ? '' : `${base}\n\n`}${block.trim()}\n`
}

/** A change of facts:`## <world book module>` / `### <Item name>` / Text(Format specification §3.4 whereabouts). */
export interface FactSection {
  readonly module: string
  readonly title: string
  readonly body: string
}

/** Parse fact change segment(§3.4):module/entry/Text,prechecksumprecipitationsharesameparse. */
export function parseFactSections(text: string): FactSection[] {
  const lines = normal(text).split('\n')
  const sections: FactSection[] = []
  let module: string | null = null
  let title: string | null = null
  let body: string[] = []
  let itemLine = 0

  const flush = (): void => {
    if (module !== null && title !== null) {
      const value = body.join('\n').trim()
      if (value === '') parseFail('ChangeOfFacts', itemLine, `Entry "${module}/${title}"The text is empty`, 'Under this entry, write a paragraph that becomes a fact in this chapter; if not, delete the entire entry.')
      sections.push({ module, title, body: value })
    }
    body = []
  }

  assertNoPreamble(lines, 'ChangeOfFacts')
  for (const [index, line] of lines.entries()) {
    const lineNo = index + 1
    const category = line.match(/^##\s+(.+?)\s*$/)?.[1]?.trim()
    const item = line.match(/^###\s+(.+?)\s*$/)?.[1]?.trim()
    if (category !== undefined) {
      flush()
      if (category === '' || category.includes('/') || category.includes('\\')) {
        parseFail('ChangeOfFacts', lineNo, `The module name is illegal"${category}"`, '`## ` afteronlywriteoneWorld book module name,Does not contain / or \\,fromsendsendTipswordgivenofmoduleChecklistSelect')
      }
      module = category
      title = null
      continue
    }
    if (item !== undefined) {
      flush()
      if (module === null) parseFail('ChangeOfFacts', lineNo, `Entry "${item}"Missing module`, 'Add a line before it `## <World book module name>`')
      title = item
      itemLine = lineNo
      continue
    }
    if (title !== null) body.push(line)
    else if (line.trim() !== '' && !line.trim().startsWith('#')) {
      parseFail('ChangeOfFacts', lineNo, 'There is uncategorized text and no classification is guessed.', 'Move this line to a `### entry` down;wholesegmentNochangetimeDelete placeholder text')
    }
  }
  flush()
  return sections
}

/**
 * world book facts sink(design §3.4):Create new or append at the end,Only increase but not change.
 * The module directory does not exist i.e. fail-closed,No guessing module;The reason why the whole package is not included in the file planSettlement of try/catch Hold in your pocket.
 */
function factOps(bookRoot: string, sections: readonly FactSection[], chapter: ChapterKey, mode: SettlementMode): readonly FileOp[] {
  const ops: FileOp[] = []
  const chapterLabel = `No.${String(chapter.Chapter).padStart(4, '0')}Chapter`
  const source = paths.FinalChapter(chapter.Volume, chapter.Chapter, chapter.ChapterName)
  for (const section of sections) {
    assertSegment(section.module, 'World book module name')
    assertSegment(section.title, 'World book entry name')
    const moduleDir = path.join(bookRoot, 'world book', section.module)
    if (!fs.existsSync(moduleDir) || !fs.statSync(moduleDir).isDirectory()) {
      throw new Error(`World Book Module "${section.module}"Doesn't exist, don't guess the module."`)
    }
    const rel = `world book/${section.module}/${section.title}.md`
    const existing = readExisting(bookRoot, rel)
    if (existing === null) {
      if (mode === 'Correction') throw new Error(`The World Book correction target entry does not exist:${rel}`)
      ops.push({
        relPath: rel,
        content: serializeDocument(
          {
            Name_2: section.title,
            Type: section.module,
            Nature: 'Facts',
            Status: 'Already a fact',
            Source_2: source,
            Version: 1,
          },
          section.body,
          ['Name_2', 'Type', 'Nature', 'Status', 'Source_2', 'Version'],
        ),
      })
      continue
    }
    const doc = parseDocument(existing)
    if (!doc.ok) throw new Error(`World Book entry parsing failed:${rel}——${doc.detail}`)
    const parent = extractVersionFields(doc.data.fields).Version
    const generator = mode === 'Correction' ? 'CompensationForEatingBooks' : 'Facts settled'
    // A correction replaces the whole body with facts, including an originally planned head.
    // Keep that ownership durable across later appends, also for the evidenced old correction marker.
    const correctedFact = mode === 'Correction' || doc.data.fields['GenerateModule'] === 'CompensationForEatingBooks'
    const fields = applyVersionFields(
      { ...doc.data.fields, ...(correctedFact ? { Nature: 'Facts' } : {}) },
      parent === null ? initialVersion(generator) : bumpVersion(parent, generator),
    )
    const appended = `${doc.data.body.replace(/\n+$/, '')}

### facts@${chapterLabel}
Source:${source}\n${section.body}\n`
    ops.push({ relPath: rel, content: serializeDocument(fields, mode === 'Correction' ? section.body : appended) })
  }
  return ops
}

/**
 * Replace the entire existing `## <Item name>` segment(Eat books for correction).
 *
 * Failure if the entry is not found:Correction only fixes existing entries,New entrygoNormal finalizationprecipitation.
 * Silent append will result in double entries with the same name,Determining the current state depends on merging,WaitatputErrorleave toreadside.
 */
function replaceEntry(existing: string, title: string, block: string, label: string): string {
  // Match the reader's top-level sections, retaining byte offsets so unrelated
  // history, whitespace and line endings remain exactly as the author left them.
  const sections: Array<{ title: string; start: number; end: number }> = []
  let offset = 0
  for (const line of existing.split(/(?<=\n)/)) {
    const heading = /^##\s+(.+?)\s*$/.exec(line.trim())
    if (heading) {
      if (sections.length) sections[sections.length - 1]!.end = offset
      sections.push({ title: heading[1]!.trim(), start: offset, end: existing.length })
    }
    offset += line.length
  }
  let target: (typeof sections)[number] | undefined
  for (const section of sections) {
    const metadata = existing.slice(section.start, section.end).split(/^\s*###\s+Text\s*$/m)[0]!
    const names = [...metadata.matchAll(/^\s*(?:[-*]\s*)?Name[::]\s*(.*?)\s*$/gm)].map(match => match[1]!.trim())
    if (section.title === title || names.includes(title)) {
      if (names.length > 1 || (names.length === 1 && names[0] !== section.title)) {
        throw new Error(`${label}Ambiguity between name and title: target "${title}"`)
      }
      if (section.title === title) target = section
    }
  }
  if (target === undefined) throw new Error(`${label}Correction target entry does not exist:${title}`)
  const replacementName = extractField(block.split(/^\s*###\s+Text\s*$/m)[0]!, 'Name_2')
  if (replacementName !== null && replacementName !== title) throw new Error(`${label}Ambiguity between name and title: candidate "${replacementName}", target "${title}"`)
  const newline = existing.includes('\r\n') ? '\r\n' : '\n'
  const replacement = block.trim().replace(/\r?\n/g, newline) + newline + newline
  return existing.slice(0, target.start) + replacement + existing.slice(target.end)
}

/** Ledger entry field level verification(prechecksum ledgerBlock share;The exact words you would say when filing an error). */
export function checkLedgerSectionFields(section: LedgerSection): void {
  const at = sectionLine.get(section) ?? null
  const name = `Entry "${section.kind}/${section.title}"`
  const lead = ledgerLead(section)
  for (const field of LEDGER_FIELD_KEYS) {
    if (lead.filter(item => item.field === field).length > 1) parseFail('LedgerChanges', at, `${name}${field}Duplicate fields; ${field}Repeat`, `onlyReserveoneOK「- ${field}:...",Description textwriteinFieldOKofafter`)
  }
  const candidateName = leadingValue(lead, 'Name_2')
  if (candidateName !== null && candidateName !== section.title) {
    parseFail('LedgerChanges', at, `${name}Ambiguity between name and title: name "${candidateName}", title "${section.title}"`, `Delete the "name" line or change it to "${section.title}"`)
  }
  const status = leadingValue(lead, 'Status')
  const allowed: readonly string[] = section.kind === 'Clues' ? CLUE_STATES : LEDGER_STATES
  if (status === null && !lead.some(item => item.field === 'Status') && extractField(section.body, 'Status') !== null) parseFail('LedgerChanges', at, `${name}Status Not here, must be at the Beginning of the entry`, 'put「- Status:<legal value>"MoveArrivePlan sourceWaitFieldOKnext to,writeinDescription textofbefore', allowed)
  if (status === null) parseFail('LedgerChanges', at, `${name}Missing status field`, 'inentrydownaddoneOK「- Status:<legal value>"', allowed)
  const plannedFrom = leadingValue(lead, 'PlanSource')
  if (plannedFrom === null && !lead.some(item => item.field === 'PlanSource') && extractField(section.body, 'PlanSource') !== null) parseFail('LedgerChanges', at, `${name}PlanSource Not here, must be at the Beginning of the entry`, 'put「- Plan source:<skeleton/References to syllabus entries>"MoveArriveStatusWaitFieldOKnext to,writeinDescription textofbefore')
  if (plannedFrom === null) parseFail('LedgerChanges', at, `${name}Planning source field missing`, 'addoneOK「- Plan source:<skeleton/References to syllabus entries>";New to this chapterofwrite「New to this chapter"')
  const candidateType = leadingValue(lead, 'Type')
  if (candidateType !== null && candidateType !== section.kind) {
    parseFail('LedgerChanges', at, `${name}Type "${candidateType}"Inconsistent with classification`, `Delete the "type" line, or change it to "${section.kind}"`)
  }
  if (!allowed.includes(status)) parseFail('LedgerChanges', at, `${name}Status is illegal"${status}"`, 'Change "status" to one of the legal values', allowed)
  if (section.kind === 'Clues') {
    const clue = lead.filter(item => (CLUE_FIELDS as readonly string[]).includes(item.field))
    for (const field of CLUE_FIELDS) {
      if (clue.filter(item => item.field === field).length > 1) parseFail('LedgerChanges', at, `clue "${section.title}"of${field}Repeat`, `onlyReserveoneOK「- ${field}:…"`)
    }
    for (const field of status === 'abandoned' ? CLUE_FIELDS : CLUE_FIELDS.filter(name => name !== 'ReasonForGivingUp')) {
      if (!clue.some(item => item.field === field) && extractField(section.body, field) !== null) {
        parseFail('LedgerChanges', at, `clue "${section.title}"of${field}Not in the field row at the beginning of the entry`, `put「- ${field}:..."MoveArriveStatus,Plan sourceWaitFieldOKnext to,writeinDescription textofbefore`)
      }
    }
    const leading = (field: string): boolean => clue.some(item => item.field === field && item.value !== '')
    if (!leading('EmbeddingPoint')) parseFail('LedgerChanges', at, `clue "${section.title}"Lack of embedding points`, 'addoneOK「- embedding point:No.NNNNChapter"')
    if (!leading('ExpectedRedemptionRange')) parseFail('LedgerChanges', at, `clue "${section.title}"Lack of expected redemption range`, 'addoneOK「- Expected redemption range:No.N-MChapter"')
    if (status === 'abandoned' && !leading('ReasonForGivingUp')) parseFail('LedgerChanges', at, `clue "${section.title}"Abandoned but lacks reason for abandonment`, 'addoneOK「- Reason for giving up:<a word>"')
  }
}

/** Memory entry field level validation(Pre-verification and precipitated writing are shared). */
function memoryDescription(body: string): { Description?: string; body: string; fields: Record<string, string> } {
  let metadata = true
  const fields: Record<string, string> = {}
  const lines: string[] = []
  for (const line of body.split('\n')) {
    const match = /^\s*(?:[-*]\s*)?(class|Status|Source|record of decision|Description|Operation)[::]\s*(.*)$/.exec(line)
    if (metadata && match) {
      const key = match[1]!, value = match[2]!.trim()
      if (Object.hasOwn(fields, key) || !value) parseFail('Book layer memory candidate', null, `Memory${key}Must be a non-empty single line`, `Write only one line for each entry "${key}:<content>",Don'tstayempty`)
      fields[key] = value
      continue
    }
    if (line.trim()) metadata = false
    lines.push(line)
  }
  return { ...(fields['Description'] === undefined ? {} : { Description: fields['Description'] }), fields, body: lines.join('\n').trim() }
}

export function checkMemorySectionFields(section: MemorySection): void {
  memoryOperation(section)
  const candidateKind = memoryDescription(section.body).fields['Class'] ?? null
  if (candidateKind !== null && candidateKind !== section.kind) {
    parseFail('Book layer memory candidate', sectionLine.get(section) ?? null, `Entry "${section.kind}/${section.title}"Category"${candidateKind}"Inconsistent with classification`, `Delete the "Class" line or change it to "${section.kind}"`, memoryKinds)
  }
  const candidateStatus = memoryDescription(section.body).fields['Status'] ?? null
  if (candidateStatus !== null && candidateStatus !== 'Candidate') {
    parseFail('Book layer memory candidate', sectionLine.get(section) ?? null, `Entry "${section.kind}/${section.title}"Candidate status is illegal"${candidateStatus}"`, 'Change "Status" to "Candidate"', ['Candidate'])
  }
  const content = memoryDescription(section.body).body
  if (content === '') parseFail('Book layer memory candidate', sectionLine.get(section) ?? null, `Entry "${section.kind}/${section.title}"The text is empty`, 'Write reusable judgments after field lines')
}

export function memoryOperation(section: MemorySection): 'New' | 'update' {
  const operation = memoryDescription(section.body).fields['Operation'] ?? 'New'
  if (operation !== 'New' && operation !== 'update') parseFail('Book layer memory candidate', sectionLine.get(section) ?? null, 'Memory operation is illegal', 'The operation only fills in Add or Update', ['New', 'update'])
  return operation as 'New' | 'update'
}

/** Prepare-only proof of the exact original read for each deliberate update. */
export function memoryUpdateBaselines(bookRoot: string, candidate: string | undefined, originals: Readonly<Record<string, string>> = {}): Record<string, string> {
  const sections = candidate?.trim() ? parseMemorySections(candidate) : []
  const updates = sections.filter(section => memoryOperation(section) === 'update')
  const names = new Set(updates.map(section => section.title))
  if (Object.keys(originals).some(name => !names.has(name))) throw new Error('The original text of the memory contains items that have not been updated. Please check the candidates.')
  const baselines = new Map<string, string>()
  for (const section of updates) {
    assertSegment(section.title, 'memory name')
    const original = Object.hasOwn(originals, section.title) ? originals[section.title] : undefined
    if (typeof original !== 'string') throw new Error(`Update memory "${section.title}"The complete original text that has been read must be provided`)
    const current = readMemoryText(bookRoot, paths.BookMemoryEntries(section.title))
    if (current === undefined || normalizeMemoryText(current) !== normalizeMemoryText(original)) throw new Error(`The original memory text has changed:${section.title};Please prepare the final package after re-reading`)
    baselines.set(section.title, memoryTextHash(current))
  }
  return Object.fromEntries(baselines)
}

/** Verification and writing only recognize the first field area,TextSame nameOKNoginsengwithMeta information. */
function ledgerLead(section: LedgerSection): LeadingField[] {
  return leadingFields(section.body.split('\n'), [...LEDGER_FIELD_KEYS, ...(section.kind === 'Clues' ? CLUE_FIELDS : [])])
}

function leadingValue(lead: readonly LeadingField[], field: string): string | null {
  return lead.find(item => item.field === field)?.value || null
}

function ledgerBlock(section: LedgerSection, chapter: ChapterKey, source: string, decision: string): string {
  checkLedgerSectionFields(section)
  const lead = ledgerLead(section)
  const status = leadingValue(lead, 'Status')!
  const plannedFrom = leadingValue(lead, 'PlanSource')!
  const name = leadingValue(lead, 'Name_2') ?? section.title
  // The clue fields are moved from the beginning field area to the system area.;Only copy the written lines,The rest of the original text(Contains lines with the same name in the text)Reserve.
  const clue = lead.filter(item => (CLUE_FIELDS as readonly string[]).includes(item.field) && item.value !== '')
  const details = withoutLeadingFields(section.body, [...lead.filter(item => (LEDGER_FIELD_KEYS as readonly string[]).includes(item.field)), ...clue])
  const fields: Record<LedgerField, string> = {
    Name_2: name,
    Type: section.kind,
    Status: status,
    PlanSource: plannedFrom,
    ActualLandingPoint: paths.FinalChapter(chapter.Volume, chapter.Chapter, chapter.ChapterName),
    Source_2: source,
    RecordOfDecision: decision,
  }
  const label = (field: string): string => LEDGER_FIELD_LABELS[field] ?? field
  const clueLines = CLUE_FIELDS.flatMap(field => clue.filter(item => item.field === field).map(item => `${label(field)}:${item.value}`))
  return [
    `## ${section.title}`,
    ...LEDGER_FIELD_KEYS.flatMap(field => [`${label(field)}:${fields[field]}`, ...(field === 'PlanSource' ? clueLines : [])]),
    '### Text',
    details || '(no text)',
    '',
  ].filter((line) => line !== '').join('\n') + '\n'
}

function timelineBlock(section: Section, chapter: ChapterKey, source: string, decision: string, previousTime?: string): { content: string; time: string } {
  const lead = leadingFields(section.body.split('\n'), TIMELINE_FIELD_KEYS)
  const event = leadingValue(lead, DOCUMENT_FIELDS.timelineEvent.name)!
  const timeField = lead.find(item => item.field === DOCUMENT_FIELDS.storyTime.name)
  const time = timeField === undefined ? previousTime || DOCUMENT_FIELDS.storyTime.unknown : timeField.value || DOCUMENT_FIELDS.storyTime.unknown
  const content = withoutLeadingFields(section.body, lead)
  const label = (field: string): string => TIMELINE_FIELD_LABELS[field] ?? field
  const contentBlock = [
    `## ${section.title}`,
    `${label(DOCUMENT_FIELDS.timelineEvent.name)}: ${event}`,
    `${label(DOCUMENT_FIELDS.storyTime.name)}:${time}`,
    `${label(DOCUMENT_FIELDS.timelineChapter.name)}: No.${String(chapter.Chapter).padStart(4, '0')}Chapter`,
    `${label(DOCUMENT_FIELDS.timelineSource.name)}:${source}`,
    `${label(DOCUMENT_FIELDS.timelineDecision.name)}:${decision}`,
    '### Text',
    content,
    '',
  ].join('\n')
  return { content: contentBlock, time }
}

function extractField(body: string, field: string): string | null {
  const target = canonicalFieldName(field)
  for (const line of body.split('\n')) {
    const match = FIELD_RE.exec(line)
    const raw = match?.[1]?.trim()
    if (match === null || raw === undefined || canonicalFieldName(raw) !== target) continue
    const value = match[2]?.trim()
    return value ? value : null
  }
  return null
}

function withoutLeadingFields(body: string, fields: readonly LeadingField[]): string {
  const moved = new Set(fields.map(item => item.index))
  return body.split('\n').filter((_, index) => !moved.has(index)).join('\n').trim()
}

function candidateIsNonEmpty(packageAbs: string, name: string): boolean {
  const text = readOptional(packageAbs, name)
  return text !== '' && !bodyIsEmpty(text)
}

/** Precipitation writing method:Normal finalization and addition of new items;Compensation for eating booksCorrect the entire existing entry. */
export type SettlementMode = 'Append' | 'Correction'

/** Planning the ledger of the final package/memoryprecipitation,NoproducewriteOperation. */
export function planSettlement(
  bookRoot: string,
  packageAbs: string,
  approval: SettlementApproval | undefined,
  expectedChapter: ChapterKey | undefined,
  mode: SettlementMode = 'Append',
): SettlementPlanResult {
  try {
    return planSettlementUnsafe(bookRoot, packageAbs, approval, expectedChapter, mode)
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : String(err) }
  }
}

function planSettlementUnsafe(
  bookRoot: string,
  packageAbs: string,
  approval: SettlementApproval | undefined,
  expectedChapter: ChapterKey | undefined,
  mode: SettlementMode,
): SettlementPlanResult {
  const candidates = Object.values(candidateFiles).some((file) => candidateIsNonEmpty(packageAbs, file))
  if (!candidates) return { ok: true, ops: [], ThereAreCandidates: false }
  if (approval === undefined) return { ok: false, reason: 'Precipitation candidate exists but author approval is lacking' }
  if (!approval.Approve) return { ok: false, reason: 'The authors have not approved the precipitation candidate' }
  if (approval.RecordOfDecision.trim() === '') return { ok: false, reason: 'Precipitation approval lacks adjudication record' }
  if (expectedChapter !== undefined && (
    expectedChapter.Volume !== approval.Chapter_2.Volume
    || expectedChapter.Chapter !== approval.Chapter_2.Chapter
    || expectedChapter.ChapterName !== approval.Chapter_2.ChapterName
  )) {
    return { ok: false, reason: 'The precipitated and approved chapters are inconsistent with the finalization goals' }
  }
  const chapter = approval.Chapter_2
  const source = paths.FinalChapter(chapter.Volume, chapter.Chapter, chapter.ChapterName)
  const ops: FileOp[] = []
  const write = (existing: string, title: string, block: string, label: string): string =>
    mode === 'Append' ? append(existing, block) : replaceEntry(existing, title, block, label)

  if (candidateIsNonEmpty(packageAbs, candidateFiles.facts)) {
    const facts = parseFactSections(readOptional(packageAbs, candidateFiles.facts))
    if (facts.length > 0) ops.push(...factOps(bookRoot, facts, chapter, mode))
  }

  const timelineText = readOptional(packageAbs, candidateFiles.timeline)
  const timeline = candidateIsNonEmpty(packageAbs, candidateFiles.timeline) ? parseTimelineSections(timelineText) : []
  if (timeline.length > 0) {
    const target = paths.Ledger('Timeline')
    const existing = readExisting(bookRoot, target)
    if (existing === null) return { ok: false, reason: `The true source does not exist:${target}` }
    const previousTimes = new Map<string, string | undefined>()
    if (mode === 'Correction') {
      const history = parseLedgerHistory(existing, 'Timeline', target)
      if (!history.ok) return { ok: false, reason: history.reason }
      for (const entry of history.entries) previousTimes.set(entry.Name_2, entry.Field[DOCUMENT_FIELDS.storyTime.name])
    }
    ops.push({
      relPath: target,
      content: timeline.reduce((text, item) => {
        const block = timelineBlock(item, chapter, source, approval.RecordOfDecision, previousTimes.get(item.title))
        if (mode === 'Correction') previousTimes.set(item.title, block.time)
        return write(text, item.title, block.content, 'Timeline')
      }, existing),
    })
  }

  const ledgerText = readOptional(packageAbs, candidateFiles.ledger)
  const ledger = candidateIsNonEmpty(packageAbs, candidateFiles.ledger) ? parseLedgerSections(ledgerText) : []
  for (const kind of ledgerKinds) {
    const entries = ledger.filter((item) => item.kind === kind)
    if (entries.length === 0) continue
    if (mode === 'Correction') {
      for (const entry of entries) {
        const names = ledgerLead(entry).filter(item => item.field === 'Name_2').map(item => item.value)
        if (names.length > 1 || (names.length === 1 && names[0] !== '' && names[0] !== entry.title)) {
          return { ok: false, reason: `Ledger "${kind}"Ambiguity between name and title: candidate "${entry.title}"` }
        }
      }
    }
    const target = paths.Ledger(kind)
    const existing = readExisting(bookRoot, target)
    if (existing === null) return { ok: false, reason: `The true source does not exist:${target}` }
    ops.push({
      relPath: target,
      content: entries.reduce(
        (text, item) => write(text, item.title, ledgerBlock(item, chapter, source, approval.RecordOfDecision), `Ledger "${kind}"`),
        existing,
      ),
    })
  }

  const memoryText = readOptional(packageAbs, candidateFiles.memory)
  const memory = candidateIsNonEmpty(packageAbs, candidateFiles.memory) ? parseMemorySections(memoryText) : []
  let memoryBaselines: Record<string, unknown> = {}
  if (mode === 'Append' && memory.some(section => memoryOperation(section) === 'update')) {
    const manifest = parseMachineJson(fs.readFileSync(path.join(packageAbs, 'Checklist.json'), 'utf8'), MACHINE_SCHEMA_VERSION)
    if (!manifest.ok) return { ok: false, reason: 'The memory update list is invalid, please prepare the final package again.' }
    const baselines = manifest.data['MemoryUpdateBaseline']
    if (!baselines || typeof baselines !== 'object' || Array.isArray(baselines)) return { ok: false, reason: 'The memory update lacks the original baseline, please prepare the final package again.' }
    memoryBaselines = baselines as Record<string, unknown>
  }
  const memoryInputs: BookMemoryInput[] = []
  for (const section of memory) {
    checkMemorySectionFields(section)
    const content = memoryDescription(section.body)
    const operation = mode === 'Correction' ? 'update' : memoryOperation(section)
    const baseline = memoryBaselines[section.title]
    if (mode === 'Append' && operation === 'update' && (typeof baseline !== 'string' || !/^[a-f0-9]{64}$/.test(baseline))) {
      return { ok: false, reason: `memory "${section.title}"Lack of valid updated original text baseline` }
    }
    memoryInputs.push({
      Class: section.kind,
      Name_2: section.title,
      Operation: operation,
      ...(mode === 'Correction' ? { OriginalText: readMemoryText(bookRoot, paths.BookMemoryEntries(section.title)) }
        : operation === 'update' ? { BaselineHash: baseline as string } : {}),
      ...(content.Description === undefined ? {} : { Description: content.Description }),
      Text_2: content.body,
      Source_2: source,
      RecordOfDecision: approval.RecordOfDecision,
    })
  }
  if (memoryInputs.length > 0) {
    // One thing, one document(Format specification §6):Entry files are created on demand by Precipitation,No more requests class file Preexist
    ops.push(...bookMemoryOps(bookRoot, memoryInputs))
  }

  return { ok: true, ops, ThereAreCandidates: true }
}

function readExisting(root: string, relPath: string): string | null {
  try {
    return fs.readFileSync(path.join(root, relPath), 'utf-8')
  } catch {
    return null
  }
}
export { writeSettlementDecision } from './decision'
