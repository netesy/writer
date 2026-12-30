import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { spawnSync } from 'node:child_process'
import { archiveChapter, archiveRetcon } from '../src/commit/archive'
import { serializeDocument } from '../src/repo/frontmatter'
import { queryLedger, queryMemory } from '../src/ledger'
import { planSettlement } from '../src/settlement'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
const key = { Volume: 1, Chapter: 1, ChapterName: 'opening mission' } as const

function mkRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-settlement-'))
  roots.push(root)
  fs.mkdirSync(path.join(root, 'Ledger'), { recursive: true })
  fs.mkdirSync(path.join(root, 'BookMemory'), { recursive: true })
  for (const name of ['StoryLine', 'CharacterArc', 'Commitment', 'Clues', 'Timeline']) {
    fs.writeFileSync(path.join(root, 'Ledger', `${name}.md`), `# ${name}
Existing entries
`, 'utf-8')
  }
  for (const name of ['style of writing', 'decision making', 'dialogue', 'inspiration']) {
    fs.writeFileSync(path.join(root, 'BookMemory', `${name}.md`), `# ${name}\n`, 'utf-8')
  }
  return root
}

function initGit(root: string): void {
  expect(spawnSync('git', ['init'], { cwd: root, windowsHide: true }).status).toBe(0)
  spawnSync('git', ['config', 'user.email', 'test@example.com'], { cwd: root, windowsHide: true })
  spawnSync('git', ['config', 'user.name', 'test'], { cwd: root, windowsHide: true })
  spawnSync('git', ['config', 'commit.gpgsign', 'false'], { cwd: root, windowsHide: true })
}

function putPackage(root: string, candidates: Record<string, string>): string {
  const rel = 'Draft area/Final preparation/volume01-opening mission'
  const dir = path.join(root, rel)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'Text.md'), 'Text\n', 'utf-8')
  fs.writeFileSync(path.join(dir, 'Chapter summary.md'), 'Summary\n', 'utf-8')
  for (const [name, content] of Object.entries(candidates)) fs.writeFileSync(path.join(dir, name), content, 'utf-8')
  fs.writeFileSync(path.join(dir, 'change of facts.md'), candidates['change of facts.md'] ?? '# change of facts\n\n(Nonechange of facts)\n', 'utf-8')
  fs.writeFileSync(path.join(dir, 'Timeline changes.md'), candidates['Timeline changes.md'] ?? '# Timeline changes\n\n(NoneTimeline changes)\n', 'utf-8')
  fs.writeFileSync(path.join(dir, 'Ledger changes.md'), candidates['Ledger changes.md'] ?? '# Ledger changes\n\n(NoneLedger changes)\n', 'utf-8')
  fs.writeFileSync(path.join(dir, 'Book layer memory candidate.md'), candidates['Book layer memory candidate.md'] ?? '# Book layer memory candidate\n\n(no memorycandidate)\n', 'utf-8')
  fs.writeFileSync(path.join(dir, 'Checklist.json'), JSON.stringify({
    schemaVersion: 1,
    File: [
      { Source_3: 'Text.md', Target: 'Finalize/volume01/0001-opening mission.md' },
      { Source_3: 'Chapter summary.md', Target: 'outline/Volume planning/volume01/Chapter summary/0001-opening mission.md' },
    ],
  }), 'utf-8')
  return rel
}

