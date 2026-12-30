import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import {
  applyRevision,
  composeBody,
  confirmOutline,
  listChapterDrafts,
  parseDocument,
  seedMinDesign,
  splitCandidateFacts,
  writeCandidate,
} from '../src/index'
import { polishDraft } from '@webnovel/polish'
import { registerDefaultChecks, resetChecks, runReview } from '@webnovel/review'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
function mkDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  roots.push(dir)
  return dir
}
afterAll(() => { for (const r of roots) { try { removeFixtureSync(r) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })

const key = { Volume: 1, Chapter: 1, ChapterName: 'opening mission' } as const
const refs = ['work contract/contract.md@1'] as const
const HARD = 'The protagonist must be named and appear at the opening'
const FACTS = [
  'Fact: The protagonist picked up half a bronze talisman at the city gate',
  'Clues buried: Bronze runes | Hidden in an interrogation',
  'Character changes: gatekeeping veteran|From cross-examination to release',
]

function confirmWithHard(root: string): void {
  seedMinDesign(root)
  const body = [
    '# Chapter details', '', '## positioning segment', '', '### Source fields and merge relationships', 'The opening task is undertaken in a single chapter', '',
    '### Chapter function', '', `- [Hard〕${HARD}`, '',
    '### perspective and focus', 'Protagonist\'s perspective', '',
    '### Space-time anchoring', 'City gate, early morning', '',
    '### start and end boundaries', 'From arriving at the city gate to discovering something strange', '',
    '### Storyline and Commitment Distribution', 'Advance mainline commitments', '',
    '### information boundary', 'Only reveal what the protagonist sees', '',
    '### Mood and Rhythm Targets', 'Leave a hook after tension', '',
    '### Precondition check results', 'The source and window have been checked, and the preset settings are not blank.', '',
    '## Detailed outline section', '', '### unit 1', '',
    '- target: opening', '- characters: Protagonist', '- time and space: city gate', '- action/conflict: Cross-examination and discovery', '- Information disclosure: Abnormal clues', '- status change: from calm to alert', '',
  ].join('\n')
  writeCandidate(root, { Volume: 1, Chapter: 1, ChapterName: key.ChapterName, SourceCited: [...refs], body })
  const r = confirmOutline(root, key)
  if (!r.ok) throw new Error(`confirm failed:${r.gaps.join(';')}`)
}

function putPending(root: string, body: string, file = 'manuscript1.md'): void {
  const rel = `Draft area/draft/volume01-${key.ChapterName}/${file}`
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

function factsOf(root: string, file: string): string[] {
  const text = fs.readFileSync(path.join(root, `Draft area/draft/volume01-${key.ChapterName}/${file}`), 'utf-8')
  const doc = parseDocument(text)
  expect(doc.ok).toBe(true)
  return splitCandidateFacts(doc.ok ? doc.data.body : '').facts
}

describe('Candidate fact channel fidelity(A1)', () => {
  it('splitCandidateFacts Only recognize the entire line of titles,prose without title line', () => {
    const body = `first paragraph.

${'## draft candidate facts'}

- facts:A
`
    const split = splitCandidateFacts(body)
    expect(split.prose).toBe('First paragraph.')
    expect(split.facts).toEqual(['Fact: A'])
    const decoy = 'in the text ## Draft Candidate Facts Supplement Belongs to the main text'
    expect(splitCandidateFacts(decoy).facts).toEqual([])
    expect(composeBody('First paragraph.', ['Fact: A'])).toBe('first paragraph.\n\n## draft candidate facts\n\n- facts:A')
  })

  it('The candidate paragraphs of the draft have been polished in two batches and are word-for-word identical after one round of revision.', () => {
    const root = mkDir('webnovel-candidate-')
    confirmWithHard(root)
    const prose = `It's windy at the entrance of the alley, and as mentioned above, someone has been here.${HARD}.`
    putPending(root, composeBody(prose, FACTS))

    const p1 = polishDraft(root, key)
    expect(p1.ok).toBe(true)
    const p2 = polishDraft(root, key)
    expect(p2.ok).toBe(true)
    expect(p2.relPath).not.toBe(p1.relPath)
    expect(factsOf(root, 'manuscript2.md')).toEqual(FACTS)
    expect(factsOf(root, 'manuscript3.md')).toEqual(FACTS)

    resetChecks()
    registerDefaultChecks()
    const reviewed = runReview(root, key)
    const finding = reviewed.record?.Question.find((p) => p.ProblemStatement.includes('To sum up'))
    expect(finding).toBeTruthy()
    const applied = applyRevision(root, key, {
      DiscoveryNumber: finding!.DiscoveryNumber,
      Dispose: 'Resolved',
      Patch: { old: 'To sum up, someone has been here.', new: 'Someone has been here.' },
    })
    expect(applied.ok).toBe(true)

    const finalDraft = listChapterDrafts(root, key).find((d) => d.relPath === applied.relPath)!
    expect(finalDraft).toBeTruthy()
    expect(finalDraft.Role).toBe('ManuscriptToBeReviewed')
    expect(factsOf(root, finalDraft.file)).toEqual(FACTS)
    const finalText = fs.readFileSync(path.join(root, finalDraft.relPath), 'utf-8')
    expect(finalText).toContain('Someone has been here.')
    expect(finalText.match(/## draft candidate facts/g)).toHaveLength(1)
  })

  it('The patch only applies to the main text:Old articles that only appear in candidate fact paragraphs are not hits', () => {
    const root = mkDir('webnovel-candidate-probe-')
    confirmWithHard(root)
    putPending(root, composeBody(`It's windy at the entrance of the alley, and as mentioned above, someone has been here.${HARD}.`, FACTS))
    resetChecks()
    registerDefaultChecks()
    const finding = runReview(root, key).record?.Question.find((p) => p.ProblemStatement.includes('To sum up'))
    expect(finding).toBeTruthy()
    const r = applyRevision(root, key, {
      DiscoveryNumber: finding!.DiscoveryNumber,
      Dispose: 'Resolved',
      Patch: { old: 'Bronze Talisman', new: 'Jade Talisman' },
    })
    expect(r).toEqual({ ok: false, reason: 'Patch old article missed and awaits review' })
  })
})
