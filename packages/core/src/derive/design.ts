/**
 * Design sidechain derivation(Format specification §8 Mojo):pure function,NolandingNo.twosetStatus.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { parseDocument } from '../repo/frontmatter'
import { CN_NUMERAL, pad, paths } from '../repo/paths'
import { parseWindow } from './scan'
import { isWindowEntryReady } from './states'
import { hasDesignContent, parseDesignContent } from '../design/content'

export interface DesignContentIssue {
  readonly Path: string
  readonly Branch: string
  readonly Question: 'Missing content' | 'Missing branch' | 'status conflict' | 'Invalid status' | 'Suspected template placeholder'
  readonly Stage: DesignPosition
}

export type DesignPosition =
  | 'inspiration stage'
  | 'The work sets the tone'
  | 'world building'
  | 'StorySkeleton'
  | 'VolumeLayout'
  | 'Current volume plan'
  | 'Ready to write'

export interface DesignFacts {
  readonly BookstoreExists: boolean
  readonly IdeaFreeze: boolean
  readonly ContractPart6HasBeenConfirmed: boolean
  readonly TheMinimumModuleOfWorldBookIsEnough: boolean
  readonly TheCurrentStageOfTheSkeletonHasBeenConfirmed: boolean
  readonly CurrentVolumeAllocationIsComplete: boolean
  readonly TheOutlineExists: boolean
  readonly MissingParagraphInOutline?: readonly string[]
  readonly PlanningTimelineExists: boolean
  readonly RecentWindowExists: boolean
  readonly TheWindowHasAccessibleEntries: boolean
  readonly ContentIssues?: readonly DesignContentIssue[]
}

/** Design fact list(R1):Report item by item truthfully;`Suggestions` is an optional suggestion,Noneauthority,Not participating in access control. */
export interface DesignDerivation {
  readonly FactualItem: ReadonlyArray<{ readonly Name_2: string; readonly Facts: boolean }>
  readonly Suggestions: DesignPosition
  readonly ContentIssues: readonly DesignContentIssue[]
}

/** Six core parts of the contract(Format specification §3.1). */
export const ContractPartSix = [
  'SubjectMatterAndReaderPositioning',
  'CoreAspectsAndDifferentiation',
  'ReadingExperienceAndEmotionalCommitment',
  'ProtagonistPrincipleAndRelationshipBoundaries',
  'NarrativeStyleAndWritingStyle',
  'CreativeForbiddenAreasAndNonNegotiableItems',
] as const

/** M0 World Book Minimal Module:Profile + world rules,eachtolessoneArticleConfirmed. */
export const WorldBookMinimalModule = ['Profile', 'world rules'] as const

/** The nine core parts of the story skeleton(Format specification §3.2 / D25). */
export const StorySkeletonNineParts = [
  'Protagonist\'s goals and growth trajectory',
  'Core Conflicts and Antagonistic Forces',
  'Story Stages and Key Turns',
  'Character arcs and relationship development',
  'Main line and branch line',
  'Clues, suspense and foreshadowing',
  'Information disclosure',
  'Reader promises and fulfillment',
  'Ending direction and long-term anchor point',
] as const

/** Layout eight core parts in volumes(Format specification §3.2 / D26). */
export const SkeletonSCurrentNecessaryDivision = StorySkeletonNineParts.slice(0, 2)

export const LayoutInEightVolumes = [
  'story stage assignment',
  'Volume target and end-of-volume status',
  'Main line and branch line distribution',
  'Character arc distribution',
  'Promise and Delivery Distribution',
  'Information disclosure distribution',
  'Volume Rhythm and Volume',
  'Cohesion between volumes',
] as const

const BOOK_MARKERS = ['work contract', 'Conception', 'outline', 'world book', 'Finalize', 'ledger', 'book memory', 'Draft area'] as const

