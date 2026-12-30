/**
 * Writing preparation(Format specification §9.2 / Plug-in specifications §5):Assemble ten pieces of material packs from slices of true sources,did not invent prose.
 * Each paragraph is a slice, not the full text.:The size does not increase with the book(PRD §10.2 scale invariant 1),Beared by a fixed number of items,Not availablesegmentupper limit,NoTruncate.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { listChapters, type ChapterKey } from '../derive/scan'
import { entryChapterNo as ledgerEntryChapterNo, queryDueLedger, queryLedger, queryMemory, renderTimelineContent, type LedgerEntry } from '../ledger'
import { parseOutline } from '../outline/parse'
import { extractVersionFields } from '../provenance'
import { writeBatchAtomic, type FileOp } from '../repo/atomic'
import { sealedChapterReason } from '../repo/chapter-seal'
import { parseDocument } from '../repo/frontmatter'
import { paths } from '../repo/paths'
import { parseMemoryIndexLinks } from '../repo/memory-index-links'
import { MACHINE_SCHEMA_VERSION, parseMachineJson, serializeMachineJson } from '../repo/schema'
import { parseSourceRef } from '../repo/sourceRef'
import { MaterialBudget } from './budget'
import { TenSectionsOfMaterialPackage, sectionFileName, type MaterialPackageSegmentName, type MaterialPackageStatus, type SectionRecord, type MaterialSectionRecord, type SupplementEdit } from './sections'
import { bookWriter } from '../repo/atomic'
import { appendSupplements, type SupplementPreview } from './supplements'
import { readMaterialFile, materialHash } from './source'
import { canonicalizePath } from '../gate/canonical'
import { parseChapterLength, renderChapterLength } from '../design/chapter-length'
import { findVolumeReferences, type VolumeReferenceReport } from './volume-reference'

/** F4:Unscheduled itemsofSourcewithNocertaintymarkNoteOK. */
function withTimingNote(text: string, entry: LedgerEntry): string {
  return `${text}
(Timing undecided;Source:${entry.SourceFile}--Unable to determine which chapter number this article belongs to,UsetimeNotewiththis chaptertimeprefaceCheck)`
}

export interface AssembleInput {
  readonly Volume: number
  readonly Chapter: number
  readonly ChapterName: string
  readonly SupplementaryOperations?: readonly SupplementEdit[]
  readonly PreviewOnly?: boolean
  /** Empty string represents no existing manifest, as returned by preview. */
  readonly BillOfMaterialsHash?: string
}

export interface AssembleResult {
  /** Operation success; material completeness is reported separately in Status/gaps. */
  readonly ok: boolean
  readonly Status: MaterialPackageStatus
  readonly dir: string
  readonly gaps: readonly string[]
  readonly BillOfMaterialsHash?: string
  readonly TotalWordCount?: number
  readonly SupplementaryPreview?: readonly SupplementPreview[]
  readonly OutlineReference?: VolumeReferenceReport
}

/** Pure calculation result(R21 cutting):`File` is the precise write disk load,Provides writer placement and scripts stdout share. */
export interface ComputedMaterials {
  /** True when a valid material payload was computed, even when sections have gaps. */
  readonly ok: boolean
  readonly Status: MaterialPackageStatus
  readonly dir: string
  readonly gaps: readonly string[]
  readonly TotalWordCount?: number
  readonly Segment?: readonly MaterialSectionRecord[]
  readonly File?: readonly FileOp[]
  readonly AlreadyHasAManifestHash?: string
  readonly CandidateListHash?: string
  readonly SupplementaryPreview?: readonly SupplementPreview[]
  readonly OutlineReference?: VolumeReferenceReport
}

export interface MaterialManifest {
  readonly schemaVersion: number
  readonly Status: MaterialPackageStatus
  readonly TotalWordCount: number
  readonly Segment: readonly MaterialSectionRecord[]
  readonly SupplementaryAgreement?: 1
}

function readText(root: string, rel: string): string | null {
  try {
    return fs.readFileSync(path.join(root, rel), 'utf-8')
  } catch {
    return null
  }
}

function asRefLine(raw: string): string {
  const t = raw.trim()
  return t.startsWith('Source_2') ? t : `Source:${t}`
}

function resolveInsideBook(bookRoot: string, rel: string): string | null {
  if (rel.includes('..') || /^[a-zA-Z]:/.test(rel) || rel.startsWith('/') || rel.startsWith('\\')) {
    return null
  }
  const abs = path.resolve(bookRoot, rel)
  const rootAbs = path.resolve(bookRoot)
  const prefix = rootAbs.endsWith(path.sep) ? rootAbs : rootAbs + path.sep
  if (abs !== rootAbs && !abs.startsWith(prefix)) return null
  return abs
}

