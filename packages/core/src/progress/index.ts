/**
 * Book level progress and status screen(B Task,2026-08-29):
 * a principle--What can be calculated is calculated now,onlywrite"Forget itNooutComeof".artifactStatus/count/Chapter progress will be calculated in real time,
 * There are only two items on the market:Notes to be added and conclusions on deviations(book memory,Old author entriesrestrictedCompatible).
 * Book level progress card cannot be entered context;by the Lord Agent inchooseFinishedbook,moveSetplansidenodebeforeexplicitQuery.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { writeFileAtomic } from '../repo/atomic'
import { parseDocument } from '../repo/frontmatter'
import { pad, paths } from '../repo/paths'
import { canonicalizeChapterKeys, listChapters, parseWindow, scanChapter, type ChapterKey } from '../derive/scan'
import { deriveChapterFacts } from '../derive/derive'
import { parseLabeledStates, parseVolumeAllocations, ContractPartSix, StorySkeletonNineParts, LayoutInEightVolumes } from '../derive/design'
import { isWindowEntryReady } from '../derive/states'
import { scanDesign, type DesignContentIssue } from '../derive/design'
import { hasDesignContent, parseDesignContent } from '../design/content'
import type { LastCommitResult } from '../commit/history'
import { bookWriter } from '../repo/atomic'

export interface DesignPartDetail {
  readonly Name_2: string
  readonly Status: string
  readonly ToBeReplenished: readonly string[]
  /** Mark "Confirmed"ButonlyStatusmarkNote,NoText(StatuslabelLeave it as is,contentfactsginsengwithreadySuggestions). */
  readonly NoContent?: true
}

export interface DesignDocDetail {
  readonly Path: string
  readonly Branch: readonly DesignPartDetail[]
}

export interface VolumePlanDetail {
  readonly RollNumber: number
  readonly Outline: readonly DesignPartDetail[]
  readonly PlanningTimeline: { readonly CoverTo: string | null; readonly NumberOfEntries: number }
  readonly RecentWindow: { readonly Entry: readonly { readonly Name_2: string; readonly Status: string }[]; readonly Margin: number }
}

export interface WorldbookModuleDetail {
  readonly Name_2: string
  readonly NumberOfEntries: number
  readonly NumberOfConfirmed: number
  /** Confirmed entry name with empty body(Prompt only,Does not affect the confirmed number). */
  readonly NoText?: readonly string[]
}

export interface ChapterProgress {
  readonly Finalized: readonly { readonly Volume: number; readonly Chapter: number; readonly ChapterName: string }[]
  readonly ActiveChapter: ChapterKey | null
}

export interface DesignDetail {
  readonly ContentIssues?: readonly DesignContentIssue[]
  readonly Contract: DesignDocDetail
  readonly Skeleton: DesignDocDetail
  readonly DivideIntoVolumes: DesignDocDetail & { readonly Volumes_2: readonly { readonly RollNumber: number; readonly Status: string }[] }
  readonly VolumePlanning: readonly VolumePlanDetail[]
  readonly WorldBook: {
    readonly DeclaredModule: readonly string[]
    readonly ModuleNotDeclared: readonly string[]
    readonly EachModule: readonly WorldbookModuleDetail[]
  }
  readonly ChapterProgress: ChapterProgress
}

function readText(root: string, rel: string): string | null {
  try {
    return fs.readFileSync(path.join(root, rel), 'utf-8')
  } catch {
    return null
  }
}

/**
 * Parse a document:Each labeled item(##/###/`- Name [Status〕`)hanging behind `To be replenished:` OK,andjudge "No content".
 * content area:Heading sections extend to the next sibling or higher level heading,The title of the stateless annotation also truncates the range.;
 * Branch the list until the next annotated entry or title,`Name:Description` formulaOKwithintextalsoCalculatecontent.
 * Empty subtitle,HTML Comments and `To be replenished:` Notes do not count as content;Divide into volumesvolumeOKstill belongsTitleofcontent.
 */
