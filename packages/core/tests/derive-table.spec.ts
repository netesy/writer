import { describe, expect, it } from 'vitest'
import type { ChapterFacts } from '../src/derive/scan'
import { deriveChapterFacts } from '../src/derive/derive'

function facts(over: Partial<ChapterFacts> = {}): ChapterFacts {
  return {
    key: { Volume: 1, Chapter: 1, ChapterName: 'first meeting' },
    WindowReady: false, CandidateOutline: false, ConfirmDetails: false, MaterialPackageStatus: null,
    ThereIsADraft: false, TheOnlyManuscriptToBeReviewed: false, HaveAuditRecords: false, ReviewCompleted: false,
    CompletePackageToBeFinalized: false, Ruling: null, Finalized: false, RequiresReviewMark: [],
    ...over,
  }
}

function row(d: ReturnType<typeof deriveChapterFacts>, n: number): boolean {
  return d.FactualItem.find((r) => r.row === n)!.Facts
}

describe('§8 Scan list of fact items(R1:Line by line truthful reporting+Optional suggestions,No authoritative position)', () => {
  it('OK1 window ready:The bank\'s facts are established,Suggestions=OK1', () => {
    const d = deriveChapterFacts(facts({ WindowReady: true }))
    expect(row(d, 1)).toBe(true)
    expect(d.Suggestions).toEqual({ row: 1, Link: 'Chapter details(To be positioned)' })
  })
  it('OK2 Candidate outline:The bank\'s facts are established,Suggestions=OK2', () => {
    const d = deriveChapterFacts(facts({ CandidateOutline: true }))
    expect(row(d, 2)).toBe(true)
    expect(d.Suggestions).toEqual({ row: 2, Link: 'Chapter details(To be confirmed)' })
  })
  it('OK3 Confirm details:The bank\'s facts are established,It has nothing to do with the intermediate state of the material package(A list of facts is not a location)', () => {
    for (const Status of [null, 'Assembling', 'Duan Youque', 'There is conflict', 'Expired'] as const) {
      const d = deriveChapterFacts(facts({ ConfirmDetails: true, MaterialPackageStatus: Status }))
      expect(row(d, 3)).toBe(true)
      expect(row(d, 4)).toBe(false)
      expect(d.Suggestions).toEqual({ row: 3, Link: 'Writing preparation' })
    }
  })
  it('OK4 Complete materials package:OK3/OK4 Established at the same time,It is recommended to take the last(OK4)', () => {
    const d = deriveChapterFacts(facts({ ConfirmDetails: true, MaterialPackageStatus: 'Duan Qibei' }))
    expect(row(d, 3)).toBe(true)
    expect(row(d, 4)).toBe(true)
    expect(d.Suggestions).toEqual({ row: 4, Link: 'writing' })
  })
  it('OK5 There is a draft but no pending review→Suggest polishing', () => {
    expect(deriveChapterFacts(facts({ ThereIsADraft: true })).Suggestions).toEqual({ row: 5, Link: 'Polish' })
  })
  it('OK6 The only manuscript to be reviewed→Suggest review', () => {
    expect(deriveChapterFacts(facts({ TheOnlyManuscriptToBeReviewed: true })).Suggestions).toEqual({ row: 6, Link: 'Review' })
  })
  it('OK7 There are audit records that have not been disposed of→Suggestions for revision', () => {
    expect(deriveChapterFacts(facts({ HaveAuditRecords: true })).Suggestions).toEqual({ row: 7, Link: 'Revise the manuscript' })
  })
  it('OK8 Review completed without package→Suggestions on final draft preparation and precipitation', () => {
    const d = deriveChapterFacts(facts({ HaveAuditRecords: true, ReviewCompleted: true }))
    expect(row(d, 8)).toBe(true)
    expect(d.Suggestions).toEqual({ row: 8, Link: 'Final draft preparation and precipitation' })
  })
  it('OK9 Complete package, no rulings→Suggest authors to finalize the verdict(control point)', () => {
    const d = deriveChapterFacts(facts({ ReviewCompleted: true, CompletePackageToBeFinalized: true }))
    expect(d.Suggestions).toEqual({ row: 9, Link: 'Author\'s final verdict' })
  })
  it('OK10 Approved but not archived:OK9/OK10 Established at the same time,Recommended to take10', () => {
    const d = deriveChapterFacts(facts({ CompletePackageToBeFinalized: true, Ruling: 'Approved' }))
    expect(row(d, 9)).toBe(true)
    expect(row(d, 10)).toBe(true)
    expect(d.Suggestions).toEqual({ row: 10, Link: 'FinalizedAndArchived' })
  })
  it('OK11 The final document is at→Recommended to complete', () => {
    expect(deriveChapterFacts(facts({ Finalized: true })).Suggestions).toEqual({ row: 11, Link: 'Complete' })
  })

  it('return:Package complete but returned→OK9/OK10 Not established,It is recommended to revise the draft(OK 7)', () => {
    const d = deriveChapterFacts(facts({ ReviewCompleted: true, CompletePackageToBeFinalized: true, Ruling: 'Returned', HaveAuditRecords: true }))
    expect(row(d, 9)).toBe(false)
    expect(row(d, 10)).toBe(false)
    expect(d.Suggestions).toEqual({ row: 7, Link: 'Revise the manuscript' })
  })
  it('overlay mark:Need to review and return with the results,Without prejudice to facts and recommendations', () => {
    const d = deriveChapterFacts(facts({ WindowReady: true, RequiresReviewMark: ['DetailedOutline'] }))
    expect(d.Suggestions).toEqual({ row: 1, Link: 'Chapter details(To be positioned)' })
    expect(d.OverlayMark).toContain('DetailedOutline')
  })
  it('Keep everything in mind:The whole bank is not established→Suggestions1 It also reports that there are no entries in the window.(Recommendations are still not authoritative)', () => {
    const d = deriveChapterFacts(facts())
    expect(d.Suggestions).toEqual({ row: 1, Link: 'Chapter details(To be positioned)' })
    expect(d.OverlayMark).toContain('The window has no entries→Current Volume Planning Rolling Supplement')
  })
})
