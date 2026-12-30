import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { canonicalizeChapterKeys, listChapters, scanChapter } from '../src/derive/scan'
import { deriveChapterFacts } from '../src/derive/derive'
import { draftHashOf, reviewInputFingerprintOf } from '../src/evidence/record'
import { parseDocument } from '../src/repo/frontmatter'
import { serializeDocument } from '../src/repo/frontmatter'
import { findPendingReviewDraft, listChapterDrafts } from '../src/repo/drafts'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
function mkBook(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-book-'))
  roots.push(dir)
  return dir
}
function put(root: string, rel: string, content: string): void {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
  fs.writeFileSync(path.join(root, rel), content, 'utf-8')
}
function md(fields: Record<string, unknown>, body = 'Content'): string {
  return serializeDocument(fields, body)
}
afterAll(() => { for (const r of roots) { try { removeFixtureSync(r) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })

const key = { Volume: 1, Chapter: 3, ChapterName: 'first meeting' } as const

describe('Scanner→Derive end-to-end(real file tree)', () => {
  it('link push:window→candidate→Confirm→Material→draft→Pending trial→review→package→ruling→File', () => {
    const root = mkBook()

    // window ready
    put(root, 'outline/Volume planning/volume01/recent window.md', '# recent window\n\n- first meeting [Confirmed〕\n- foreshadowing [Tentative〕\n')
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Chapter details(To be positioned)')

    // Candidate outline(Draft area)
    put(root, 'Draft area/Chapter details/volume01-first meeting.md', md({ Status: 'Candidate', Identity: { Volume: 1, Chapter: 3, ChapterName: 'first meeting' } }))
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Chapter details(To be confirmed)')

    // Confirm to enter the true source area
    put(root, 'outline/Volume planning/volume01/Chapter details/0003-first meeting.md', md({ Status: 'Confirmed' }))
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Writing preparation')

    // Material package can be written
    put(root, 'Draft area/Material package/volume01-first meeting/Material list.json', JSON.stringify({ schemaVersion: 1, Status: 'Duan Qibei' }))
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('writing')

    // draft
    put(root, 'Draft area/draft/volume01-first meeting/manuscript1.md', md({ Status: 'Candidate' }, 'Chapter 1 text'))
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Polish')

    // The only manuscript to be reviewed
    put(root, 'Draft area/draft/volume01-first meeting/manuscript1.md', md({ Role: 'ManuscriptToBeReviewed' }, 'Chapter 1 text'))
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Review')
    const draftBody = parseDocument(md({ Role: 'ManuscriptToBeReviewed' }, 'Chapter 1 text')).data.body
    const binding = {
      ReviewHash: draftHashOf(draftBody),
      ReadingFingerprints: reviewInputFingerprintOf({
        Text_2: draftBody,
        DetailedOutline: md({ Status: 'Confirmed' }),
        MaterialList: JSON.stringify({ schemaVersion: 1, Status: 'Duan Qibei' }),
      }),
    }

    // Audit records(There are problems that have not been resolved)→Revise the manuscript
    put(root, 'Draft area/review/volume01-first meeting.json', JSON.stringify({ schemaVersion: 1, Complete: true, ...binding, Question: [{ Dispose: '' }] }))
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Revise the manuscript')

    // Disposed of everything→Final preparation
    put(root, 'Draft area/review/volume01-first meeting.json', JSON.stringify({ schemaVersion: 1, Complete: true, ...binding, Question: [{ Dispose: 'Resolved' }], Module: { TextSpecificationCheck: { Complete: true, Failed: false } } }))
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Final draft preparation and precipitation')

    // Package of seven pieces to be finalized+Checklist
    for (const f of ['Text.md', 'change of facts.md', 'Timeline changes.md', 'Ledger changes.md', 'Chapter summary.md', 'volume reconciliation.md', 'Book layer memory candidate.md']) {
      put(root, `Draft area/Final preparation/volume01-first meeting/${f}`, 'x')
    }
    put(root, 'Draft area/Final preparation/volume01-first meeting/Checklist.json', JSON.stringify({ schemaVersion: 1, File: [] }))
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Author\'s final verdict')

    // ruling approved→Finalized and archived
    put(root, 'Draft area/Final preparation/volume01-first meeting/Checklist.json', JSON.stringify({ schemaVersion: 1, File: [], Ruling: 'Approved' }))
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('FinalizedAndArchived')

    // File entry completed
    put(root, 'Finalize/volume01/0003-first meeting.md', md({ Status: 'Finalized' }))
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Complete')
  })

  it('overlay mark:The details need to be reviewed and taken out without changing the position.', () => {
    const root = mkBook()
    put(root, 'outline/Volume planning/volume01/Chapter details/0003-first meeting.md', md({ Status: 'Need to review' }))
    put(root, 'Draft area/Material package/volume01-first meeting/Material list.json', JSON.stringify({ schemaVersion: 1, Status: 'Duan Qibei' }))
    const r = deriveChapterFacts(scanChapter(root, key))
    expect(r.Suggestions.Link).toBe('writing') // OK 4 as usual(Suggestions are for reference only)
    expect(r.OverlayMark).toContain('DetailedOutline')
  })

  it('B4 landing:Audit recordsParsing failedviewfor「There is a recordNot completed"AndNotNonerecord', () => {
    const root = mkBook()
    put(root, 'Draft area/draft/volume01-first meeting/manuscript1.md', md({ Role: 'ManuscriptToBeReviewed' }))
    put(root, 'Draft area/review/volume01-first meeting.json', '{bad json')
    const scan = scanChapter(root, key)
    expect(scan.HaveAuditRecords).toBe(true)
    expect(scan.ReviewCompleted).toBe(false)
    // F5:Record unreadable=No hash=Evidence expired;Recovery view stopped at review(Need to be retried),No pretense of revision
    expect(scan.AuditEvidenceExpired).toBe(true)
    expect(deriveChapterFacts(scan).Suggestions.Link).toBe('Review')
  })

  it('Chapter enumeration:listChapters Cross-directory collection and deduplication', () => {
    const root = mkBook()
    put(root, 'outline/Volume planning/volume01/Chapter details/0003-first meeting.md', md({ Status: 'Confirmed' }))
    put(root, 'Draft area/Chapter details/volume01-foreshadowing.md', md({ Status: 'Candidate' }))
    put(root, 'Finalize/volume01/0001-Prologue.md', md({ Status: 'Finalized' }))
    const keys = listChapters(root)
    expect(keys).toHaveLength(3)
    expect(keys.map((k) => k.ChapterName).sort()).toEqual(['first meeting', 'Prologue', 'foreshadowing'].sort())
  })

  it('Chapter enumeration:Audit records and other machine status JSON Nospawn ghostChapterkey(20ChapterevenwriteReal maenglishndnow)', () => {
    const root = mkBook()
    put(root, 'Draft area/review/volume01-first meeting.json', '{"schemaVersion":1}')
    put(root, 'Draft area/Chapter details/volume01-foreshadowing.md', md({ Status: 'Candidate' }))
    const keys = listChapters(root)
    expect(keys.map((k) => k.ChapterName).sort()).toEqual(['foreshadowing'])
  })
})

describe('Polished delivery status compatibility (file fixture, does not simulate model following instructions)', () => {
  const dir = 'Draft area/draft/volume01-first meeting'
  const body = 'himNo plango,corner of mouthoutonepointwry smile.\n\n## draft candidate facts\n\n- himstayindoormouth.\n'
  const sourceFields = {
    Identity: key, Version: 1, ParentVersion: null, GenerateModule: 'writing',
    SourceSnapshot: { DetailedOutline: '0003-first meeting.md@1' }, FidelityRisk: [],
  }

  it('zeroModifyonlypromotesourcemanuscriptrole:ReserveText/candidate/Source,RepeatscanNoproduceManuscriptorReturnpolish', () => {
    const root = mkBook()
    const source = md({ ...sourceFields, Role: 'Draft', Selected: true }, body)
    put(root, `${dir}/manuscript1.md`, source)
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Polish')
    // Simulate completed native metadata edit,keepTextpartchasewordNomove.
    const promoted = source.replace('role: draft', 'role: Manuscript to be reviewed')
    put(root, `${dir}/manuscript1.md`, promoted)
    for (let i = 0; i < 2; i++) {
      expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Review')
      expect(findPendingReviewDraft(root, key)?.file).toBe('manuscript1.md')
    }
    const doc = parseDocument(promoted)
    expect(doc.ok).toBe(true)
    if (!doc.ok) throw new Error(doc.detail)
    expect(doc.data.body).toBe(body)
    expect(doc.data.fields).toEqual({ ...sourceFields, Role: 'ManuscriptToBeReviewed', Selected: true })
    expect(fs.readdirSync(path.join(root, dir))).toEqual(['manuscript1.md'])
    expect(fs.readFileSync(path.join(root, dir, 'manuscript1.md'), 'utf8')).toBe(promoted)
  })

  it.each([
    { Batch: 'No modification/No modification', Manuscript: [body], Module: 'writing' },
    { Batch: 'No modification/There are modifications', Manuscript: [body, body.replace(',', '.')], Module: 'Polish' },
    { Batch: 'There are modifications/No modification', Manuscript: [body, body.replace('Go,', 'leave,')], Module: 'Polish' },
    { Batch: 'There are modifications/There are modifications', Manuscript: [body, body.replace('Go,', 'leave,'), body.replace('Go,', 'Leave.')], Module: 'Polish' },
  ])('$batch:actualDeliveryversioncan bescanwithPending trialreadtotalSameidentify', ({ Manuscript, Module }) => {
    const root = mkBook()
    for (const [i, text] of Manuscript.entries()) {
      put(root, `${dir}/manuscript${i + 1}.md`, md({
        ...sourceFields, Version: i + 1, ParentVersion: i === 0 ? null : i,
        GenerateModule: i === 0 ? 'writing' : 'Polish',
        Role: i === Manuscript.length - 1 ? 'ManuscriptToBeReviewed' : 'Draft', Selected: i === Manuscript.length - 1,
      }, text))
    }
    const drafts = listChapterDrafts(root, key)
    expect(drafts.filter((d) => d.Selected)).toHaveLength(1)
    expect(drafts.filter((d) => d.Role === 'ManuscriptToBeReviewed')).toHaveLength(1)
    expect(new Set(drafts.map((d) => d.body)).size).toBe(Manuscript.length)
    for (const draft of drafts) expect(draft.body.split('## draft candidate facts')[1]).toBe(body.split('## draft candidate facts')[1])
    const pending = findPendingReviewDraft(root, key)!
    expect(pending.Version).toBe(Manuscript.length)
    expect(parseDocument(pending.text)).toMatchObject({ ok: true, data: { fields: { GenerateModule: Module } } })
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Review')
  })

  it('Risk results will be left in draft: it will not replace the safe draft for review; it will not be pretended to be completed when there is no safe pending review.', () => {
    const root = mkBook()
    const safe = md({ ...sourceFields, Role: 'ManuscriptToBeReviewed', Selected: true }, body)
    put(root, `${dir}/manuscript1.md`, safe)
    put(root, `${dir}/manuscript2.md`, md({ ...sourceFields, Version: 2, ParentVersion: 1, GenerateModule: 'Polish', Role: 'Draft', Selected: false, FidelityRisk: ['Strength of intent to be confirmed'] }, body.replace('No plan', 'Don\'t want to')))
    expect(findPendingReviewDraft(root, key)?.text).toBe(safe)
    expect(listChapterDrafts(root, key).filter((d) => d.Selected)).toHaveLength(1)
    const riskOnly = mkBook()
    put(riskOnly, `${dir}/manuscript1.md`, md({ ...sourceFields, Role: 'Draft', Selected: false, FidelityRisk: ['Negative scope pending confirmation'] }, body))
    expect(findPendingReviewDraft(riskOnly, key)).toBeNull()
    expect(deriveChapterFacts(scanChapter(riskOnly, key)).Suggestions.Link).toBe('Polish')
  })

  it('If you interrupt after downgrading, you can leave zero for review. If you resume the upgrade, you can already have an intermediate draft, and there is no need to create another version.', () => {
    const root = mkBook()
    put(root, `${dir}/manuscript1.md`, md({ ...sourceFields, Role: 'Draft', Selected: false }, body))
    const intermediate = md({ ...sourceFields, Version: 2, ParentVersion: 1, GenerateModule: 'Polish', Role: 'Draft', Selected: false }, body.replace('Go,', 'leave,'))
    put(root, `${dir}/manuscript2.md`, intermediate)
    expect(findPendingReviewDraft(root, key)).toBeNull()
    put(root, `${dir}/manuscript2.md`, intermediate.replace('role: draft', 'role: Manuscript to be reviewed').replace('selected: false', 'selected: true'))
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Review')
    expect(findPendingReviewDraft(root, key)?.Version).toBe(2)
    expect(listChapterDrafts(root, key)).toHaveLength(2)
  })

  it('Reused manuscripts will continue to use valid review evidence, and re-review will still be required after the outline changes.', () => {
    const root = mkBook()
    put(root, `${dir}/manuscript1.md`, md({ ...sourceFields, Role: 'ManuscriptToBeReviewed', Selected: true }, body))
    const outline = md({ Status: 'Confirmed' }, 'He decided to stay.')
    put(root, 'outline/Volume planning/volume01/Chapter details/0003-first meeting.md', outline)
    put(root, 'Draft area/review/volume01-first meeting.json', JSON.stringify({
      schemaVersion: 1, Complete: true, Question: [],
      Module: { TextSpecificationCheck: { Complete: true, Failed: false } },
      ReviewHash: draftHashOf(body),
      ReadingFingerprints: reviewInputFingerprintOf({ Text_2: body, DetailedOutline: outline, MaterialList: null }),
    }))
    expect(scanChapter(root, key).AuditEvidenceExpired).toBe(false)
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Final draft preparation and precipitation')
    put(root, 'outline/Volume planning/volume01/Chapter details/0003-first meeting.md', md({ Status: 'Confirmed' }, 'Leave and acknowledge the letter.'))
    expect(scanChapter(root, key).AuditEvidenceExpired).toBe(true)
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Review')
    expect(listChapterDrafts(root, key)).toHaveLength(1)
  })
})

describe('Chapter key merging and window failure filtering(Final decision 7 Supporting)', () => {
  it('Window Chapter 7 + true source 0007-Chapter 7 → Return only one key(Chapter=7);Consumed/Expired fields do not generate keys', () => {
    const root = mkBook()
    const VolumePlanning = path.join(root, 'outline/Volume planning/volume01')
    fs.mkdirSync(VolumePlanning, { recursive: true })
    fs.writeFileSync(path.join(VolumePlanning, 'recent window.md'), [
      '# recent window',
      '',
      '- Chapter 7 [Confirmed〕',
      '- old chapter [Consumed〕',
      '- Out of context [Expired〕',
      '',
    ].join('\n'), 'utf-8')
    fs.mkdirSync(path.join(VolumePlanning, 'Chapter details'), { recursive: true })
    fs.writeFileSync(path.join(VolumePlanning, 'Chapter details/0007-Chapter 7.md'), serializeDocument({ Status: 'Confirmed' }, '# Detailed outline\n'), 'utf-8')

    const keys = listChapters(root)
    expect(keys).toEqual([{ Volume: 1, Chapter: 7, ChapterName: 'Chapter 7' }])
    // Advancement of current situation:Confirm detailsafterNoAgainYes「To be positioned"
    const facts = scanChapter(root, { Volume: 1, Chapter: 7, ChapterName: 'Chapter 7' })
    expect(deriveChapterFacts(facts).Suggestions.Link).not.toBe('Chapter details(To be positioned)')
  })

  it('canonicalizeChapterKeys:Chapter names in full angle brackets merged into one;After normalization, two different lines remain.', () => {
    const merged = canonicalizeChapterKeys([
      { Volume: 1, Chapter: 0, ChapterName: 'Reunion(on)' },
      { Volume: 1, Chapter: 8, ChapterName: 'Reunion (Part 1)' },
      { Volume: 1, Chapter: 0, ChapterName: 'Reunion on' },
    ])
    // full widthbracketsreturnoneafter「Reunion(on)"merge intotrue sourcekey;「Reunion on"returnonefor「Reunionon"stillanother chapter,keep truthfully
    expect(merged).toEqual([
      { Volume: 1, Chapter: 0, ChapterName: 'Reunion on' },
      { Volume: 1, Chapter: 8, ChapterName: 'Reunion (Part 1)' },
    ])

    const kept = canonicalizeChapterKeys([
      { Volume: 1, Chapter: 0, ChapterName: 'Reunion' },
      { Volume: 1, Chapter: 9, ChapterName: 'Reunion (Part 2)' },
    ])
    expect(kept).toHaveLength(2)
  })
})
