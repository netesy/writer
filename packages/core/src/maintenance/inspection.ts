import { parseMemoryIndexLinks } from '../repo/memory-index-links'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { parseDocument, type Frontmatter } from '../repo/frontmatter'
import { parseBookFormatVersion, type BookFormatVersionResult } from '../repo/book-format'
import { DOCUMENT_CONTRACTS, classifyDocumentPath, type DocumentUnitId } from '../repo/document-types'
import { LEDGER_NAMES, paths, validateSegment, type LedgerName } from '../repo/paths'
import { classifyBookMemoryDocument } from '../repo/book-memory-contract'
import { parseMachineJson, MACHINE_SCHEMA_VERSION } from '../repo/schema'
import { relPathProblem } from '../repo/rel-path'
import { parseSourceRef } from '../repo/sourceRef'
import { CLUE_FIELDS, CLUE_STATES, LEDGER_FIELD_KEYS, LEDGER_STATES } from '../repo/ledger-field-contract'
import { TIMELINE_FIELD_KEYS, WORLDBOOK_NATURES, WORLDBOOK_STATES } from '../repo/document-fields'
import { FIELD_RE } from '../ledger/clue'
import { parseWorldbookHistory } from '../design/worldbook-history'
import { parseChapterLength } from '../design/chapter-length'
import { parseLabeledStates, volumeAllocationConflict } from '../derive/design'
import { ARTIFACT_STATES, WINDOW_ENTRY_STATES } from '../derive/states'
import { parseWindow } from '../derive/scan'
import { checkConceptCompleteness } from '../inspire/concept'
import { extractSourceRefLines, parseOutline } from '../outline/parse'
import { LocateSectionSection, UnitField } from '../outline/template'
import { parseMaterialManifest } from '../assembly/read'
import { TenSectionsOfMaterialPackage, sectionFileName } from '../assembly/sections'
import { PackageOfSevenPiecesToBeFinalized } from '../prepare/pack'
import { readArchiveReceipt, receiptRelative, type ArchiveReceipt } from '../commit/receipt'
import { assertDraftRetentionBinding, parseDraftRetention, verifyDraftRetention } from '../repo/draft-retention'
import { checkCommitPath } from '../commit/paths'
import { readIndexState } from '../retrieval/state'
import { readSceneRecords } from '../retrieval/scenes'
import { createReadonlyBookSnapshot, type ReadonlyBookSnapshot } from './snapshot'
import { OpeningCommitProof, readOpeningGitState, type OpeningGitState } from './opening-git'
import type { BookInspection, DocumentInspection, DocumentTypeCoverage, MaintenanceIssue, UncheckedDocument } from './types'
import { uniqueMaintenanceIssues } from './types'
import { missingRetentionNotices, readArchiveReceiptsSnapshot, trustedDraftRetention, verifyRetentionOrigin, retentionReceiptAbsentNotice, retentionReceiptAbsent } from './retention-history'

export const BOOK_INSPECTION_RULE_VERSION = 1
const HASH = /^[a-f0-9]{64}$/
const ROOTS = ['work contract', 'Conception', 'outline', 'world book', 'ledger', 'book memory', 'Finalize', 'Draft area'] as const
const COMMON = ['UTF-8withYAML', 'Existing version and source field types']
const checks: Readonly<Record<DocumentUnitId, readonly string[]>> = {
  I01: [...COMMON, 'bookidand formatting marks', 'Branch status and space configuration'], I02: [...COMMON, 'Required elements of a confirmed idea'],
  I03: [...COMMON, 'Already in planning status'], I04: [...COMMON, 'Volume allocation status conflict'],
  I05: [...COMMON, 'Already in planning status'], I06: [...COMMON, 'Already in planning status'], I07: [...COMMON, 'Window entry status'],
  I08: [...COMMON, 'Candidate status and existing source syntax'], I09: [...COMMON, 'Confirm the identity and structure of the details'], I10: [...COMMON, 'Module names and duplicate declarations'],
  I11: [...COMMON, 'World Book Fields and Facts Segmentation'], I12: [...COMMON, 'World Book public fields, no relational semantics are inferred'],
  I13: [...COMMON, 'Ledger field area, identity and status'], I14: [...COMMON, 'Clue field area and old prefix'], I15: [...COMMON, 'Event time structure area and old prefix'],
  I16: [...COMMON, 'Finalized identity, status and text'], I17: [...COMMON, 'Chapter abstracts are read without judging semantic adequacy.'], I18: [...COMMON, 'Volume summary reading, no judgment of semantic adequacy'],
  I19: [...COMMON, 'Memory categories, existing identities and texts'], I20: [...COMMON, 'Index links and file coverage'],
  I21: [...COMMON, 'Existing manuscript roles and identities'], I22: [...COMMON, 'Basic material file readability'], I23: ['Bill of Materials Agreement, Section and Attachment Hash'],
  I24: ['reviewJSONagreementwithrecordField,Norebuildreviewapprove'], I25: ['Prepare packageJSONagreement,pathandFileHash'], I26: ['Unimplemented batch protocol'],
  I27: [...COMMON, 'Proposal number, domain, type and status'], I28: [...COMMON, 'Compensation sources and impact paths'],
  I29: ['Archive Receipt Protocol, Checksum, and Target Structure', 'The history is submitted in the same batch, and the current shared output is not required to be equal to the old value.'], I30: ['Public grammar, no independent proof of domain validity'],
  I31: ['Do not openSQLite,cachecontentNot checked'], I32: ['Scene caching protocol, segment boundaries and existing rule identification'], I33: ['index control status protocol'],
  I34: ['Edit receipt structure without validating current session authorization'],
}
const partialUnits = new Set<DocumentUnitId>(['I12', 'I32', 'I34'])
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)
const positive = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0
const nonnegative = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const text = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''
const textArray = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === 'string')
const sha = (value: string): string => createHash('sha256').update(value).digest('hex')