export function deriveDesign(f: DesignFacts): DesignDerivation {
  const ContentIssues = f.ContentIssues ?? []
  const contentMissing = (stage: DesignPosition) => ContentIssues.some(issue => issue.Stage === stage)
  const FactualItem = [
    { Name_2: 'BookstoreExists', Facts: f.BookstoreExists },
    { Name_2: 'IdeaFreeze', Facts: f.IdeaFreeze },
    { Name_2: 'ContractPart6HasBeenConfirmed', Facts: f.ContractPart6HasBeenConfirmed },
    { Name_2: 'TheMinimumModuleOfWorldBookIsEnough', Facts: f.TheMinimumModuleOfWorldBookIsEnough },
    { Name_2: 'TheCurrentStageOfTheSkeletonHasBeenConfirmed', Facts: f.TheCurrentStageOfTheSkeletonHasBeenConfirmed },
    { Name_2: 'CurrentVolumeAllocationIsComplete', Facts: f.CurrentVolumeAllocationIsComplete },
    { Name_2: 'TheOutlineExists', Facts: f.TheOutlineExists },
    { Name_2: 'PlanningTimelineExists', Facts: f.PlanningTimelineExists },
    { Name_2: 'RecentWindowExists', Facts: f.RecentWindowExists },
    { Name_2: 'TheWindowHasAccessibleEntries', Facts: f.TheWindowHasAccessibleEntries },
  ] as const
  const Suggestions: DesignPosition = (() => {
    if (!f.BookstoreExists || !f.IdeaFreeze) return 'inspiration stage'
    if (!f.ContractPart6HasBeenConfirmed || contentMissing('The work sets the tone')) return 'The work sets the tone'
    if (!f.TheMinimumModuleOfWorldBookIsEnough || contentMissing('world building')) return 'world building'
    if (!f.TheCurrentStageOfTheSkeletonHasBeenConfirmed || contentMissing('StorySkeleton')) return 'StorySkeleton'
    if (!f.CurrentVolumeAllocationIsComplete || contentMissing('VolumeLayout')) return 'VolumeLayout'
    if (!f.TheOutlineExists || !f.PlanningTimelineExists || !f.RecentWindowExists || !f.TheWindowHasAccessibleEntries || contentMissing('Current volume plan')) {
      return 'Current volume plan'
    }
    return 'Ready to write'
  })()
  return { FactualItem, Suggestions, ContentIssues }
}