function versionOf(text: string | null): string {
  if (text === null) return ''
  const r = parseDocument(text)
  if (!r.ok) return ''
  const v = extractVersionFields(r.data.fields).Version
  return v === null ? '' : String(v)
}

function charCount(text: string): number {
  return Array.from(text).length
}

function header(name: MaterialPackageSegmentName, sources: readonly string[]): string {
  const src = sources.length === 0 ? '(none)' : sources.join(';')
  return `# ${name}

Source:${src}\n`
}

function collectWorldbookRels(body: string): string[] {
  const rels: string[] = []
  const seen = new Set<string>()
  const re = /world book\/[^\s@]+?\.md/g
  let m: RegExpExecArray | null
  while ((m = re.exec(body)) !== null) {
    const rel = m[0]!
    if (seen.has(rel)) continue
    seen.add(rel)
    rels.push(rel)
  }
  return rels
}

function sliceFile(bookRoot: string, rel: string): { text: string; missing: boolean } {
  const abs = resolveInsideBook(bookRoot, rel)
  if (abs === null) return { text: '', missing: true }
  const text = readText(bookRoot, rel)
  if (text === null) return { text: '', missing: true }
  return { text, missing: false }
}

/** Remove explicitly dated future facts from a worldbook slice. */
function sliceWorldbookFacts(text: string, chapterLimit: number): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const out: string[] = []
  let skip = false
  for (const line of lines) {
    const heading = /^###\s+facts@No\.\s*(\d{1,4})\s*Chapter\s*$/.exec(line.trim())
    if (heading !== null) {
      skip = Number(heading[1]) > chapterLimit
      if (!skip) out.push(line)
      continue
    }
    if (/^#{2,3}\s+/.test(line.trim()) && !/^###\s+facts@/.test(line.trim())) skip = false
    if (!skip) out.push(line)
  }
  return out.join('\n').trim()
}

/** Filter explicit future chapter claims from a cumulative volume summary. */
function sliceVolumeSummary(text: string, chapterLimit: number): string {
  const lines = bodyOnly(text).split('\n')
  return lines.filter((line) => {
    const numbers = [...line.matchAll(/No\.\s*(\d{1,4})\s*Chapter/g)].map((match) => Number(match[1]))
    return numbers.length === 0 || numbers.every((number) => number <= chapterLimit)
  }).join('\n').trim()
}

/** The end of the final text N word,Start point aligned back to paragraph boundary,Nofromsegmentincut. */
function tailByParagraph(text: string, limit: number): string {
  const norm = text.replace(/\r\n/g, '\n').trim()
  const chars = Array.from(norm)
  if (chars.length <= limit) return norm
  const tail = chars.slice(chars.length - limit).join('')
  const m = /\n\n/.exec(tail)
  return (m ? tail.slice(m.index + 2) : tail).trim()
}

function bodyOnly(text: string): string {
  const r = parseDocument(text)
  return (r.ok ? r.data.body : text).trim()
}

function stripSummaryHeading(text: string): string {
  return bodyOnly(text).replace(/^#\s*Chapter summary\s*\n+/, '').trim()
}

function extractSection(body: string, title: string): string | null {
  const lines = body.replace(/\r\n/g, '\n').split('\n')
  const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const head = new RegExp(`^##\\s+${escaped}(?:\\s*[[(].+?[〕)])?\\s*$`)
  const start = lines.findIndex((line) => head.test(line.trim()))
  if (start < 0) return null
  let end = lines.length
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^##\s+/.test(lines[i]!.trim())) {
      end = i
      break
    }
  }
  return lines.slice(start + 1, end).join('\n').trim()
}

function renderLedgerEntry(entry: LedgerEntry): string {
  const lines = [`## ${entry.Name_2}`]
  for (const [k, v] of Object.entries(entry.Field)) lines.push(`${k}:${v}`)
  lines.push('### Text', entry.Text_2 === '' ? '(no text)' : entry.Text_2, '')
  return lines.join('\n')
}

