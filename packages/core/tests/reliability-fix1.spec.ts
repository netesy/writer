/**
 * Reliability fix batch 1(F2/F3/F7)Acceptance.
 *
 * F2 Unified number pool:Proposals and compensation events share a monotonic sequence,continuous/staggered/PresetSame nameaverageNot covered.
 * F7 Submitrestore:failed hook → written:true Place the order;Remove hook Try again → committed;RepeatTry again → alreadyCommitted;
 * New changes during the author's periodoftargetStillreject.F3 see retcon Same submissionassert(endExample).
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as nodePath from 'node:path'
import * as os from 'node:os'
import {
  archiveChapter,
  archiveRetcon,
  paths,
  registerProposal,
  recordRetconEvent,
  resolveProposal,
  retconEventOps,
  nextProposalNumber,
  seedMinDesign,
  serializeDocument,
  writeCandidate,
  confirmOutline,
  preparePack,
} from '../src/index'
import { runReview } from '@webnovel/review'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
function mkBook(withGit = true): string {
  const dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'webnovel-rel1-'))
  roots.push(dir)
  seedMinDesign(dir)
  if (withGit) {
    const git = (args: readonly string[]): void => { spawnSync('git', args, { cwd: dir, windowsHide: true }) }
    git(['init'])
    git(['config', 'user.email', 'test@example.com'])
    git(['config', 'user.name', 'test'])
    git(['config', 'commit.gpgsign', 'false'])
  }
  return dir
}
afterAll(() => { for (const r of roots) { try { removeFixtureSync(r) } catch { /* Windows Handle delayed release */ } } })

const key = { Volume: 1, Chapter: 1, ChapterName: 'opening mission' } as const
function git(cwd: string, args: readonly string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf-8', windowsHide: true })
  return r.stdout ?? ''
}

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
  const c = confirmOutline(root, key)
  if (!c.ok) throw new Error(`confirm failed:${c.gaps.join(';')}`)
  const draftDir = nodePath.join(root, 'Draft area/draft/volume01-opening mission')
  fs.mkdirSync(draftDir, { recursive: true })
  fs.writeFileSync(nodePath.join(draftDir, 'manuscript1.md'), serializeDocument({ Role: 'ManuscriptToBeReviewed', Selected: true }, 'Shen Qingwu walked into the city gate, and she clearly remembered the rule that the protagonist must be named in the opening scene.'), 'utf-8')
  const rr = runReview(root, key)
  if (!rr.ok) throw new Error(`runReview failed:${rr.reason ?? ''}`)
  const p = preparePack(root, key)
  if (!p.ok) throw new Error(`preparePack failed:${p.reason ?? ''}`)
  const a = archiveChapter({ bookRoot: root, packageDir: nodePath.join(root, p.dir), summary: 'Chapter 1 opening mission' })
  if (!a.ok) throw new Error(`archive failed:${a.reason ?? ''}`)
}