interface Section { readonly title: string; readonly line: number; readonly lines: readonly string[] }

const LEDGER_FILE_NAMES: Readonly<Record<string, LedgerName>> = {
  'story line': 'StoryLine',
  'character arc': 'CharacterArc',
  commitment: 'Commitment',
  clues: 'Clues',
  timeline: 'Timeline',
}

function ledgerNameFromPath(relative: string): LedgerName | null {
  return LEDGER_FILE_NAMES[path.posix.basename(relative, '.md')] ?? null
}

function ledgerSections(body: string): Section[] {
  const sections: { title: string; line: number; lines: string[] }[] = []
  let fence: { mark: string; length: number } | undefined
  for (const [index, line] of body.split('\n').entries()) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
    if (fence) {
      if (marker && marker[1]![0] === fence.mark && marker[1]!.length >= fence.length && !marker[2]!.trim()) fence = undefined
    } else if (marker) fence = { mark: marker[1]![0]!, length: marker[1]!.length }
    else {
      const heading = /^##\s+(.+?)\s*$/.exec(line)
      if (heading) { sections.push({ title: heading[1]!, line: index + 1, lines: [] }); continue }
    }
    sections.at(-1)?.lines.push(line)
  }
  return sections
}

class Inspector {
  readonly reader: ReadonlyBookSnapshot
  readonly files = new Map<string, string>()
  readonly reports: DocumentInspection[] = []
  readonly unchecked: UncheckedDocument[] = []
  readonly issues: MaintenanceIssue[]
  readonly notices: MaintenanceIssue[] = []
  private readonly checkedPaths = new Set<string>()
  private readonly receiptPaths = new Set<string>()
  private gitRead = false
  private gitBefore: OpeningGitState | undefined
  private commitProof: OpeningCommitProof | undefined
  private historyUnknown = false
  private archiveSet?: readonly ArchiveReceipt[]
  constructor(root: string, reader?: ReadonlyBookSnapshot) { this.reader = reader ?? createReadonlyBookSnapshot(root); this.issues = this.reader.issues }

  issue(relative: string, message: string, code = 'DOCUMENT_INVALID', extra: Partial<Pick<MaintenanceIssue, 'Field' | 'OK' | 'SourceForm'>> = {}): void {
    this.issues.push({ Code: code, Path: relative, Description_2: message, ...extra })
  }

  required(relative: string): void {
    const content = this.reader.readFile(relative)
    if (content === undefined) {
      if (!this.issues.some(issue => issue.Path === relative)) this.issue(relative, 'Required document does not exist; check does not create file', 'REQUIRED_MISSING')
    } else this.files.set(relative, content)
  }

  walk(relative: string): void {
    for (const entry of this.reader.listDirectory(relative) ?? []) {
      const file = `${relative}/${entry.name}`
      if (entry.name === '.gitkeep') continue
      if (entry.kind === 'directory') this.walk(file)
      else if (entry.kind === 'other') { this.reader.readFile(file) }
      else if (entry.name.endsWith('.md') || entry.name.endsWith('.json') || entry.name.endsWith('.Under drafting.txt')) {
        const content = this.reader.readFile(file)
        if (content !== undefined) this.files.set(file, content)
      } else this.unknown(file, [], 'This file is outside the scope of the implemented documentation check')
    }
  }

  unknown(relative: string, units: readonly DocumentUnitId[], reason: string): void {
    this.unchecked.push({ Path: relative, DocumentType: units, Reason: reason })
  }

  receiptHistory(relative: string): OpeningCommitProof | undefined {
    this.receiptPaths.add(relative)
    if (!this.gitRead) {
      this.gitRead = true
      try {
        this.gitBefore = readOpeningGitState(this.reader)
        if (this.gitBefore?.head) this.commitProof = new OpeningCommitProof(this.reader.root, this.gitBefore.head)
        if (this.gitBefore?.pending) this.issue('.git', this.gitBefore.pending, 'RECEIPT_GIT_PENDING')
      } catch (error) {
        this.issue('.git', error instanceof Error ? error.message : String(error), 'RECEIPT_HISTORY_UNKNOWN')
      }
    }
    if (!this.commitProof) {
      this.historyUnknown = true
      this.unknown(relative, ['I29'], 'Unable to read trusted version library history, archived same batch submissions not verified')
    }
    return this.commitProof
  }

  receipts(): readonly ArchiveReceipt[] {
    this.archiveSet ??= readArchiveReceiptsSnapshot(this.reader)
    return this.archiveSet
  }

