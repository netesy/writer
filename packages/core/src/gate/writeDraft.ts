/**
 * Writing threshold(R1 Drop the code,2026-08-29 Final decision 7):「Details not confirmed / Material packageNotwritable"No more rejectionwrite--
 * They are "lost vision"/Deviationmake",Treatment by feeding and reading,Not by rejection;It is up to the owner whether it should be written Agent judge,
 * The code only reports truthfully(reportDraftReadiness).draft pathshapestatusVerifyReserve:The draft must fall within the parsable
 * volume/Under the chapter key path,Otherwise the derivation is invisible(Format specification §8 input side).
 */

import { listChapters, canonicalizeChapterKeys, normalizeChapterName, scanChapter, type ChapterKey } from '../derive/scan'
import { toPosixRel } from './paths'
import { sealedChapterReason } from '../repo/chapter-seal'

export function isDraftRelPath(relPath: string): boolean {
  const p = toPosixRel(relPath)
  return p === 'Draft area/draft' || p.startsWith('Draft area/draft/')
}

/** from `Draft area/draft/volumeNN-Chapter name/...` Chapter retrieval key;When the chapter number is unknown, it is 0. */
export function parseDraftChapterKey(relPath: string): ChapterKey | null {
  const p = toPosixRel(relPath)
  const rest = p.replace(/^Draft area\/draft\/?/, '')
  if (!rest) return null
  const first = rest.split('/')[0] ?? ''
  const m = /^volume(\d+)-(.+?)(?:\.md)?$/.exec(first)
  if (!m) return null
  const ChapterName = m[2]!
  if (ChapterName === '') return null
  return { Volume: Number(m[1]), Chapter: 0, ChapterName }
}

/** Chapter key merge with listChapters same implementation(Avoid rule drift between two places):true sourcesideChapter numberauthority. */
function resolveDraftKey(bookRoot: string, parsed: ChapterKey): ChapterKey {
  const merged = canonicalizeChapterKeys([...listChapters(bookRoot), parsed])
  const match = merged.find((k) => k.Volume === parsed.Volume
    && normalizeChapterName(k.ChapterName) === normalizeChapterName(parsed.ChapterName)
    && k.Chapter > 0)
  return match ?? parsed
}

/**
 * Finalizedartifactread only;Not yetfinal chapterFestivalinparseNooutChapterkeyofdraft pathreject(derivation invisible),
 * All others will be allowed to pass--Detailed outline confirmation status and material package status reportDraftReadiness Such asrealreport.
 */
export function gateWriteDraft(bookRoot: string, relPath: string):
  | { readonly allow: true }
  | { readonly allow: false; readonly reason: string } {
  const sealed = sealedChapterReason(bookRoot, [relPath])
  if (sealed) return { allow: false, reason: sealed }
  if (!isDraftRelPath(relPath)) return { allow: true }
  const parsed = parseDraftChapterKey(relPath)
  if (!parsed) return { allow: false, reason: 'Draft path cannot resolve chapter key,rejectwrite(Path shape check)' }
  return { allow: true }
}

export interface DraftReadiness {
  readonly DetailsConfirmed: boolean
  readonly MaterialPackageStatus: string | null
  readonly Description_2: string
}

/** Report truthfully:The detailed confirmation status and material package status of the chapter where the draft path is located(Not participating in access control,R1 criterion). */
export function reportDraftReadiness(bookRoot: string, relPath: string): DraftReadiness | null {
  if (!isDraftRelPath(relPath)) return null
  const parsed = parseDraftChapterKey(relPath)
  if (!parsed) return null
  const key = resolveDraftKey(bookRoot, parsed)
  const facts = scanChapter(bookRoot, key)
  const DetailsConfirmed = facts.ConfirmDetails
  const MaterialPackageStatus = facts.MaterialPackageStatus
  const parts: string[] = [DetailsConfirmed ? 'DetailsConfirmed' : 'Details not confirmed(broadcast,Not blocking)']
  if (MaterialPackageStatus === null) parts.push('Material package is not assembled')
  else if (MaterialPackageStatus !== 'writable') parts.push(`Material package${MaterialPackageStatus}`)
  return { DetailsConfirmed, MaterialPackageStatus, Description_2: parts.join(';') }
}