afterAll(() => { for (const root of roots) { try { removeFixtureSync(root) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })

describe('Correct latest ledger history(F07)', () => {
  it('onlyreplaceLatestSame namesegment,oldhistory,next toentryand CRLF Leave blank as is', () => {
    const root = mkRoot()
    const earlier = '# story line\r\n\r\n\r\n## Main line\r\nName:Main line\r\nStatus:In progress\r\n### Text\r\nEarly daysOriginal text.\r\n\r\n\r\n## next to\r\nStatus:In progress\r\n### Text\r\nnext toOriginal text.\r\n\r\n'
    const current = '## Main line\r\nName:Main line\r\nStatus:Cashed\r\n### Text\r\nCurrent text.\r\n\r\n'
    const later = '## Later text\r\nStatus:In progress\r\n### Text\r\nLater textOriginal text.\r\n\r\n\r\n'
    fs.writeFileSync(path.join(root, 'ledger/story line.md'), earlier + current + later)
    const pkg = putPackage(root, { 'Ledger changes.md': '# Ledger changes\n## story line\n### Main line\nStatus:ended\nPlan source:outline#1\nCorrected original text.\n' })
    const plan = planSettlement(root, path.join(root, pkg), { Chapter_2: key, Approve: true, RecordOfDecision: 'Author\'s correction' }, key, 'Correction')
    expect(plan.ok).toBe(true)
    if (!plan.ok) return
    const output = plan.ops.find(op => op.relPath === 'ledger/story line.md')!.content
    expect(output.startsWith(earlier)).toBe(true)
    expect(output.endsWith(later)).toBe(true)
    expect(output).not.toContain('Current text')
    expect(output.match(/^## Main line\r?$/gm)).toHaveLength(2)
    fs.writeFileSync(path.join(root, 'ledger/story line.md'), output)
    const latest = queryLedger(root, { Classification: 'StoryLine', Name_2: 'Main line' })
    expect(latest.ok).toBe(true)
    expect(latest.entries[0]?.Field['Status']).toBe('ended')
    expect(latest.entries[0]?.Text_2).toContain('Corrected original text')
  })

  it.each(['## Main line\nName:another name\n', '## Other titles\nName:Main line\n', '## Main line\nName:Main line\nName:Main line\n'])('Refuse to correct if there is any ambiguity between title and name', (section) => {
    const root = mkRoot()
    const original = '# story line\n\n' + section + 'Status:In progress\n### Text\nOriginal text.\n'
    fs.writeFileSync(path.join(root, 'ledger/story line.md'), original)
    const pkg = putPackage(root, { 'Ledger changes.md': '# Ledger changes\n## story line\n### Main line\nStatus:ended\nPlan source:outline#1\n' })
    expect(planSettlement(root, path.join(root, pkg), { Chapter_2: key, Approve: true, RecordOfDecision: 'Author\'s correction' }, key, 'Correction'))
      .toMatchObject({ ok: false, reason: expect.stringMatching(/Ambiguity/) })
    expect(fs.readFileSync(path.join(root, 'ledger/story line.md'), 'utf8')).toBe(original)
  })
})

describe('Final draft precipitation', () => {
  it('When not approved fail-closed And don\'t write any real source', () => {
    const root = mkRoot()
    const pkg = putPackage(root, { 'Timeline changes.md': '# Timeline changes\n\n## Unusual noise at the city gate\nevent:Anomaly found\n' })
    const result = archiveChapter({ bookRoot: root, packageDir: pkg, summary: 'Archive the opening task' })
    expect(result).toEqual({ ok: false, reason: 'Precipitation candidate exists but author approval is lacking' })
    expect(fs.existsSync(path.join(root, 'Finalize/volume01/0001-opening mission.md'))).toBe(false)
    expect(fs.readFileSync(path.join(root, 'ledger/timeline.md'), 'utf-8')).not.toContain('Unusual noise at the city gate')
  })

  it('approveafterwilltimeline,ledger,memorywithTextputentersame ch Submit', () => {
    const root = mkRoot()
    initGit(root)
    const pkg = putPackage(root, {
      'Timeline changes.md': '# Timeline changes\n\n## Unusual noise at the city gate\nevent:Anomaly found\n',
      'Ledger changes.md': [
        '# Ledger changes',
        '## story line', '### Mainline start', 'Name: Mainline Startup', 'Status: In Progress', 'Plan source:outline#1', 'Note: This line belongs to the main text',
        '## character arc', '### The protagonist is alert', 'Status: In Progress', 'Plan source:outline#2',
        '## Commitment', '### Find out the abnormal noise', 'Status: In Progress', 'Plan source:outline#3',
        '## clues', '### paper crane', 'Status: Buried', 'Plan source:outline#4', 'embedding point:No.1Chapter', 'Expected redemption range:No.8-12Chapter',
        '',
      ].join('\n'),
      'Book layer memory candidate.md': [
        '# Book layer memory candidate',
        '## style of writing', '### restrain narrative', 'Status: Candidate', 'Keep sentences short and use less explanatory narration.', 'Example: He didn\'t look back.',
        '## decision making', '### opening perspective', 'Status: Candidate', 'The opening chapter uses the protagonist\'s limited perspective.',
        '## dialogue', '### Protagonist\'s tone', 'Status: Candidate', 'Avoid lengthy explanations when the protagonist is in danger.',
        '## inspiration', '### Paper crane echoes', 'Status: Candidate', 'The paper crane can be used as an echoing image at the end of the volume.',
        '',
      ].join('\n'),
    })
    const result = archiveChapter({
      bookRoot: root,
      packageDir: pkg,
      summary: 'Archive the opening task',
      settlement: { Chapter_2: key, Approve: true, RecordOfDecision: 'The author approves the first chapter precipitation' },
    })
    expect(result.ok).toBe(true)
    expect(fs.readFileSync(path.join(root, 'ledger/timeline.md'), 'utf-8')).toMatch(/Unusual noise at the city gate|No\.0001Chapter|The author approves the first chapter precipitation/)
    expect(fs.readFileSync(path.join(root, 'ledger/story line.md'), 'utf-8')).toMatch(/Mainline start|Actual landing point:Finalize\/volume01\/0001-opening mission\.md/)
    for (const [file, item] of [['CharacterArc', 'The protagonist is alert'], ['Commitment', 'Find out the abnormal noise'], ['Clues', 'PaperCrane']]) {
      expect(fs.readFileSync(path.join(root, `ledger/${file}.md`), 'utf-8')).toContain(item)
    }
    for (const [item, file] of [['RestrainNarrative', 'book memory/restrain narrative.md'], ['opening perspective', 'book memory/opening perspective.md'], ['Protagonist\'s tone', 'book memory/Protagonist\'s tone.md'], ['Paper crane echoes', 'book memory/Paper crane echoes.md']]) {
      expect(fs.readFileSync(path.join(root, file), 'utf-8')).toContain(item)
    }
    // One thing, one document:Index synchronous rebuild,old class File is not being written with new entries
    expect(fs.readFileSync(path.join(root, 'book memory/Index.md'), 'utf-8')).toContain('[restrain narrative]')
    expect(fs.readFileSync(path.join(root, 'book memory/style of writing.md'), 'utf-8')).not.toContain('RestrainNarrative')
    const memories = queryMemory(root)
    expect(memories.ok).toBe(true)
    if (memories.ok) expect(memories.entries.find((entry) => entry.Name_2 === 'RestrainNarrative')?.Text_2).toContain('Example: He didn\'t look back.')
    const ledger = queryLedger(root)
    expect(ledger.ok).toBe(true)
    if (ledger.ok) expect(ledger.entries.find((entry) => entry.Name_2 === 'Mainline start')?.Text_2).toContain('Note: This line belongs to the main text')
    if (ledger.ok) {
      const timeline = ledger.entries.find((entry) => entry.Classification === 'Timeline' && entry.Name_2 === 'Unusual noise at the city gate')
      expect(timeline?.Field['ChapterNumber']).toBe('No.0001Chapter')
      expect(timeline?.Field['Source_2']).toBe('Finalize/volume01/0001-opening mission.md')
      expect(timeline?.Field['Event']).toContain('Anomaly found')
      expect(timeline?.Field['TimePoint']).toBe('unknown')
    }
    const log = spawnSync('git', ['log', '-1', '--pretty=%s'], { cwd: root, encoding: 'utf-8', windowsHide: true })
    expect(log.stdout.trim()).toBe('ch: Archive the opening task')
  })

  it('Unknown classification, illegal lead field and non-null fact changes fail before writing', () => {
    const cases: Array<{ candidate: Record<string, string>; error: RegExp }> = [
      { candidate: { 'Ledger changes.md': '# Ledger changes\n\n## unknown\n### entry\nStatus:In progress\n' }, error: /Classification unknown/ },
      { candidate: { 'Ledger changes.md': '# Ledger changes\n\n## clues\n### Foreshadowing\nStatus:abandoned\nPlan source:outline#2\nembedding point:No.1Chapter\nExpected redemption range:Volume 1\n' }, error: /Reason for giving up/ },
      { candidate: { 'Ledger changes.md': '# Ledger changes\n\n## Commitment\n### Return to hometown\nStatus:In progress\n' }, error: /Plan source/ },
      { candidate: { 'change of facts.md': '# change of facts\n\n## world rules\n### new law\nAdd new rule\n' }, error: /No guessing module/ },
    ]
    for (const entry of cases) {
      const root = mkRoot()
      const pkg = putPackage(root, entry.candidate)
      const result = archiveChapter({
        bookRoot: root,
        packageDir: pkg,
        summary: 'reject illegal candidates',
        settlement: { Chapter_2: key, Approve: true, RecordOfDecision: 'test verdict' },
      })
      expect(result.ok).toBe(false)
      if (!result.ok) expect(result.reason).toMatch(entry.error)
      expect(fs.existsSync(path.join(root, 'Finalize/volume01/0001-opening mission.md'))).toBe(false)
    }
  })

  it('Candidates with only categories and entry titles and no text must report an error to the entry and should not be left blank.', () => {
    const cases = [
      {
        name: 'Ledger changes.md',
        candidate: { 'Ledger changes.md': '# Ledger changes\n\n## clues\n\n### paper crane\n' },
        error: /clues\/paper crane/,
      },
      {
        name: 'Book layer memory candidate.md',
        candidate: { 'Book layer memory candidate.md': '# Book layer memory candidate\n\n## style of writing\n\n### Short sentence preference\n' },
        error: /style of writing\/Short sentence preference/,
      },
      {
        name: 'Timeline changes.md',
        candidate: { 'Timeline changes.md': '# Timeline changes\n\n## Unusual noise at the city gate\n' },
        error: /Unusual noise at the city gate/,
      },
    ]
    for (const entry of cases) {
      const root = mkRoot()
      initGit(root)
      const pkg = putPackage(root, entry.candidate)
      const result = archiveChapter({
        bookRoot: root,
        packageDir: pkg,
        summary: entry.name,
        settlement: { Chapter_2: key, Approve: true, RecordOfDecision: 'test verdict' },
      })
      expect(result.ok).toBe(false)
      if (!result.ok) expect(result.reason).toMatch(entry.error)
      expect(fs.existsSync(path.join(root, 'Finalize/volume01/0001-opening mission.md'))).toBe(false)
    }
  })

  it('Candidates with only titles will be rejected as candidates without approval.', () => {
    const root = mkRoot()
    const pkg = putPackage(root, { 'Ledger changes.md': '# Ledger changes\n\n## clues\n\n### paper crane\n' })
    const result = archiveChapter({ bookRoot: root, packageDir: pkg, summary: 'No approval' })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.reason).toMatch(/Missing author approval/)
  })

  it('Empty candidates do not need to be approved. Repeat the same request and replay successfully with a trusted receipt.', () => {    const root = mkRoot()
    initGit(root)
    const pkg = putPackage(root, {})
    expect(archiveChapter({ bookRoot: root, packageDir: pkg, summary: 'Empty candidate entry' }).ok).toBe(true)
    const second = archiveChapter({ bookRoot: root, packageDir: pkg, summary: 'Repeat entry' })
    expect(second).toMatchObject({ ok: true, alreadyCommitted: true, message: 'ch: Empty candidate entry' })
    // New changes during the author's period(Content is different)still rejected
    fs.writeFileSync(path.join(root, pkg, 'Text.md'), serializeDocument({ Identity: { Volume: 1, Chapter: 1, ChapterName: 'opening mission' }, Role: 'Finalized' }, 'Text revised by the author.'), 'utf-8')
    const third = archiveChapter({ bookRoot: root, packageDir: pkg, summary: 'Conflict filing' })
    expect(third.ok).toBe(false)
    if (!third.ok) expect(third.reason).toMatch(/Content is different/)
  })
})

describe('Eating books to compensate for precipitation', () => {
  function AlreadyHaveClues(root: string): void {
    fs.writeFileSync(path.join(root, 'Ledger', 'clues.md'), [
      '# clues',
      '',
      '## paper crane',
      'Name: Paper Crane',
      'Type: clue',
      'Status: Buried',
      'Plan source:outline#4',
      'Actual landing point:Finalize/volume01/0001-opening mission.md',
      'Source:Finalize/volume01/0001-opening mission.md',
      'Judgment Record: First Chapter Precipitation',
      '### Text',
      'embedding point:No.1Chapter',
      'Expected redemption range:No.8-12Chapter',
      '',
      '## copper bell',
      'Status: Buried',
      'Plan source:outline#5',
      '### Text',
      'I shouldn\'t be tempted by this book-eating.',
      '',
    ].join('\n'), 'utf-8')
  }

  it('retcon CheckliststraightwriteledgerSamelikeBereject,Mustgoprecipitationservice', () => {
    const root = mkRoot()
    initGit(root)
    const result = archiveRetcon({
      bookRoot: root,
      files: [{ Target: 'ledger/clues.md', Content: '# clues\n\n## paper crane\nStatus:Just write\n' }],
      summary: 'Bypass verification',
    })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.reason).toMatch(/Precipitation services must not be bypassed/)
    expect(fs.readFileSync(path.join(root, 'ledger/clues.md'), 'utf-8')).not.toContain('Just write')
  })

  it('retcon CorrectionExisting entries:wholeArticlereplace,SameFileOthersentryNomove,go retcon: Submit', () => {
    const root = mkRoot()
    initGit(root)
    AlreadyHaveClues(root)
    const pkg = putPackage(root, {
      'Ledger changes.md': [
        '# Ledger changes',
        '## clues',
        '### paper crane',
        'Status: Abandoned',
        'Plan source:outline#4',
        'embedding point:No.1Chapter',
        'Expected redemption range:No.8-12Chapter',
        'Reason for abandonment: Paper crane is no longer valid after changing settings.',
        '',
      ].join('\n'),
    })
    const result = archiveRetcon({
      bookRoot: root,
      packageDir: pkg,
      files: [{ Target: 'world book/characters/A.md', Content: 'Correction\n' }],
      summary: 'paper crane changed',
      settlement: { Chapter_2: key, Approve: true, RecordOfDecision: 'Author\'s verdict: Paper crane line cut off' },
    })
    expect(result.ok).toBe(true)
    const Clues = fs.readFileSync(path.join(root, 'ledger/clues.md'), 'utf-8')
    expect(Clues).toContain('Status: Abandoned')
    expect(Clues).toContain('After changing the setting, Paper Crane no longer exists.')
    expect(Clues).not.toContain('Status:Buried\nPlan source:outline#4')
    // There is only one entry with the same name left(Replace the entire line instead of appending it)
    expect(Clues.match(/^## paper crane$/gm)?.length).toBe(1)
    // Leave other entries as is
    expect(Clues).toContain('## copper bell')
    expect(Clues).toContain('I shouldn\'t be tempted by this book-eating.')
    const log = spawnSync('git', ['log', '-1', '--pretty=%s'], { cwd: root, encoding: 'utf-8', windowsHide: true })
    expect(log.stdout.trim().startsWith('retcon:')).toBe(true)
  })

  it('retcon The corrected field verification is the same as the normal precipitation.', () => {
    const cases: Array<{ candidate: string; error: RegExp }> = [
      { candidate: '# Ledger changes\n## clues\n### paper crane\nStatus:abandoned\nPlan source:outline#4\nembedding point:No.1Chapter\nExpected redemption range:No.8-12Chapter\n', error: /Reason for giving up/ },
      { candidate: '# Ledger changes\n## clues\n### paper crane\nStatus:chaoswrite\nPlan source:outline#4\nembedding point:No.1Chapter\nExpected redemption range:No.8-12Chapter\n', error: /Illegal status/ },
      { candidate: '# Ledger changes\n## unknown\n### paper crane\nStatus:abandoned\n', error: /Classification unknown/ },
    ]
    for (const entry of cases) {
      const root = mkRoot()
      initGit(root)
      AlreadyHaveClues(root)
      const pkg = putPackage(root, { 'Ledger changes.md': entry.candidate })
      const result = archiveRetcon({
        bookRoot: root,
        packageDir: pkg,
        summary: 'illegal correction',
        settlement: { Chapter_2: key, Approve: true, RecordOfDecision: 'test verdict' },
      })
      expect(result.ok).toBe(false)
      if (!result.ok) expect(result.reason).toMatch(entry.error)
      expect(fs.readFileSync(path.join(root, 'ledger/clues.md'), 'utf-8')).toContain('Status: Buried')
    }
  })

  it('retcon Correct non-existent entriesBereject,not silentAppend', () => {
    const root = mkRoot()
    initGit(root)
    AlreadyHaveClues(root)
    const pkg = putPackage(root, {
      'Ledger changes.md': '# Ledger changes\n## clues\n### never existed\nStatus:Received\nPlan source:outline#9\nembedding point:No.1Chapter\nExpected redemption range:No.8-12Chapter\n',
    })
    const result = archiveRetcon({
      bookRoot: root,
      packageDir: pkg,
      summary: 'Correct non-existent entries',
      settlement: { Chapter_2: key, Approve: true, RecordOfDecision: 'test verdict' },
    })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.reason).toMatch(/does not exist/)
    expect(fs.readFileSync(path.join(root, 'ledger/clues.md'), 'utf-8')).not.toContain('never existed')
  })

  it('retcon Corrections still require author approval', () => {
    const root = mkRoot()
    initGit(root)
    AlreadyHaveClues(root)
    const pkg = putPackage(root, {
      'Ledger changes.md': '# Ledger changes\n## clues\n### paper crane\nStatus:Received\nPlan source:outline#4\nembedding point:No.1Chapter\nExpected redemption range:No.8-12Chapter\n',
    })
    const result = archiveRetcon({ bookRoot: root, packageDir: pkg, summary: 'No corrections approved' })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.reason).toMatch(/Missing author approval/)
    expect(fs.readFileSync(path.join(root, 'ledger/clues.md'), 'utf-8')).toContain('Status: Buried')
  })

  it('After the correction, the ledger can still be queried and parsed, and the status is the current state after the correction.', () => {
    const root = mkRoot()
    initGit(root)
    AlreadyHaveClues(root)
    const pkg = putPackage(root, {
      'Ledger changes.md': '# Ledger changes\n## clues\n### paper crane\nStatus:Received\nPlan source:outline#4\nembedding point:No.1Chapter\nExpected redemption range:No.8-12Chapter\n',
    })
    expect(archiveRetcon({
      bookRoot: root,
      packageDir: pkg,
      summary: 'Paper cranes changed for collection',
      settlement: { Chapter_2: key, Approve: true, RecordOfDecision: 'AuthorSVerdict' },
    }).ok).toBe(true)
    const ledger = queryLedger(root, { Classification: 'Clues' })
    expect(ledger.ok).toBe(true)
    if (!ledger.ok) return
    expect(ledger.entries.find((e) => e.Name_2 === 'PaperCrane')?.Field['Status']).toBe('Received')
    expect(ledger.entries.filter((e) => e.Name_2 === 'PaperCrane')).toHaveLength(1)
  })
})