function parseDocDetail(text: string): DesignPartDetail[] {
  return parseDesignContent(text).flatMap(part => part.Status === undefined ? [] : [{
    Name_2: part.Name_2, Status: part.Status, ToBeReplenished: part.ToBeReplenished,
    ...(part.Status === 'Confirmed' && !part.ThereIsContent ? { NoContent: true as const } : {}),
  }])
}

function walkFiles(dir: string, fn: (abs: string) => void): void {
  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const e of entries) {
    const abs = path.join(dir, e.name)
    if (e.isDirectory()) walkFiles(abs, fn)
    else if (e.isFile()) fn(abs)
  }
}

/** Design side detailed scan(Current calculation,Not placing the order);All vocabulary and paths reuse existing definitions,NoSet up separatelyNo.twoset. */
export function scanDesignDetail(bookRoot: string, volume?: number): DesignDetail {
  const selection = selectCurrentVolume(bookRoot)
  const Volume = volume ?? (selection.kind === 'active' ? selection.Volume : selection.kind === 'planning' ? (selection.CompletedVolume ?? selection.PlanningVolume) : 1)
  const ContractDocument = readText(bookRoot, paths.Contract())
  const SkeletonText = readText(bookRoot, paths.StorySkeleton())
  const DividedIntoVolumes = readText(bookRoot, paths.VolumeLayout())

  // Contract divisions are given in six full quantities(Not yetwriteofMinistry logo "Leave blank"),skeleton/Divide into volumespressactualmarkNoteOK.
  const ContractAnnotation = new Map(parseDocDetail(ContractDocument ?? '').map((p) => [p.Name_2, p]))
  const ContractDivision: DesignPartDetail[] = ContractDocument === null ? [] : ContractPartSix.map((n) => {
    const hit = ContractAnnotation.get(n)
    return hit ?? { Name_2: n, Status: 'LeaveBlank', ToBeReplenished: [] }
  })

  // Volume row allocation and scanDesign The same analytical caliber:formalsegment/row levelcontradictory newspaperconflict,missingmarkNoteinheritanceSection,MissingNonewspaperConfirmed;
  // Samevolumeconflict reporting「conflict",SamestateRepeatOKRemove duplicates.
  const Volumes_2: { RollNumber: number; Status: string }[] = []
  for (const a of parseVolumeAllocations(DividedIntoVolumes ?? '')) {
    const existing = Volumes_2.find((v) => v.RollNumber === a.Volume)
    if (existing !== undefined) {
      if (a.Conflict === true) existing.Status = 'Conflict'
      continue
    }
    Volumes_2.push({ RollNumber: a.Volume, Status: a.Conflict === true ? 'Conflict' : (a.ValidStatus ?? 'Missing') })
  }

  // Volume planning:Scan existing volume directories(No default, only view the current volume).
  const VolumePlanning: VolumePlanDetail[] = []
  const VolumePlanRoot = path.join(bookRoot, 'outline/Volume planning')
  let VolumeDirectory: string[] = []
  try {
    VolumeDirectory = fs.readdirSync(VolumePlanRoot).filter((n) => /^volume\d+$/.test(n)).sort()
  } catch {
    VolumeDirectory = []
  }
  for (const name of VolumeDirectory) {
    const RollNumber = Number(name.replace(/^volume/, ''))
    const VolumeOutline = readText(bookRoot, paths.Outline(RollNumber))
    const TimelineText = readText(bookRoot, paths.PlanningTimeline(RollNumber))
    const WindowText = readText(bookRoot, paths.RecentWindow(RollNumber))
    const TimelineEntry = TimelineText === null ? [] : parseLabeledStates(TimelineText)
    const WindowEntry = WindowText === null ? [] : parseWindow(WindowText)
    VolumePlanning.push({
      RollNumber,
      Outline: VolumeOutline === null ? [] : parseDocDetail(VolumeOutline),
      PlanningTimeline: {
        CoverTo: TimelineEntry.length === 0 ? null : TimelineEntry[TimelineEntry.length - 1]!.name,
        NumberOfEntries: TimelineEntry.length,
      },
      RecentWindow: {
        Entry: WindowEntry.map((e) => ({ Name_2: e.name, Status: e.state })),
        Margin: WindowEntry.filter((e) => isWindowEntryReady(e.state)).length,
      },
    })
  }

  // world book:Statement + directory scan.
  const Statement_2 = readText(bookRoot, 'world book/module declaration.md')
  const DeclaredModule = Statement_2 === null ? [] : (Statement_2.split('\n').map((l) => /^\s*[-#]\s*(.+?)\s*$/.exec(l)?.[1]?.trim() ?? '').filter((n) => n !== '' && !n.includes('[') && n !== 'module declaration'))
  let ModuleDirectory: string[] = []
  try {
    ModuleDirectory = fs.readdirSync(path.join(bookRoot, 'world book'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)
  } catch {
    ModuleDirectory = []
  }
  const ModuleNotDeclared = ModuleDirectory.filter((m) => !DeclaredModule.includes(m))
  const EachModule: WorldbookModuleDetail[] = ModuleDirectory.map((m) => {
    let names: string[] = []
    try {
      names = fs.readdirSync(path.join(bookRoot, 'world book', m)).filter((n) => n.endsWith('.md'))
    } catch {
      names = []
    }
    let NumberOfConfirmed = 0
    const NoText: string[] = []
    for (const n of names) {
      const text = readText(bookRoot, `world book/${m}/${n}`)
      const r = text === null ? { ok: false } as const : parseDocument(text)
      if (!r.ok || r.data.fields['Status'] !== 'Confirmed') continue
      NumberOfConfirmed++
      // Only the title line remains(The writer default text is `# Name`)That is, no text
      if (!hasDesignContent(r.data.body)) NoText.push(n.replace(/\.md$/, ''))
    }
    return { Name_2: m, NumberOfEntries: names.length, NumberOfConfirmed, ...(NoText.length === 0 ? {} : { NoText }) }
  })

  // Chapter progress:Scan the final catalog + Active chapter(The first unfinalized chapter).
  const Finalized: { Volume: number; Chapter: number; ChapterName: string }[] = []
  walkFiles(path.join(bookRoot, 'Finalize'), (abs) => {
    const m = /Finalize[\\/]volume(\d+)[\\/](\d+)-(.+)\.md$/.exec(abs)
    if (m) Finalized.push({ Volume: Number(m[1]), Chapter: Number(m[2]), ChapterName: m[3]! })
  })
  Finalized.sort((a, b) => a.Volume - b.Volume || a.Chapter - b.Chapter)
  const FinalCollection = new Set(Finalized.map((c) => `${c.Volume}/${c.Chapter}/${c.ChapterName}`))
  const ActiveChapter = canonicalizeChapterKeys(listChapters(bookRoot)).find((k) => !FinalCollection.has(`${k.Volume}/${k.Chapter}/${k.ChapterName}`)) ?? null

  return {
    ContentIssues: scanDesign(bookRoot, Volume).ContentIssues ?? [],
    Contract: { Path: paths.Contract(), Branch: ContractDivision },
    Skeleton: { Path: paths.StorySkeleton(), Branch: parseDocDetail(SkeletonText ?? '') },
    DivideIntoVolumes: { Path: paths.VolumeLayout(), Branch: parseDocDetail(DividedIntoVolumes ?? ''), Volumes_2 },
    VolumePlanning,
    WorldBook: { DeclaredModule, ModuleNotDeclared, EachModule },
    ChapterProgress: { Finalized, ActiveChapter },
  }
}

/** Notes line(Shared for writing and clearing). */
const PENDING_RE = /^\s*To be replenished[::]/

/**
 * Note writer to be added(Only those that cannot be calculated will be placed.):in relPath artifactof「Section name"Sectioningwithinwrite/clear `To be replenished:<text>` OK.
 * text null Indicates clearing all notes in this section(Clean up after patching).true sourceChange,Must go through tools(novel_note_pending)and design: Submit.
 */
function writePendingLocked(bookRoot: string, relPath: string, SectionName: string, Text: string | null):
  | { readonly ok: true; readonly relPath: string }
  | { readonly ok: false; readonly reason: string } {
  const text = readText(bookRoot, relPath)
  if (text === null) return { ok: false, reason: `Artifact does not exist:${relPath}` }
  const lines = text.split('\n')
  const escaped = SectionName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const heading = new RegExp(`^\\s*#{1,6}\\s+${escaped}\\s*$`)
  const labeled = new RegExp(`^\\s*#{0,6}\\s*-\\s+${escaped}\\s*[[(]`)
  const boundary = /^\s*(?:#{1,6}\s+.*|#{0,6}\s*-\s+.+\s*[[(].+\s*[〕)])\s*$/
  let start = -1
  for (const [i, line] of lines.entries()) {
    if (heading.test(line) || labeled.test(line)) {
      start = i
      break
    }
  }
  if (start === -1) return { ok: false, reason: `Artifact${relPath}"There are no sections in"${SectionName}"` }
  let end = lines.length
  for (let i = start + 1; i < lines.length; i++) {
    if (boundary.test(lines[i]!)) {
      end = i
      break
    }
  }
  const kept: string[] = []
  for (let i = 0; i < lines.length; i++) {
    if (i > start && i < end && PENDING_RE.test(lines[i]!)) continue
    kept.push(lines[i]!)
  }
  if (Text !== null && Text.trim() !== '') {
    const insertAt = Math.min(end, kept.length)
    kept.splice(insertAt, 0, `To be replenished:${Text.trim()}`)
  }
  writeFileAtomic(bookRoot, relPath, kept.join('\n'))
  return { ok: true, relPath }
}

export const writePending = bookWriter(writePendingLocked)

/** Display of last change:design(chNNNN)/finalization path → No.NNNNChapter;never submitted → Not submitted. */
function ChangeChapter(history: Readonly<Record<string, LastCommitResult>>, relPath: string): string {
  const h = history[relPath]
  if (h === undefined || !h.ok) return 'Not submitted'
  if (h.chapter !== null) return `No.${String(h.chapter.Chapter).padStart(4, '0')}Chapter`
  return 'Unbound chapter'
}

/**
 * Confirmed but empty Design Division and World Book entries(`contract·Subject matter and reader positioning`,`world book·Profile/Protagonist` shape).
 * markNotestillAuthor confirmedfacts;necessarycontentMissingbysharecontentChecklistimpact readinessSuggestions,farperiodlegalLeave blankNoblocking.
 */
export function listConfirmedEmpty(detail: DesignDetail): string[] {
  const out: string[] = []
  const doc = (label: string, parts: readonly DesignPartDetail[]) => {
    for (const p of parts) if (p.NoContent === true) out.push(`${label}·${p.Name_2}`)
  }
  doc('Contract', detail.Contract.Branch)
  doc('StorySkeleton', detail.Skeleton.Branch)
  doc('VolumeLayout', detail.DivideIntoVolumes.Branch)
  for (const vp of detail.VolumePlanning) doc(`Volume${pad(vp.RollNumber)}Outline`, vp.Outline)
  for (const m of detail.WorldBook.EachModule) for (const n of m.NoText ?? []) out.push(`world book·${m.Name_2}/${n}`)
  return out
}

/** Book-level progress card rendering(pure function:fixed input fixed output,without timestamp). */
export function renderBookProgress(
  detail: DesignDetail,
  history: Readonly<Record<string, LastCommitResult>>,
  PendingDeviation: readonly string[],
  NumberOfChaptersToBeChecked = 0,
  SuspectedSpaceOccupancyAwaitsVerification: readonly { Name_2: string; Source_2: string }[] = [],
): string {
  const lines: string[] = ['【Book Progress Card】', '']
  const NoContentCount = listConfirmedEmpty(detail).length
  if (NoContentCount > 0) {
    lines.push(`Confirmed but empty: ${NoContentCount} item(s) (marked "empty" below; status label only, no body — drafting cannot use this part of the design. Missing required design content affects readiness advice; verify the content issues below)`, '')
  }

  for (const issue of detail.ContentIssues ?? []) lines.push(`Design content:${issue.Path} · ${issue.Branch} · ${issue.Question}`)

  const part = (d: DesignDocDetail) => d.Branch.map((p) => `- ${p.Name_2}[${p.Status}〕${p.NoContent === true ? '(no content)' : ''}${p.ToBeReplenished.length > 0 ? `(To be replenished:${p.ToBeReplenished.join(';')})` : ''}|${ChangeChapter(history, d.Path)}`)

  lines.push(`Contract (${detail.Contract.Path})`, ...part(detail.Contract), '')
  lines.push(`Story skeleton (${detail.Skeleton.Path})`, ...part(detail.Skeleton), '')
  lines.push(`Volume layout (${detail.DivideIntoVolumes.Path})`, ...part(detail.DivideIntoVolumes))
  if (detail.DivideIntoVolumes.Volumes_2.length > 0) {
    lines.push(`Volumes:${detail.DivideIntoVolumes.Volumes_2.map((v) => `Volume${pad(v.RollNumber)}[${v.Status}〕`).join(',')}`)
  }
  lines.push('')

  for (const vp of detail.VolumePlanning) {
    lines.push(`Volume${pad(vp.RollNumber)}: Volume outline${vp.Outline.length}Festival|Plan Timeline${vp.PlanningTimeline.NumberOfEntries}Article (covers to:${vp.PlanningTimeline.CoverTo ?? 'Empty'})|Recent window margin ${vp.RecentWindow.Margin}${vp.RecentWindow.Margin <= 2 ? '(Bottom out, need to scroll to replenish)' : ''}`)
    for (const p of vp.Outline) {
      const notes = [...(p.NoContent === true ? ['NoContent'] : []), ...(p.ToBeReplenished.length > 0 ? [`To be replenished:${p.ToBeReplenished.join(';')}`] : [])]
      if (notes.length > 0) lines.push(`  - ${p.Name_2}(${notes.join(';')})`)
    }
  }
  lines.push('')

  lines.push('World Book:')
  for (const m of detail.WorldBook.EachModule) {
    lines.push(`  - ${m.Name_2}:${m.NumberOfEntries}Article(Confirmed ${m.NumberOfConfirmed}${m.NoText === undefined ? '' : `;No text:${m.NoText.join(',')}`})`)
  }
  if (detail.WorldBook.ModuleNotDeclared.length > 0) {
    lines.push(`  - Module not declared:${detail.WorldBook.ModuleNotDeclared.join(',')}(supplement world book/module declaration.md)`)
  }
  lines.push('')

  lines.push(`Chapter progress:Finalized ${detail.ChapterProgress.Finalized.length} Chapter(${detail.ChapterProgress.Finalized.map((c) => `Volume${pad(c.Volume)}No.${String(c.Chapter).padStart(4, '0')}Chapter`).join(',') || 'None'})`)
  if (detail.ChapterProgress.ActiveChapter !== null) {
    const k = detail.ChapterProgress.ActiveChapter
    lines.push(`Active Chapter: Vol.${pad(k.Volume)} No.${String(k.Chapter).padStart(4, '0')}Chapter ${k.ChapterName}`)
  }
  lines.push('')

  lines.push(`Pending deviations from this volume:${PendingDeviation.length} Article${PendingDeviation.length > 0 ? `(${PendingDeviation.join(';')})` : ''}`)
  for (const item of SuspectedSpaceOccupancyAwaitsVerification) lines.push(`Suspected template placeholders need to be checked:${item.Name_2}(${item.Source_2}); Please verify or complete the plan and the original text will not be automatically deleted.`)
  // Separate counting and reporting at chapter level to be verified(Task21, B1):Not included in deviations;No consumer shall report no deviation when it is not empty
  if (NumberOfChaptersToBeChecked > 0) lines.push(`The chapter level of this volume needs to be checked:${NumberOfChaptersToBeChecked} Article(pressChapter numberassociationSameChapter FactssupplyCheck,Any event in the same chapter does not mean the content is fulfilled)`)
  return lines.join('\n')
}

/**
 * Volume title/The number of chapters planned for this volume is clearly stated in the volume line.(Task19, F-002):read-only derivation,Not placing the order.
 * Take only `# outline` Titleofafter,first one `##` Mass row area before section;`No.NChapter` It's a chapter number reference
 * (Chapter numbers are consecutive throughout the book),Not a chapter number statement,Nocredited.Missing/Not parsable/Statement conflicts are returned null,
 * bycallSquareSuch asActual report "Completion status unknown",NoGuessComplete.
 */
function declaredVolumeChapters(VolumeOutline: string): number | null {
  const lines = VolumeOutline.split('\n')
  const block: string[] = []
  let seenTitle = false
  for (const line of lines) {
    if (/^\s*##\s/.test(line)) break
    if (/^\s*#\s/.test(line)) { seenTitle = true; continue }
    if (seenTitle && line.trim() !== '') block.push(line.trim())
  }
  const found = new Set<number>()
  for (const line of block) {
    const re = /(\d+)\s*Chapter/gi
    let m: RegExpExecArray | null
    while ((m = re.exec(line)) !== null) {
      if (/No\.\s*$/.test(line.slice(0, m.index))) continue
      const n = Number(m[1])
      if (n >= 1) found.add(n)
    }
  }
  return found.size === 1 ? [...found][0]! : null
}

function collectFinalized(bookRoot: string): { readonly Volume: number; readonly Chapter: number }[] {
  const Finalized: { Volume: number; Chapter: number }[] = []
  const walk = (dir: string): void => {
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      const abs = path.join(dir, e.name)
      if (e.isDirectory()) walk(abs)
      else {
        const m = /Finalize[\\/]volume(\d+)[\\/](\d+)-/.exec(abs)
        if (m) Finalized.push({ Volume: Number(m[1]), Chapter: Number(m[2]) })
      }
    }
  }
  walk(path.join(bookRoot, 'Finalize'))
  Finalized.sort((a, b) => a.Volume - b.Volume || a.Chapter - b.Chapter)
  return Finalized
}

/**
 * Current volume selection(Task21, B3):read only;Completion of fact and planning target fields,prohibitedsameroll numberGenerationtwowho.
 * activeChapterLine with bundle side scanDesign/This selector is shared by default reconciliation volumes,pressResponsibilitiesconsumption.
 */
export type CurrentVolumeSelection =
  | { readonly kind: 'active'; readonly Volume: number }
  | { readonly kind: 'planning'; readonly CompletedVolume: number | null; readonly PlanningVolume: number }
  | { readonly kind: 'empty' }

export function selectCurrentVolume(bookRoot: string): CurrentVolumeSelection {
  const FinalVolume = new Map<number, Set<number>>()
  for (const c of collectFinalized(bookRoot)) {
    const set = FinalVolume.get(c.Volume) ?? new Set<number>()
    set.add(c.Chapter)
    FinalVolume.set(c.Volume, set)
  }
  // Prepare roll:non-empty outline/planning timeline/window(any entry),Confirm detailsFile,YesidentifyidentityCandidate outline;Empty directoryNoplan.
  const PrepareRoll = new Set<number>()
  let VolumeDirectory: string[] = []
  try {
    VolumeDirectory = fs.readdirSync(path.join(bookRoot, 'outline/Volume planning')).filter((n) => /^volume\d+$/.test(n))
  } catch {
    VolumeDirectory = []
  }
  for (const name of VolumeDirectory) {
    const v = Number(name.replace(/^volume/, ''))
    const hasOutline = (readText(bookRoot, paths.Outline(v)) ?? '').trim() !== ''
    const hasTimeline = (readText(bookRoot, paths.PlanningTimeline(v)) ?? '').trim() !== ''
    const windowText = readText(bookRoot, paths.RecentWindow(v))
    const hasWindow = windowText !== null && parseWindow(windowText).length > 0
    let hasOutlineFiles = false
    try {
      hasOutlineFiles = fs.readdirSync(path.join(bookRoot, `outline/Volume planning/${name}/Chapter details`)).some((f) => f.endsWith('.md'))
    } catch { /* No detailed catalog */ }
    if (hasOutline || hasTimeline || hasWindow || hasOutlineFiles) PrepareRoll.add(v)
  }
  try {
    for (const f of fs.readdirSync(path.join(bookRoot, 'Draft area/Chapter details'))) {
      const m = /^volume(\d+)-(.+)\.md$/.exec(f)
      if (m !== null) PrepareRoll.add(Number(m[1]))
    }
  } catch { /* No candidate directory */ }
  const WindowReady = (v: number): boolean => {
    const t = readText(bookRoot, paths.RecentWindow(v))
    return t !== null && parseWindow(t).some((e) => isWindowEntryReady(e.state))
  }
  // Complete the proof inheritance task19rules:The outline of the volume is clear and the number of chapters is readable and the volume has been revised and the number of revisions has reached;unknown/conflictNoCalculateComplete.
  const CertificateCompleted = (v: number): boolean => {
    const VolumeOutline = readText(bookRoot, paths.Outline(v))
    if (VolumeOutline === null) return false
    const NumberOfPlannedChapters = declaredVolumeChapters(VolumeOutline)
    if (NumberOfPlannedChapters === null) return false
    return (FinalVolume.get(v)?.size ?? 0) >= NumberOfPlannedChapters
  }
  if (FinalVolume.size > 0) {
    const C = Math.max(...FinalVolume.keys())
    if (!CertificateCompleted(C)) return { kind: 'active', Volume: C }
    const N = C + 1
    if (WindowReady(N)) return { kind: 'active', Volume: N }
    return { kind: 'planning', CompletedVolume: C, PlanningVolume: N }
  }
  if (PrepareRoll.size > 0) {
    const P = Math.min(...PrepareRoll)
    if (WindowReady(P)) return { kind: 'active', Volume: P }
    return { kind: 'planning', CompletedVolume: null, PlanningVolume: P }
  }
  return { kind: 'empty' }
}

/**
 * every round context The light way to lose weight(stage 5):onlyPositioning「current volume"ofActive chapter,Run only for this chapter
 * scanChapter + deriveChapter;Noreadledger,NorunReconciliation,Noscanwhole book.
 * 「current volume"by selectCurrentVolume given(B3);In-volume logic(Contains tasks19bottom three states)unchanged.
 */
export function activeChapterLine(bookRoot: string):
  | { readonly ok: true; readonly Volume: number; readonly Chapter: number; readonly ChapterName: string; readonly Location: string; readonly OK: string }
  | { readonly ok: true; readonly OK: string; readonly Empty: true }
  | { readonly ok: false; readonly reason: string } {
  const Finalized = collectFinalized(bookRoot)
  const selection = selectCurrentVolume(bookRoot)
  if (selection.kind === 'empty') return { ok: true, OK: 'No chapters planned yet (start from the volume layout and recent window).', Empty: true }
  if (selection.kind === 'planning') {
    if (selection.CompletedVolume !== null) {
      return { ok: true, OK: `Volume ${pad(selection.CompletedVolume)} fully complete; Volume ${pad(selection.PlanningVolume)} pending planning (window not ready or no materials).`, Empty: true }
    }
    return { ok: true, OK: `Volume${pad(selection.PlanningVolume)} Not open yetwrite,WaitCompleteplanningandConfirmwindow.`, Empty: true }
  }
  const CurrentVolume = selection.Volume

  // Scan only the current volume:window entry + Chapter details + Finalize.
  const keys: ChapterKey[] = []
  const WindowText = readText(bookRoot, paths.RecentWindow(CurrentVolume))
  if (WindowText !== null) {
    for (const e of parseWindow(WindowText)) {
      if (e.state === 'Consumed' || e.state === 'Expired') continue
      keys.push({ Volume: CurrentVolume, Chapter: 0, ChapterName: e.name })
    }
  }
  let DetailedOutline: string[] = []
  try {
    DetailedOutline = fs.readdirSync(path.join(bookRoot, `outline/Volume planning/volume${pad(CurrentVolume)}/Chapter details`))
  } catch {
    DetailedOutline = []
  }
  for (const name of DetailedOutline) {
    const m = /^(\d+)-(.+)\.md$/.exec(name)
    if (m) keys.push({ Volume: CurrentVolume, Chapter: Number(m[1]), ChapterName: m[2]! })
  }
  for (const c of Finalized.filter((c) => c.Volume === CurrentVolume)) {
    keys.push({ Volume: CurrentVolume, Chapter: c.Chapter, ChapterName: '' })
  }
  // Finalization key requires chapter name,from canonical Borrow from the collection:Direct reuse listChapters ofcurrent volumekeysupplement.
  for (const k of listChapters(bookRoot)) {
    if (k.Volume === CurrentVolume && k.Chapter > 0) keys.push(k)
  }

  const FinalCollection = new Set(Finalized.filter((c) => c.Volume === CurrentVolume).map((c) => `${c.Chapter}`))
  const merged = canonicalizeChapterKeys(keys).filter((k) => !FinalCollection.has(`${k.Chapter}`))
  const active = merged.find((k) => k.Chapter > 0) ?? merged[0]
  if (active === undefined) {
    // Window bottoms out(F-002,Task19):All window entries have been consumed/Expirednot equal toBenvolumeComplete.
    // Comparison of the number of chapters in this volume clearly stated only according to the volume line and the number of chapters in this volume without redraft;Can't read/conflictSuch asrealReport unknown.
    const VolumeOutline = readText(bookRoot, paths.Outline(CurrentVolume))
    const NumberOfPlannedChapters = VolumeOutline === null ? null : declaredVolumeChapters(VolumeOutline)
    const NumberOfFinalDraftsOfThisVolume = new Set(Finalized.filter((c) => c.Volume === CurrentVolume).map((c) => c.Chapter)).size
    if (NumberOfPlannedChapters !== null && NumberOfFinalDraftsOfThisVolume >= NumberOfPlannedChapters) {
      return { ok: true, OK: `Volume${pad(CurrentVolume)}All chapters have been completed and you can move on to planning for the next volume.`, Empty: true }
    }
    if (NumberOfPlannedChapters !== null) {
      return { ok: true, OK: `Volume${pad(CurrentVolume)} Finalized ${NumberOfFinalDraftsOfThisVolume} Chapter,There are no entries in the recent window,firstrolling supplement(outline ${NumberOfPlannedChapters} Chapter)`, Empty: true }
    }
    return { ok: true, OK: `Volume${pad(CurrentVolume)} There are no entries in the recent window,BenvolumeCompletion status unknown,pleaseCheckoutlineafterrolling supplement`, Empty: true }
  }
  const facts = scanChapter(bookRoot, active)
  const Link = deriveChapterFacts(facts).Suggestions.Link
  return {
    ok: true,
    Volume: active.Volume,
    Chapter: active.Chapter,
    ChapterName: active.ChapterName,
    Location: Link,
    OK: `Volume${pad(active.Volume)} No.${String(active.Chapter).padStart(4, '0')}Chapter ${active.ChapterName} · ${Link}`,
  }
}
