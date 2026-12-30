import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {
  applyRevisionBatch,
  confirmOutline,
  listChapterDrafts,
  loadReviewRecord,
  parseDocument,
  seedMinDesign,
  writeCandidate,
} from '../src/index'
import { ingestFindings, registerDefaultChecks, resetChecks, runReview } from '@webnovel/review'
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
const FACTS = ['Fact: The protagonist picked up half a bronze charm', 'Timeline: End of cross-examination|Early morning on the third day']

function confirmWithHard(root: string): void {
  seedMinDesign(root)
  for (const name of ['StoryLine', 'CharacterArc', 'Commitment', 'Clues', 'Timeline'] as const) {
    fs.mkdirSync(path.join(root, 'Ledger'), { recursive: true })
    fs.writeFileSync(path.join(root, 'Ledger', `${name}.md`), `# ${name}\n`, 'utf-8')
  }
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
}

function putPending(root: string, body: string): void {
  const rel = `Draft area/draft/volume01-${key.ChapterName}/manuscript1.md`
  fs.mkdirSync(path.join(root, path.dirname(rel)), { recursive: true })
  fs.writeFileSync(
    path.join(root, rel),
    `---
role: Manuscript to be reviewed
selected: true
version: 1
parent version: null
Generate module: writing
---
${body}`,
    'utf-8',
  )
}

/** by「Author's opinion"ThroughTaowrite backthreearticle disposaltarget(Discovery number P1/P2/P3). */
function seedFindings(root: string): void {
  resetChecks()
  registerDefaultChecks()
  runReview(root, key)
  const r = ingestFindings(root, key, 'AuthorSOpinion', [
    { ReviewNumber: 'R-Author\'s opinion-1', ModuleName: 'AuthorSOpinion', DiscoveryNumber: 'trial-01-0001-Author\'s opinion-1', Severity: 'in', IsItRecommendedToBlock: false, EvidenceLocation: 'first paragraph', BasedOnMaterialsAndVersions: 'manuscript1@1', ProblemStatement: 'Sluggish opening tempo', ScopeOfInfluence: 'Text_2', UncertaintyStatement: '', ModificationSuggestions: 'Combine the first two sentences', SuggestedReturnNode: 'Revise the manuscript', SuggestionReviewModule: 'AuthorSOpinion', MaterialIntegrity: 'complete', DispositionStatus: 'Pending', Dispose: 'Pending' },
    { ReviewNumber: 'R-Author\'s opinion-2', ModuleName: 'AuthorSOpinion', DiscoveryNumber: 'trial-01-0001-Author\'s opinion-2', Severity: 'low', IsItRecommendedToBlock: false, EvidenceLocation: 'Second paragraph', BasedOnMaterialsAndVersions: 'manuscript1@1', ProblemStatement: 'spoken word repetition', ScopeOfInfluence: 'Text_2', UncertaintyStatement: '', ModificationSuggestions: 'Delete something', SuggestedReturnNode: 'Revise the manuscript', SuggestionReviewModule: 'AuthorSOpinion', MaterialIntegrity: 'complete', DispositionStatus: 'Pending', Dispose: 'Pending' },
    { ReviewNumber: 'R-Author\'s opinion-3', ModuleName: 'AuthorSOpinion', DiscoveryNumber: 'trial-01-0001-Author\'s opinion-3', Severity: 'low', IsItRecommendedToBlock: false, EvidenceLocation: 'ending', BasedOnMaterialsAndVersions: 'manuscript1@1', ProblemStatement: 'The hook is weak', ScopeOfInfluence: 'Text_2', UncertaintyStatement: '', ModificationSuggestions: 'You can also keep the status quo', SuggestedReturnNode: 'Revise the manuscript', SuggestionReviewModule: 'AuthorSOpinion', MaterialIntegrity: 'complete', DispositionStatus: 'Pending', Dispose: 'Pending' },
  ])
  expect(r.ok).toBe(true)
}

