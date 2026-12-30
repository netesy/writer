import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import {
  assembleMaterials,
  confirmOutline,
  countPendingReviewDrafts,
  deriveChapterFacts,
  listChapterDrafts,
  parseDocument,
  serializeDocument,
  scanChapter,
  seedMinDesign,
  writeCandidate,
} from '@webnovel/core'
import { writeDraft } from '@webnovel/drafting'
import { polishDraft } from '../src/index'
import { removeFixtureSync } from '../../core/tests/helpers/remove-fixture'

const roots: string[] = []
function mkBook(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-polish-'))
  roots.push(dir)
  seedMinDesign(dir)
  return dir
}
afterAll(() => { for (const r of roots) { try { removeFixtureSync(r) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })

const key = { Volume: 1, Chapter: 1, ChapterName: 'opening mission' } as const
const refs = ['work contract/contract.md@1', 'world book/Profile/Protagonist.md@1'] as const
// Fidelity can only prove explicit text-presence rules. Semantic constraints
// are covered by review's needs-semantic-review path.
const HARD = 'The protagonist must appear in this chapter'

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

function readyDraft(root: string, body: string): void {
  confirmWithHard(root)
  const assembled = assembleMaterials(root, key)
  if (!assembled.ok) throw new Error(`assemble failed:${assembled.gaps.join(';')}`)
  const w = writeDraft(root, { ...key, body, Selected: true })
  if (!w.ok) throw new Error(`writeDraft failed:${w.gaps.join(';')}`)
}

describe('goAItrace polish', () => {
  it('AI-ish opener removed', () => {
    const root = mkBook()
    readyDraft(root, `To sum up, the wind is strong at the entrance of the alley, and the shadow of the lamp is slanted on the bluestone.${HARD}. He didn't look back, he just moved the umbrella to his shoulder.`)
    const r = polishDraft(root, key)
    expect(r.ok).toBe(true)
    const text = fs.readFileSync(path.join(root, r.relPath), 'utf-8')
    expect(text).not.toContain('To sum up')
    expect(text).toContain(HARD)
    expect(r.Role).toBe('ManuscriptToBeReviewed')
  })

  it('hard constraints deleted → Fidelity risk, role not Manuscript to be reviewed, derive still polish', () => {
    const root = mkBook()
    readyDraft(root, `${HARD}. The rain stopped.`)
    const draftRel = 'Draft area/draft/volume01-opening mission/manuscript1.md'
    const raw = fs.readFileSync(path.join(root, draftRel), 'utf-8')
    // Use a draft that deletes hard binding sentences:The rules themselves do not delete hard constraints,Therefore, we directly write a polished input version that lacks hard constraints.
    fs.writeFileSync(path.join(root, draftRel), raw.replace(HARD, 'To sum up'), 'utf-8')
    const r = polishDraft(root, key)
    expect(r.ok).toBe(true)
    expect(r.risks.some((x) => x.kind === 'Missing hard constraints')).toBe(true)
    expect(r.Role).not.toBe('ManuscriptToBeReviewed')
    const doc = parseDocument(fs.readFileSync(path.join(root, r.relPath), 'utf-8'))
    expect(doc.ok && doc.data.fields['Role']).not.toBe('ManuscriptToBeReviewed')
    expect(doc.ok && doc.data.fields['FidelityRisk']).toContainEqual(expect.stringContaining('Missing hard constraints'))
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Polish')
  })

  it('Risks that were not adjudicated in the previous round will not be automatically eliminated even if they are not detected again this time.', () => {
    const root = mkBook()
    readyDraft(root, `${HARD}. The rain stopped.`)
    const source = listChapterDrafts(root, key)[0]!
    const original = parseDocument(source.text)
    if (!original.ok) throw new Error(original.detail)
    fs.writeFileSync(path.join(root, source.relPath), serializeDocument({ ...original.data.fields, FidelityRisk: ['location changes'] }, original.data.body))
    const result = polishDraft(root, key)
    expect(result).toMatchObject({ ok: true, Role: 'Draft', risks: [{ kind: 'RequiresReview', detail: 'location changes' }] })
    expect(parseDocument(fs.readFileSync(path.join(root, result.relPath), 'utf8'))).toMatchObject({
      ok: true, data: { fields: { Selected: false, FidelityRisk: ['location changes'] } },
    })
  })

  it('clean polish → role Manuscript to be reviewed, derive review', () => {    const root = mkBook()
    readyDraft(root, `The wind is strong at the entrance of the alley.${HARD}. He didn't look back.`)
    const r = polishDraft(root, key)
    expect(r.ok).toBe(true)
    expect(r.Role).toBe('ManuscriptToBeReviewed')
    expect(r.risks).toHaveLength(0)
    const facts = scanChapter(root, key)
    expect(facts.TheOnlyManuscriptToBeReviewed).toBe(true)
    expect(deriveChapterFacts(facts).Suggestions.Link).toBe('Review')
  })

  it('There is still only one draft for review after the second polish, and the old draft for review is downgraded to a draft.', () => {
    const root = mkBook()
    readyDraft(root, `To sum up, the alley entrance is very windy.${HARD}. He didn't look back.`)
    const first = polishDraft(root, key)
    expect(first.Role).toBe('ManuscriptToBeReviewed')
    expect(countPendingReviewDrafts(root, key)).toBe(1)

    const second = polishDraft(root, key)
    expect(second.ok).toBe(true)
    expect(second.Role).toBe('ManuscriptToBeReviewed')
    expect(second.relPath).not.toBe(first.relPath)
    expect(countPendingReviewDrafts(root, key)).toBe(1)
    expect(scanChapter(root, key).TheOnlyManuscriptToBeReviewed).toBe(true)
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Review')

    const drafts = listChapterDrafts(root, key)
    expect(drafts.filter((d) => d.Role === 'ManuscriptToBeReviewed').map((d) => d.relPath)).toEqual([second.relPath])
    expect(drafts.filter((d) => d.Selected).map((d) => d.relPath)).toEqual([second.relPath])
  })

  it('The second polish is based on the previous version of the manuscript to be reviewed, and the versions are increased step by step.', () => {
    const root = mkBook()
    readyDraft(root, `To sum up, the alley entrance is very windy.${HARD}. He didn't look back.`)
    const first = polishDraft(root, key)
    const second = polishDraft(root, key)
    const byPath = new Map(listChapterDrafts(root, key).map((d) => [d.relPath, d]))
    expect(byPath.get(first.relPath)?.Version).toBe(2)
    expect(byPath.get(second.relPath)?.Version).toBe(3)
    const doc = parseDocument(fs.readFileSync(path.join(root, second.relPath), 'utf-8'))
    expect(doc.ok && doc.data.fields['ParentVersion']).toBe(2)
  })
})
