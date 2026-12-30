/**
 * Book warehouse scan:fromFilecollect「Chapterfacts"supplyStatusDerivation(Format specification §8 input side).
 * Read-only files and status annotations--The artifacts in the draft area are not used as the source of status.(D31/D48/D56).
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { parseDocument } from '../repo/frontmatter'
import { MACHINE_SCHEMA_VERSION, parseMachineJson } from '../repo/schema'
import { isWindowEntryReady } from './states'
import { draftHashOf, reviewInputFingerprintOf, reviewRecordHashOf, storedDisposition } from '../evidence/record'
import { chapterNo, normalizeChapterName } from '../repo/paths'
import { materialReviewIdentity } from '../assembly/read'
import { isDraftMarkdownFile } from '../repo/drafts'
import { chapterLengthIdentity, readChapterLength } from '../design/chapter-length'

export interface ChapterKey {
  readonly Volume: number
  readonly Chapter: number
  readonly ChapterName: string
}

export interface ChapterFacts {
  readonly key: ChapterKey
  /** There are items in the recent window that can be entered into details(derivation line 1). */
  readonly WindowReady: boolean
  /** There are candidate outlines in the draft area(OK 2). */
  readonly CandidateOutline: boolean
  /** The true source area has confirmed details(OK 3). */
  readonly ConfirmDetails: boolean
  /** Material package status(null=No package;OK 3/4). */
  readonly MaterialPackageStatus: string | null
  /** There is a draft(OK 5). */
  readonly ThereIsADraft: boolean
  /** The only manuscript to be reviewed(OK 6). */
  readonly TheOnlyManuscriptToBeReviewed: boolean
  /** The current round of audit records exists(OK 7). */
  readonly HaveAuditRecords: boolean
  /** Exact current record bytes; optional for old callers constructing facts. */
  readonly AuditRecordHash?: string
  /** The review is completed and each issue has a disposition status(OK 8).F5:StillMustevidenceHashwithcurrentmanuscriptmatch. */
  readonly ReviewCompleted: boolean
  /** F5:The review evidence does not match the hash of the current manuscript to be reviewed.(or a record without a hash)=Evidence expired. */
  readonly AuditEvidenceExpired: boolean
  /** Complete package to be finalized(OK 9). */
  readonly CompletePackageToBeFinalized: boolean
  /** ruling:Approved/Returned/null(OK 9/10). */
  readonly Ruling: 'Approved' | 'Returned' | null
  /** The final chapter document is at(OK 11). */
  readonly Finalized: boolean
  /** overlay mark:Detailed outline/Draft needs review(Format specification §8 overlay mark). */
  readonly RequiresReviewMark: readonly string[]
}

function readText(root: string, rel: string): string | null {
  try {
    return fs.readFileSync(path.join(root, rel), 'utf-8')
  } catch {
    return null
  }
}

