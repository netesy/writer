/**
 * Volume summary candidate generation(Task21, Piece one;Format specification §3.4):
 * Just count but don't write--readBenvolumeFinalizedChapterofChapter summaryFull text,ledgerReceived/In progressclues,outline「Cash out at the end of the roll"segment,
 * Compiled into candidate texts for author confirmation;did not invent prose,Not availableupper limit,NoTruncate.
 * If the chapter abstract is incomplete, report the missing chapter truthfully,No candidates produced,Not placing the order.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { entryChapterNo, queryLedger } from '../ledger'
import { parseDocument } from '../repo/frontmatter'
import { pad, paths } from '../repo/paths'

export type VolumeSummaryCandidate =
  | {
      readonly ok: true
      readonly Volume: number
      readonly Candidate: string
      readonly ChapterSummarySource: readonly string[]
      readonly NumberOfClues: number
      /** NonelawJudgmentsendgive birth totime pointofcluesItem name(F21-1):reportAndNotsilence asvolumewithinfacts. */
      readonly ClueBoundariesUnclear: readonly string[]
    }
  | {
      readonly ok: false
      readonly reason: string
      readonly SummaryOfMissingChapters: readonly number[]
      /** Ledger missing/Parsing failed(F21-2):Operational failure,Thin entry reported with non-zero exit code;Summary of missing chaptersWaitReport vacancies truthfullyNot availablethismark. */
      readonly LedgerFailed?: true
    }

function readText(root: string, rel: string): string | null {
  try {
    return fs.readFileSync(path.join(root, rel), 'utf-8')
  } catch {
    return null
  }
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

/**
 * Compilation of abstract candidates for this volume(pure function,Zero write disk).
 * The summary of missing chapters of any finalized chapter will be reported as missing as a whole:Candidates must be compilations of complete volumes,not allowedhalfvolumeintotext.
 */
export function computeVolumeSummaryCandidate(bookRoot: string, Volume: number): VolumeSummaryCandidate {
  const VolumeNN = pad(Volume)
  const FinalCatalog = path.join(bookRoot, `Finalize/volume${VolumeNN}`)
  let files: string[] = []
  try {
    files = fs.readdirSync(FinalCatalog).filter((f) => /^\d{4}-.+\.md$/.test(f)).sort()
  } catch {
    files = []
  }
  const chapters = files
    .map((f) => /(\d{4})-(.+)\.md$/.exec(f))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => ({ Chapter: Number(m[1]), ChapterName: m[2]! }))
  if (chapters.length === 0) {
    return { ok: false, reason: `Volume${VolumeNN} No final chapter,NonelawgenerateVolume Abstract Candidates`, SummaryOfMissingChapters: [] }
  }

  const SummaryOfMissingChapters: number[] = []
  const sections: string[] = []
  const ChapterSummarySource: string[] = []
  for (const c of chapters) {
    const rel = paths.ChapterSummary(Volume, c.Chapter, c.ChapterName)
    const text = readText(bookRoot, rel)
    if (text === null) {
      SummaryOfMissingChapters.push(c.Chapter)
      continue
    }
    const content = stripSummaryHeading(text)
    if (content === '' || content === '(No summary precipitation)') {
      SummaryOfMissingChapters.push(c.Chapter)
      continue
    }
    ChapterSummarySource.push(rel)
    sections.push(`### No.${String(c.Chapter).padStart(4, '0')}Chapter ${c.ChapterName}\n\n${content}`)
  }
  if (SummaryOfMissingChapters.length > 0) {
    return { ok: false, reason: `Volume${VolumeNN} Chapter summaryNoQi(lack of rank ${SummaryOfMissingChapters.join(',')} Chapter),Report vacancies truthfully,If there are no candidates, there will be no placement.`, SummaryOfMissingChapters }
  }

  // factual boundaries(F21-1/F21-2):limit =targetvolumevalidfinal chapterkeyofmostBigChapter number(The whole book is continuous);
  // queryLedger of chapter cap Filter by occurrence chapter before collapsing current state--Post-volume additions and post-volume updates will not be reflowed;
  // Ledger missing/Parsing failed(Contains partially readable)No candidates produced,NoDisguised as "Noneclues".
  const ChapterNumberAtTheEndOfVolume = Math.max(...chapters.map((c) => c.Chapter))
  const ledger = queryLedger(bookRoot, { Classification: 'Clues', ChapterCap: ChapterNumberAtTheEndOfVolume })
  if (!ledger.ok) {
    const kindText = ledger.kind === 'missing' ? 'Missing' : 'ParsingFailed'
    return { ok: false, reason: `Ledger${kindText}:${ledger.reason}, no candidate will be placed on the market`, SummaryOfMissingChapters: [], LedgerFailed: true }
  }
  const Hit = ledger.entries.filter((e) => ['Received', 'Buried', 'Shown'].includes(e.Field['Status'] ?? ''))
  const UnclearBoundaries = Hit.filter((e) => entryChapterNo(e) === null).map((e) => e.Name_2)
  const CluesInTheVolume = Hit.filter((e) => entryChapterNo(e) !== null)
  const ClueSegmentParts: string[] = []
  if (CluesInTheVolume.length === 0 && UnclearBoundaries.length === 0) {
    ClueSegmentParts.push('(No leads received or in progress)')
  } else {
    if (CluesInTheVolume.length > 0) {
      ClueSegmentParts.push(CluesInTheVolume.map((e) => `- ${e.Name_2}[${e.Field['Status'] ?? ''}〕${e.Text_2 === '' ? '' : `:${e.Text_2}`}`).join('\n'))
    }
    if (UnclearBoundaries.length > 0) {
      ClueSegmentParts.push(`(The boundary is unclear, the time of occurrence cannot be determined, and the facts are not included in the volume:${UnclearBoundaries.join(',')})`)
    }
  }
  const ClueSegment = ClueSegmentParts.join('\n')

  const VolumeOutline = readText(bookRoot, paths.Outline(Volume))
  const CashOutAtTheEndOfTheRoll = VolumeOutline === null ? null : extractSection(bodyOnly(VolumeOutline), 'CashOutAtTheEndOfTheRoll')

  const Candidate = [
    '# Volume summary',
    '',
    '## Chapter summary compilation',
    '',
    sections.join('\n\n'),
    '',
    '## Clue ends',
    '',
    ClueSegment,
    '',
    '## Cash out at the end of the rollCheck(Original outline)',
    '',
    CashOutAtTheEndOfTheRoll ?? '(There is no "Cash at the end of the volume" section in the outline)',
    '',
  ].join('\n')
  return { ok: true, Volume, Candidate, ChapterSummarySource, NumberOfClues: CluesInTheVolume.length, ClueBoundariesUnclear: UnclearBoundaries }
}
