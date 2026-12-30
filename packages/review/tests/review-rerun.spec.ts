import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import {
  assembleMaterials,
  confirmOutline,
  loadReviewRecord,
  scanChapter,
  seedMinDesign,
  serializeDocument,
  writeCandidate,
  writeReviewRecord,
} from '@webnovel/core'
import {
  computeReview,
  ingestFindings,
  listChecks,
  registerDefaultChecks,
  resetChecks,
  runReview,
  recordAuthorFinding,
} from '../src/index'
import { removeSync } from '../../core/src/repo/remove'

/**
 * Real machine defectsReturn(20Chapter Continuous Chapter1Chapter,D-002):Detailed outlinel v2 PostscriptrecordFingerprints are old,modelrerunGot it
 * certainty+SemanticsAllmoduleandbringonOn the turnfingerprint,ingestFindings Still rejected--The tool surface does not have any
 * restart wheeltimesofpassTao.Repair:bringonwithcurrentinputconsistentoffingerprintThat ispress F5 Semantic reset after old roundsreceive;
 * Nonefingerprintprove stillrejectlateArrivewrite back.
 */

const roots: string[] = []
function mkBook(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-rerun-'))
  roots.push(dir)
  seedMinDesign(dir)
  return dir
}
afterAll(() => roots.forEach(root => removeSync(root)))
beforeEach(() => { resetChecks(); registerDefaultChecks() })

const key = { Volume: 1, Chapter: 1, ChapterName: 'opening mission' } as const
const refs = ['work contract/contract.md@1', 'world book/Profile/Protagonist.md@1'] as const
const HARD = '"The protagonist appears" must appear in this chapter'