  retentionChecks(): void {
    const receipts = this.receipts()
    const candidates = receipts.filter(receipt => receipt.schema === 3)
    const targets = new Set(candidates.flatMap(receipt => receipt.outputs.filter(output => output.relPath.startsWith('Finalize/')).map(output => output.relPath)))
    for (const [relative, content] of this.files) {
      if (!relative.startsWith('Finalize/')) continue
      const parsed = parseDocument(content)
      if (parsed.ok && Object.hasOwn(parsed.data.fields, 'DraftSummary')) targets.add(relative)
    }
    const contractText = this.files.get(paths.Contract())
    const contract = contractText === undefined ? undefined : parseDocument(contractText)
    const bookId = contract?.ok && typeof contract.data.fields['Bookid'] === 'string' ? contract.data.fields['Bookid'] : ''
    for (const relative of targets) {
      try {
        const named = /^Finalize\/volume(\d+)\/(\d{4,})-(.+)\.md$/.exec(relative)
        const text = this.reader.readFile(relative)
        if (!named || text === undefined) throw new Error('The final identity or original text corresponding to the archived evidence cannot be read.')
        const relevant = candidates.find(receipt => receipt.outputs.some(output => output.relPath === relative))
        // Receipts are local; a clone or cleaned draft area keeps only the committed digest (opening uses pre-retention rules).
        if (!relevant) {
          const final = parseDocument(text)
          if (final.ok && retentionReceiptAbsent(relative, final.data.fields, receipts)) { this.notices.push(retentionReceiptAbsentNotice(relative)); continue }
          throw new Error('The final draft lacks a valid draft retention summary, and the old retention judgment cannot be rolled back.')
        }
        const proof = this.receiptHistory(receiptRelative(relevant.scope))
        if (!proof) continue
        const retained = trustedDraftRetention(proof, { Volume: Number(named[1]), Chapter: Number(named[2]), ChapterName: named[3]! }, text, bookId, receipts)
        if (retained === undefined) throw new Error('The archive summary is missing and the old archive judgment cannot be rolled back.')
        const verified = verifyDraftRetention(this.reader.root, retained.manifest, { allowMissingRetained: true, reader: this.reader })
        this.issues.push(...verified.issues)
        this.notices.push(...missingRetentionNotices(verified.missingRetained, retained.manifest.sourceDraft))
      } catch (error) { this.issue(relative, error instanceof Error ? error.message : String(error), 'DRAFT_RETENTION_UNPROVEN') }
    }
  }

  fields(relative: string, doc: Frontmatter): void {
    const fields = doc.fields
    if (Object.hasOwn(fields, 'Version') && !positive(fields['Version'])) this.issue(relative, 'Existing content version must be a positive safe integer', 'DOCUMENT_INVALID', { Field: 'Version' })
    if (Object.hasOwn(fields, 'ParentVersion') && fields['ParentVersion'] !== null && !positive(fields['ParentVersion'])) this.issue(relative, 'The parent version must be empty or a positive safe integer', 'DOCUMENT_INVALID', { Field: 'ParentVersion' })
    if (Object.hasOwn(fields, 'SourceCited')) {
      const raw = fields['SourceCited']
      if (raw !== null && typeof raw !== 'string' && !textArray(raw)) this.issue(relative, 'Source reference must be text or text array', 'DOCUMENT_INVALID', { Field: 'SourceCited' })
      else for (const line of extractSourceRefLines(fields)) {
        if (parseSourceRef(/^(?:Source|Source_2)[:：]/.test(line) ? line : `Source:${line}`) === null) this.issue(relative, 'Invalid source citation syntax', 'DOCUMENT_INVALID', { Field: 'SourceCited' })
      }
    }
  }

  identity(relative: string, fields: Readonly<Record<string, unknown>>, required = false, unnumbered = false): void {
    const identity = fields['Identity']
    if (identity === undefined && !required) return
    if (!record(identity) || !positive(identity['Volume']) || !(unnumbered ? nonnegative(identity['Chapter']) : positive(identity['Chapter'])) || !text(identity['ChapterName'])) {
      this.issue(relative, 'Chapter ID must contain valid volume, chapter and chapter name', 'DOCUMENT_INVALID', { Field: 'Identity' }); return
    }
    const exact = /(?:^|\/)volume(\d+)\/(?:Chapter details\/|Chapter summary\/)?(\d{4,})-(.+)\.md$/.exec(relative)
    const draft = /(?:^|\/)volume(\d+)-([^/]+)(?:\/|\.md$)/.exec(relative)
    if ((exact && (identity['Volume'] !== Number(exact[1]) || identity['Chapter'] !== Number(exact[2]) || identity['ChapterName'] !== exact[3]))
      || (draft && (identity['Volume'] !== Number(draft[1]) || identity['ChapterName'] !== draft[2]))) this.issue(relative, 'Chapter identity is inconsistent with file location', 'DOCUMENT_INVALID', { Field: 'Identity' })
  }

  planning(relative: string, doc: Frontmatter): void {
    if (doc.fields['Status'] !== undefined && !['Confirmed', 'Tentative', 'LeaveBlank'].includes(String(doc.fields['Status']))) this.issue(relative, 'Planning status is not in the current vocabulary', 'DOCUMENT_INVALID', { Field: 'Status' })
    for (const row of parseLabeledStates(doc.body)) {
      if (!['Confirmed', 'Tentative', 'LeaveBlank', 'Leave blank', 'Consumed', 'Expired', 'Waiting for final design'].includes(row.state)) this.issue(relative, `Planning annotation status is invalid:${row.name}`, 'DOCUMENT_INVALID', { Field: 'Status' })
    }
  }