/** Assembly material package(R21 cutting):Pure calculation zero write disk,Returns the exact write disk load;NoneConfirm detailsrulefailed,NoproduceFile. */
function computeBaseMaterials(bookRoot: string, input: AssembleInput): ComputedMaterials {
  const dir = paths.MaterialPackageCatalog(input.Volume, input.ChapterName)
  const confirmedRel = paths.ConfirmDetails(input.Volume, input.Chapter, input.ChapterName)
  const confirmedText = readText(bookRoot, confirmedRel)
  if (confirmedText === null) {
    return { ok: false, Status: 'Duan Youque', dir, gaps: ['Confirm that the detail does not exist'] }
  }
  const confirmedDoc = parseDocument(confirmedText)
  if (!confirmedDoc.ok || confirmedDoc.data.fields['Status'] !== 'Confirmed') {
    return { ok: false, Status: 'Duan Youque', dir, gaps: ['Confirmation details status is not confirmed'] }
  }

  const parsed = parseOutline(confirmedText)
  const gaps: string[] = []
  const missingRefs: string[] = []
  const sourceLines = parsed.SourceCited
  const sourceTexts: string[] = []

  for (const line of sourceLines) {
    const ref = parseSourceRef(asRefLine(line))
    if (ref === null) {
      missingRefs.push(line)
      gaps.push(`Invalid source citation:${line}`)
      continue
    }
    if (ref.kind !== 'Inside the warehouse') {
      sourceTexts.push(`${line}\n`)
      continue
    }
    const sliced = sliceFile(bookRoot, ref.path)
    if (sliced.missing) {
      missingRefs.push(ref.path)
      gaps.push(`The reference target in the warehouse does not exist:${ref.path}`)
      sourceTexts.push(`${line}
(Missing)
`)
    } else {
      sourceTexts.push(`${line}\n`)
    }
  }

  const outlineBody = confirmedDoc.data.body.trim()
  if (outlineBody === '') gaps.push('Confirm that the outline text is empty')

  const hardLines = parsed.constraints.filter((c) => c.mark === 'Hard').map((c) => c.line)
  const worldRels = collectWorldbookRels(`${outlineBody}\n${sourceLines.join('\n')}`)
  const worldSlices: string[] = []
  for (const rel of worldRels) {
    const sliced = sliceFile(bookRoot, rel)
    if (sliced.missing) {
      missingRefs.push(rel)
      gaps.push(`The reference target in the warehouse does not exist:${rel}`)
      worldSlices.push(`## ${rel}

(Missing)
`)
    } else {
      const worldText = sliceWorldbookFacts(sliced.text, input.Chapter)
      worldSlices.push(`## ${rel}\n\n${worldText || '(There are no effective facts within the boundaries of this chapter)'}\n`)
    }
  }

  const Contract = readText(bookRoot, paths.Contract())
  const Outline = readText(bookRoot, paths.Outline(input.Volume))
  const InformationBoundary = parsed.Positioning['InformationBoundary'] ?? ''
  const TimeAndSpace = parsed.Positioning['Space-time anchoring'] ?? ''

  // ── Recent text connection:End of the final chapter of the previous chapter N word(across volumes)+Recently K ChapterChapter summary+bookvolumeVolume summary ──
  const ConnectParts: string[] = []
  const ConnectSources: string[] = []
  let CompleteConnection: SectionRecord['Integrity'] = 'complete'
  const chapters = listChapters(bookRoot).filter((k) => k.Chapter > 0)
  const prev = chapters.find((k) => k.Chapter === input.Chapter - 1) ?? null
  // across volumes(Task21, Item 2):volume N Chapter 1 Preparation Tape N−1 Volume summary whole file(Do not filter by chapter number,Chapter numbers are continuous and naturally within the bounds throughout the book);
  // The summary of the previous volume without volume is truthfully marked as missing.,Not silently omitted;source listpathBring your ownroll number.
  if (prev !== null && prev.Volume < input.Volume) {
    const prevVolSummaryRel = paths.VolumeSummary(prev.Volume)
    const prevVolSummary = readText(bookRoot, prevVolSummaryRel)
    if (prevVolSummary !== null && bodyOnly(prevVolSummary) !== '') {
      ConnectParts.push(`### volume${String(prev.Volume).padStart(2, '0')} Volume summary

${bodyOnly(prevVolSummary)}`)
      ConnectSources.push(prevVolSummaryRel)
    } else {
      ConnectParts.push(`(Volume${String(prev.Volume).padStart(2, '0')} NoneVolume summary)`)
    }
  }
  if (prev === null) {
    ConnectParts.push('(No finalized version of the previous chapter)')
    CompleteConnection = 'Empty'
  } else {
    const prevRel = paths.FinalChapter(prev.Volume, prev.Chapter, prev.ChapterName)
    const prevText = readText(bookRoot, prevRel)
    if (prevText === null) {
      ConnectParts.push('(No finalized version of the previous chapter)')
      CompleteConnection = 'Empty'
    } else {
      ConnectParts.push(tailByParagraph(bodyOnly(prevText), MaterialBudget.NumberOfWordsAtTheEndOfThePreviousChapter))
      ConnectSources.push(prevRel)
    }
  }
  const summaries: string[] = []
  for (let no = input.Chapter - MaterialBudget.NumberOfRecentChapterSummaries; no < input.Chapter; no += 1) {
    if (no <= 0) continue
    const ck = chapters.find((k) => k.Chapter === no)
    if (ck === undefined) continue
    const rel = paths.ChapterSummary(ck.Volume, ck.Chapter, ck.ChapterName)
    const text = readText(bookRoot, rel)
    if (text === null) continue
    const content = stripSummaryHeading(text)
    if (content === '' || content === '(No summary precipitation)') continue
    summaries.push(`### No.${String(no).padStart(4, '0')}Chapter ${ck.ChapterName}\n\n${content}`)
    ConnectSources.push(rel)
  }
  if (summaries.length > 0) ConnectParts.push(summaries.join('\n\n'))
  const volSummaryRel = paths.VolumeSummary(input.Volume)
  const volSummary = readText(bookRoot, volSummaryRel)
  if (volSummary !== null) {
    const boundedSummary = sliceVolumeSummary(volSummary, input.Chapter)
    if (boundedSummary !== '') ConnectParts.push(boundedSummary)
    ConnectSources.push(volSummaryRel)
  }
  const ConnectBody = ConnectParts.filter((p) => p.trim() !== '').join('\n\n') || '(No finalized version of the previous chapter)'

  // ── Current facts and continuity:Timeline most recent M Article + Space-time anchor hit entry ──
  // F4(2026-09-05):「The world has happened"border--Events that occurred after the target chapter are not included in the material of this chapter;
  // BelongNonelawJudgmentofentryReserveandchaseArticlemarkNoteSourcewithNocertainty.
  const tlResult = queryLedger(bookRoot, { Classification: 'Timeline', ChapterCap: input.Chapter })
  const tlEntriesAll = tlResult.entries
  const tlEntries = tlEntriesAll.filter((e) => {
    const ch = ledgerEntryChapterNo(e)
    return ch === null || ch <= input.Chapter
  })
  const tlExcluded = tlEntriesAll.length - tlEntries.length
  const recent = tlEntries.slice(-MaterialBudget.TheMostRecentNumberOfTimelineItems)
  const terms = TimeAndSpace.split(/[,,,;;. !!??\s]+/).map((t) => t.trim()).filter((t) => t.length >= 2)
  const hits = tlEntries.filter((e) => {
    const content = renderTimelineContent(e)
    return terms.some((t) => e.Name_2.includes(t) || content.includes(t))
  })
  const pickedTl: LedgerEntry[] = []
  const seenTl = new Set<string>()
  for (const entry of [...recent, ...hits]) {
    if (seenTl.has(entry.Name_2)) continue
    seenTl.add(entry.Name_2)
    pickedTl.push(entry)
  }
  const undeterminedTl = pickedTl.filter((e) => ledgerEntryChapterNo(e) === null).length
  const TlborderlineNote = (tlExcluded > 0 ? `Target chapter pressed(No.${input.Chapter}Chapter)Boundary culling ${tlExcluded} Facts later than this chapter;` : '')
    + (undeterminedTl > 0 ? `Contains unscheduled items ${undeterminedTl} Article(Sources and uncertainties noted);` : '')
  const tlBody = pickedTl.length === 0
    ? '(No ledger timeline)'
    : pickedTl.map((e) => ledgerEntryChapterNo(e) === null ? withTimingNote(renderLedgerEntry(e), e) : renderLedgerEntry(e)).join('\n')
  const Tlcomplete: SectionRecord['Integrity'] = tlResult.ok
    ? (pickedTl.length === 0 ? 'Empty' : 'complete')
    : (tlResult.kind === 'parse-error' ? 'incomplete' : (pickedTl.length === 0 ? 'Empty' : 'complete'))

  // ── story line promise clues:Expiration/Overdue full text + Full text of detailed outline roll call + The remaining active entries are in one line ──
  const activeKinds = ['StoryLine', 'CharacterArc', 'Commitment', 'Clues'] as const
  const ledgerResult = queryLedger(bookRoot, { ChapterCap: input.Chapter })
  const activeEntriesAll = ledgerResult.entries.filter((e) => (activeKinds as readonly string[]).includes(e.Classification))
  // F4「The world has happened"border:Entries whose assigned chapter number is later than the target chapter are not included in the materials of this chapter(its status/Cashing out has not happened yet);
  // BelongNonelawJudgmentofentryReserveand markNocertainty.
  const activeEntries = activeEntriesAll.filter((e) => {
    const ch = ledgerEntryChapterNo(e)
    return ch === null || ch <= input.Chapter
  })
  const due = queryDueLedger(bookRoot, { Volume: input.Volume, Chapter: input.Chapter })
  const dueNames = new Set<string>(due.ok ? [...due.Expiration, ...due.Overdue_2].map((d) => d.Name_2) : [])
  const namedEntries = activeEntries.filter((e) => e.Name_2 !== '' && outlineBody.includes(e.Name_2))
  const namedSet = new Set(namedEntries.map((e) => `${e.Classification}:${e.Name_2}`))
  const roster = activeEntries.filter((e) => {
    if (dueNames.has(e.Name_2) || namedSet.has(`${e.Classification}:${e.Name_2}`)) return false
    return ['In progress', 'Buried', 'Shown'].includes(e.Field['Status'] ?? '')
  })
  const dueFull = activeEntries.filter((e) => dueNames.has(e.Name_2))
  const ledgerParts: string[] = []
  if (dueFull.length > 0) {
    ledgerParts.push(['### Expiration and overdue', '', ...dueFull.map(renderLedgerEntry)].join('\n'))
  }
  if (namedEntries.length > 0) {
    ledgerParts.push(['### Detailed roll call', '', ...namedEntries.map(renderLedgerEntry)].join('\n'))
  }
  if (roster.length > 0) {
    ledgerParts.push(['### remaining active entries', '', ...roster.map((e) => `- ${e.Name_2}[${e.Field['Status'] ?? '?'}〕`)].join('\n'))
  }
  const ledgerBody = ledgerParts.join('\n\n') || '(No ledger entry)'
  const ledgerSources = [...new Set(activeEntries.map((e) => e.SourceFile))]
  const Ledgercomplete: SectionRecord['Integrity'] = ledgerResult.ok
    ? (activeEntries.length === 0 ? 'Empty' : 'complete')
    : (ledgerResult.kind === 'parse-error' ? 'incomplete' : (activeEntries.length === 0 ? 'Empty' : 'complete'))

  // ── Tentative and Warning:Contract writing style and tentative decision/Leave blank rows;Outline candidates are for selection only,The selected original text has been supplemented by registration ──
  const ContractBody = Contract === null ? null : bodyOnly(Contract)
  const OutlineBody = Outline === null ? null : bodyOnly(Outline)
  const ContractRestrictedArea = ContractBody === null ? null : extractSection(ContractBody, 'CreativeForbiddenAreasAndNonNegotiableItems')
  const TentativeParts: string[] = []
  for (const title of ['NarrativeStyleAndWritingStyle']) {
    const section = ContractBody === null ? null : extractSection(ContractBody, title)
    if (section !== null && section !== '') TentativeParts.push(`### contract·${title}\n\n${section}`)
  }
  const OutlineReference = findVolumeReferences(Outline, input.Volume, input.ChapterName)
  const TentativelyAvailable = [ContractBody ?? '', OutlineBody ?? ''].join('\n').split('\n').filter((line) => line.includes('[tentative〕') || line.includes('[leave blank]'))
  if (TentativelyAvailable.length > 0) TentativeParts.push(['### Tentative and blank', '', ...TentativelyAvailable].join('\n'))
  const TentativeBody = TentativeParts.join('\n\n') || '(none)'
  const TentativeSources = [...(Contract === null ? [] : [paths.Contract()]), ...(Outline === null ? [] : [paths.Outline(input.Volume)])]

  // ── style of writing:Index class:Wenfengxingquanquan + Roll-call entry text(Pick the nearest one without naming J Article);Do not load old category text ──
  const memQuery = queryMemory(bookRoot, { Class: 'style of writing' })
  const StyleIssues: string[] = []
  const StyleOfWritingParts: string[] = []
  const StyleOfWritingSources: string[] = []
  const indexRel = paths.BookMemoryIndex()
  let indexMissing = false
  let indexReadable = false
  let styleRows: string[] = []
  try {
    const indexDoc = parseDocument(fs.readFileSync(path.join(bookRoot, indexRel), 'utf-8'))
    if (!indexDoc.ok) StyleIssues.push(`${indexRel}:Index parsing failed--${indexDoc.detail}`)
    else {
      for (const problem of parseMemoryIndexLinks(indexDoc.data.body).problems) {
        StyleIssues.push(`${indexRel}:Index link resolution failed--${problem}`)
      }
      styleRows = indexDoc.data.body.split('\n').filter((line) => line.trim().startsWith('- ') && line.includes('Category: style of writing'))
      if (styleRows.length > 0) StyleOfWritingParts.push(['### Style Index', '', ...styleRows].join('\n'))
      indexReadable = true
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') indexMissing = true
    else StyleIssues.push(`${indexRel}:Index read failed--${error instanceof Error ? error.message : String(error)}`)
  }
  // Uninitialized optional directory differs from enumerated files missing;YesIndexStatementtimealsoNoable to impersonatelegalemptycontent.
  const memoryAbsent = !memQuery.ok && memQuery.kind === 'missing' && memQuery.files.length === 0
    && (memQuery.file === undefined || memQuery.file === 'book memory') && styleRows.length === 0
  if (!memQuery.ok && !memoryAbsent) StyleIssues.push(memQuery.reason)

  const styleEntries = memQuery.entries
  if (indexMissing && styleEntries.length > 0) {
    StyleIssues.push(`${indexRel}:Book memory indexMissing,AlreadyReservereadablestyle of writingentry,NoCan seeforcompleteMaterial`)
  }
  const named = styleEntries.filter((e) => outlineBody.includes(`[[${e.Name_2}]]`) || outlineBody.includes(e.Name_2))
  const chosen = named.length > 0 ? named : styleEntries.slice(-MaterialBudget.TheMostRecentNumberOfArticlesInTheStyleOfWriting)
  const selected = chosen
  if (selected.length > 0) {
    StyleOfWritingParts.push(['### Entry text', '', ...selected.map((e) => `## ${e.Name_2}\n\n${e.Text_2}`)].join('\n\n'))
    StyleOfWritingSources.push(...new Set(selected.map((e) => e.SourceFile)))
  }
  if (indexReadable) StyleOfWritingSources.push(indexRel)
  if (StyleOfWritingParts.length === 0) StyleOfWritingParts.push(StyleIssues.length > 0
    ? '(The available writing style text has not been obtained, so it cannot be judged that the writing style memory is empty based on this)' : '(no memory of writing style)')
  const DiagnosisOfWritingStyle = StyleIssues.map((problem) => `The style and materials are incomplete:${problem}`)
  if (DiagnosisOfWritingStyle.length > 0) {
    StyleOfWritingParts.push(['### read warning', '', ...DiagnosisOfWritingStyle].join('\n'))
    gaps.push(...DiagnosisOfWritingStyle)
  }
  const StyleOfWritingBody = StyleOfWritingParts.join('\n\n')
  const CompleteWritingStyle: SectionRecord['Integrity'] = StyleIssues.length > 0 ? 'incomplete'
    : chosen.length > 0 || styleRows.length > 0 ? 'complete' : 'Empty'

  type Built = { body: string; Source_2: readonly string[]; Version: string; ReasonForSelection: string; Integrity: SectionRecord['Integrity'] }

  const built: Record<MaterialPackageSegmentName, Built> = {
    TasksAndConfirmationDetailsOfThisChapter: {
      body: [outlineBody === '' ? '(empty)' : outlineBody, renderChapterLength(parseChapterLength(Contract))].join('\n\n'),
      Source_2: [confirmedRel, ...(Contract === null ? [] : [paths.Contract()])],
      Version: versionOf(confirmedText),
      ReasonForSelection: 'Confirm that the detailed outline is the true source of the writing task',
      Integrity: outlineBody === '' ? 'incomplete' : 'complete',
    },
    CompletionConditionsForHardConstrainedRestrictedAreas: {
      body: [
        ContractRestrictedArea && ContractRestrictedArea !== '' ? `### contract·Creative forbidden areas and non-negotiable items

${ContractRestrictedArea}` : '',
        hardLines.length === 0 ? '### Confirm details[Hard〕\n\n(Nonehard constraints)' : `### Confirm details[Hard〕

${hardLines.join('\n')}`,
      ].filter((part) => part !== '').join('\n\n'),
      Source_2: [
        ...(ContractRestrictedArea && ContractRestrictedArea !== '' ? [paths.Contract()] : []),
        confirmedRel,
      ],
      Version: versionOf(confirmedText),
      ReasonForSelection: 'Contract restricted area + confirm details (hard)',
      Integrity: 'complete',
    },
    CurrentFactsAndContinuity: {
      body: tlBody,
      Source_2: tlResult.entries.length > 0 ? [...new Set(tlResult.entries.map((e) => e.SourceFile))] : [],
      Version: '',
      ReasonForSelection: `Finalizing fact time slices(Recentlyentry+this chapterhit);${TlborderlineNote}`,
      Integrity: Tlcomplete,
    },
    'People, relationships, places, organizations, rules, objects': {
      body: worldSlices.length === 0 ? '(No world book slice)' : worldSlices.join('\n'),
      Source_2: worldRels,
      Version: '',
      ReasonForSelection: 'Detailed outline of world book entry slices',
      Integrity: worldRels.some((rel) => missingRefs.includes(rel)) ? 'incomplete' : worldSlices.length === 0 ? 'Empty' : 'complete',
    },
    TimeLocationAndInformationBoundaries: {
      body: [`### Space-time anchoring

${TimeAndSpace || '(empty)'}`, `### information boundary

${InformationBoundary || '(empty)'}`].join('\n\n'),
      Source_2: [confirmedRel],
      Version: versionOf(confirmedText),
      ReasonForSelection: 'Locating segment space-time and information boundaries',
      Integrity: 'complete',
    },
    StoryLinePromiseClues: {
      body: ledgerBody,
      Source_2: ledgerSources,
      Version: '',
      ReasonForSelection: 'Full text of Expiration, Overdue and Roll Call,The remaining active entries are in one line',
      Integrity: Ledgercomplete,
    },
    RecentTextConnection: {
      body: ConnectBody,
      Source_2: ConnectSources,
      Version: '',
      ReasonForSelection: 'End of the final chapter + summary of the most recent chapter + volume summary',
      Integrity: CompleteConnection,
    },
    'Writing style [entry slicing]': {
      body: StyleOfWritingBody,
      Source_2: StyleOfWritingSources,
      Version: '',
      ReasonForSelection: ['Memory slices of this book\'s writing style', ...DiagnosisOfWritingStyle].join(';'),
      Integrity: CompleteWritingStyle,
    },
    TentativeAndWarning: {
      body: TentativeBody,
      Source_2: TentativeSources,
      Version: '',
      ReasonForSelection: 'Contract style, tentative blank lines and registered outline reference',
      Integrity: ContractBody !== null && extractSection(ContractBody, 'NarrativeStyleAndWritingStyle') !== null && ContractRestrictedArea !== null
        ? 'complete'
        : TentativeBody === '(none)' ? 'Empty' : 'incomplete',
    },
    SourceAndVersionList: {
      body: sourceLines.length === 0 && sourceTexts.length === 0 ? '(no source list)' : (sourceTexts.join('\n') || sourceLines.join('\n')),
      Source_2: sourceLines,
      Version: versionOf(confirmedText),
      ReasonForSelection: 'Confirm detailed source citation list',
      Integrity: sourceLines.length === 0 || missingRefs.length > 0 ? 'incomplete' : 'complete',
    },
  }

  if (built.TasksAndConfirmationDetailsOfThisChapter.Integrity !== 'complete') {
    if (!gaps.includes('Confirm that the outline text is empty')) gaps.push('Confirm that the outline text is empty')
  }
  if (built.SourceAndVersionList.Integrity !== 'complete' && sourceLines.length === 0) {
    gaps.push('Source list is empty')
  }
  if (built.TentativeAndWarning.Integrity !== 'complete') {
    gaps.push('The contract\'s writing style or creative restricted areas are missing: the outline reference registration cannot complete these contract bases')
  }

  const Status: MaterialPackageStatus = gaps.length === 0 ? 'Duan Qibei' : 'Duan Youque'
  let TotalWordCount = 0
  const records: SectionRecord[] = TenSectionsOfMaterialPackage.map((name) => {
    const b = built[name]
    const WordCount = charCount(b.body)
    TotalWordCount += WordCount
    return {
      Segment: name,
      Source_2: b.Source_2,
      Version: b.Version,
      ReasonForSelection: b.ReasonForSelection,
      Integrity: b.Integrity,
      WordCount,
    }
  })

  const File: FileOp[] = TenSectionsOfMaterialPackage.map((name, i) => {
    return {
      relPath: path.posix.join(dir, sectionFileName(i, name)),
      content: `${header(name, built[name].Source_2)}\n${built[name].body.trim()}\n`,
    }
  })
  File.push({
    relPath: path.posix.join(dir, 'Material list.json'),
    content: serializeMachineJson({ Status, TotalWordCount, Segment: records }, MACHINE_SCHEMA_VERSION),
  })

  return { ok: true, Status, dir, gaps, TotalWordCount, Segment: records, File, OutlineReference }
}

export function computeMaterials(bookRoot: string, input: AssembleInput): ComputedMaterials {
  const dir = paths.MaterialPackageCatalog(input.Volume, input.ChapterName)
  const cachedHash = (input.BillOfMaterialsHash ?? '').trim()
  if (cachedHash !== '') {
    const manifestRel = path.posix.join(dir, 'Material list.json')
    const manifestText = readText(bookRoot, manifestRel)
    if (manifestText !== null && materialHash(manifestText) === cachedHash) {
      const parsed = parseMachineJson(manifestText, MACHINE_SCHEMA_VERSION)
      if (parsed.ok) {
        const Status = typeof parsed.data['Status'] === 'string' ? parsed.data['Status'] as MaterialPackageStatus : 'Assembling'
        const TotalWordCount = typeof parsed.data['TotalWordCount'] === 'number' ? parsed.data['TotalWordCount'] : 0
        const Segment = Array.isArray(parsed.data['Segment']) ? parsed.data['Segment'] as MaterialSectionRecord[] : []
        const root = canonicalizePath(bookRoot)
        const File: FileOp[] = []
        let cacheComplete = true
        for (let i = 0; i < TenSectionsOfMaterialPackage.length; i++) {
          const name = TenSectionsOfMaterialPackage[i]!
          const fileName = sectionFileName(i, name)
          const relPath = path.posix.join(dir, fileName)
          try {
            const rf = readMaterialFile(root, relPath)
            File.push({ relPath, content: rf.text })
          } catch {
            cacheComplete = false
            break
          }
        }
        if (cacheComplete) {
          File.push({ relPath: manifestRel, content: manifestText })
          const Outline = readText(bookRoot, paths.Outline(input.Volume))
          const OutlineReference = findVolumeReferences(Outline, input.Volume, input.ChapterName)
          const base: ComputedMaterials = {
            ok: true, Status, dir, gaps: [], TotalWordCount, Segment, File,
            AlreadyHasAManifestHash: cachedHash, CandidateListHash: cachedHash,
            OutlineReference,
          }
          return appendSupplements(bookRoot, input, base)
        }
      }
    }
  }
  return appendSupplements(bookRoot, input, computeBaseMaterials(bookRoot, input))
}

/** AssembleandPlace the orderMaterial package:ten sectionswithsupplementChecklist/AccessoriesSamebatchwrite,rebuildReservesupplementSnapshot. */
function assembleMaterialsLocked(bookRoot: string, input: AssembleInput): AssembleResult {
  const dir = paths.MaterialPackageCatalog(input.Volume, input.ChapterName)
  const sealed = sealedChapterReason(bookRoot, [dir])
  if (sealed) return { ok: false, Status: 'There is conflict', dir, gaps: [sealed] }
  const c = computeMaterials(bookRoot, input)
  if (c.File === undefined) return { ok: false, Status: c.Status, dir: c.dir, gaps: c.gaps }
  if ((input.SupplementaryOperations?.length ?? 0) > 0 && input.BillOfMaterialsHash !== c.AlreadyHasAManifestHash) {
    // Retry after a lost reply can succeed as an exact no-op; never overwrite a newer package.
    const root = canonicalizePath(bookRoot)
    const alreadyWritten = c.File.every(file => { try { return readMaterialFile(root, file.relPath).text === file.content } catch { return false } })
    if (!alreadyWritten) return { ok: false, Status: 'There is conflict', dir: c.dir, gaps: ['The material list has changed or has not been previewed yet. Please preview again and check for additions.'] }
  } else {
    writeBatchAtomic(bookRoot, c.File)
  }
  return { ok: c.ok, Status: c.Status, dir: c.dir, gaps: c.gaps, BillOfMaterialsHash: c.CandidateListHash, TotalWordCount: c.TotalWordCount, SupplementaryPreview: c.SupplementaryPreview, OutlineReference: c.OutlineReference }
}

const writeMaterials = bookWriter(assembleMaterialsLocked)
export function assembleMaterials(bookRoot: string, input: AssembleInput): AssembleResult {
  if (input.PreviewOnly) {
    const c = computeMaterials(bookRoot, input)
    return { ok: c.ok, Status: c.Status, dir: c.dir, gaps: c.gaps, BillOfMaterialsHash: c.AlreadyHasAManifestHash, TotalWordCount: c.TotalWordCount, SupplementaryPreview: c.SupplementaryPreview, OutlineReference: c.OutlineReference }
  }
  return writeMaterials(bookRoot, input)
}

export function readManifest(bookRoot: string, key: Pick<ChapterKey, 'Volume' | 'ChapterName'>): MaterialManifest | null {
  const text = readText(bookRoot, path.posix.join(paths.MaterialPackageCatalog(key.Volume, key.ChapterName), 'Material list.json'))
  if (text === null) return null
  const r = parseMachineJson(text, MACHINE_SCHEMA_VERSION)
  if (!r.ok) return null
  const Status = typeof r.data['Status'] === 'string' ? r.data['Status'] as MaterialPackageStatus : 'Assembling'
  const TotalWordCount = typeof r.data['TotalWordCount'] === 'number' ? r.data['TotalWordCount'] : 0
  const Segment = Array.isArray(r.data['Segment']) ? r.data['Segment'] as MaterialSectionRecord[] : []
  return { schemaVersion: MACHINE_SCHEMA_VERSION, Status, TotalWordCount, Segment, ...(r.data['SupplementaryAgreement'] === 1 ? { SupplementaryAgreement: 1 as const } : {}) }
}
