import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {
  confirmOutline,
  loadReviewRecord,
  seedMinDesign,
  writeCandidate,
} from '../src/index'
import { ingestFindings, listChecks, registerDefaultChecks, resetChecks, runReview } from '@webnovel/review'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
function mkDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  roots.push(dir)
  return dir
}
afterAll(() => { for (const root of roots) { try { removeFixtureSync(root) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })

const key = { Volume: 1, Chapter: 1, ChapterName: 'opening mission' } as const
const HARD = 'The protagonist must be named and appear at the opening'

function confirmWithHard(root: string): void {
  seedMinDesign(root)
  const body = [
    '# Chapter details', '', '## positioning segment', '', '### Source fields and merge relationships', 'The opening task is undertaken in a single chapter', '',
    '### Chapter function', '', `- [Hard〕${HARD}`, '',
    '### perspective and focus', 'Protagonist\'s perspective', '', '### Space-time anchoring', 'City gate, early morning', '',
    '### start and end boundaries', 'From arriving at the city gate to discovering something strange', '', '### Storyline and Commitment Distribution', 'Advance mainline commitments', '',
    '### information boundary', 'Only reveal what the protagonist sees', '', '### Mood and Rhythm Targets', 'Leave a hook after tension', '',
    '### Precondition check results', 'The source and window have been checked, and the preset settings are not blank.', '',
    '## Detailed outline section', '', '### unit 1', '',
    '- target: opening', '- characters: Protagonist', '- time and space: city gate', '- action/conflict: Cross-examination and discovery', '- Information disclosure: Abnormal clues', '- status change: from calm to alert', '',
  ].join('\n')
  writeCandidate(root, { Volume: 1, Chapter: 1, ChapterName: key.ChapterName, SourceCited: ['work contract/contract.md@1'], body })
  const r = confirmOutline(root, key)
  if (!r.ok) throw new Error(`confirm failed:${r.gaps.join(';')}`)
  fs.mkdirSync(path.join(root, `Draft area/draft/volume01-${key.ChapterName}`), { recursive: true })
  fs.writeFileSync(
    path.join(root, `Draft area/draft/volume01-${key.ChapterName}/manuscript1.md`),
    `---
role: Manuscript to be reviewed
selected: true
version: 1
parent version: null
Generate module: writing
---
To sum up,${HARD}.\n`,
    'utf-8',
  )
}

describe('Author opinion review module(A14)', () => {
  it('Execution formfor「Author",Rerun reviewNogenerate itofmodulestate,NoinfluenceCompletestate', () => {
    const root = mkDir('webnovel-author-mod-')
    confirmWithHard(root)
    resetChecks()
    registerDefaultChecks()
    const mod = listChecks().find((c) => c.Name_2 === 'AuthorSOpinion')
    expect(mod?.ExecutionForm).toBe('Author')

    const reviewed = runReview(root, key)
    expect(reviewed.ok).toBe(true)
    expect(reviewed.record?.Module['AuthorSOpinion']).toBeUndefined() // Not included in this round of plans
    expect(reviewed.record?.Complete).toBe(false) // Isolator Agent Module to be written back
  })

  it('to「Author\'s opinion"write back 2 items found:records containing them,The completion status of other modules remains unchanged;The restModule writebackafter「Complete"NoBeit holds down', () => {
    const root = mkDir('webnovel-author-ingest-')
    confirmWithHard(root)
    resetChecks()
    registerDefaultChecks()
    const reviewed = runReview(root, key)
    expect(reviewed.ok).toBe(true)

    const authorFindings = [
      { ReviewNumber: 'R-Author\'s opinion-1', ModuleName: 'AuthorSOpinion', DiscoveryNumber: 'A1', Severity: 'in', IsItRecommendedToBlock: false, EvidenceLocation: 'Beginning', BasedOnMaterialsAndVersions: 'manuscript1@1', ProblemStatement: 'Insufficient foreshadowing of the protagonist\'s motivations', ScopeOfInfluence: 'Text_2', UncertaintyStatement: '', ModificationSuggestions: 'Add a motivation', SuggestedReturnNode: 'Revise the manuscript', SuggestionReviewModule: 'AuthorSOpinion', MaterialIntegrity: 'complete', DispositionStatus: 'Pending', Dispose: 'Pending' },
      { ReviewNumber: 'R-Author\'s opinion-2', ModuleName: 'AuthorSOpinion', DiscoveryNumber: 'A2', Severity: 'low', IsItRecommendedToBlock: false, EvidenceLocation: 'dialogue', BasedOnMaterialsAndVersions: 'manuscript1@1', ProblemStatement: 'The veteran\'s words are too literal', ScopeOfInfluence: 'Text_2', UncertaintyStatement: '', ModificationSuggestions: 'colloquial', SuggestedReturnNode: 'Revise the manuscript', SuggestionReviewModule: 'AuthorSOpinion', MaterialIntegrity: 'complete', DispositionStatus: 'Pending', Dispose: 'Pending' },
    ]
    const ingested = ingestFindings(root, key, 'AuthorSOpinion', authorFindings)
    expect(ingested.ok).toBe(true)
    const record = loadReviewRecord(root, key)!
    expect(record.Question.filter((p) => p.ModuleName === 'AuthorSOpinion')).toHaveLength(2)
    expect(record.Module['AuthorSOpinion']?.Complete).toBe(true)
    expect(record.Module['AuthorSOpinion']?.ToBeWrittenBack).toBeFalsy()
    // The completed state of the remaining modules is the same as after re-running.,NoBe「Author's opinion"write backinfluence
    for (const [name, st] of Object.entries(record.Module)) {
      if (name === 'AuthorSOpinion') continue
      expect(JSON.stringify(st), `${name} Complete state unchanged`).toBe(JSON.stringify(reviewed.record!.Module[name]))
    }
    // After writing back the remaining modules,「Complete"forTrue--「Author's opinion"Not hereThis roundPlan,Do not suppress the completed state
    for (const [name, st] of Object.entries(record.Module)) {
      if (name === 'AuthorSOpinion') continue
      if (st.ToBeWrittenBack === true) expect(ingestFindings(root, key, name, [], reviewed.record!.ReadingFingerprints).ok).toBe(true)
    }
    const final = loadReviewRecord(root, key)!
    expect(final.Complete).toBe(true)
  })
})
