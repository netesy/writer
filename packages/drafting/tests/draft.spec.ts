import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import {
  assembleMaterials,
  confirmOutline,
  deriveChapterFacts,
  scanChapter,
  seedMinDesign,
  writeCandidate,
} from '@webnovel/core'
import { loadDraftContext, writeDraft } from '../src/index'
import { removeFixtureSync } from '../../core/tests/helpers/remove-fixture'

const roots: string[] = []
function mkBook(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-draft-'))
  roots.push(dir)
  seedMinDesign(dir)
  return dir
}
afterAll(() => { for (const r of roots) { try { removeFixtureSync(r) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })

const key = { Volume: 1, Chapter: 1, ChapterName: 'opening mission' } as const
const refs = ['work contract/contract.md@1', 'world book/Profile/Protagonist.md@1'] as const

function confirmReady(root: string): void {
  const body = [
    '# Chapter details', '', '## positioning segment', '',
    '### Source fields and merge relationships', 'The opening task is undertaken in a single chapter', '',
    '### Chapter function', 'Set up the opening conflict', '- [soft〕RhythmSmooth', '',
    '### perspective and focus', 'Protagonist\'s perspective', '',
    '### Space-time anchoring', 'City gate, early morning', '',
    '### start and end boundaries', 'From arriving at the city gate to discovering something strange', '',
    '### Storyline and Commitment Distribution', 'Advance mainline commitments', '',
    '### information boundary', 'Only reveal what the protagonist sees', '',
    '### Mood and Rhythm Targets', 'Leave a hook after tension', '',
    '### Precondition check results', 'The source and window have been checked, and the preset settings are not blank.', '',
    '## Detailed outline section', '', '### unit 1', '',
    '- target: Exception found', '- characters: Protagonist', '- time and space: city gate',
    '- action/conflict: Cross-examination and discovery', '- Information disclosure: Abnormal clues', '- status change: from calm to alert', '',
  ].join('\n')
  writeCandidate(root, { Volume: 1, Chapter: 1, ChapterName: 'opening mission', SourceCited: refs, body })
  const r = confirmOutline(root, key)
  if (!r.ok) throw new Error(`confirm failed:${r.gaps.join(';')}`)
}

describe('single draft writing(Plug-in specifications §5 draft agreement)', () => {
  it('R1 broadcast:Details not confirmed/We will not refuse to write if the material package is not assembled.,The report is returned with the result', () => {
    const root = mkBook()
    const r = writeDraft(root, { ...key, body: 'He walked into the rain.' })
    expect(r.ok).toBe(true)
    expect(r.Broadcast).toContain('Details not confirmed')
    expect(r.Broadcast).toContain('Material package is not assembled')
    expect(fs.existsSync(path.join(root, 'Draft area/draft/volume01-opening mission/manuscript1.md'))).toBe(true)
  })

  it('after assemble + writeDraft → derive polish (There is a draft, no Manuscript to be reviewed)', () => {
    const root = mkBook()
    confirmReady(root)
    const assembled = assembleMaterials(root, key)
    expect(assembled.ok).toBe(true)
    const r = writeDraft(root, { ...key, body: 'He walked into the rain.', Selected: true })
    expect(r.ok).toBe(true)
    expect(r.relPath).toBe('Draft area/draft/volume01-opening mission/manuscript1.md')
    const text = fs.readFileSync(path.join(root, r.relPath), 'utf-8')
    expect(text).not.toMatch(/role:\s*Manuscript to be reviewed/)
    expect(text).toMatch(/selected:\s*true/)
    const facts = scanChapter(root, key)
    expect(facts.ThereIsADraft).toBe(true)
    expect(facts.TheOnlyManuscriptToBeReviewed).toBe(false)
    expect(deriveChapterFacts(facts).Suggestions.Link).toBe('Polish')
  })

  it('context loader does not include review files', () => {
    const root = mkBook()
    confirmReady(root)
    assembleMaterials(root, key)
    fs.mkdirSync(path.join(root, 'Draft area/review'), { recursive: true })
    fs.writeFileSync(path.join(root, 'Draft area/review/volume01-opening mission.json'), '{"schemaVersion":1,"Complete":false,"question":[]}', 'utf-8')
    const ctx = loadDraftContext(root, key)
    expect(ctx.DetailedOutline).toMatch(/Chapter details/)
    expect(Object.keys(ctx.MaterialSection).some((k) => k.includes('Tasks in this chapter'))).toBe(true)
    const dumped = JSON.stringify(ctx)
    expect(dumped).not.toContain('Draft area/review')
    expect(dumped).not.toContain('volume01-opening mission.json')
    expect(dumped).not.toMatch(/"Complete"\s*:/)
  })

  it('candidate facts stays in workspace draft only', () => {
    const root = mkBook()
    confirmReady(root)
    assembleMaterials(root, key)
    const r = writeDraft(root, {
      ...key,
      body: 'himgoenterraininside.\n\n## draft candidate facts\n\n- There is an extra light at the alley',
    })
    expect(r.ok).toBe(true)
    const draft = fs.readFileSync(path.join(root, r.relPath), 'utf-8')
    expect(draft).toContain('There is an extra light at the alley')
    expect(fs.existsSync(path.join(root, 'WorldBook'))).toBe(true)
    const world = fs.readFileSync(path.join(root, 'world book/Profile/Protagonist.md'), 'utf-8')
    expect(world).not.toContain('There is an extra light at the alley')
    expect(fs.existsSync(path.join(root, 'outline/Volume planning/volume01/Chapter details/0001-opening mission.md'))).toBe(true)
    const outline = fs.readFileSync(path.join(root, 'outline/Volume planning/volume01/Chapter details/0001-opening mission.md'), 'utf-8')
    expect(outline).not.toContain('There is an extra light at the alley')
  })

  it('Titles with the same prefix as "Draft Candidate Fact Supplement" are not regarded as candidate fact separators.', () => {
    const root = mkBook()
    confirmReady(root)
    assembleMaterials(root, key)
    const r = writeDraft(root, {
      ...key,
      body: 'himgoenterraininside.\n\n## Draft Candidate Facts Supplement\n\nthissegmentYesTextofonepart.',
    })
    expect(r.ok).toBe(true)
    const draft = fs.readFileSync(path.join(root, r.relPath), 'utf-8')
    expect(draft).toContain('## Draft Candidate Facts Supplement')
    expect(draft).toContain('This paragraph is part of the text.')
    expect(draft).not.toMatch(/^- thissegmentYesTextofonepart.$/m)
  })
})
