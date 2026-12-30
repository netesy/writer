import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import {
  applyRevision,
  assembleMaterials,
  confirmOutline,
  deriveChapterFacts,
  isNoFindingReview,
  isReviewIncomplete,
  loadReviewRecord,
  scanChapter,
  seedMinDesign,
  serializeDocument,
  writeCandidate,
} from '@webnovel/core'
import {
  ingestFindings,
  planReview,
  registerCheck,
  registerDefaultChecks,
  resetChecks,
  runReview,
} from '../src/index'
import { removeFixtureSync } from '../../core/tests/helpers/remove-fixture'

const roots: string[] = []
function mkBook(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-review-'))
  roots.push(dir)
  seedMinDesign(dir)
  return dir
}
afterAll(() => { for (const r of roots) { try { removeFixtureSync(r) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })
beforeEach(() => {
  resetChecks()
  registerDefaultChecks()
})

const key = { Volume: 1, Chapter: 1, ChapterName: 'opening mission' } as const
const refs = ['work contract/contract.md@1', 'world book/Profile/Protagonist.md@1'] as const
const HARD = '"The protagonist appears" must appear in this chapter'

function confirmWithHard(root: string): void {
  const body = [
    '# Chapter details',
    '',
    '## positioning segment',
    '',
    '### Source fields and merge relationships',
    'The opening task is undertaken in a single chapter',
    '',
    '### Chapter function',
    '',
    `- [Hard〕${HARD}`,
    '',
    '### perspective and focus',
    'Protagonist\'s perspective',
    '',
    '### Space-time anchoring',
    'City gate, early morning',
    '',
    '### start and end boundaries',
    'From arriving at the city gate to discovering something strange',
    '',
    '### Storyline and Commitment Distribution',
    'Advance mainline commitments',
    '',
    '### information boundary',
    'Only reveal what the protagonist sees',
    '',
    '### Mood and Rhythm Targets',
    'Leave a hook after tension',
    '',
    '### Precondition check results',
    'The source and window have been checked, and the preset settings are not blank.',
    '',
    '## Detailed outline section',
    '',
    '### unit 1',
    '',
    '- target: opening',
    '- characters: Protagonist',
    '- time and space: city gate',
    '- action/conflict: Cross-examination and discovery',
    '- Information disclosure: Abnormal clues',
    '- status change: from calm to alert',
    '',
  ].join('\n')
  writeCandidate(root, { Volume: 1, Chapter: 1, ChapterName: 'opening mission', SourceCited: refs, body })
  const r = confirmOutline(root, key)
  if (!r.ok) throw new Error(`confirm failed:${r.gaps.join(';')}`)
}

function putPending(root: string, body: string, file = 'manuscript1.md'): void {
  const rel = `Draft area/draft/volume01-opening mission/${file}`
  fs.mkdirSync(path.join(root, path.dirname(rel)), { recursive: true })
  fs.writeFileSync(path.join(root, rel), serializeDocument({ Role: 'ManuscriptToBeReviewed', Selected: true }, body), 'utf-8')
}


/** empty trial fail-closed test side channel:Write back all modules to be written back(Empty findings). */
function ingestAll(root: string, key: { Volume: number; Chapter: number; ChapterName: string }): void {
  const record = loadReviewRecord(root, key)
  for (const [name, st] of Object.entries(record?.Module ?? {})) {
    if (st.ToBeWrittenBack === true) {
      const r = ingestFindings(root, key, name, [], record!.ReadingFingerprints)
      if (!r.ok) throw new Error(r.reason)
    }
  }
}

describe('Audit check item library', () => {
  it('no Manuscript to be reviewed → refuse', () => {
    const root = mkBook()
    confirmWithHard(root)
    assembleMaterials(root, key)
    const r = runReview(root, key)
    expect(r.ok).toBe(false)
    expect(r.reason).toMatch(/Manuscript to be reviewed/)
  })

  it('multiple Manuscript to be reviewed → fail closed instead of selecting the first file', () => {
    const root = mkBook()
    confirmWithHard(root)
    assembleMaterials(root, key)
    putPending(root, `${HARD}. First draft.`)
    putPending(root, `${HARD}. Second draft.`, 'manuscript2.md')
    const r = runReview(root, key)
    expect(r.ok).toBe(false)
    expect(r.reason).toMatch(/Not unique/)
    expect(r.record).toBeNull()
  })

  it('leftover AI phrase → finding, Complete true but Pending → derive Revise the manuscript', () => {
    const root = mkBook()
    confirmWithHard(root)
    assembleMaterials(root, key)
    putPending(root, `To sum up,${HARD}. The rain stopped.`)
    const r = runReview(root, key)
    expect(r.ok).toBe(true)
    // empty trial fail-closed:Isolator Agent If the module is not written back, it will not be judged as complete.
    expect(r.record?.Complete).toBe(false)
    ingestAll(root, key)
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Revise the manuscript')
    const loaded = loadReviewRecord(root, key)!
    expect(loaded.Complete).toBe(true)
    expect(loaded.Question.some((p) => p.ProblemStatement.includes('To sum up') && p.Dispose === 'Pending')).toBe(true)
  })

  it('clean text + hard constraints present → Complete true, question empty → derive Final draft preparation and precipitation', () => {
    const root = mkBook()
    confirmWithHard(root)
    assembleMaterials(root, key)
    putPending(root, `The wind is strong at the entrance of the alley.${HARD}. He didn't look back.`)
    const r = runReview(root, key)
    expect(r.ok).toBe(true)
    expect(r.record?.Complete).toBe(false)
    ingestAll(root, key)
    const loaded = loadReviewRecord(root, key)!
    expect(loaded.Complete).toBe(true)
    expect(loaded.Question).toEqual([])
    expect(isNoFindingReview(loaded)).toBe(true)
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Final draft preparation and precipitation')
  })

  it('Deterministically checks that reruns do not lose previously written-back semantic findings', () => {
    const root = mkBook()
    confirmWithHard(root)
    assembleMaterials(root, key)
    putPending(root, `The wind is strong at the entrance of the alley.${HARD}. He didn't look back.`)
    const first = runReview(root, key)
    expect(first.ok).toBe(true)

    const finding = {
      Severity: 'in',
      EvidenceLocation: 'Beginning',
      ProblemStatement: 'Insufficient foreshadowing of the protagonist\'s motivations',
      BasedOnMaterialsAndVersions: 'manuscript1@1',
      ScopeOfInfluence: 'Text_2',
      ModificationSuggestions: 'Add a motivation',
      SuggestedReturnNode: 'Revise the manuscript',
      SuggestionReviewModule: 'Chapter structure review',
      UncertaintyStatement: '',
      MaterialIntegrity: 'complete',
    }
    const ingested = ingestFindings(root, key, 'Chapter structure review', [finding], first.record!.ReadingFingerprints)
    expect(ingested.ok).toBe(true)
    expect(runReview(root, key).ok).toBe(true)
    const loaded = loadReviewRecord(root, key)!
    expect(loaded.Question.some((item) => item.ModuleName === 'Chapter structure review' && item.ProblemStatement === finding.ProblemStatement)).toBe(true)
  })

  it('Plan with skip Reason is recorded; skip without Reason still runs', () => {
    const root = mkBook()
    confirmWithHard(root)
    assembleMaterials(root, key)
    putPending(root, `To sum up,${HARD}.`)
    planReview(root, key, {
      Action: 'There is a reason to skip',
      Reason_2: 'This round only checks settings',
      Skip: [{ Module: 'TextSpecificationCheck', Reason_2: 'The author specified that there will be no clichés in this round.' }],
    })
    const skipped = runReview(root, key)
    expect(skipped.record?.Plan?.Skip?.[0]?.Module).toBe('TextSpecificationCheck')
    expect(skipped.record?.Module['TextSpecificationCheck']?.Skip).toBe(true)
    expect(skipped.record?.Question.some((p) => p.ProblemStatement.includes('To sum up'))).toBe(false)

    const root2 = mkBook()
    confirmWithHard(root2)
    assembleMaterials(root2, key)
    putPending(root2, `To sum up,${HARD}.`)
    planReview(root2, key, {
      Action: 'Skip',
      Reason_2: 'Try skipping',
      Skip: [{ Module: 'TextSpecificationCheck', Reason_2: '' }],
    })
    const still = runReview(root2, key)
    expect(still.record?.Question.some((p) => p.ProblemStatement.includes('To sum up'))).toBe(true)
    expect(still.record?.Module['TextSpecificationCheck']?.Skip).not.toBe(true)
  })

  it('No problem (Complete true, question []) distinguishable from Not completed (Complete false)', () => {
    const root = mkBook()
    confirmWithHard(root)
    putPending(root, `${HARD}.`)
    const clean = runReview(root, key)
    ingestAll(root, key)
    expect(isNoFindingReview(loadReviewRecord(root, key)!)).toBe(true)
    expect(isReviewIncomplete(loadReviewRecord(root, key)!)).toBe(false)

    fs.writeFileSync(
      path.join(root, 'Draft area/review/volume01-opening mission.json'),
      JSON.stringify({ schemaVersion: 1, Complete: false, Question: [] }),
      'utf-8',
    )
    const loaded = loadReviewRecord(root, key)
    expect(loaded).not.toBeNull()
    expect(isNoFindingReview(loaded!)).toBe(false)
    expect(isReviewIncomplete(loaded!)).toBe(true)
    // F5:This handwritten record has no review hash=Evidence expired;Recovery view stopped at review(Need to be retried)
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Review')
  })

  it('Re-run review retains the treatment given by the author and does not push the chapter back for revision.', () => {
    const root = mkBook()
    confirmWithHard(root)
    assembleMaterials(root, key)
    putPending(root, `To sum up,${HARD}.`)
    const first = runReview(root, key)
    ingestAll(root, key)
    const finding = first.record!.Question.find((p) => p.ProblemStatement.includes('To sum up'))!
    expect(finding.Dispose).toBe('Pending')

    const kept = applyRevision(root, key, {
      DiscoveryNumber: finding.DiscoveryNumber,
      Dispose: 'Author reserved',
      Range: 'Draft area/draft',
    })
    expect(kept.ok).toBe(true)
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Final draft preparation and precipitation')

    const again = runReview(root, key)
    expect(again.ok).toBe(true)
    ingestAll(root, key)
    const same = again.record!.Question.find((p) => p.ProblemStatement.includes('To sum up'))
    expect(same?.Dispose).toBe('Author reserved')
    expect(same?.DispositionStatus).toBe('Author reserved')
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Final draft preparation and precipitation')
  })

  it('After changing the text and re-running, the disappeared discovery items no longer appear, and the new discovery items are still pending.', () => {
    const root = mkBook()
    confirmWithHard(root)
    assembleMaterials(root, key)
    putPending(root, `To sum up,${HARD}.`)
    const first = runReview(root, key)
    const finding = first.record!.Question.find((p) => p.ProblemStatement.includes('To sum up'))!
    expect(applyRevision(root, key, {
      DiscoveryNumber: finding.DiscoveryNumber,
      Dispose: 'Resolved',
      Range: 'Draft area/draft',
      Patch: { old: 'To sum up,', new: 'It is worth noting that' },
    }).ok).toBe(true)

    const again = runReview(root, key)
    expect(again.record!.Question.some((p) => p.ProblemStatement.includes('To sum up'))).toBe(false)
    const fresh = again.record!.Question.find((p) => p.ProblemStatement.includes('It is worth noting that'))
    expect(fresh?.Dispose).toBe('Pending')
  })

  it('Unregistered history modules are no longer permanently suppressed Complete,but still remaininrecordinsidestaytrace', () => {
    const root = mkBook()
    confirmWithHard(root)
    assembleMaterials(root, key)
    putPending(root, `The wind is strong at the entrance of the alley.${HARD}. He didn't look back.`)
    // ononewheelRegisterpassed,This roundAlreadytake offofmodule,whentimerunfailedGot it
    fs.mkdirSync(path.join(root, 'Draft area/review'), { recursive: true })
    fs.writeFileSync(
      path.join(root, 'Draft area/review/volume01-opening mission.json'),
      JSON.stringify({
        schemaVersion: 1,
        Complete: false,
        Question: [],
        Module: { RhythmCheck: { Complete: false, Failed: true, Reason_2: 'Module throws exception' } },
      }),
      'utf-8',
    )
    const r = runReview(root, key)
    expect(r.ok).toBe(true)
    ingestAll(root, key)
    expect(loadReviewRecord(root, key)?.Complete).toBe(true)
    // staytraceReserve,ButNoginsengwithJudgment
    expect(r.record?.Module['RhythmCheck']).toMatchObject({ Complete: false, Failed: true })
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Final draft preparation and precipitation')
  })

  it('This round of module failure is still suppressed Complete', () => {
    const root = mkBook()
    confirmWithHard(root)
    assembleMaterials(root, key)
    putPending(root, `The wind is strong at the entrance of the alley.${HARD}. He didn't look back.`)
    registerCheck({
      Name_2: 'Will throw the check',
      WhatToInterrogate: 'for testing',
      DependOnMaterial: ['ManuscriptToBeReviewed'],
      ExecutionForm: 'deterministic code',
      ScopeOfApplication: 'Chapter',
      run: () => { throw new Error('Failure on purpose') },
    })
    const r = runReview(root, key)
    expect(r.ok).toBe(true)
    expect(r.record?.Complete).toBe(false)
    expect(r.record?.Module['Will throw the check']).toMatchObject({ Complete: false, Failed: true })
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Revise the manuscript')
  })
})