function confirmWithHard(root: string): void {
  const body = [
    '# Chapter details', '', '## positioning segment', '',
    '### Source fields and merge relationships', 'The opening task is undertaken in a single chapter', '',
    '### Chapter function', '', `- [Hard〕${HARD}`, '',
    '### perspective and focus', 'Protagonist\'s perspective', '',
    '### Space-time anchoring', 'City gate, early morning', '',
    '### start and end boundaries', 'From arriving at the city gate to discovering something strange', '',
    '### Storyline and Commitment Distribution', 'Advance mainline commitments', '',
    '### information boundary', 'Only reveal what the protagonist sees', '',
    '### Mood and Rhythm Targets', 'Leave a hook after tension', '',
    '### Precondition check results', 'The source and window have been checked, and the preset settings are not blank.', '',
    '## Detailed outline section', '', '### unit 1', '',
    '- target: opening', '- characters: Protagonist', '- time and space: city gate',
    '- action/conflict: Cross-examination and discovery', '- Information disclosure: Abnormal clues', '- status change: from calm to alert', '',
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

function ingestAll(root: string): void {
  const record = loadReviewRecord(root, key)
  for (const [name, st] of Object.entries(record?.Module ?? {})) {
    if (st.ToBeWrittenBack === true) {
      const r = ingestFindings(root, key, name, [], record!.ReadingFingerprints)
      if (!r.ok) throw new Error(r.reason)
    }
  }
}

describe('F05 Bind input to each automatic review result', () => {
  it.each([undefined, '', '   '])('First write-back lacks valid fingerprint %s Reject and do not create audit records', (fingerprint) => {
    const root = mkBook()
    confirmWithHard(root)
    assembleMaterials(root, key)
    putPending(root, `Alley entrance.${HARD}.`)
    const result = ingestFindings(root, key, 'TextSpecificationCheck', [], fingerprint)
    expect(result.ok).toBe(false)
    expect(result.reason).toMatch(/fingerprint/)
    expect(loadReviewRecord(root, key)).toBeNull()
  })

  it('After the first module of the new round is written back, subsequent automatic results will still reject missing and old fingerprints one by one, and the current fingerprint will pass', () => {
    const root = mkBook()
    confirmWithHard(root)
    assembleMaterials(root, key)
    putPending(root, `Old draft.${HARD}.`)
    const oldFingerprint = runReview(root, key).record!.ReadingFingerprints
    putPending(root, `New manuscript.${HARD}.`)
    const currentFingerprint = computeReview(root, key).record!.ReadingFingerprints
    expect(ingestFindings(root, key, 'TextSpecificationCheck', [], currentFingerprint).ok).toBe(true)
    const recordPath = path.join(root, 'Draft area/review/volume01-opening mission.json')
    const before = fs.readFileSync(recordPath, 'utf8')
    for (const fingerprint of [undefined, oldFingerprint]) {
      for (const name of ['TextSpecificationCheck', 'Chapter structure review']) {
        const result = ingestFindings(root, key, name, [{ ProblemStatement: 'Late results for old manuscripts' }], fingerprint)
        expect(result.ok).toBe(false)
        expect(result.reason).toMatch(/fingerprint/)
        expect(fs.readFileSync(recordPath, 'utf8')).toBe(before)
      }
    }
    expect(ingestFindings(root, key, 'Chapter structure review', [], currentFingerprint).ok).toBe(true)
    expect(loadReviewRecord(root, key)!.Module['Chapter structure review']?.Complete).toBe(true)
  })

  it('No automatic fingerprinting is required for author feedback across manuscripts, and old review evidence cannot be refreshed.', () => {
    const root = mkBook()
    confirmWithHard(root)
    assembleMaterials(root, key)
    putPending(root, `Old draft.${HARD}.`)
    const reviewed = runReview(root, key).record!
    putPending(root, `New manuscript.${HARD}.`)
    expect(recordAuthorFinding(root, key, { ProblemStatement: 'Retain the author\'s cross-draft comments' }).ok).toBe(true)
    const record = loadReviewRecord(root, key)!
    expect(record.ReadingFingerprints).toBe(reviewed.ReadingFingerprints)
    expect(record.ReviewHash).toBe(reviewed.ReviewHash)
    for (const [name, state] of Object.entries(reviewed.Module)) expect(record.Module[name]).toEqual(state)
    expect(record.Question.some(item => item.ModuleName === 'AuthorSOpinion' && item.ProblemStatement === 'Retain the author\'s cross-draft comments')).toBe(true)
    expect(scanChapter(root, key).AuditEvidenceExpired).toBe(true)
  })
})

describe('Chenold recordofrerunpassTao(D-002 Return)', () => {
  it.each(['module by module', 'In-process'])('%srerunfirstProcessDeterministic module,heavyreadrecordafterOther modulesStillinheritanceDisposewithDescription', (mode) => {
    const root = mkBook()
    confirmWithHard(root)
    assembleMaterials(root, key)
    putPending(root, `Alley entrance.${HARD}.`)
    const firstFingerprint = runReview(root, key).record!.ReadingFingerprints
    const finding = { ProblemStatement: 'slow start', EvidenceLocation: 'FirstParagraph', ScopeOfInfluence: 'Text_2' }
    ingestFindings(root, key, 'Chapter structure review', [{ ...finding, Dispose: 'Author reserved', DisposalInstructions: 'The author chooses a slow opening' }], firstFingerprint)
    ingestFindings(root, key, 'Plot and cause and effect review', [{ ProblemStatement: 'old problems that will disappear', EvidenceLocation: 'final section', Dispose: 'Dismissed' }], firstFingerprint)
    ingestAll(root)
    putPending(root, `Alley entrance.${HARD}. There were two sounds from the door.`)
    if (mode === 'In-process') runReview(root, key)
    else ingestFindings(root, key, 'TextSpecificationCheck', [], computeReview(root, key).record!.ReadingFingerprints)
    const persisted = loadReviewRecord(root, key)!
    expect(persisted.Question.some(f => f.ModuleName === 'Chapter structure review')).toBe(false)
    expect(persisted.ToBeInherited?.some(f => f.ModuleName === 'Chapter structure review')).toBe(true)
    expect(persisted.Complete).toBe(false)
    // Registry recreation cannot lose the saved dispositions; subsequent calls reread the file.
    resetChecks(); registerDefaultChecks()
    const next = ingestFindings(root, key, 'Chapter structure review', [finding], persisted.ReadingFingerprints).record!
    const inherited = next.Question.find(f => f.ModuleName === 'Chapter structure review')!
    expect(inherited.DispositionStatus).toBe('Author reserved')
    expect(inherited.DisposalInstructions).toBe('The author chooses a slow opening')
    expect(next.ToBeInherited?.some(f => f.ModuleName === 'Chapter structure review')).toBe(false)
    ingestFindings(root, key, 'Plot and cause and effect review', [], persisted.ReadingFingerprints)
    expect(loadReviewRecord(root, key)!.ToBeInherited ?? []).toEqual([])
    expect(loadReviewRecord(root, key)!.Question.some(f => f.ProblemStatement === 'old problems that will disappear')).toBe(false)
  })

  it('Bring the fingerprints of the current round to reset the old round and accept it; still refuse without proof; author\'s opinion and disposition reserved for recognition of relatives', () => {
    const root = mkBook()
    confirmWithHard(root)
    assembleMaterials(root, key)
    putPending(root, `The wind is strong at the entrance of the alley.${HARD}. He didn't look back.`)
    // first round:Deterministic modulewrite back+oneSemanticsDiscovery+Author's opinion,DisposeoneArticle
    const first = runReview(root, key)
    expect(first.ok).toBe(true)
    const semantic = ingestFindings(root, key, 'Chapter structure review', [
      { ProblemStatement: 'There is no clue about the doorway', EvidenceLocation: 'Paragraph 3', ScopeOfInfluence: 'Text_2', Dispose: 'Author reserved', DispositionStatus: 'Author reserved' },
    ], first.record!.ReadingFingerprints)
    expect(semantic.ok).toBe(true)
    const opinion = ingestFindings(root, key, 'AuthorSOpinion', [{ ProblemStatement: 'Start a little colder', EvidenceLocation: 'FirstParagraph' }])
    expect(opinion.ok).toBe(true)
    ingestAll(root)
    const settled = loadReviewRecord(root, key)!
    expect(settled.Complete).toBe(true)
    // Changemanuscript+changeDetailed outline → Fingerprints are old
    const outlinePath = path.join(root, 'outline/Volume planning/volume01/Chapter details/0001-opening mission.md')
    fs.writeFileSync(outlinePath, `${fs.readFileSync(outlinePath, 'utf-8')}
- [Hard〕this chapterNot allowed to appearmusket
`, 'utf-8')
    putPending(root, `The rain stopped early.${HARD}. He glanced back.`)
    expect(scanChapter(root, key).AuditEvidenceExpired).toBe(true)
    // Noneprove:StillrejectlateArrivewrite back(oldBehavior unchanged)
    expect(ingestFindings(root, key, 'Chapter structure review', []).ok).toBe(false)
    // Wrongfingerprint:Stillreject
    const wrong = ingestFindings(root, key, 'Chapter structure review', [], 'f'.repeat(64))
    expect(wrong.ok).toBe(false)
    // On the turnfingerprint(rerunDeterministic moduleaftertakeArrive):resetoldwheeltimesafterreceive
    const current = computeReview(root, key)
    expect(current.ok).toBe(true)
    const fingerprint = current.record!.ReadingFingerprints
    const rerun = ingestFindings(root, key, 'Chapter structure review', [
      { ProblemStatement: 'There is no clue about the doorway', EvidenceLocation: 'Paragraph 3', ScopeOfInfluence: 'Text_2' },
    ], fingerprint)
    expect(rerun.ok).toBe(true)
    const record = rerun.record!
    // oldCompletestatus reset:justwrite backonemodule,The restMustrerun
    expect(record.Complete).toBe(false)
    expect(Object.values(record.Module).filter((st) => st.Complete === true)).toHaveLength(1)
    // DisposeRecognize relatives:samethreetupleofold disposalInherit
    const inherited = record.Question.find((p) => p.ModuleName === 'Chapter structure review')
    expect(inherited?.DispositionStatus).toBe('Author reserved')
    // Author's opinions retained across manuscripts
    expect(record.Question.some((p) => p.ModuleName === 'AuthorSOpinion' && p.ProblemStatement === 'Start a little colder')).toBe(true)
    // The fingerprint has been refreshed to the current input
    expect(record.ReadingFingerprints).toBe(fingerprint)
    // No.twowheelcontinuewrite backalsoMustmentionsupplythisportioninputoffingerprint.
    expect(ingestFindings(root, key, 'TextSpecificationCheck', [], fingerprint).ok).toBe(true)
  })

  it('After resetting, write back module by module until all is completed, and the derivation can be prepared for finalization.', () => {
    const root = mkBook()
    confirmWithHard(root)
    assembleMaterials(root, key)
    putPending(root, `The wind is strong at the entrance of the alley.${HARD}. He didn't look back.`)
    expect(runReview(root, key).ok).toBe(true)
    ingestAll(root)
    expect(loadReviewRecord(root, key)!.Complete).toBe(true)
    putPending(root, `The rain stopped early.${HARD}. He glanced back.`)
    const fingerprint = computeReview(root, key).record!.ReadingFingerprints
    // SimulationscriptOn the turnfull amountrerun:Deterministic modulepressnameone by onebringreturncurrentDiscovery
    const deterministic = ['TextSpecificationCheck', 'SetupAndTimingCheck']
    for (const name of deterministic) {
      const r = ingestFindings(root, key, name, [], fingerprint)
      expect(r.ok).toBe(true)
    }
    // AllSemanticsmoduleStillone by onecarrysameportioninputoffingerprint.
    for (const name of listChecks().filter((c) => c.ExecutionForm !== 'Author').map((c) => c.Name_2)) {
      const r = ingestFindings(root, key, name, [], fingerprint)
      expect(r.ok, name).toBe(true)
    }
    const record = loadReviewRecord(root, key)!
    expect(record.Complete).toBe(true)
    expect(record.Question).toEqual([])
  })
})

describe('The module to be written back has the same source as the completed module(#162 Return)', () => {
  const allModules = () => listChecks().filter((c) => c.ExecutionForm !== 'Author').map((c) => c.Name_2)

  it('The first round of pre-built records is written back module by module: module to be written back = registered complete set minus written back, empty when and only if completed', () => {
    const root = mkBook()
    confirmWithHard(root)
    assembleMaterials(root, key)
    putPending(root, `The wind is strong at the entrance of the alley.${HARD}. He didn't look back.`)
    const names = allModules()
    const fingerprint = computeReview(root, key).record!.ReadingFingerprints
    for (const [i, name] of names.entries()) {
      const r = ingestFindings(root, key, name, [], fingerprint)
      expect(r.ok, name).toBe(true)
      expect(r.ModuleToBeWrittenBack).toEqual(names.slice(i + 1))
      expect(r.record!.Complete).toBe(i === names.length - 1)
    }
  })

  it('After resetting with fingerprint: all modules except the module just written back are listed as pending write back', () => {
    const root = mkBook()
    confirmWithHard(root)
    assembleMaterials(root, key)
    putPending(root, `The wind is strong at the entrance of the alley.${HARD}. He didn't look back.`)
    expect(runReview(root, key).ok).toBe(true)
    ingestAll(root)
    putPending(root, `The rain stopped early.${HARD}. He glanced back.`)
    const r = ingestFindings(root, key, 'TextSpecificationCheck', [], computeReview(root, key).record!.ReadingFingerprints)
    expect(r.ok).toBe(true)
    expect(r.record!.Complete).toBe(false)
    expect(r.ModuleToBeWrittenBack).toEqual(allModules().filter((name) => name !== 'TextSpecificationCheck'))
  })
})