/** Recent window analysis:`- <Name> [Status〕` Line style(Readable and parsable by the author). */
export function parseWindow(text: string): ReadonlyArray<{ name: string; state: string }> {
  const out: Array<{ name: string; state: string }> = []
  for (const line of text.split('\n')) {
    const m = /^\s*-\s+(.+?)\s*[[(]\s*(.+?)\s*[〕)]\s*$/.exec(line)
    if (m) out.push({ name: m[1]!, state: m[2]! })
  }
  return out
}

/** Audit records(Draft area/review/*.json):Completestate,questionDisposewithmodulestate. */
interface ReviewRecord {
  readonly Complete?: boolean
  readonly Question?: ReadonlyArray<{ Dispose?: string; DispositionStatus?: string }>
  readonly Module?: Readonly<Record<string, { readonly Complete?: boolean; readonly ToBeWrittenBack?: boolean }>>
  /** F5:Hash of the text of the manuscript under review;a missing hash counts as evidence expired. */
  readonly ReviewHash?: string
  readonly ReadingFingerprints?: string
  readonly Plan?: unknown
}

function issueDisposition(p: { readonly Dispose?: string; readonly DispositionStatus?: string }): string {
  return storedDisposition(p)
}

function parseReview(text: string | null): ReviewRecord | null {
  if (text === null) return null
  const r = parseMachineJson(text, MACHINE_SCHEMA_VERSION)
  if (!r.ok) return {} // Exists but parsing failed--viewfor「There is a record,Not completed"(B4:Not worthy of nothing)
  return r.data as ReviewRecord
}

const PendingDraftPackageDocument = ['Checklist.json', 'Text.md', 'change of facts.md', 'Timeline changes.md', 'Ledger changes.md', 'Chapter summary.md', 'volume reconciliation.md', 'Book layer memory candidate.md'] as const

export function scanChapter(root: string, key: ChapterKey): ChapterFacts {
  const { Volume, Chapter, ChapterName } = key
  const VolumeNN = String(Volume).padStart(2, '0')

  const WindowText = readText(root, `outline/Volume planning/volume${VolumeNN}/recent window.md`)
  const WindowReady = WindowText !== null && parseWindow(WindowText).some((e) => isWindowEntryReady(e.state))

  const CandidateArticle = readText(root, `Draft area/Chapter details/volume${VolumeNN}-${ChapterName}.md`)
  const CandidateOutline = CandidateArticle !== null && stateOf(CandidateArticle) === 'Candidate'

  const ConfirmationDocument = readText(root, `outline/Volume planning/volume${VolumeNN}/Chapter details/${chapterNo(Chapter)}-${ChapterName}.md`)
  const ConfirmDetails = ConfirmationDocument !== null && stateOf(ConfirmationDocument) === 'Confirmed'

  const MaterialList = readText(root, `Draft area/Material package/volume${VolumeNN}-${ChapterName}/Material list.json`)
  let MaterialPackageStatus: string | null = null
  if (MaterialList !== null) {
    const r = parseMachineJson(MaterialList, MACHINE_SCHEMA_VERSION)
    MaterialPackageStatus = r.ok && typeof r.data['Status'] === 'string' ? r.data['Status'] : 'Assembling'
  }

  const DraftDirectory = path.join(root, `Draft area/draft/volume${VolumeNN}-${ChapterName}`)
  let ThereIsADraft = false
  let TheOnlyManuscriptToBeReviewed = false
  let TheOnlyTextOfTheManuscriptToBeReviewed: string | null = null
  if (fs.existsSync(DraftDirectory) && fs.statSync(DraftDirectory).isDirectory()) {
    const drafts = fs.readdirSync(DraftDirectory).filter(isDraftMarkdownFile)
    ThereIsADraft = drafts.length > 0
    const PendingTrial = drafts.filter((f) => {
      const doc = parseDocument(fs.readFileSync(path.join(DraftDirectory, f), 'utf-8'))
      return doc.ok && doc.data.fields['Role'] === 'ManuscriptToBeReviewed'
    })
    TheOnlyManuscriptToBeReviewed = PendingTrial.length === 1
    if (TheOnlyManuscriptToBeReviewed) {
      const doc = parseDocument(fs.readFileSync(path.join(DraftDirectory, PendingTrial[0]!), 'utf-8'))
      TheOnlyTextOfTheManuscriptToBeReviewed = doc.ok ? doc.data.body : null
    }
  }

  const ReviewDocument = readText(root, `Draft area/review/volume${VolumeNN}-${ChapterName}.json`)
  const Review = parseReview(ReviewDocument)
  const HaveAuditRecords = Review !== null
  // F5(2026-09-05):The audit evidence is bound to the audited text hash--The record hash does not match the hash of the only currently pending manuscript(or a record without a hash), the review is not complete,The fact that the review is completed is deemed untenable,stackadd「Evidence expired"mark.The author can still advance
  // (Don't refuse to broadcast),Butrestore viewNoPretend againcurrentmanuscriptAlreadytrial.
  const materials = materialReviewIdentity(root, key, MaterialList)
  if (materials.Question.length > 0) MaterialPackageStatus = 'Expired'
  const CurrentFingerprintReading = TheOnlyManuscriptToBeReviewed && TheOnlyTextOfTheManuscriptToBeReviewed !== null
    ? reviewInputFingerprintOf({ Text_2: TheOnlyTextOfTheManuscriptToBeReviewed, DetailedOutline: ConfirmationDocument ?? '', MaterialList: materials.Logo, Plan: Review?.Plan, ChapterLength: chapterLengthIdentity(readChapterLength(root)) })
    : null
  const AuditEvidenceExpired = Review !== null && TheOnlyManuscriptToBeReviewed
    ? (() => {
      if (Review.ReviewHash === undefined) return true
      if (TheOnlyTextOfTheManuscriptToBeReviewed === null) return true
      if (draftHashOf(TheOnlyTextOfTheManuscriptToBeReviewed) !== Review.ReviewHash) return true
      if (Review.ReadingFingerprints === undefined || CurrentFingerprintReading === null) return true
      return CurrentFingerprintReading !== Review.ReadingFingerprints
    })()
    : false
  // fail-closed(Final decision:Failed to pass the air review):For completion to be true, it must--Record with module state(There are no fake handwritten records),
  // No isolator Agent Module to be written back,everyArticlequestionDisposeNot emptyNot「Pending",evidenceNot yetExpired(F5).
  const ReviewCompleted = Review?.Complete === true
    && !AuditEvidenceExpired
    && Review.Module !== undefined
    && Object.keys(Review.Module).length > 0
    && Object.values(Review.Module).every((m) => m.ToBeWrittenBack !== true)
    && (Review.Question ?? []).every((p) => {
      const d = issueDisposition(p)
      return d !== '' && d !== 'Pending'
    })

  const PackageDirectory = `Draft area/Final preparation/volume${VolumeNN}-${ChapterName}`
  const CompletePackageToBeFinalized = PendingDraftPackageDocument.every((f) => readText(root, `${PackageDirectory}/${f}`) !== null)
  let Ruling: ChapterFacts['Ruling'] = null
  const Ruling_2 = readText(root, `${PackageDirectory}/Checklist.json`)
  if (Ruling_2 !== null) {
    const r = parseMachineJson(Ruling_2, MACHINE_SCHEMA_VERSION)
    if (r.ok) {
      const v = r.data['Ruling']
      if (v === 'Approved' || v === 'Returned') Ruling = v
    }
  }

  const Finalized = readText(root, `Finalize/volume${VolumeNN}/${chapterNo(Chapter)}-${ChapterName}.md`) !== null

  const RequiresReviewMark: string[] = []
  for (const [label, text] of [['DetailedOutline', ConfirmationDocument ?? CandidateArticle], ['Draft', null as string | null]] as const) {
    if (text !== null && stateOf(text) === 'Need to review') RequiresReviewMark.push(label)
  }
  if (AuditEvidenceExpired) RequiresReviewMark.push('Review evidence is expired for current manuscript→Need to be retried')

  return { key, WindowReady, CandidateOutline, ConfirmDetails, MaterialPackageStatus, ThereIsADraft, TheOnlyManuscriptToBeReviewed, HaveAuditRecords, ReviewCompleted, CompletePackageToBeFinalized, Ruling, Finalized, RequiresReviewMark, AuditEvidenceExpired,
    ...(ReviewDocument === null ? {} : { AuditRecordHash: reviewRecordHashOf(ReviewDocument) }),
  }
}

function stateOf(text: string): string | null {
  const r = parseDocument(text)
  if (!r.ok) return null
  const v = r.data.fields['Status']
  return typeof v === 'string' ? v : null
}

/** Enumerate all chapter keys in the book(fromwindow,Detailed outline,Draft area,Finalizeeachatcollect;Expired/Consumed window entries do not generate keys). */
export function listChapters(root: string): ReadonlyArray<ChapterKey> {
  const seen = new Map<string, ChapterKey>()
  const add = (k: ChapterKey) => seen.set(`${k.Volume}/${k.Chapter}/${k.ChapterName}`, k)

  // Volume planning immediate window(Recent window entries);Consumed/Expired entries are historical records,No longer an accessible chapter(Final decision:Window failure filter)
  walk(path.join(root, 'outline/Volume planning'), (p) => {
    const m = /Volume planning[\\/]volume(\d+)[\\/]recent window\.md$/.exec(p)
    if (m) {
      const Volume = Number(m[1])
      try {
        const text = fs.readFileSync(p, 'utf-8')
        for (const item of parseWindow(text)) {
          if (item.state === 'Consumed' || item.state === 'Expired') continue
          add({ Volume, Chapter: 0, ChapterName: item.name })
        }
      } catch { /* Ignore read errors */ }
    }
  })

  // True source area:Confirm detailed outline and final chapter(File name is number;[\\/] Compatible with both delimiters)
  walk(path.join(root, 'outline/Volume planning'), (p) => {
    const m = /Volume planning[\\/]volume(\d+)[\\/]Chapter details[\\/](\d+)-(.+)\.md$/.exec(p)
    if (m) add({ Volume: Number(m[1]), Chapter: Number(m[2]), ChapterName: m[3]! })
  })
  walk(path.join(root, 'Finalize'), (p) => {
    const m = /Finalize[\\/]volume(\d+)[\\/](\d+)-(.+)\.md$/.exec(p)
    if (m) add({ Volume: Number(m[1]), Chapter: Number(m[2]), ChapterName: m[3]! })
  })

  // Draft area:directory name/The file name is in the form volumeNN-Chapter name(Chapter number unknown,to 0 Placeholder);machine state JSON(Audit recordsWait)NoChapterkey
  for (const dir of DRAFT_SCAN_DIRS) {
    const abs = path.join(root, 'Draft area', dir)
    let entries: fs.Dirent[]
    try { entries = fs.readdirSync(abs, { withFileTypes: true }) } catch { continue }
    for (const entry of entries) {
      if (!entry.isDirectory() && !entry.name.endsWith('.md')) continue
      const m = /^volume(\d+)-(.+?)(?:\.md)?$/.exec(entry.name)
      if (m) add({ Volume: Number(m[1]), Chapter: 0, ChapterName: m[2]! })
    }
  }
  return canonicalizeChapterKeys([...seen.values()].filter((k) => k.ChapterName !== ''))
}

/**
 * Chapter names unified(only for grouping,Do not change the original chapter name):full widthbracketsConverthalf size,goemptywhite.
 * The chapter names that are still different after unification are two chapters,Neversilencemerge.
 */
export { normalizeChapterName }

/**
 * Phantom chapter key merge:press (volume, Return to a chapter name) Group,The group exists Chapter number>0 key(True Source Side Authority)That is, discard all of the group Chapter:0 key;
 * Reserved when the entire group has no chapter number Chapter:0(This chapter is indeed not yet positioned).samekeyRemove duplicates,Press number key (Chapter number) sortoutput.
 */
export function canonicalizeChapterKeys(keys: readonly ChapterKey[]): ChapterKey[] {
  const exact = new Map<string, ChapterKey>()
  for (const k of keys) exact.set(`${k.Volume}/${k.Chapter}/${k.ChapterName}`, k)
  const groups = new Map<string, ChapterKey[]>()
  for (const k of exact.values()) {
    const gk = `${k.Volume}/${normalizeChapterName(k.ChapterName)}`
    const list = groups.get(gk) ?? []
    list.push(k)
    groups.set(gk, list)
  }
  const out: ChapterKey[] = []
  for (const list of groups.values()) {
    const numbered = list.filter((k) => k.Chapter > 0).sort((a, b) => a.Chapter - b.Chapter)
    out.push(...(numbered.length > 0 ? numbered : list))
  }
  return out.sort((a, b) => a.Volume - b.Volume || a.Chapter - b.Chapter)
}

const DRAFT_SCAN_DIRS = ['Chapter details', 'draft', 'Material package', 'review', 'Final preparation'] as const

function walk(dir: string, fn: (rel: string) => void): void {
  let entries: fs.Dirent[]
  try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
  for (const e of entries) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, fn)
    else fn(p)
  }
}