describe('Revision and approval(A8)', () => {
  it('Write a new draft at once and write back 3 article disposal:old draftDowngrade,version+1,Disposal instructionsreturnfill in,candidate factsReserve', () => {
    const root = mkDir('webnovel-batch-')
    confirmWithHard(root)
    putPending(root, `To sum up,${HARD}.

## draft candidate facts

${FACTS.map((f) => `- ${f}`).join('\n')}\n`)
    seedFindings(root)

    const res = applyRevisionBatch(root, {
      Volume: 1, Chapter: 1, ChapterName: key.ChapterName,
      NewManuscriptText: `Corrected text.${HARD}.`,
      GenerateModule: 'AuthorSHandModification',
      Dispose: [
        { DiscoveryNumber: 'trial-01-0001-Author\'s opinion-1', Dispose: 'Resolved', ChangeDescription: 'Merged the first two sentences' },
        { DiscoveryNumber: 'trial-01-0001-Author\'s opinion-2', Dispose: 'Author reserved' },
        { DiscoveryNumber: 'trial-01-0001-Author\'s opinion-3', Dispose: 'Dismissed', ChangeDescription: 'Author\'s verdict: Keep the original hook' },
      ],
    })
    expect(res.ok).toBe(true)
    expect(res.relPath).toBe(`Draft area/draft/volume01-${key.ChapterName}/manuscript2.md`)

    const drafts = listChapterDrafts(root, key)
    expect(drafts.filter((d) => d.Role === 'ManuscriptToBeReviewed').map((d) => d.file)).toEqual(['manuscript2.md'])
    const NewManuscript = drafts.find((d) => d.file === 'manuscript2.md')!
    expect(NewManuscript.Version).toBe(2)
    const doc = parseDocument(NewManuscript.text)
    expect(doc.ok).toBe(true)
    if (doc.ok) {
      expect(doc.data.fields['ParentVersion']).toBe(1)
      expect(doc.data.fields['GenerateModule']).toBe('AuthorSHandModification')
      expect(doc.data.fields['SourceSnapshot']).toMatchObject({ DisposalNumber: ['trial-01-0001-Author\'s opinion-1', 'trial-01-0001-Author\'s opinion-2', 'trial-01-0001-Author\'s opinion-3'] })
      const body = doc.data.body
      expect(body).toContain('Corrected text')
      expect(body).toContain('Fact: The protagonist picked up half a bronze charm')
      expect(body).toContain('Timeline: End of cross-examination|Early morning on the third day')
    }
    // The old manuscript remains intact and has been downgraded
    const OldDraft = drafts.find((d) => d.file === 'manuscript1.md')!
    expect(OldDraft.Role).toBe('Draft')
    expect(OldDraft.Selected).toBe(false)
  })

  it('Audit records 3 The disposition status and disposition instructions have been updated.', () => {
    const root = mkDir('webnovel-batch-record-')
    confirmWithHard(root)
    putPending(root, `To sum up,${HARD}.`)
    seedFindings(root)
    const res = applyRevisionBatch(root, {
      Volume: 1, Chapter: 1, ChapterName: key.ChapterName,
      NewManuscriptText: `Corrected text.${HARD}.`,
      Dispose: [
        { DiscoveryNumber: 'trial-01-0001-Author\'s opinion-1', Dispose: 'Resolved', ChangeDescription: 'Merged the first two sentences' },
        { DiscoveryNumber: 'trial-01-0001-Author\'s opinion-2', Dispose: 'Author reserved' },
        { DiscoveryNumber: 'trial-01-0001-Author\'s opinion-3', Dispose: 'Dismissed', ChangeDescription: 'Author\'s verdict: Keep the original hook' },
      ],
    })
    expect(res.ok).toBe(true)
    const record = loadReviewRecord(root, key)
    expect(record).toBeTruthy()
    const byId = new Map(record!.Question.map((p) => [p.DiscoveryNumber, p]))
    expect(byId.get('trial-01-0001-Author\'s opinion-1')?.DispositionStatus).toBe('Resolved')
    expect(byId.get('trial-01-0001-Author\'s opinion-1')?.DisposalInstructions).toBe('Merged the first two sentences')
    expect(byId.get('trial-01-0001-Author\'s opinion-2')?.DispositionStatus).toBe('Author reserved')
    expect(byId.get('trial-01-0001-Author\'s opinion-3')?.DispositionStatus).toBe('Dismissed')
    expect(byId.get('trial-01-0001-Author\'s opinion-3')?.DisposalInstructions).toBe('Author\'s verdict: Keep the original hook')
  })

  it('If there is no new manuscript text, only write back for processing,No new files are generated', () => {
    const root = mkDir('webnovel-batch-nodraft-')
    confirmWithHard(root)
    putPending(root, `To sum up,${HARD}.`)
    seedFindings(root)
    const res = applyRevisionBatch(root, {
      Volume: 1, Chapter: 1, ChapterName: key.ChapterName,
      Dispose: [
        { DiscoveryNumber: 'trial-01-0001-Author\'s opinion-1', Dispose: 'Author reserved' },
        { DiscoveryNumber: 'trial-01-0001-Author\'s opinion-2', Dispose: 'Dismissed', ChangeDescription: 'False positive' },
        { DiscoveryNumber: 'trial-01-0001-Author\'s opinion-3', Dispose: 'Pending' },
      ],
    })
    expect(res.ok).toBe(true)
    expect(res.relPath).toBeUndefined()
    expect(listChapterDrafts(root, key).map((d) => d.file)).toEqual(['manuscript1.md'])
  })

  it('Contains a discovery number that does not exist → Don\'t write the whole batch', () => {
    const root = mkDir('webnovel-batch-miss-')
    confirmWithHard(root)
    putPending(root, `To sum up,${HARD}.`)
    seedFindings(root)
    const res = applyRevisionBatch(root, {
      Volume: 1, Chapter: 1, ChapterName: key.ChapterName,
      NewManuscriptText: `Corrected text.${HARD}.`,
      Dispose: [
        { DiscoveryNumber: 'trial-01-0001-Author\'s opinion-1', Dispose: 'Resolved' },
        { DiscoveryNumber: 'does not exist', Dispose: 'Resolved' },
      ],
    })
    expect(res).toEqual({ ok: false, reason: 'Found item does not exist: does not exist' })
    expect(listChapterDrafts(root, key).map((d) => d.file)).toEqual(['manuscript1.md'])
    const record = loadReviewRecord(root, key)!
    expect(record.Question.find((p) => p.DiscoveryNumber === 'trial-01-0001-Author\'s opinion-1')?.DispositionStatus).toBe('Pending')
  })

  it('Discovery items touching the true source were rejected in batches', () => {
    const root = mkDir('webnovel-batch-true-')
    confirmWithHard(root)
    putPending(root, `${HARD}.`)
    resetChecks()
    registerDefaultChecks()
    runReview(root, key)
    const r = ingestFindings(root, key, 'AuthorSOpinion', [
      { ReviewNumber: 'R-Author\'s opinion-1', ModuleName: 'AuthorSOpinion', DiscoveryNumber: 'trial-01-0001-Author\'s opinion-1', Severity: 'high', IsItRecommendedToBlock: false, EvidenceLocation: 'x', BasedOnMaterialsAndVersions: 'manuscript1@1', ProblemStatement: 'Conflict with settings', ScopeOfInfluence: 'world book/Profile/Protagonist.md', UncertaintyStatement: '', ModificationSuggestions: 'Report upstream', SuggestedReturnNode: 'Revise the manuscript', SuggestionReviewModule: 'AuthorSOpinion', MaterialIntegrity: 'complete', DispositionStatus: 'Pending', Dispose: 'Pending' },
    ])
    expect(r.ok).toBe(true)
    const res = applyRevisionBatch(root, {
      Volume: 1, Chapter: 1, ChapterName: key.ChapterName,
      NewManuscriptText: `${HARD}.`,
      Dispose: [{ DiscoveryNumber: 'trial-01-0001-Author\'s opinion-1', Dispose: 'Resolved' }],
    })
    expect(res).toMatchObject({ ok: false, reason: expect.stringMatching(/^Discovery \S+:Reportable to upstream.*novel_record_proposal.*Correction method/) })
  })
})
