/**
 * S4 Acceptance:proposalthreepiece set(§9.5 Field)+ retcon flow(CorrectionfallBit/retcon: Submit/compensationstaytrace/rulingdoor).
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as nodePath from 'node:path'
import * as os from 'node:os'
import {
  archiveRetcon,
  archiveChapter,
  confirmOutline,
  loadProposal,
  preparePack,
  recordRetconEvent,
  registerProposal,
  resolveProposal,
  seedMinDesign,
  serializeDocument,
  writeCandidate,
  paths,
  MACHINE_SCHEMA_VERSION,
} from '../src/index'
import { runReview } from '@webnovel/review'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
function mkBook(): string {
  const dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'webnovel-s4-'))
  roots.push(dir)
  seedMinDesign(dir)
  // Book building in real process git init+First submission;Test fixture completion(B6 Health check required)
  const git = (args: readonly string[]): void => { spawnSync('git', args, { cwd: dir, windowsHide: true }) }
  git(['init'])
  git(['config', 'user.email', 'test@example.com'])
  git(['config', 'user.name', 'test'])
  git(['config', 'commit.gpgsign', 'false'])
  return dir
}
afterAll(() => { for (const r of roots) { try { removeFixtureSync(r) } catch { /* Windows Handle delayed release */ } } })
beforeEach(() => { /* Independent book warehouse for each case */ })

const key = { Volume: 1, Chapter: 1, ChapterName: 'opening mission' } as const

function settledBook(root: string): void {
  const refs = ['work contract/contract.md@1', 'world book/Profile/Protagonist.md@1']
  const body = [
    '# Chapter details', '',
    '## positioning segment', '',
    '### Source fields and merge relationships', 'The opening task is undertaken in a single chapter', '',
    '### Chapter function', '',
    '- [Hard〕The protagonist must be named and appear at the opening', '',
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
  writeCandidate(root, { Volume: 1, Chapter: 1, ChapterName: key.ChapterName, SourceCited: refs, body })
  const r = confirmOutline(root, key)
  if (!r.ok) throw new Error(`confirm failed:${r.gaps.join(';')}`)
  const draftDir = nodePath.join(root, 'Draft area/draft/volume01-opening mission')
  fs.mkdirSync(draftDir, { recursive: true })
  fs.writeFileSync(nodePath.join(draftDir, 'manuscript1.md'), serializeDocument({ Role: 'ManuscriptToBeReviewed', Selected: true }, 'Shen Qingwu walked into the city gate, and she clearly remembered the rule that the protagonist must be named in the opening scene.'), 'utf-8')
  // formal chain:review→group package(placeholder candidate,No approval required)→ch: File(take retcon the coverage object)
  const rr = runReview(root, key)
  if (!rr.ok) throw new Error(`runReview failed:${rr.reason ?? ''}`)
  const p = preparePack(root, key)
  if (!p.ok) throw new Error(`preparePack failed:${p.reason ?? ''}`)
  const res = archiveChapter({ bookRoot: root, packageDir: nodePath.join(root, p.dir), summary: 'Chapter 1 opening mission' })
  if (!res.ok) throw new Error(`archive failed:${res.reason ?? ''}`)
}

describe('S4:proposalthreepiece set(§9.5)', () => {
  it('Register→File placement,frontmatter Fields are complete;Increasing number', () => {
    const root = mkBook()
    const a = registerProposal(root, { Domain: 'Content revision', Type: 'Modify plan', Content: 'Take the second volume villain from A Change to B', Source_2: 'Author dialogue instructions' })
    expect(a.ok).toBe(true)
    expect(a.No).toBe('0001')
    const b = registerProposal(root, { Domain: 'CompensationForEatingBooks', Type: 'Eat books', Content: 'No.1Chapter flag description conflicts with settings', Source_2: 'No.1Chapter audit findings 1 Article' })
    expect(b.No).toBe('0002')
    const loaded = loadProposal(root, '0001')
    expect(loaded.ok).toBe(true)
    if (!loaded.ok) return
    expect(loaded.text).toContain('Status: Pending decision')
    expect(loaded.text).toContain('Take the second volume villain from A Change to B')
    expect(loaded.relPath).toBe('Draft area/proposal/0001-Modify plan.md')
  })

  it('decision write back:Only change the status and decision record sections;Repeat ruling denied', () => {
    const root = mkBook()
    const a = registerProposal(root, { Domain: 'Content revision', Type: 'Modify plan', Content: 'Change the villain', Source_2: 'Author dialogue instructions' })
    const r = resolveProposal(root, a.No, 'Pass', 'direction established,The same batch of rectification has not yet been finalized downstream')
    expect(r.ok).toBe(true)
    const loaded = loadProposal(root, a.No)
    if (!loaded.ok) throw new Error('load failed')
    expect(loaded.text).toContain('Status: Passed')
    expect(loaded.text).toContain('[Pass] direction established')
    expect(loaded.text).toContain('Change the villain')
    const dup = resolveProposal(root, a.No, 'Dismiss', 'Reject again')
    expect(dup.ok).toBe(false)
  })

  it('Compensation event record placement', () => {
    const root = mkBook()
    const e = recordRetconEvent(root, { ProposalNumber: '0001', AffectedArtifacts: ['Finalize/volume01/0001-opening mission.md'], LedgerTraces: 'Compensation for eating books:No.1Corrected flag flag settings', Summary: 'Corrected banner description' })
    expect(e.ok).toBe(true)
    expect(fs.readFileSync(nodePath.join(root, e.relPath), 'utf-8')).toContain('Related proposals: "0001"')
  })
})

describe('S4:retcon SubmitpassTao(invariant 3 ofEat booksexception)', () => {
  it('retcon Mode allows overwriting of existing final chapters,ch: with retcon: Submit each', () => {
    const root = mkBook()
    settledBook(root)
    // The final document is at,Ordinary ch: The channel will refuse to overwrite;retcon allow
    const AfterCorrection = serializeDocument({ Identity: { Volume: 1, Chapter: 1, ChapterName: key.ChapterName }, Role: 'Finalized' }, 'Shen Qingwu walked into the city gate--flag rulesherrememberGotclearChu.')
    const r = archiveRetcon({
      bookRoot: root,
      files: [{ Target: paths.FinalChapter(1, 1, key.ChapterName), Content: AfterCorrection }],
      summary: 'Compensation for eating books:Flag description correction',
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(fs.readFileSync(nodePath.join(root, paths.FinalChapter(1, 1, key.ChapterName)), 'utf-8')).toContain('flag rules')
  })
})
