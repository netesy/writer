/**
 * Chapter Fact List(Format specification §8--Scan list of fact items;R1:The code reports the facts truthfully and gives an optional suggestion,
 * Does not produce a position of authority;Suggestions without authority,Not participating in access control,What to do is up to the Lord Agent judge).
 * pure function:Enter chapter facts,Output line-by-line facts and recommendations;NolandinganyStatus.
 */

import type { ChapterFacts } from './scan'

export interface ChapterFactRow {
  /** §8 Line number(1-11,One-to-one correspondence with the specification table). */
  readonly row: number
  /** link tag(For display purposes only,non-authoritative position). */
  readonly Link: string
  /** Is the fact corresponding to this row established?(Report truthfully;Rows can be established at the same time--A list of facts is not a location). */
  readonly Facts: boolean
}

export interface ChapterDerivation {
  readonly FactualItem: readonly ChapterFactRow[]
  /**
   * Optional suggestions:The final stage of establishment(withold"FirstinThat isreturnchainSamepreface);Suggestions without authority,Not participating in access control.
   */
  readonly Suggestions: { readonly row: number; readonly Link: string }
  /** overlay mark(Reflow tips that need to be reviewed). */
  readonly OverlayMark: readonly string[]
}

/** §8 eleven line fact list(In table order;Line numbers correspond to specifications one-to-one). */
export function deriveChapterFacts(f: ChapterFacts): ChapterDerivation {
  const rows: ReadonlyArray<ChapterFactRow> = [
    { row: 1, Link: 'Chapter details(To be positioned)', Facts: f.WindowReady },
    { row: 2, Link: 'Chapter details(To be confirmed)', Facts: f.CandidateOutline },
    { row: 3, Link: 'Writing preparation', Facts: f.ConfirmDetails },
    { row: 4, Link: 'writing', Facts: f.MaterialPackageStatus === 'Duan Qibei' },
    { row: 5, Link: 'Polish', Facts: f.ThereIsADraft },
    { row: 6, Link: 'Review', Facts: f.TheOnlyManuscriptToBeReviewed },
    // F5:Review record for when current draft expires,Revision process(Dealing with old record issues)Not established--Need to be retried,Stop at review
    { row: 7, Link: 'Revise the manuscript', Facts: f.HaveAuditRecords && !f.AuditEvidenceExpired },
    { row: 8, Link: 'Final draft preparation and precipitation', Facts: f.ReviewCompleted && !f.CompletePackageToBeFinalized },
    { row: 9, Link: 'Author\'s final verdict', Facts: f.CompletePackageToBeFinalized && f.Ruling !== 'Returned' },
    { row: 10, Link: 'FinalizedAndArchived', Facts: f.CompletePackageToBeFinalized && f.Ruling === 'Approved' },
    { row: 11, Link: 'Complete', Facts: f.Finalized },
  ]
  const hit = [...rows].reverse().find((r) => r.Facts)
  const OverlayMark = hit === undefined
    ? [...f.RequiresReviewMark, 'The window has no entries→Current Volume Planning Rolling Supplement']
    : f.RequiresReviewMark
  return {
    FactualItem: rows,
    Suggestions: hit === undefined ? { row: 1, Link: 'Chapter details(To be positioned)' } : { row: hit.row, Link: hit.Link },
    OverlayMark,
  }
}