describe('F2:Unified number pool(Proposals and compensation events share a monotonic sequence)', () => {
  it('Two consecutive compensation events → Increasing number,Old records are not overwritten', () => {
    const root = mkBook(false)
    const e1 = recordRetconEvent(root, { AffectedArtifacts: ['Finalize/volume01/0001-opening mission.md'], LedgerTraces: 'Leave a trace', Summary: 'Compensation one' })
    const e2 = recordRetconEvent(root, { AffectedArtifacts: ['Finalize/volume01/0001-opening mission.md'], LedgerTraces: 'Traces 2', Summary: 'Compensation two' })
    expect(e1.relPath).not.toBe(e2.relPath)
    expect(e2.relPath).toContain('compensation-0002')
    expect(fs.readFileSync(nodePath.join(root, e1.relPath), 'utf-8')).toContain('Compensation one')
    expect(fs.readFileSync(nodePath.join(root, e2.relPath), 'utf-8')).toContain('Compensation two')
  })

  it('Proposals and compensation intertwined → Unified pool is monotonic and collision-free', () => {
    const root = mkBook(false)
    const p1 = registerProposal(root, { Domain: 'Content revision', Type: 'Modify plan', Content: 'One', Source_2: 'test' })
    const e1 = recordRetconEvent(root, { AffectedArtifacts: ['x'], LedgerTraces: 'trace', Summary: 'One for one' })
    const p2 = registerProposal(root, { Domain: 'Content revision', Type: 'fact correction', Content: 'Two_2', Source_2: 'test' })
    const e2 = recordRetconEvent(root, { AffectedArtifacts: ['x'], LedgerTraces: 'trace', Summary: 'Pay two' })
    expect([p1.No, e1.relPath, p2.No, e2.relPath]).toEqual(['0001', 'Draft area/proposal/compensation-0002.md', '0003', 'Draft area/proposal/compensation-0004.md'])
  })

  it('retconEventOps(new location):Finalize/volumeNN/compensation/ pure build,After placing the order, it will be included in the unified pool.', () => {
    const root = mkBook(false)
    const op = retconEventOps(root, { AffectedArtifacts: ['x'], LedgerTraces: 'trace', Summary: 'compensate', Volume: 1 })
    expect(op.relPath).toBe('Finalize/volume01/compensation/compensation-0001.md')
    // Reconstruction before placing the order will still take the same number(pure build);The pool increases after placement
    const again = retconEventOps(root, { AffectedArtifacts: ['x'], LedgerTraces: 'trace', Summary: 'compensate', Volume: 1 })
    expect(again.relPath).toBe('Finalize/volume01/compensation/compensation-0001.md')
    fs.mkdirSync(nodePath.join(root, 'Finalize/volume01/compensation'), { recursive: true })
    fs.writeFileSync(nodePath.join(root, op.relPath), op.content, 'utf-8')
    const next = retconEventOps(root, { AffectedArtifacts: ['x'], LedgerTraces: 'trace', Summary: 'Pay two', Volume: 1 })
    expect(next.relPath).toBe('Finalize/volume01/compensation/compensation-0002.md')
    expect(nextProposalNumber(root)).toBe(2)
  })

  it('Preset compensation file with the same name → Increment does not cover(Silent override is not allowed)', () => {
    const root = mkBook(false)
    const p1 = registerProposal(root, { Domain: 'Content revision', Type: 'Modify plan', Content: 'account', Source_2: 'test' })
    const e = recordRetconEvent(root, { AffectedArtifacts: ['x'], LedgerTraces: 'trace', Summary: 'Compensation contentA' })
    void p1
    // e.relPath = compensation-0002.md;Manually preset a placeholder file with the same name for subsequent numbers
    fs.mkdirSync(nodePath.join(root, 'Draft area/proposal'), { recursive: true })
    fs.writeFileSync(nodePath.join(root, 'Draft area/proposal/compensation-0003.md'), 'Existing content cannot be overwritten', 'utf-8')
    const e2 = recordRetconEvent(root, { AffectedArtifacts: ['x'], LedgerTraces: 'trace', Summary: 'Compensation contentB' })
    expect(e2.relPath).toBe('Draft area/proposal/compensation-0004.md')
    expect(fs.readFileSync(nodePath.join(root, 'Draft area/proposal/compensation-0003.md'), 'utf-8')).toBe('Existing content cannot be overwritten')
    expect(fs.readFileSync(nodePath.join(root, e.relPath), 'utf-8')).toContain('Compensation contentA')
  })
})

