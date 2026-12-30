import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { spawnSync } from 'node:child_process'
import {
  archiveChapter,
  confirmOutline,
  parseDocument,
  serializeDocument,
  paths,
  preparePack,
  planSettlement,
  seedMinDesign,
  writeCandidate,
  writeBookMemory,
} from '../src/index'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
function mkDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  roots.push(dir)
  return dir
}
afterAll(() => { for (const root of roots) { try { removeFixtureSync(root) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })

function initGit(root: string): void {
  expect(spawnSync('git', ['init'], { cwd: root, windowsHide: true }).status).toBe(0)
  spawnSync('git', ['config', 'user.email', 'test@example.com'], { cwd: root, windowsHide: true })
  spawnSync('git', ['config', 'user.name', 'test'], { cwd: root, windowsHide: true })
  spawnSync('git', ['config', 'commit.gpgsign', 'false'], { cwd: root, windowsHide: true })
}

const key = { Volume: 1, Chapter: 1, ChapterName: 'opening mission' } as const
const HARD = 'The protagonist must be named and appear at the opening'
const PKG = 'Draft area/Final preparation/volume01-opening mission'

function confirmWithHard(root: string): void {
  seedMinDesign(root)
  for (const name of ['StoryLine', 'CharacterArc', 'Commitment', 'Clues', 'Timeline'] as const) {
    fs.mkdirSync(path.join(root, 'Ledger'), { recursive: true })
    fs.writeFileSync(path.join(root, paths.Ledger(name)), `# ${name}\n`, 'utf-8')
  }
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
It's windy at the alley.${HARD}.\n`,
    'utf-8',
  )
}

const LedgerCandidate = [
  '# Ledger changes',
  '## story line', '### Mainline start', 'Status: In Progress', 'Plan source:outline#1',
  '## clues', '### paper crane', 'Status: Buried', 'Plan source:outline#4', 'embedding point:No.1Chapter', 'Expected redemption range:No.8-12Chapter',
  '',
].join('\n')
const TimelineCandidates = '# Timeline changes\n\n## Unusual noise at the city gate\nevent:Anomaly found\n'
const MemoryCandidate = '# Book layer memory candidate\n\n## style of writing\n### restrain narrative\nStatus:candidate\nDescription:Short sentences and restrained narration\nshort sentences,lessuseexplanatorynarration.Example:He didn\'t look back.\nDescription:This isTextinLiftExample,Not a directorySummary.\n'
const ChapterAbstractCandidates = 'The protagonist discovers something strange during interrogation at the city gate. End-of-Chapter State: The protagonist is at the city gate and is about to enter the city, but the strange noise remains unsolved.'

describe('Precipitation candidate novel_prepare_pack Pre-verification(A2)', () => {
  it('Memory update clearly provides old articles, but if the target is changed after preparation, it will refuse to settle.', () => {
    const root = mkDir('webnovel-memory-pack-')
    confirmWithHard(root)
    expect(writeBookMemory(root, { Name_2: 'RestrainNarrative', Class: 'style of writing', Description: 'old rules', Text_2: 'Less explanation.', Source_2: 'conversation', RecordOfDecision: 'Confirm' }).ok).toBe(true)
    const file = path.join(root, 'book memory/restrain narrative.md'), original = fs.readFileSync(file, 'utf8')
    const candidate = '## style of writing\n### restrain narrative\nOperation:update\nStatus:candidate\nDescription:Keep the rules and add exceptions\nless explanation,ButkeyBecausefruitYestoDescription.\n'
    expect(preparePack(root, key, { MemoryCandidate: candidate })).toMatchObject({ ok: false, reason: expect.stringContaining('Complete original text') })
    expect(preparePack(root, key, { MemoryCandidate: candidate, RememberTheOriginalText: { RestrainNarrative: original } }).ok).toBe(true)
    const plan = () => planSettlement(root, path.join(root, PKG), { Chapter_2: key, Approve: true, RecordOfDecision: 'Approve' }, key)
    const result = plan()
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const updatedMemory = parseDocument(result.ops.find(op => op.relPath === 'book memory/restrain narrative.md')!.content)
    expect(updatedMemory.ok && updatedMemory.data.fields['Description']).toBe('Keep the rules and add exceptions')
    expect(result.ops.find(op => op.relPath === 'book memory/restrain narrative.md')?.content).toContain('Little explanation, but the key causes and effects can be explained')
    expect(result.ops.find(op => op.relPath === 'book memory/restrain narrative.md')?.content).not.toContain('Action: update')
    fs.appendFileSync(file, '\nConditions added later by the author.\n')
    expect(plan()).toMatchObject({ ok: false, reason: expect.stringContaining('The original text has changed') })
    expect(fs.readFileSync(file, 'utf8')).toContain('Conditions added later by the author')
    expect(preparePack(root, key, { MemoryCandidate: candidate, RememberTheOriginalText: { RestrainNarrative: original } })).toMatchObject({ ok: false })
  })
  it('missing Plan source Changes to the ledger → ok:false and reason Contains parser original words,No changes to the package directory', () => {
    const root = mkDir('webnovel-cand-a2-')
    confirmWithHard(root)
    const r = preparePack(root, key, {
      LedgerChanges: '# Ledger changes\n\n## clues\n### paper crane\nStatus:Buried\nembedding point:No.1Chapter\nExpected redemption range:No.8-12Chapter\n',
    })
    expect(r.ok).toBe(false)
    expect(r.reason).toMatch(/Plan source/)
    expect(fs.existsSync(path.join(root, PKG))).toBe(false)
  })

  it('The clue field is written after the description → Group package rejected,No changes to the package directory', () => {
    const root = mkDir('webnovel-cand-clue-')
    confirmWithHard(root)
    const r = preparePack(root, key, {
      LedgerChanges: '# Ledger changes\n\n## clues\n### paper crane\nStatus:Buried\nPlan source:outline#4\npaper cranefall onwindow sill.\nembedding point:No.1Chapter\nExpected redemption range:No.8-12Chapter\n',
    })
    expect(r.ok).toBe(false)
    expect(r.reason).toMatch(/The embedding point is not at the beginning of the entry/)
    expect(fs.existsSync(path.join(root, PKG))).toBe(false)
  })

  it.each([
    ['LedgerChanges', '# Ledger changes\n## Commitment\n### Keep records\nStatus:In progress\nPlan source:New to this chapter\nStatus:ended\nDescription.\n', /Status.*Repeat/],
    ['TimelineChanges', '# Timeline changes\n## Entering the city\ntime point:early morning\nThis iscitation:\nevent:AEntering the city.\n', /event field.*Not here.*Beginning/],
  ])('NotprefixorRepeating fieldsingroup packageRejected before:%s', (field, candidate, reason) => {
    const root = mkDir('webnovel-cand-fields-')
    confirmWithHard(root)
    const result = preparePack(root, key, { [field]: candidate })
    expect(result).toMatchObject({ ok: false, reason: expect.stringMatching(reason) })
    expect(fs.existsSync(path.join(root, PKG))).toBe(false)
  })

  it('No candidate package → Four placeholders,Chapter summary is a placeholder instead of the first line(R4)', () => {
    const root = mkDir('webnovel-cand-none-')
    confirmWithHard(root)
    const r = preparePack(root, key)
    expect(r.ok).toBe(true)
    expect(fs.readFileSync(path.join(root, PKG, 'Chapter summary.md'), 'utf-8')).toContain('(No summary precipitation)')
    expect(fs.readFileSync(path.join(root, PKG, 'Ledger changes.md'), 'utf-8')).toContain('(No changes to the ledger)')
    expect(fs.readFileSync(path.join(root, PKG, 'Timeline changes.md'), 'utf-8')).toContain('(No timeline changes)')
    expect(fs.readFileSync(path.join(root, PKG, 'change of facts.md'), 'utf-8')).toContain('(no change of facts)')
    expect(fs.readFileSync(path.join(root, PKG, 'Book layer memory candidate.md'), 'utf-8')).toContain('(no memory candidate)')
    expect(fs.readFileSync(path.join(root, PKG, 'Chapter summary.md'), 'utf-8')).not.toContain('It\'s windy at the alley')
  })
})

describe('Precipitation of true sources after legal candidates are filed(A3/A4)', () => {
  it('ledgerNew entry,timelineNewevent,Chapter summaryforcandidatecontent(A3)', () => {
    const root = mkDir('webnovel-cand-a3-')
    initGit(root)
    confirmWithHard(root)
    const r = preparePack(root, key, {
      TimelineChanges: TimelineCandidates,
      LedgerChanges: LedgerCandidate,
      MemoryCandidate,
      ChapterSummary: ChapterAbstractCandidates,
    })
    expect(r.ok).toBe(true)
    const archived = archiveChapter({
      bookRoot: root,
      packageDir: PKG,
      summary: 'Archive the opening task',
      settlement: { Chapter_2: key, Approve: true, RecordOfDecision: 'The author approves the first chapter precipitation' },
    })
    expect(archived.ok).toBe(true)
    expect(fs.readFileSync(path.join(root, paths.Ledger('StoryLine')), 'utf-8')).toContain('Mainline start')
    expect(fs.readFileSync(path.join(root, paths.Ledger('Clues')), 'utf-8')).toContain('PaperCrane')
    expect(fs.readFileSync(path.join(root, paths.Ledger('Timeline')), 'utf-8')).toContain('Unusual noise at the city gate')
    const Summary = fs.readFileSync(path.join(root, paths.ChapterSummary(1, 1, key.ChapterName)), 'utf-8')
    expect(Summary).toContain(ChapterAbstractCandidates)
    expect(Summary).not.toContain('It\'s windy at the alley')
    // This book remembers every event and file
    expect(fs.existsSync(path.join(root, 'book memory/restrain narrative.md'))).toBe(true)
    expect(fs.readFileSync(path.join(root, 'book memory/Index.md'), 'utf-8')).toContain('[restrain narrative]')
    const memoryDoc = parseDocument(fs.readFileSync(path.join(root, 'book memory/restrain narrative.md'), 'utf8'))
    expect(memoryDoc.ok && memoryDoc.data.fields['Description']).toBe('Short sentences and restrained narration')
    expect(memoryDoc.ok && memoryDoc.data.body).toContain('Description: This is an example from the text')
  })

  it('change of facts:The existing entries are appended to the end and the original text is retained verbatim.,new entry new(A4)', () => {
    const root = mkDir('webnovel-cand-a4-')
    initGit(root)
    confirmWithHard(root)
    const existingRel = path.join(root, 'WorldBook', 'Profile', 'Protagonist.md')
    const before = fs.readFileSync(existingRel, 'utf-8')
    const r = preparePack(root, key, {
      ChangeOfFacts: '# change of facts\n\n## Profile\n### Protagonist\nProtagonistpulloutGot itAncestor Broken Sword,Blade cracksYessee.\n\n### Newcomer\nGatekeeper Veteransonfirst timecome on stage.\n',
    })
    expect(r.ok).toBe(true)
    const archived = archiveChapter({
      bookRoot: root,
      packageDir: PKG,
      summary: 'Archive the opening task',
      settlement: { Chapter_2: key, Approve: true, RecordOfDecision: 'The author approves the first chapter precipitation' },
    })
    expect(archived.ok).toBe(true)
    const after = fs.readFileSync(existingRel, 'utf-8')
    expect(after).toContain('### facts@No.0001Chapter')
    expect(after).toContain('Ancestor Broken Sword')
    // Only increase but not change:Keep text verbatim,frontmatter Fields remain unchanged only version+1
    const beforeDoc = parseDocument(before)
    const afterDoc = parseDocument(after)
    expect(beforeDoc.ok && afterDoc.ok).toBe(true)
    if (beforeDoc.ok && afterDoc.ok) {
      expect(afterDoc.data.body.startsWith(beforeDoc.data.body.replace(/\n+$/, ''))).toBe(true)
      expect(afterDoc.data.fields['Nature']).toBe(beforeDoc.data.fields['Nature'])
      expect(afterDoc.data.fields['Status']).toBe(beforeDoc.data.fields['Status'])
      expect(afterDoc.data.fields['Source_2']).toBe(beforeDoc.data.fields['Source_2'])
    }
    expect(fs.existsSync(path.join(root, 'WorldBook', 'Profile', 'Newcomer.md'))).toBe(true)
    const Newcomer = fs.readFileSync(path.join(root, 'WorldBook', 'Profile', 'Newcomer.md'), 'utf-8')
    expect(Newcomer).toContain('nature: facts')
    expect(Newcomer).toContain('Already a fact')
  })

  it('The World Book compensates for the entire correction of the existing text, missing target or no approval rejection, and the plan remains read-only.', () => {
    const root = mkDir('webnovel-fact-correction-')
    confirmWithHard(root)
    const file = path.join(root, 'world book/Profile/Protagonist.md')
    const initial = parseDocument(fs.readFileSync(file, 'utf8'))
    if (!initial.ok) throw new Error(initial.detail)
    const before = serializeDocument({ ...initial.data.fields, Version: 3 }, initial.data.body)
    fs.writeFileSync(file, before, 'utf8')
    const approval = { Chapter_2: key, Approve: true, RecordOfDecision: 'Test author approves factual correction' }
    preparePack(root, key, { ChangeOfFacts: '# change of facts\n## Profile\n### Protagonist\nthis chapterNo money yetArriveaccount,andNotNocharcoal money system.\n' })
    expect(planSettlement(root, path.join(root, PKG), undefined, key, 'Correction').ok).toBe(false)
    const plan = planSettlement(root, path.join(root, PKG), approval, key, 'Correction')
    expect(plan.ok).toBe(true)
    if (plan.ok) {
      expect(plan.ops).toHaveLength(1)
      const doc = parseDocument(plan.ops[0]!.content)
      expect(doc.ok && doc.data.body.trim()).toBe('The charcoal money in this chapter has not yet arrived, which means that there is no charcoal money system.')
      expect(doc.ok && doc.data.fields['GenerateModule']).toBe('CompensationForEatingBooks')
      const old = parseDocument(before)
      expect(doc.ok && doc.data.fields['Version']).toBe(old.ok ? Number(old.data.fields['Version']) + 1 : null)
    }
    expect(fs.readFileSync(file, 'utf8')).toBe(before)
    preparePack(root, key, { ChangeOfFacts: '# change of facts\n## Profile\n### non-existent person\nNocanuseCorrectionNew.\n' })
    const missing = planSettlement(root, path.join(root, PKG), approval, key, 'Correction')
    expect(missing.ok).toBe(false)
    expect(!missing.ok && missing.reason).toContain('Correction target entry does not exist')
    expect(fs.existsSync(path.join(root, 'world book/Profile/non-existent person.md'))).toBe(false)
  })

  it('Fact changes for unregistered modules → Rejection of entry,No semi-finished products(A4 second half)', () => {
    const root = mkDir('webnovel-cand-a4b-')
    confirmWithHard(root)
    const r = preparePack(root, key, {
      ChangeOfFacts: '# change of facts\n\n## never registered\n### new law\nAdd new rule.\n',
    })
    expect(r.ok).toBe(true) // Package assembly does not determine module existence(When filing planSettlement)
    const archived = archiveChapter({
      bookRoot: root,
      packageDir: PKG,
      summary: 'Archive the opening task',
      settlement: { Chapter_2: key, Approve: true, RecordOfDecision: 'The author approves the first chapter precipitation' },
    })
    expect(archived.ok).toBe(false)
    if (!archived.ok) expect(archived.reason).toMatch(/No guessing module/)
    expect(fs.existsSync(path.join(root, 'Finalize/volume01/0001-opening mission.md'))).toBe(false)
    expect(fs.existsSync(path.join(root, 'WorldBook', 'never registered'))).toBe(false)
  })
})