export function scanDesign(root: string, Volume = 1): DesignFacts {
  const ContentIssues: DesignContentIssue[] = []
  const sections = (text: string | null, relative: string, names: readonly string[], stage: DesignPosition) => {
    const parts = parseDesignContent(text ?? '')
    for (const name of names) {
      const hits = parts.filter(part => part.Name_2 === name)
      const states = new Set(hits.map(part => part.Status))
      const Question = hits.length === 0 ? 'Missing branch' : states.size > 1 ? 'status conflict' : hits.some(part => !part.ThereIsContent) ? 'Missing content' : undefined
      if (Question) ContentIssues.push({ Path: relative, Branch: name, Question, Stage: stage })
    }
  }
  const BookstoreExists = BOOK_MARKERS.some((d) => exists(path.join(root, d)))
  const IdeaFreeze = readText(root, paths.IdeaSnapshot()) !== null

  const ContractDocument = readText(root, paths.Contract())
  const ContractPart6HasBeenConfirmed = ContractDocument !== null && allLabeledConfirmed(parseLabeledStates(ContractDocument), ContractPartSix)
  sections(ContractDocument, paths.Contract(), ContractPartSix, 'The work sets the tone')

  const Statement = readText(root, 'world book/module declaration.md')
  const TheMinimumModuleOfWorldBookIsEnough = Statement !== null && WorldBookMinimalModule.every((Name) =>
    Statement.includes(Name) && moduleHasConfirmedEntry(root, Name),
  )
  for (const module of WorldBookMinimalModule) {
    const dir = path.join(root, 'world book', module)
    const empty: string[] = []
    let hasContent = false
    let names: string[] = []
    try { names = fs.readdirSync(dir) } catch { /* Missing module is already a false fact. */ }
    for (const name of names.filter(name => name.endsWith('.md'))) {
      const relative = `world book/${module}/${name}`
      const doc = parseDocument(readText(root, relative) ?? '')
      if (!doc.ok || doc.data.fields['Status'] !== 'Confirmed') continue
      if (hasDesignContent(doc.data.body)) hasContent = true
      else empty.push(relative)
    }
    if (!hasContent) for (const relative of empty) ContentIssues.push({ Path: relative, Branch: module, Question: 'Missing content', Stage: 'world building' })
  }

  const SkeletonText = readText(root, paths.StorySkeleton())
  const SkeletonDivision = parseDesignContent(SkeletonText ?? '')
  const TheCurrentStageOfTheSkeletonHasBeenConfirmed = SkeletonSCurrentNecessaryDivision.every(name => {
    const hits = SkeletonDivision.filter(part => part.Name_2 === name)
    return hits.length > 0 && hits.every(part => part.Status === 'Confirmed')
  })
  for (const name of StorySkeletonNineParts) {
    const hits = SkeletonDivision.filter(part => part.Name_2 === name)
    const states = new Set(hits.map(part => part.Status))
    const required = SkeletonSCurrentNecessaryDivision.includes(name)
    const Question = hits.length === 0 ? 'Missing branch'
      : states.size > 1 ? 'status conflict'
        : hits.some(part => !['Confirmed', 'Tentative', 'LeaveBlank'].includes(part.Status ?? '')) ? 'Invalid status'
          : hits.some(part => !part.ThereIsContent && (required || part.Status === 'Confirmed')) ? 'Missing content' : undefined
    if (Question) ContentIssues.push({ Path: paths.StorySkeleton(), Branch: name, Question, Stage: 'StorySkeleton' })
  }

  const DividedIntoVolumes = readText(root, paths.VolumeLayout())
  const allocations = parseVolumeAllocations(DividedIntoVolumes ?? '').filter(item => item.Volume === Volume)
  const CurrentVolumeAllocationIsComplete = allocations.some(a => a.ValidStatus === 'Confirmed')
  const volumeParts = parseDesignContent(DividedIntoVolumes ?? '')
  for (const row of allocations) {
    const name = row.Name_2.replace(/\s*[[(].+?[〕)]\s*$/, '').trim()
    const part = volumeParts.find(part => part.Name_2 === name)
    const Question = row.Conflict ? 'status conflict' : part?.ThereIsContent ? undefined : 'Missing content'
    if (Question) ContentIssues.push({ Path: paths.VolumeLayout(), Branch: name, Question, Stage: 'VolumeLayout' })
  }

  const TheOutlineExists = readText(root, paths.Outline(Volume)) !== null
  sections(readText(root, paths.Outline(Volume)), paths.Outline(Volume), ['narrative structure'], 'Current volume plan')
  const MissingParagraphInOutline: string[] = []
  if (TheOutlineExists) {
    const volumeText = readText(root, paths.Outline(Volume)) ?? ''
    const titles = new Set<string>()
    for (const line of volumeText.split(/\r?\n/)) {
      const m = /^##\s+(.+?)\s*$/.exec(line.trim())
      if (m !== null) titles.add((m[1] ?? '').replace(/\s*[[(](?:Confirmed|Leave blank|Tentative)[〕)]\s*$/, '').trim())
    }
    for (const name of ['narrative structure', 'arc', 'Clues advance', 'CashOutAtTheEndOfTheRoll']) {
      if (!titles.has(name)) MissingParagraphInOutline.push(name)
    }
  }
  for (const name of MissingParagraphInOutline.filter(name => name !== 'narrative structure')) ContentIssues.push({ Path: paths.Outline(Volume), Branch: name, Question: 'Missing branch', Stage: 'Current volume plan' })
  const planText = readText(root, paths.PlanningTimeline(Volume))
  const PlanningTimelineExists = planText !== null
  if (planText !== null && !hasDesignContent(planText.replace(/〔(?:Confirmed|Tentative)〕/g, ''))) {
    ContentIssues.push({ Path: paths.PlanningTimeline(Volume), Branch: 'PlanningTimeline', Question: 'Missing content', Stage: 'Current volume plan' })
  }
  const WindowText = readText(root, paths.RecentWindow(Volume))
  const RecentWindowExists = WindowText !== null
  const TheWindowHasAccessibleEntries = WindowText !== null && parseWindow(WindowText).some((e) => isWindowEntryReady(e.state))

  return {
    BookstoreExists,
    IdeaFreeze,
    ContractPart6HasBeenConfirmed,
    TheMinimumModuleOfWorldBookIsEnough,
    TheCurrentStageOfTheSkeletonHasBeenConfirmed,
    CurrentVolumeAllocationIsComplete,
    TheOutlineExists,
    MissingParagraphInOutline,
    PlanningTimelineExists,
    RecentWindowExists,
    TheWindowHasAccessibleEntries,
    ContentIssues,
  }
}

/** Volume layout volume row allocation entries(Task21, B2/F21-3):row levelmarkNotePriority,missingmarkNoteinheritanceBelongSection,allNoneruleMissing. */
export interface VolumeAllocation {
  readonly Volume: number
  /** The original name of the volume(Such as「Volume 2·copyRight(Jiangzhou Fucheng,3 case/15 Chapter)"). */
  readonly Name_2: string
  readonly RowLevelStatus: string | null
  readonly SectionStatus: string | null
  /** row level ?? bar level;Do nothing null(Missing,Not counted as confirmed);Conflict is always null. */
  readonly ValidStatus: string | null
  /** Samevolumemultiple linesmutually exclusive,orformalallocatesegmentwithrow level statusContradiction:Report a conflict,not silentputOK. */
  readonly Conflict?: boolean
}

/** Acceptable row levels for row confirmation thresholds/Section level status words(Plan family basic state;Missing is not confirmed by default). */
const ALLOCATION_STATES = new Set(['Confirmed', 'Tentative', 'LeaveBlank', 'Leave blank'])

interface AllocationRow {
  readonly Volume: number
  readonly Name_2: string
  readonly RowLevelStatus: string | null
  readonly SectionStatus: string | null
}

/**
 * Volume layout volume row analysis(scanDesign with scanDesignDetail Same caliber,Task21 B2/F21-3):
 * Only recognize "story stage assignment"Sectionof rolls--The existence of this section means the strict scope(even if empty),The lines in other sections will not be counted.;
 * Inherit only annotations from this section,NocanfromDon'tofSectionorNestedTitleborrowStatus.
 * Samevolumeappearvalid statusmutually exclusiveofmultiple linesallocate,orformalsegmentwithexplicitrow levelContradiction → conflict(valid status=null).
 */
export function parseVolumeAllocations(DividedIntoVolumes: string): readonly VolumeAllocation[] {
  const sectionRe = /^\s*#{1,6}\s+(.+?)\s*(?:[[(]\s*(.+?)\s*[〕)])?\s*$/
  const rowRe = /^\s*-\s+(volume\s*(?:\d+|[One, two, three, four, five, six, seven, eight, ninety taels]+))(?:[·\s::[((]|$)(.*)$/i
  const tailStateRe = /[[(]\s*([^〔〕()()]+?)\s*[〕)]\s*$/
  interface Section {
    readonly name: string
    readonly state: string | null
    readonly rows: AllocationRow[]
  }
  const sections: Section[] = []
  const preambleRows: AllocationRow[] = []
  let current: Section | null = null
  let fence: { mark: string; length: number } | undefined
  const visible = DividedIntoVolumes.replace(/<!--[\s\S]*?(?:-->|$)/g, comment => comment.replace(/[^\r\n]/g, ''))
  for (const line of visible.split('\n')) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
    if (fence) {
      if (marker && marker[1]![0] === fence.mark && marker[1]!.length >= fence.length && !marker[2]!.trim()) fence = undefined
      continue
    }
    if (marker) { fence = { mark: marker[1]![0]!, length: marker[1]!.length }; continue }
    const section = sectionRe.exec(line.trim())
    if (section !== null) {
      const state = section[2]?.trim()
      current = { name: section[1]!.trim(), state: state !== undefined && ALLOCATION_STATES.has(state) ? (state === 'Leave blank' ? 'LeaveBlank' : state) : null, rows: [] }
      sections.push(current)
      continue
    }
    const row = rowRe.exec(line)
    if (row === null) continue
    const numeral = row[1]!.replace(/^volume\s*/i, '')
    const Volume = /^\d+$/.test(numeral) ? Number(numeral) : CN_NUMERAL[numeral]
    if (Volume === undefined) continue
    const tail = tailStateRe.exec(row[2] ?? '')
    const tailState = tail?.[1]?.trim()
    const RowLevelStatus = tailState !== undefined && ALLOCATION_STATES.has(tailState) ? (tailState === 'Leave blank' ? 'LeaveBlank' : tailState) : null
    const entry: AllocationRow = { Volume, Name_2: line.trim().replace(/^-\s+/, ''), RowLevelStatus, SectionStatus: current?.state ?? null }
    if (current === null) preambleRows.push(entry)
    else current.rows.push(entry)
  }
  const formal = sections.filter((s) => s.name === 'story stage assignment')
  const counted: readonly AllocationRow[] = formal.length > 0
    ? formal.flatMap(section => section.rows)
    : [...preambleRows, ...sections.flatMap((s) => s.rows)].filter((r) => r.RowLevelStatus !== null)
  const byVol = new Map<number, AllocationRow[]>()
  for (const r of counted) {
    const list = byVol.get(r.Volume) ?? []
    list.push(r)
    byVol.set(r.Volume, list)
  }
  const out: VolumeAllocation[] = []
  for (const [Volume, rows] of [...byVol.entries()].sort((a, b) => a[0] - b[0])) {
    const states = new Set(rows.map((r) => r.RowLevelStatus ?? r.SectionStatus))
    const levelConflict = formal.length > 0 && rows.some(row => row.RowLevelStatus !== null && row.SectionStatus !== null && row.RowLevelStatus !== row.SectionStatus)
    if (states.size > 1 || levelConflict) {
      for (const r of rows) out.push({ Volume, Name_2: r.Name_2, RowLevelStatus: r.RowLevelStatus, SectionStatus: r.SectionStatus, ValidStatus: null, Conflict: true })
    } else {
      for (const r of rows) out.push({ Volume, Name_2: r.Name_2, RowLevelStatus: r.RowLevelStatus, SectionStatus: r.SectionStatus, ValidStatus: r.RowLevelStatus ?? r.SectionStatus })
    }
  }
  return out
}

/** Share the same actionable conflict explanation between preparation and inspection. */
export function volumeAllocationConflict(text: string): string | undefined {
  const rows = parseVolumeAllocations(text).filter(row => row.Conflict)
  if (!rows.length) return undefined
  const details = [...new Set(rows.map(row => `Volume${pad(row.Volume)}(Roll:${row.RowLevelStatus ?? 'Not labeled'};Section:${row.SectionStatus ?? 'Not labeled'})`))]
  return `Status annotation for conflicting volume layouts:${details.join(',')}. Please check the sections, volume lines and duplicates in the same volume; when the status of each volume is different, the section does not need to mark the status, and the volume line will declare it separately.`
}

/** `- Name [Status〕` or `## Name [Status〕`. */
export function parseLabeledStates(text: string): ReadonlyArray<{ name: string; state: string }> {
  const out: Array<{ name: string; state: string }> = []
  for (const line of text.split('\n')) {
    const list = /^\s*-\s+(.+?)\s*[[(]\s*(.+?)\s*[〕)]\s*$/.exec(line)
    if (list) {
      out.push({ name: list[1]!.trim(), state: list[2]!.trim() })
      continue
    }
    const heading = /^\s*#{1,6}\s+(.+?)\s*[[(]\s*(.+?)\s*[〕)]\s*$/.exec(line)
    if (heading) out.push({ name: heading[1]!.trim(), state: heading[2]!.trim() })
  }
  return out
}

function allLabeledConfirmed(entries: ReadonlyArray<{ name: string; state: string }>, required: readonly string[]): boolean {
  return required.every((name) => entries.some((e) => e.name === name && e.state === 'Confirmed'))
}

function moduleHasConfirmedEntry(root: string, Module: string): boolean {
  const dir = path.join(root, 'world book', Module)
  let names: string[]
  try { names = fs.readdirSync(dir) } catch { return false }
  return names.some((name) => {
    if (!name.endsWith('.md')) return false
    const text = readText(root, path.posix.join('world book', Module, name).replace(/\\/g, '/'))
    if (text === null) return false
    const r = parseDocument(text)
    return r.ok && r.data.fields['Status'] === 'Confirmed'
  })
}

function readText(root: string, rel: string): string | null {
  try {
    return fs.readFileSync(path.join(root, rel), 'utf-8')
  } catch {
    return null
  }
}

function exists(abs: string): boolean {
  try {
    return fs.existsSync(abs)
  } catch {
    return false
  }
}