  ledger(relative: string, doc: Frontmatter, kind: LedgerName): void {
    const sections = ledgerSections(doc.body)
    if (!sections.length && doc.body.trim() !== `# ${kind}`) this.unknown(relative, kind === 'Timeline' ? ['I15'] : kind === 'Clues' ? ['I14'] : ['I13'], 'Entry boundary not recognized for non-empty ledger')
    for (const section of sections) {
      const cut = section.lines.findIndex(line => /^###\s+Text\s*$/.test(line))
      if (cut < 0) { this.issue(relative, 'The ledger entries lack clear text boundaries and fields cannot be guessed based on the text.', 'UNSUPPORTED_SHAPE', { OK: section.line }); continue }
      const allowed = kind === 'Timeline' ? [...TIMELINE_FIELD_KEYS] : [...LEDGER_FIELD_KEYS, ...(kind === 'Clues' ? CLUE_FIELDS : [])]
      const values: Record<string, string> = {}
      for (const [index, line] of section.lines.slice(0, cut).entries()) {
        const match = FIELD_RE.exec(line)
        const key = match?.[1]?.trim()
        if (!key || !(allowed as readonly string[]).includes(key)) continue
        if (Object.hasOwn(values, key)) this.issue(relative, `Duplicate fields:${key}`, 'DOCUMENT_INVALID', { Field: key, OK: section.line + index + 1 })
        else values[key] = match![2]!.trim()
      }
      if (kind === 'Timeline') {
        for (const field of TIMELINE_FIELD_KEYS) {
          if (!values[field]) this.issue(relative, `Timeline structure fields are missing or empty:${field}`, 'DOCUMENT_INVALID', { Field: field, OK: section.line })
        }
      } else {
        for (const field of LEDGER_FIELD_KEYS) if (!values[field]) this.issue(relative, `Ledger structure fields are missing or empty:${field}`, 'DOCUMENT_INVALID', { Field: field, OK: section.line })
        if (values['Name_2'] && values['Name_2'] !== section.title) this.issue(relative, 'Ledger name conflicts with entry title', 'DOCUMENT_INVALID', { Field: 'Name_2', OK: section.line })
        if (values['Type'] && values['Type'] !== kind) this.issue(relative, 'Ledger type conflicts with file classification', 'DOCUMENT_INVALID', { Field: 'Type', OK: section.line })
        if (!((kind === 'Clues' ? CLUE_STATES : LEDGER_STATES) as readonly string[]).includes(values['Status'] ?? '')) this.issue(relative, 'The ledger status is not in the vocabulary list', 'DOCUMENT_INVALID', { Field: 'Status', OK: section.line })
        if (kind === 'Clues') {
          const needed = ['EmbeddingPoint', 'ExpectedRedemptionRange', ...(values['Status'] === 'abandoned' ? ['ReasonForGivingUp'] : [])]
          const missing = needed.filter(field => !values[field])
          for (const field of missing) this.issue(relative, `Lead structure fields are missing or empty:${field}`, 'DOCUMENT_INVALID', { Field: field, OK: section.line })
        }
      }
    }
  }

  markdown(relative: string, content: string, unit: DocumentUnitId): void {
    const parsed = parseDocument(content)
    if (!parsed.ok) { this.issue(relative, parsed.detail); return }
    const doc = parsed.data, fields = doc.fields
    this.fields(relative, doc)
    if (['I01', 'I03', 'I04', 'I05', 'I06'].includes(unit)) this.planning(relative, doc)
    switch (unit) {
      case 'I01': {
        if (!text(fields['Bookid']) || /[\r\n]/.test(String(fields['Bookid']))) this.issue(relative, 'bookidMissing or invalid', 'DOCUMENT_INVALID', { Field: 'Bookid' })
        const policy = parseChapterLength(content)
        if (policy.Status === 'Configuration error') this.issue(relative, policy.Reason, 'DOCUMENT_INVALID', { Field: 'ChapterLength' })
        break
      }
      case 'I02': {
        const result = checkConceptCompleteness(content)
        if (!result.ok) this.issue(relative, `Idea snapshot is incomplete:${result.gaps.join(',')}`)
        break
      }
      case 'I04': {
        const conflict = volumeAllocationConflict(doc.body)
        if (conflict) this.issue(relative, conflict, 'DOCUMENT_INVALID', { Field: 'Status' })
        break
      }
      case 'I07':
        for (const row of parseWindow(doc.body)) if (!(WINDOW_ENTRY_STATES as readonly string[]).includes(row.state)) this.issue(relative, `Window entry status is invalid:${row.name}`, 'DOCUMENT_INVALID', { Field: 'Status' })
        break
      case 'I08': case 'I09': {
        this.identity(relative, fields, false, unit === 'I08')
        const outline = parseOutline(content)
        if (outline.Status !== null && !(ARTIFACT_STATES as readonly string[]).includes(outline.Status)) this.issue(relative, 'Detail status is invalid', 'DOCUMENT_INVALID', { Field: 'Status' })
        if (unit === 'I09' && outline.Status === 'Confirmed') {
          if (LocateSectionSection.some(name => !outline.Positioning[name]) || !outline.units.length || outline.units.some(row => UnitField.some(name => !row.fields[name]))) this.issue(relative, 'Confirm that the outline is missing a positioning paragraph or narrative unit field')
        }
        break
      }
      case 'I10': {
        const names = new Set<string>()
        for (const line of doc.body.split('\n')) {
          const match = /^-\s+(.+?)(?:\s*[::]\s*.*)?$/.exec(line)
          if (!match) continue
          const name = match[1]!.trim()
          if (validateSegment(name).length || names.has(name)) this.issue(relative, 'Invalid or duplicate module name')
          names.add(name)
        }
        break
      }
      case 'I11': {
        const history = parseWorldbookHistory(content)
        if (!history.ok) { this.issue(relative, history.detail); break }
        if (history.data.UnclosedFence) this.issue(relative, 'The world book fence is not closed and cannot prove the factual border')
        for (const name of ['Type', 'Nature', 'Status', 'Source_2']) if (!text(fields[name]) || /[\r\n]/.test(String(fields[name]))) this.issue(relative, `World Book field is missing or invalid:${name}`, 'DOCUMENT_INVALID', { Field: name })
        if (!(WORLDBOOK_NATURES as readonly unknown[]).includes(fields['Nature']) || !(WORLDBOOK_STATES as readonly unknown[]).includes(fields['Status'])) this.issue(relative, 'The world book property or status is invalid')
        if (fields['Name_2'] !== undefined && fields['Name_2'] !== path.posix.basename(relative, '.md')) this.issue(relative, 'The world book name is inconsistent with the file name', 'DOCUMENT_INVALID', { Field: 'Name_2' })
        for (const append of history.data.Append) if (!positive(append.Chapter)) this.issue(relative, 'Adding chapter number to the fact is invalid', 'DOCUMENT_INVALID', { OK: append.LineNumber })
        break
      }
      case 'I13': case 'I14': case 'I15': {
        const ledgerName = ledgerNameFromPath(relative)
        if (ledgerName !== null) this.ledger(relative, doc, ledgerName)
        break
      }
      case 'I16':
        this.identity(relative, fields, true)
        if (fields['Status'] !== 'Finalized' || !doc.body.trim()) this.issue(relative, 'The final chapter status or text is invalid')
        break
      case 'I19': {
        const shape = classifyBookMemoryDocument(fields)
        if (!shape.ok) { this.issue(relative, shape.reason); break }
        if (fields['Name_2'] !== undefined && fields['Name_2'] !== path.posix.basename(relative, '.md')) this.issue(relative, 'The memory name is inconsistent with the file name', 'DOCUMENT_INVALID', { Field: 'Name_2' })
        for (const name of ['Name_2', 'Description', 'Source_2', 'Status']) if (fields[name] !== undefined && typeof fields[name] !== 'string') this.issue(relative, `Remember that existing fields are not text:${name}`, 'DOCUMENT_INVALID', { Field: name })
        if (!doc.body.trim()) this.issue(relative, 'Memory text is empty')
        break
      }
      case 'I20': this.memoryIndex(relative, content); break
      case 'I21':
        this.identity(relative, fields)
        if (fields['Role'] !== undefined && !['Draft', 'ManuscriptToBeReviewed'].includes(String(fields['Role']))) this.issue(relative, 'Invalid manuscript role', 'DOCUMENT_INVALID', { Field: 'Role' })
        if (fields['Selected'] !== undefined && typeof fields['Selected'] !== 'boolean') this.issue(relative, 'Manuscript selection flag must be a Boolean value', 'DOCUMENT_INVALID', { Field: 'Selected' })
        break
      case 'I27':
        if (!text(fields['No']) || !['Content revision', 'CompensationForEatingBooks'].includes(String(fields['Domain'])) || !['Supplementary design', 'Modify plan', 'fact correction', 'Eat books'].includes(String(fields['Type'])) || !['Pending decision', 'Passed', 'Dismissed'].includes(String(fields['Status'])) || !text(fields['Source_2'])) this.issue(relative, 'Invalid proposal number, domain, type, status, or source')
        break
      case 'I28':
        if (!text(fields['RelatedProposals']) || !text(fields['Date']) || !textArray(fields['AffectedArtifacts']) || (fields['AffectedArtifacts'] as string[]).some(value => relPathProblem(value, { strict: true }) !== null)) this.issue(relative, 'Compensating event source, date or impact path is invalid')
        break
    }
  }

  memoryIndex(relative: string, content: string): void {
    const links = parseMemoryIndexLinks(content)
    for (const problem of links.problems) this.issue(relative, problem, 'DOCUMENT_INVALID', { OK: Number(/No\.(\d+)/.exec(problem)?.[1]) || undefined })
    const unique = new Set(links.filenames)
    if (unique.size !== links.filenames.length) this.issue(relative, 'Memory index contains duplicate targets')
    for (const [index, line] of content.split('\n').entries()) {
      const names = parseMemoryIndexLinks(line).filenames
    }
    for (const filename of unique) if (this.reader.readFile(`book memory/${filename}`) === undefined) this.issue(relative, `Memory index target is unreadable:${filename}`)
    for (const [file, value] of this.files) {
      if (!/^book memory\/[^/]+\.md$/.test(file) || file === relative) continue
      const doc = parseDocument(value)
      if (doc.ok && Object.hasOwn(doc.data.fields, 'Class') && !unique.has(path.posix.basename(file))) this.issue(relative, `Memory index missing entry:${path.posix.basename(file)}`)
    }
  }

  machine(relative: string, content: string, unit: DocumentUnitId): void {
    if (unit === 'I29') {
      const receipt = readArchiveReceipt(this.reader.root, path.posix.basename(relative, '.json'))
      if (!receipt) { this.issue(relative, 'Archived receipts disappeared during reading'); return }
      const proof = this.receiptHistory(relative)
      if (!proof) return
      try {
        const commit = proof.receiptCommit(receipt)
        if (!commit) this.issue(relative, 'There are no verified submissions for the same batch of archived receipts. Please check the status of pending or interrupted submissions; there will be no resubmission this time.', 'RECEIPT_PENDING_COMMIT')
        else if (receipt.schema === 3 && !verifyRetentionOrigin(proof, receipt, this.receipts(), commit)) this.issue(relative, 'The relationship between the previous filing completion and source cannot be verified when old chapters are retained and confirmed.', 'DRAFT_RETENTION_ORIGIN')
      } catch (error) {
        this.historyUnknown = true
        this.issue(relative, error instanceof Error ? error.message : String(error), 'RECEIPT_HISTORY_UNKNOWN')
        this.unknown(relative, ['I29'], 'The archiving history cannot be verified, and it is not proven that the same batch of submissions has been completed.')
      }
      return
    }
    if (unit === 'I32') {
      readSceneRecords(this.reader.root)
      this.unknown(relative, ['I32'], 'The source and cache freshness of the current finalization have not been verified; historical records that have not yet been referenced are retained and will not be judged as damaged based on this.')
      return
    }
    if (unit === 'I33') { readIndexState(this.reader.root); return }
    if (unit === 'I34') {
      const receipt: unknown = JSON.parse(content)
      if (!record(receipt) || receipt['schema'] !== 1 || !HASH.test(String(receipt['inputHash'])) || !record(receipt['result']) || receipt['result']['operationId'] !== path.posix.basename(relative, '.json') || !HASH.test(String(receipt['result']['hash'])) || typeof receipt['result']['changed'] !== 'boolean') this.issue(relative, 'Author edit receipt field is invalid')
      return
    }
    const parsed = parseMachineJson(content, MACHINE_SCHEMA_VERSION)
    if (!parsed.ok) { this.issue(relative, parsed.detail, /unknown/.test(parsed.detail) ? 'UNSUPPORTED_SCHEMA' : 'DOCUMENT_INVALID'); return }
    const data = parsed.data
    if (unit === 'I24') {
      if (typeof data['Complete'] !== 'boolean' || !Array.isArray(data['Question']) || !data['Question'].every(record) || !record(data['Module']) || !Object.values(data['Module']).every(value => record(value) && typeof value['Complete'] === 'boolean')) this.issue(relative, 'The audit trail\'s completion mark, question, or module structure is invalid')
      for (const field of ['ReviewHash', 'ReadingFingerprints']) if (data[field] !== undefined && !HASH.test(String(data[field]))) this.issue(relative, 'Audit evidence hash is invalid', 'DOCUMENT_INVALID', { Field: field })
    } else if (unit === 'I23') this.materialManifest(relative, content)
    else if (unit === 'I25') {
      const finalText = this.reader.readFile(`${path.posix.dirname(relative)}/Text.md`)
      const final = finalText === undefined ? undefined : parseDocument(finalText)
      if (Object.hasOwn(data, 'SaveDraft') || (final?.ok && Object.hasOwn(final.data.fields, 'DraftSummary'))) {
        try {
          if (finalText === undefined) throw new Error('The document preparation package is missing the text')
          assertDraftRetentionBinding(finalText, parseDraftRetention(data['SaveDraft']))
        } catch (error) { this.issue(relative, error instanceof Error ? error.message : String(error), 'DRAFT_RETENTION_PACKAGE') }
      }
      const outputs = data['File'], artifacts = data['Artifact']
      if (!Array.isArray(outputs) || !outputs.length || !Array.isArray(artifacts)) { this.issue(relative, 'Prepare package is missing files or artifact list'); return }
      const names = new Set<string>()
      for (const item of artifacts) {
        if (!record(item) || !text(item['Name']) || names.has(item['Name']) || !(PackageOfSevenPiecesToBeFinalized as readonly string[]).includes(item['Name']) || !HASH.test(String(item['sha256']))) { this.issue(relative, 'Invalid prepare package artifact name or hash'); continue }
        names.add(item['Name'])
        const body = this.reader.readFile(`${path.posix.dirname(relative)}/${item['Name']}`)
        if (body === undefined || sha(body) !== item['sha256']) this.issue(relative, `Prepare package artifact is missing or hash is inconsistent:${item['Name']}`)
      }
      if (names.size !== PackageOfSevenPiecesToBeFinalized.length) this.issue(relative, 'The seven-piece list of preparation packages is incomplete.')
      const targets = new Set<string>()
      for (const item of outputs) {
        if (!record(item) || !text(item['Source_3']) || !names.has(item['Source_3']) || !text(item['Target']) || relPathProblem(item['Target'], { strict: true }) !== null || !checkCommitPath(this.reader.root, item['Target']).ok || !HASH.test(String(item['sha256']))) { this.issue(relative, 'Invalid prepare package output path or hash'); continue }
        const artifact = artifacts.find(row => record(row) && row['Name'] === item['Source_3']) as Record<string, unknown> | undefined
        if (artifact?.['sha256'] !== item['sha256'] || targets.has(item['Target'])) this.issue(relative, 'Prepare package output hash is inconsistent with artifact or target is duplicated')
        targets.add(item['Target'])
      }
    }
  }

  materialManifest(relative: string, content: string): void {
    const manifest = parseMaterialManifest(content)
    const rows = manifest.raw['Segment']
    if (!Array.isArray(rows) || !['Duan Qibei', 'Duan Youque'].includes(String(manifest.raw['Status'])) || !nonnegative(manifest.raw['TotalWordCount'])) { this.issue(relative, 'Invalid BOM status, word count, or paragraph list'); return }
    const base = new Set<string>()
    for (const row of rows) {
      if (!record(row) || !text(row['Segment']) || !textArray(row['Source_2']) || typeof row['Version'] !== 'string' || typeof row['ReasonForSelection'] !== 'string' || !['complete', 'incomplete', 'Empty'].includes(String(row['Integrity'])) || (row['WordCount'] !== undefined && !nonnegative(row['WordCount']))) { this.issue(relative, 'Material segment field is invalid'); continue }
      if (row['Type'] !== 'Supplement') {
        const index = (TenSectionsOfMaterialPackage as readonly string[]).indexOf(row['Segment'])
        if (index < 0 || base.has(row['Segment'])) { this.issue(relative, 'The base material segment is unknown or duplicated'); continue }
        base.add(row['Segment'])
        const file = `${path.posix.dirname(relative)}/${sectionFileName(index, TenSectionsOfMaterialPackage[index]!)}`
        if (this.reader.readFile(file) === undefined) this.issue(file, 'The base material section is missing or unreadable', 'REQUIRED_MISSING')
      }
    }
    if (base.size !== TenSectionsOfMaterialPackage.length) this.issue(relative, 'The ten-paragraph list of basic materials is incomplete')
    for (const supplement of manifest.sections.filter(row => 'Type' in row && row.Type === 'Supplement')) {
      if (!('ContentHash' in supplement)) continue
      const file = `${path.posix.dirname(relative)}/${supplement.File}`
      const value = this.reader.readFile(file)
      if (value === undefined || sha(value) !== supplement.ContentHash || Array.from(value).length !== supplement.WordCount) this.issue(file, 'Supplementary material attachment is missing or hash inconsistent')
      const source = supplement.SourceSnapshot
      if (source.Domain !== 'book') this.unknown(file, ['I23'], 'The source of the study is not within the reading range of this book warehouse, and its freshness has not been checked.')
      else {
        const raw = this.reader.readFile(source.Path)
        if (raw === undefined || sha(raw) !== source.ReadHash) this.issue(file, 'Supplementary material source has changed or is unreadable, keep old evidence', 'EVIDENCE_STALE')
      }
    }
    const registered = new Set(manifest.sections.flatMap(row => 'File' in row ? [`${path.posix.dirname(relative)}/${row.File}`] : []))
    for (const file of this.files.keys()) if (file.startsWith(`${path.posix.dirname(relative)}/supplement/`) && !registered.has(file)) this.unknown(file, ['I23'], 'The attachment is not registered in the material list and is not checked as a valid supplement.')
  }

  inspectFile(relative: string, content: string): void {
    if (this.checkedPaths.has(relative)) return
    this.checkedPaths.add(relative)
    const match = classifyDocumentPath(relative)
    const staging = /^Draft area\/draft\/volume\d{2,}-.+\/manuscript\d+\.Under drafting\.txt$/.test(relative)
    let units: readonly DocumentUnitId[] = match?.units ?? (staging ? ['I21'] as const : [])
    const unit = units[0]
    if (!unit) { this.unknown(relative, [], 'Path does not correspond to an implemented document type; its purpose is not guessed'); return }
    const before = this.issues.length, unseen = this.unchecked.length
    try {
      if (unit === 'I26') { this.unknown(relative, units, 'Continuous batch protocol has not yet been implemented'); this.issue(relative, 'Continuous batch protocol has not yet been implemented', 'UNSUPPORTED_SCHEMA') }
      else if (relative.endsWith('.json')) this.machine(relative, content, unit)
      else if (!staging) this.markdown(relative, content, unit === 'I25' && relative.endsWith('/Text.md') ? 'I16' : unit)
    } catch (error) { this.issue(relative, error instanceof Error ? error.message : String(error)) }
    let performed = checks[unit]
    if (staging) performed = ['UTF-8Read the original text', 'Temporary path shape while drafting']
    else if (unit === 'I23' && relative.endsWith('.md')) performed = [...COMMON, 'Supplementary attachment to read the original text']
    else if (unit === 'I25' && relative.endsWith('.md')) performed = [...COMMON, ...(relative.endsWith('/Text.md') ? ['Identity and status of the text to be archived'] : ['Prepare to read the original text of the workpiece'])]
    if ((unit === 'I22' || unit === 'I23') && relative.endsWith('.md')) {
      const directory = relative.includes('/supplement/') ? path.posix.dirname(path.posix.dirname(relative)) : path.posix.dirname(relative)
      if (!this.files.has(`${directory}/Material list.json`)) this.unknown(relative, units, 'The material list does not exist, and the whole package registration and dependencies have not been verified.')
    }
    if (unit === 'I25' && relative.endsWith('.md') && !this.files.has(`${path.posix.dirname(relative)}/Checklist.json`)) this.unknown(relative, units, 'Prepare list does not exist, whole package hash and target not verified')
    this.reports.push({ Path: relative, DocumentType: units, Check: performed, Result: unit === 'I29' && this.unchecked.some(item => item.Path === relative) ? 'partial inspection' : this.issues.length > before ? 'Failed' : this.unchecked.length > unseen ? 'partial inspection' : 'checked' })
  }

  run(): BookInspection {
    this.reader.listDirectory('')
    for (const root of ROOTS) this.walk(root)
    this.required(paths.Contract())
    const contract = this.files.get(paths.Contract())
    const format: BookFormatVersionResult = contract === undefined
      ? { ok: false, kind: this.issues.some(issue => issue.Path === paths.Contract() && issue.Code === 'READ_FAILED') ? 'read-error' : 'missing', reason: 'The work contract does not exist or cannot be read' }
      : parseBookFormatVersion(contract)
    const future = !format.ok && format.kind === 'unsupported-version'
    if (!future) for (const relative of [paths.IdeaSnapshot(), paths.StorySkeleton(), paths.VolumeLayout(), 'world book/module declaration.md', ...LEDGER_NAMES.map(paths.Ledger)]) this.required(relative)
    for (const entry of this.reader.listDirectory('.webnovel') ?? []) {
      const relative = `.webnovel/${entry.name}`
      const match = classifyDocumentPath(relative)
      if (match?.units[0] === 'I31') this.unknown(relative, ['I31'], 'Check is not openSQLite,Not yetVerifysearch cachecontentornewfreshness')
      else if (match) {
        const content = this.reader.readFile(relative)
        if (content !== undefined) this.files.set(relative, content)
      } else if (!future && (entry.name === 'writer.lock' || entry.name === 'acquire.lock' || entry.name === 'finalized-search.worker.lock')) this.issue(relative, 'There is a running lock and the check will not be recycled; please check the operation in progress', 'RUNTIME_PENDING')
      else if (!future && (entry.name === 'transactions' || entry.name === 'quarantine')) {
        const contents = this.reader.listDirectory(relative)
        if (contents?.length) this.issue(relative, 'Transaction or quarantine records exist and the check will not be restored or cleaned up', 'RUNTIME_PENDING')
      }
    }
    if (!format.ok) this.issue(paths.Contract(), format.reason, format.kind === 'unsupported-version' ? 'UNSUPPORTED_SCHEMA' : 'DOCUMENT_INVALID')
    for (const [relative, content] of [...this.files].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
      if (future) this.unknown(relative, classifyDocumentPath(relative)?.units ?? [], 'The book warehouse format is not yet supported and the current domain rules are not applied.')
      else this.inspectFile(relative, content)
    }
    if (!future) this.retentionChecks()
    const memoryHasContent = [...this.files].some(([relative, content]) => {
      if (!relative.startsWith('book memory/')) return false
      const parsed = parseDocument(content)
      if (!parsed.ok) return false
      return relative !== paths.BookMemoryIndex()
    })
    if (!future && !this.files.has(paths.BookMemoryIndex()) && memoryHasContent) this.issue(paths.BookMemoryIndex(), 'The memory of this book with content lacks an index.', 'REQUIRED_MISSING')
    let gitChanged = false
    if (this.gitRead) {
      let after: OpeningGitState | undefined
      try { if (this.gitBefore !== undefined) after = readOpeningGitState(this.reader) }
      catch (error) { this.issue('.git', error instanceof Error ? error.message : String(error), 'RECEIPT_HISTORY_UNKNOWN') }
      gitChanged = JSON.stringify(this.gitBefore) !== JSON.stringify(after)
      if (after?.head === undefined || gitChanged) this.historyUnknown = true
      if (gitChanged) this.issue('.git', 'During inspection Git Submitorworking treeStatuschanged,pleaseheavynewCheckArchivehistory', 'RECEIPT_GIT_CHANGED')
      if (after?.head === undefined || this.gitBefore?.head === undefined || gitChanged) for (const relative of this.receiptPaths) {
        if (!this.unchecked.some(item => item.Path === relative)) this.unknown(relative, ['I29'], 'This time Git evidenceNocompleteorchanged,ArchiveSubmitConclusionNot obtainedstableRetest')
      }
    }
    const observed = this.reader.finish()
    const snapshot = this.gitRead ? {
      ...observed,
      Fingerprint: sha(JSON.stringify({ File: observed.Fingerprint, Git: this.gitBefore })),
      Stable: observed.Stable && !this.historyUnknown && !gitChanged,
      Change: [...new Set([...observed.Change, ...(gitChanged ? ['.git'] : [])])],
    } : observed
    const readerFailure = this.historyUnknown || this.issues.some(issue => ['READ_FAILED', 'SNAPSHOT_CHANGED'].includes(issue.Code))
    const invalid = this.issues.some(issue => !['UNSUPPORTED_SCHEMA', 'UNSUPPORTED_SHAPE'].includes(issue.Code))
    const unsupported = this.unchecked.length > 0 || this.issues.some(issue => issue.Code.startsWith('UNSUPPORTED'))
    const coverage: DocumentTypeCoverage[] = Object.values(DOCUMENT_CONTRACTS).map(item => ({
      No: item.id, Name_2: item.title, Ability: item.id === 'I26' || item.id === 'I31' ? 'Not supported' : item.id === 'I30' ? 'common grammar' : partialUnits.has(item.id) ? 'Partial structural inspection' : 'structural inspection',
      Check: checks[item.id], NumberOfFiles: this.reports.filter(report => report.DocumentType.includes(item.id)).length,
    }))
    return {
      Status: readerFailure || unsupported ? 'partial failure' : 'checked',
      Conclusion: readerFailure ? 'Unable to verify' : invalid ? 'Need processing' : unsupported ? 'Not supported' : this.issues.length ? 'Need processing' : 'No known issues found',
      BookstoreFormat: format, RuleVersion: BOOK_INSPECTION_RULE_VERSION,
      InspectionScope: this.reports.map(report => report.DocumentType.includes('I29') && report.Result === 'checked' && this.unchecked.some(item => item.Path === report.Path) ? { ...report, Result: 'partial inspection' } : report),
      UncheckedRange: this.unchecked, TypeCoverage: coverage, Question: uniqueMaintenanceIssues(this.issues), Snapshot: snapshot,
      ...(this.notices.length ? { Tips: uniqueMaintenanceIssues(this.notices) } : {}),
    }
  }
}

/** Inspect only: no lock, recovery, migration, cache creation or write authorization. */
export function inspectBookDocuments(bookRoot: string): BookInspection {
  return new Inspector(bookRoot).run()
}

/** Internal maintenance composition: the reader may overlay proposed bytes in memory. */
export function inspectBookDocumentSnapshot(reader: ReadonlyBookSnapshot): BookInspection {
  return new Inspector(reader.root, reader).run()
}
