import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { spawnSync } from 'node:child_process'
import {
  applyRevision,
  archiveChapter,
  assembleMaterials,
  confirmOutline,
  deriveChapterFacts,
  listChapterDrafts,
  preparePack,
  parseDocument,
  scanChapter,
  seedMinDesign,
  serializeDocument,
  paths,
  writeFileAtomic,
  writeCandidate,
} from '../src/index'
import { ingestFindings, planReview, registerDefaultChecks, resetChecks, runReview } from '@webnovel/review'
import { removeSync } from '../src/repo/remove'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
function mkDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  roots.push(dir)
  return dir
}
afterAll(() => { for (const r of roots) { try { removeFixtureSync(r) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })

const key = { Volume: 1, Chapter: 1, ChapterName: 'opening mission' } as const
const refs = ['work contract/contract.md@1', 'world book/Profile/Protagonist.md@1'] as const
const HARD = 'The protagonist must be named and appear at the opening'

function git(cwd: string, args: readonly string[]): ReturnType<typeof spawnSync> {
  return spawnSync('git', args, { cwd, encoding: 'utf-8', windowsHide: true })
}

function initRepo(): string {
  const root = mkDir('webnovel-prepare-')
  expect(git(root, ['init']).status).toBe(0)
  git(root, ['config', 'user.email', 'test@example.com'])
  git(root, ['config', 'user.name', 'test'])
  git(root, ['config', 'commit.gpgsign', 'false'])
  return root
}

function confirmWithHard(root: string): void {
  seedMinDesign(root)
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
  // The real draft must have a version agreement(writing/I can write every polish),The fixture takes its true shape
  fs.writeFileSync(
    path.join(root, rel),
    serializeDocument({ Role: 'ManuscriptToBeReviewed', Selected: true, Version: 1, ParentVersion: null, GenerateModule: 'writing' }, body),
    'utf-8',
  )
}

describe('Minimal revision + Final preparation', () => {
  it('applyRevision produceoutnewoneversionManuscript to be reviewed,Original manuscript downgraded and archived → derive Final preparation', () => {
    const root = mkDir('webnovel-revise-')
    confirmWithHard(root)
    assembleMaterials(root, key)
    putPending(root, `To sum up,${HARD}.`)
    resetChecks()
    registerDefaultChecks()
    const reviewed = runReview(root, key)
    const finding = reviewed.record?.Question.find((p) => p.ProblemStatement.includes('To sum up'))
    expect(finding).toBeTruthy()
    const applied = applyRevision(root, key, {
      DiscoveryNumber: finding!.DiscoveryNumber,
      Dispose: 'Resolved',
      Patch: { old: 'To sum up,', new: '' },
    })
    expect(applied.ok).toBe(true)
    expect(applied.relPath).toBe('Draft area/draft/volume01-opening mission/manuscript2.md')

    // New manuscript with patch,Old manuscripts can be kept as they are and can be traced
    const NewManuscript = fs.readFileSync(path.join(root, 'Draft area/draft/volume01-opening mission/manuscript2.md'), 'utf-8')
    expect(NewManuscript).not.toContain('To sum up')
    const OldDraft = fs.readFileSync(path.join(root, 'Draft area/draft/volume01-opening mission/manuscript1.md'), 'utf-8')
    expect(OldDraft).toContain('To sum up')

    // Version chain and uniqueness
    const drafts = listChapterDrafts(root, key)
    expect(drafts.filter((d) => d.Role === 'ManuscriptToBeReviewed').map((d) => d.file)).toEqual(['manuscript2.md'])
    expect(drafts.filter((d) => d.Selected).map((d) => d.file)).toEqual(['manuscript2.md'])
    const New = drafts.find((d) => d.file === 'manuscript2.md')!
    expect(New.Version).toBe(2)
    const doc = parseDocument(NewManuscript)
    expect(doc.ok && doc.data.fields['ParentVersion']).toBe(1)
    // Write back the rest of the isolators Agent module(empty trial fail-closed:It's not done if you don't write back.)
    const after = runReview(root, key).record
    for (const [name, st] of Object.entries(after?.Module ?? {})) {
      if (st.ToBeWrittenBack === true) expect(ingestFindings(root, key, name, [], after!.ReadingFingerprints).ok).toBe(true)
    }
    // F1:Semantic class hard constraintsproduceRequires review"Discovery--Deal with it according to the real process(Author reserved)push forward later
    const current = JSON.parse(fs.readFileSync(path.join(root, paths.AuditRecords(1, key.ChapterName)), 'utf-8'))
    for (const q of current.Question) {
      if (q.DispositionStatus === 'Pending') {
        const d = applyRevision(root, key, { DiscoveryNumber: q.DiscoveryNumber, Dispose: 'Author reserved' })
        expect(d.ok).toBe(true)
      }
    }
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Final draft preparation and precipitation')
  })

  it('applyRevision WithoutpatchonlyrememberDispose,Noproducenew manuscript', () => {
    const root = mkDir('webnovel-revise-nopatch-')
    confirmWithHard(root)
    assembleMaterials(root, key)
    putPending(root, `To sum up,${HARD}.`)
    resetChecks()
    registerDefaultChecks()
    const finding = runReview(root, key).record!.Question.find((p) => p.ProblemStatement.includes('To sum up'))!
    const applied = applyRevision(root, key, { DiscoveryNumber: finding.DiscoveryNumber, Dispose: 'Author reserved' })
    expect(applied.ok).toBe(true)
    expect(applied.relPath).toBeUndefined()
    expect(listChapterDrafts(root, key).map((d) => d.file)).toEqual(['manuscript1.md'])
  })

  it('true-source Dispose → Reportable to upstream', () => {
    const root = mkDir('webnovel-revise-up-')
    confirmWithHard(root)
    putPending(root, `${HARD}.`)
    resetChecks()
    registerDefaultChecks()
    runReview(root, key)
    const r = applyRevision(root, key, {
      DiscoveryNumber: 'does not exist',
      Dispose: 'Resolved',
      Range: 'world book/Profile/Protagonist.md',
    })
    expect(r).toMatchObject({ ok: false, reason: expect.stringMatching(/^Reportable to upstream/) })
  })

  it('preparePack writes 8 files, volume reconciliation contains deviate or No deviation', () => {
    const root = mkDir('webnovel-pack-')
    confirmWithHard(root)
    putPending(root, `The wind is strong at the entrance of the alley.${HARD}.`)
    const r = preparePack(root, key)
    expect(r.ok).toBe(true)
    const dir = path.join(root, 'Draft area/Final preparation/volume01-opening mission')
    for (const f of ['Checklist.json', 'Text.md', 'change of facts.md', 'Timeline changes.md', 'Ledger changes.md', 'Chapter summary.md', 'volume reconciliation.md', 'Book layer memory candidate.md']) {
      expect(fs.existsSync(path.join(dir, f))).toBe(true)
    }
    const Reconciliation = fs.readFileSync(path.join(dir, 'volume reconciliation.md'), 'utf-8')
    expect(Reconciliation).toMatch(/No deviation|deviate/)
    const Checklist = fs.readFileSync(path.join(dir, 'Checklist.json'), 'utf-8')
    expect(Checklist).not.toMatch(/"target":"Draft area\//)
    expect(Checklist).toContain('Finalize/volume01/0001-opening mission.md')
    expect(Checklist).not.toContain('"source":"volume reconciliation.md"')
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Author\'s final verdict')
  })

  it('preparePack presents actual ledger reconciliation instead of hardcoded No deviation', () => {
    const root = mkDir('webnovel-pack-reconcile-')
    confirmWithHard(root)
    for (const name of ['StoryLine', 'CharacterArc', 'Commitment', 'Clues']) {
      writeFileAtomic(root, paths.Ledger(name as 'StoryLine' | 'CharacterArc' | 'Commitment' | 'Clues'), `# ${name}\n`)
    }
    writeFileAtomic(root, paths.Ledger('Timeline'), '# timeline\n\n## temporary discovery\nevent:accidentclues\nChapter number:No.0001Chapter\n')
    writeFileAtomic(root, paths.PlanningTimeline(1), '# planning timeline\n\n## window overlay\n- planevent[Confirmed〕\n')
    putPending(root, `The wind is strong at the entrance of the alley.${HARD}.`)
    expect(preparePack(root, key).ok).toBe(true)
    const report = fs.readFileSync(path.join(root, 'Draft area/Final preparation/volume01-opening mission/volume reconciliation.md'), 'utf-8')
    expect(report).toContain('temporary discovery')
    expect(report).toContain('Facts Unplanned: Impromptu Discovery')
    expect(report).not.toMatch(/^No deviation$/m)
  })

  it('Text includes finalized frontmatter contract fields', () => {
    const root = mkDir('webnovel-frontmatter-')
    confirmWithHard(root)
    putPending(root, `The wind is strong at the entrance of the alley.${HARD}.`)
    expect(preparePack(root, key).ok).toBe(true)
    const text = fs.readFileSync(path.join(root, 'Draft area/Final preparation/volume01-opening mission/Text.md'), 'utf-8')
    const doc = parseDocument(text)
    expect(doc.ok).toBe(true)
    if (doc.ok) {
      expect(doc.data.fields['Status']).toBe('Finalized')
      expect(doc.data.fields['ChapterNumber']).toBe(1)
      expect(doc.data.fields['WordCount_2']).toMatchObject({ NumberOfEnglishCharacters: expect.any(Number) })
      expect(doc.data.fields['SourceDetailedVersion']).toMatch(/Chapter details/)
      expect(doc.data.fields['FactEntryCitationList']).toEqual([])
    }
  })

  it('Number of English characters counts CJK, not ASCII letters and digits', () => {
    const root = mkDir('webnovel-hancount-')
    confirmWithHard(root)
    putPending(root, `The protagonist walks into the city gate and notices a strange noise.${HARD}.ABC123`)
    expect(preparePack(root, key).ok).toBe(true)
    const doc = parseDocument(
      fs.readFileSync(path.join(root, 'Draft area/Final preparation/volume01-opening mission/Text.md'), 'utf-8'))
    expect(doc.ok).toBe(true)
    if (!doc.ok) return
    const Statistics = doc.data.fields['WordCount_2'] as { NumberOfEnglishCharacters: number; NumberOfCharacters: number }
    const body = `The protagonist walks into the city gate and notices a strange noise.${HARD}.ABC123`
    const Expectation = (body.match(/[㐀-Yi]/g) ?? []).length
    expect(Expectation).toBeGreaterThan(0)
    expect(Statistics.NumberOfEnglishCharacters).toBe(Expectation)
  })

  it('When reconciliation cannot be performed, the list does not lie and the deviation has been reported', () => {
    const root = mkDir('webnovel-manifest-honesty-')
    confirmWithHard(root)
    removeSync(path.join(root, paths.PlanningTimeline(1)))
    putPending(root, `The wind is strong at the entrance of the alley.${HARD}.`)
    expect(preparePack(root, key).ok).toBe(true)
    const dir = path.join(root, 'Draft area/Final preparation/volume01-opening mission')
    expect(fs.readFileSync(path.join(dir, 'volume reconciliation.md'), 'utf-8')).toContain('Unable to reconcile')
    const Checklist = JSON.parse(fs.readFileSync(path.join(dir, 'Checklist.json'), 'utf-8')) as Record<string, unknown>
    expect(Checklist['DeviationReported']).toBe(false)
  })

  it('preparePack Benvolume reconciliationNoOther volumesfactsColumnforNot yetplan,andNorewriteoutline', () => {
    const root = mkDir('webnovel-pack-volume-filter-')
    confirmWithHard(root)
    for (const name of ['StoryLine', 'CharacterArc', 'Commitment', 'Clues'] as const) {
      writeFileAtomic(root, paths.Ledger(name), `# ${name}\n`)
    }
    writeFileAtomic(root, paths.PlanningTimeline(1), '# planning timeline\n\n## window overlay\n- Unusual noise at the city gate[Confirmed〕\n')
    writeFileAtomic(root, paths.PlanningTimeline(2), '# planning timeline\n\n## window overlay\n- Volume 2 Postmortem[Confirmed〕\n')
    writeFileAtomic(root, paths.Ledger('Timeline'), [
      '# timeline',
      '',
      '## Unusual noise at the city gate',
      'Event: Exception found',
      'Actual landing point:Finalize/volume01/0001-opening mission.md',
      '',
      '## Volume 2 Postmortem',
      'event: aftermath',
      'Source:Finalize/volume02/0002-funeral affairs.md',
      '',
    ].join('\n'))
    const outline = fs.readFileSync(path.join(root, paths.Outline(1)), 'utf-8')
    putPending(root, `The wind is strong at the entrance of the alley.${HARD}.`)
    expect(preparePack(root, key).ok).toBe(true)
    const report = fs.readFileSync(path.join(root, 'Draft area/Final preparation/volume01-opening mission/volume reconciliation.md'), 'utf-8')
    expect(report).toContain('Unusual noise at the city gate')
    expect(report).not.toContain('Facts are not planned: Volume 2 Aftermath')
    expect(fs.readFileSync(path.join(root, paths.Outline(1)), 'utf-8')).toBe(outline)
  })

  it('multiple Manuscript to be reviewed → preparePack refuses', () => {    const root = mkDir('webnovel-pack-multi-')
    confirmWithHard(root)
    putPending(root, `The wind is strong at the entrance of the alley.${HARD}.`)
    putPending(root, `Another edition.${HARD}.`, 'manuscript2.md')
    const result = preparePack(root, key)
    expect(result.ok).toBe(false)
    expect(result.reason).toMatch(/Not unique/)
  })

  it('archiveChapter from Checklist → Finalize exists, derive Complete', () => {
    const root = initRepo()
    confirmWithHard(root)
    putPending(root, `The wind is strong at the entrance of the alley.${HARD}.`)
    expect(preparePack(root, key).ok).toBe(true)
    const archived = archiveChapter({
      bookRoot: root,
      packageDir: 'Draft area/Final preparation/volume01-opening mission',
      summary: 'Archive the opening task',
    })
    expect(archived.ok).toBe(true)
    expect(fs.existsSync(path.join(root, 'Finalize/volume01/0001-opening mission.md'))).toBe(true)
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Complete')
  })
})