describe('F7:Retryable recovery after failed submission', () => {
  function writeFailingHook(root: string): void {
    const hooksDir = nodePath.join(root, '.git', 'hooks')
    fs.mkdirSync(hooksDir, { recursive: true })
    // sh script:direct exit 1(Windows Git for Windows Bring your own sh execute hook)
    fs.writeFileSync(nodePath.join(hooksDir, 'pre-commit'), '#!/bin/sh\nexit 1\n', 'utf-8')
    fs.chmodSync(nodePath.join(hooksDir, 'pre-commit'), 0o755)
  }
  function removeHook(root: string): void {
    removeFixtureSync(nodePath.join(root, '.git', 'hooks', 'pre-commit'))
  }

  it('failed hook → ok:false and written:true,File has been placed on disk;Remove hook Try again → committed;Try again → alreadyCommitted And the number of submissions remains unchanged', () => {
    const root = mkBook(true)
    settledBook(root)
    const commitsBefore = git(root, ['rev-list', '--count', 'HEAD']).trim()
    const RelativeToFinalization = paths.FinalChapter(1, 1, key.ChapterName)
    const AfterCorrection = serializeDocument({ Identity: { Volume: 1, Chapter: 1, ChapterName: key.ChapterName }, Role: 'Finalized' }, 'Corrected final text.')

    writeFailingHook(root)
    const fail = archiveRetcon({ bookRoot: root, files: [{ Target: RelativeToFinalization, Content: AfterCorrection }], summary: 'Compensation for eating books:Recovery verification' })
    expect(fail.ok).toBe(false)
    if (fail.ok) return
    expect(fail.written).toBe(true)
    expect(fs.readFileSync(nodePath.join(root, RelativeToFinalization), 'utf-8')).toContain('Corrected final text')
    expect(git(root, ['rev-list', '--count', 'HEAD']).trim()).toBe(commitsBefore)

    removeHook(root)
    const retry = archiveRetcon({ bookRoot: root, files: [{ Target: RelativeToFinalization, Content: AfterCorrection }], summary: 'Compensation for eating books:Recovery verification' })
    expect(retry.ok).toBe(true)
    expect(git(root, ['rev-list', '--count', 'HEAD']).trim()).toBe(String(Number(commitsBefore) + 1))
    expect(git(root, ['log', '-1', '--format=%s']).trim()).toContain('Compensation for eating books:Recovery verification')

    const again = archiveRetcon({ bookRoot: root, files: [{ Target: RelativeToFinalization, Content: AfterCorrection }], summary: 'Compensation for eating books:Recovery verification' })
    expect(again.ok).toBe(true)
    if (again.ok) expect(again.alreadyCommitted).toBe(true)
    expect(git(root, ['rev-list', '--count', 'HEAD']).trim()).toBe(String(Number(commitsBefore) + 1))
  })

  it('ch mode:AlreadytargetmissingTrusted receipttimereject,Can\'t rely onSameTextinferenceArchiveComplete', () => {
    const root = mkBook(true)
    settledBook(root)
    const RelativeToFinalization = paths.FinalChapter(1, 1, key.ChapterName)
    // New changes during the author's period(Content differs from archived version)→ refuse and reason clear「Content is different"
    const r1 = archiveChapter({ bookRoot: root, files: [{ Target: RelativeToFinalization, Content: serializeDocument({ Identity: { Volume: 1, Chapter: 1, ChapterName: key.ChapterName }, Role: 'Finalized' }, 'Another version of the correction.') }], summary: 'ch: Conflict verification' })
    expect(r1.ok).toBe(false)
    if (!r1.ok) expect(r1.reason).toContain('Content is different')
    // Old versionBenAlreadywriteButNoreceiveAccording toofmiddleStatusNoCan automatically infer attachmentsprecipitationAlreadybyComplete.
    const TheCurrentFullTextOfTheFinalDraft = fs.readFileSync(nodePath.join(root, RelativeToFinalization), 'utf-8')
    const r2 = archiveChapter({ bookRoot: root, files: [{ Target: RelativeToFinalization, Content: TheCurrentFullTextOfTheFinalDraft }], summary: 'ch: Idempotent verification' })
    expect(r2.ok).toBe(false)
    if (!r2.ok) {
      expect(r2.written).toBeUndefined()
      expect(r2.reason).toContain('Trusted receipt')
    }
  })
})
