import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { buildSync } from 'esbuild'
import { createNovelTools, type ToolExecContext } from '../src/novel-tools'
import { APPROVE_LABEL, REJECT_LABEL, archiveRetcon, confirmDraftRetention, countProseText, inspectChapterOpening, paths, parseDocument, previewDraftRetention, serializeDocument, writeBookMemory, writeFileAtomic, type AskFn } from '../../core/src/index'
import { contentHash, type ArchiveReceipt } from '../../core/src/commit/receipt'
import { removeSync } from '../../core/src/repo/remove'

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'retcon-tool-receipt-'))
afterAll(() => removeSync(scratch))
const key = { Volume: 1, Chapter: 1, ChapterName: 'copper bell' }
const chapter = paths.FinalChapter(1, 1, key.ChapterName)
const summary = paths.ChapterSummary(1, 1, key.ChapterName)
const world = 'world book/settings/copper bell.md'
const receipts = 'Draft area/.archive-receipts'
const approve: AskFn = async request => ({ answers: [{ id: request.questions[0]!.id, selected: [APPROVE_LABEL] }] })
type Result = { ok: boolean; reason?: string; CompensatingEvent?: string; dests?: string[] }
const toolModule = path.join(scratch, 'tools.cjs')
const seedRoot = path.join(scratch, 'seed', 'Review letter')
let seedBookId: string
beforeAll(async () => {
  buildSync({ entryPoints: [fileURLToPath(new URL('../src/novel-tools.ts', import.meta.url))], outfile: toolModule, bundle: true, platform: 'node', format: 'cjs',
    define: { 'import.meta.url': JSON.stringify(import.meta.url) },
  })
  // Book creation has its own suite. Build one real, pristine Git repository here;
  // every receipt scenario gets a full independent copy, including its Git history.
  fs.mkdirSync(path.dirname(seedRoot), { recursive: true })
  const created = await toolsFor(seedRoot).find(tool => tool.name === 'novel_create_book')!.execute({ bookName: 'Review letter', concept: {
    Status: 'Confirmed', CoreIdeas: 'x', SubjectMatterAndTargetReaders: 'x', ProtagonistSCoreDesires: 'x', MainConflict: 'x', CoreHighlights: 'x', DifferentiationDirection: 'x', MakeItClearWhatYouDonTWant: 'x',
  } }, {}) as { ok: boolean; bookId: string }
  expect(created.ok).toBe(true)
  seedBookId = created.bookId
  git(seedRoot, 'config', 'user.name', 'Receipt test')
  git(seedRoot, 'config', 'user.email', 'receipt@example.com')
  git(seedRoot, 'config', 'commit.gpgsign', 'false')
})

function inProcess(root: string, args: Record<string, unknown>, mode = 'normal') {
  const source = `
    const fs = require('node:fs');
    const path = require('node:path');
    const [modulePath, root, input, mode] = process.argv.slice(1);
    let faultHit = false;
    const rename = fs.renameSync;
    if (mode === 'write-fault') fs.renameSync = (from, to) => {
      if (!faultHit && String(to).replaceAll('\\\\', '/').includes('/.archive-receipts/') && String(from).includes('.webnovel-txn-')) {
        faultHit = true;
        throw Object.assign(new Error('injected receipt failure'), { code: 'EIO' });
      }
      return rename(from, to);
    };
    const tools = require(modulePath).createNovelTools({ workspaceRoot: () => path.dirname(root), bookRootOfBookId: () => root,
      askFn: async request => ({ answers: [{ id: request.questions[0].id, selected: ['${APPROVE_LABEL}'] }] }) });
    tools.find(tool => tool.name === 'novel_apply_retcon').execute(JSON.parse(input), { callId: 'new-process' }).then(result => {
      if (mode === 'lost-response' && result.ok) process.exit(88);
      process.stdout.write(JSON.stringify({ result, faultHit }));
    }).catch(error => { process.stderr.write(String(error)); process.exitCode = 1; });
  `
  return spawnSync(process.execPath, ['-e', source, toolModule, root, JSON.stringify(args), mode], { encoding: 'utf8', windowsHide: true, timeout: 20000 })
}

function put(root: string, relative: string, text: string): void {
  const file = path.join(root, relative)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
}
function git(root: string, ...args: string[]): string {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true })
  expect(result.status, result.stderr).toBe(0)
  return result.stdout.trim()
}
function toolsFor(root: string, askFn: AskFn = approve) {
  return createNovelTools({ workspaceRoot: () => path.dirname(root), bookRootOfBookId: () => root, askFn })
}
async function apply(root: string, args: Record<string, unknown>, ctx: ToolExecContext = {}, askFn = approve): Promise<Result> {
  // Recreate the tools on every call: persistence must live in the book, not a closure.
  return await toolsFor(root, askFn).find(tool => tool.name === 'novel_apply_retcon')!.execute(args, ctx) as Result
}
function snapshot(root: string): Record<string, string> {
  const files: Record<string, string> = {}
  function walk(relative: string): void {
    for (const entry of fs.readdirSync(path.join(root, relative), { withFileTypes: true })) {
      if (entry.name === '.git' || entry.name === '.webnovel') continue
      const file = relative ? `${relative}/${entry.name}` : entry.name
      if (entry.isDirectory()) walk(file)
      else files[file] = fs.readFileSync(path.join(root, file), 'utf8')
    }
  }
  walk('')
  return files
}
function copySeed(source: string, target: string): void {
  // Node 22.19 Windows cpSync can crash on this English-path Git fixture.
  // Keep ordinary independent files without its native recursive-copy path.
  fs.mkdirSync(target)
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name), to = path.join(target, entry.name)
    if (entry.isDirectory()) copySeed(from, to)
    else if (entry.isFile()) fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL)
    else throw new Error('Receipt seed must contain only regular files and directories')
  }
}
async function fixture(candidate: boolean | 'all' = false, name = key.ChapterName, retained?: { recovery: boolean }) {
  const ws = fs.mkdtempSync(path.join(scratch, 'case-'))
  const root = path.join(ws, 'Review letter')
  copySeed(seedRoot, root)
  const draft = `${paths.DraftDirectory(1, name)}/manuscript1.md`
  if (retained) put(root, draft, serializeDocument({ Identity: key, Role: 'ManuscriptToBeReviewed', Selected: true, Version: 1 }, 'Original text.'))
  put(root, paths.FinalChapter(1, 1, name), serializeDocument(retained ? {
    Identity: key, Version: 1, ChapterNumber: 1, Status: 'Finalized', GenerateModule: 'FinalizedAndArchived',
    SourceSnapshot: { SourceDraft: draft, SourceDetails: 'Original detailed outline' }, WordCount_2: { NumberOfCharacters: 4, NumberOfEnglishCharacters: 3 },
    ...(retained.recovery ? { RecoveryInformation: { SourceDraft: draft } } : {}),
  } : { Role: 'Finalize', Version: 1, ...key, ChapterName: name }, 'Original text.'))
  put(root, paths.ChapterSummary(1, 1, name), '# Chapter summary\noriginalSummary.\n')
  put(root, world, serializeDocument({ Name_2: 'copper bell', Nature: 'Facts', Version: 1 }, 'original fact.'))
  if (candidate === 'all') {
    put(root, 'ledger/timeline.md', '# timeline\n\n## Hear the bell\nevent:old events\nChapter number:1\n### Text\noldOriginal text.\n')
    put(root, 'ledger/story line.md', '# story line\n\n## The Mystery of the Bronze Bell\nStatus:In progress\nPlan source:outline#1\n### Text\noldtuneCheck.\n')
    writeBookMemory(root, { Name_2: 'restrain', Class: 'style of writing', Text_2: 'Old memories.', Source_2: chapter, RecordOfDecision: 'Fixture Approval' })
  }
  git(root, 'add', '.')
  git(root, 'commit', '-m', 'ch: fixture')
  const args: Record<string, unknown> = { bookId: seedBookId, ...key, ChapterName: name, CorrectedText: 'Correct text.', CorrectedChapterSummary: 'Correction summary.', Summary: 'Corrected brass bell',
    ...(candidate ? { ChangeOfFacts: '# change of facts\n## settings\n### copper bell\nAfter correctionthe fact.\n' } : {}),
    ...(candidate === 'all' ? {
      TimelineChanges: '# Timeline changes\n## Hear the bell\nevent:Correctionevent\nAfter correctionofpassed.\n',
      LedgerChanges: '# Ledger changes\n## story line\n### The Mystery of the Bronze Bell\nStatus:ended\nPlan source:outline#1\nAfter correctionoftuneCheck.\n',
      MemoryCandidate: '# Book layer memory candidate\n## style of writing\n### restrain\nStatus:candidate\nAfter correctionofmemory.\n',
    } : {}),
  }
  return { root, args }
}
async function failFirst(root: string, args: Record<string, unknown>): Promise<void> {
  put(root, '.git/hooks/pre-commit', '#!/bin/sh\nexit 1\n')
  fs.chmodSync(path.join(root, '.git/hooks/pre-commit'), 0o755)
  const result = await apply(root, args, { callId: 'first' })
  expect(result, JSON.stringify(result)).toMatchObject({ ok: false, reason: expect.stringMatching(/File was written but commit failed/) })
  fs.unlinkSync(path.join(root, '.git/hooks/pre-commit'))
}

describe('F06: Chishu Compensation Complete Toolchain Receipt', () => {
  it.each([[false, false], [false, true], [true, false], [true, true]])('AlreadyRe-signingFinalizeReserveSourceand recalculatestatistics,restoreField=%s,proposal=%s', async (recovery, proposal) => {
    const { root, args } = await fixture(false, key.ChapterName, { recovery })
    const retention = previewDraftRetention(root, key)
    expect(retention.state, JSON.stringify(retention.issues)).toBe('ready')
    expect(confirmDraftRetention(root, { bookId: seedBookId, chapter: key, fingerprint: retention.fingerprint! }).ok).toBe(true)
    const corrected = 'The ferryman finally brought back the copper bell.'
    const request = { ...args, CorrectedText: corrected, ...(proposal ? { ProposalNumber: '0007' } : {}) }
    expect(await apply(root, request)).toMatchObject({ ok: true })
    const doc = parseDocument(fs.readFileSync(path.join(root, chapter), 'utf8'))
    if (!doc.ok) throw new Error(doc.detail)
    const source = `${paths.DraftDirectory(1, key.ChapterName)}/manuscript1.md`
    const { NumberOfEnglishCharacters, NumberOfCharacters } = countProseText(corrected)
    expect(doc.data.fields).toMatchObject({
      SourceSnapshot: { SourceDraft: source, SourceDetails: 'Original detailed outline', ...(proposal ? { Compensation: '0007' } : {}) },
      WordCount_2: { NumberOfEnglishCharacters, NumberOfCharacters }, ...(recovery ? { RecoveryInformation: { SourceDraft: source } } : {}),
    })
    expect(doc.data.fields).not.toHaveProperty('Selected')
    expect(previewDraftRetention(root, key)).toMatchObject({ ok: true, state: 'unchanged' })
    const opening = inspectChapterOpening(root)
    expect(opening.Status, JSON.stringify(opening.Question)).toBe('Boundaries checked')
    const head = git(root, 'rev-parse', 'HEAD')
    expect(await apply(root, request)).toMatchObject({ ok: true })
    expect(git(root, 'rev-parse', 'HEAD')).toBe(head)
    if (!recovery && !proposal) {
      fs.unlinkSync(path.join(root, chapter))
      expect(() => writeFileAtomic(root, source, 'Old chapter source manuscripts cannot be reused')).toThrow(/Leave a file/)
    }
  }, 120_000)
  it('Formal events retain proposals and affected artifacts, and replay after a failed submission does not rewrite metadata.', async () => {
    const { root, args } = await fixture()
    args['ProposalNumber'] = '0007'
    await failFirst(root, args)
    const relative = 'Finalize/volume01/compensation/compensation-0001.md'
    const original = fs.readFileSync(path.join(root, relative), 'utf8')
    const event = parseDocument(original)
    expect(event.ok).toBe(true)
    if (!event.ok) throw new Error(event.detail)
    expect(event.data.fields).toMatchObject({ RelatedProposals: '0007', AffectedArtifacts: [chapter], Date: expect.any(String) })
    expect(event.data.body).toContain('Corrected brass bell')
    const before = snapshot(root)
    const retry = await apply(root, args, { callId: 'metadata-retry' })
    expect(retry).toMatchObject({ ok: true, CompensatingEvent: relative })
    expect(snapshot(root)).toEqual(before)
    expect(git(root, '-c', 'core.quotepath=false', 'show', '--pretty=format:', '--name-only', 'HEAD').split('\n')).toContain(relative)
    const head = git(root, 'rev-parse', 'HEAD')
    expect(await apply(root, args, { callId: 'metadata-replay' })).toMatchObject({ ok: true, CompensatingEvent: relative })
    expect(fs.readFileSync(path.join(root, relative), 'utf8')).toBe(original)
    expect(snapshot(root)).toEqual(before)
    expect(git(root, 'rev-parse', 'HEAD')).toBe(head)
  })

  it.each([false, true, 'all'] as const)('Submission failedafterOnly make upSubmit,successheavyputunchanged(candidate=%s)', async candidate => {
    const { root, args } = await fixture(candidate)
    await failFirst(root, args)
    const before = snapshot(root)
    const count = Number(git(root, 'rev-list', '--count', 'HEAD'))
    const retry = await apply(root, args, { callId: 'retry' })
    expect(retry, JSON.stringify(retry)).toMatchObject({ ok: true })
    expect(snapshot(root)).toEqual(before)
    const doc = parseDocument(fs.readFileSync(path.join(root, chapter), 'utf8'))
    expect(doc.ok && doc.data.fields['Version']).toBe(2)
    expect(fs.readdirSync(path.join(root, 'Finalize/volume01/compensation'))).toHaveLength(1)
    expect(fs.readdirSync(path.join(root, receipts))).toHaveLength(1)
    expect(Number(git(root, 'rev-list', '--count', 'HEAD'))).toBe(count + 1)
    const head = git(root, 'rev-parse', 'HEAD')
    const replay = await apply(root, args, { callId: 'replay' })
    expect(replay).toMatchObject({ ok: true, CompensatingEvent: retry.CompensatingEvent, dests: retry.dests })
    expect(snapshot(root)).toEqual(before)
    expect(git(root, 'rev-parse', 'HEAD')).toBe(head)
    fs.unlinkSync(path.join(root, chapter))
    const deleted = snapshot(root)
    expect(await apply(root, args)).toMatchObject({ ok: false, reason: expect.stringMatching(/conflict/) })
    expect(snapshot(root)).toEqual(deleted)
    expect(git(root, 'rev-parse', 'HEAD')).toBe(head)
  })

  it('The author\'s final modifications after failed submission are retained, and old parameters cannot be overwritten.', async () => {
    const { root, args } = await fixture(true)
    await failFirst(root, args)
    put(root, chapter, serializeDocument({ Role: 'Finalize', Version: 2, ...key }, 'Text written by the author after failure.'))
    const before = snapshot(root)
    const head = git(root, 'rev-parse', 'HEAD')
    const retry = await apply(root, args)
    expect(retry).toMatchObject({ ok: false, reason: expect.stringMatching(/conflict/) })
    expect(snapshot(root)).toEqual(before)
    expect(git(root, 'rev-parse', 'HEAD')).toBe(head)
  })

  it('The new process makes additional submissions and replays lost responses. Even if irrelevant submissions are inserted, only the original output will be recognized.', async () => {
    const { root, args } = await fixture('all')
    await failFirst(root, args)
    put(root, 'outline/Others.md', 'Unrelated submissions\n')
    git(root, 'add', 'outline/Others.md')
    git(root, 'commit', '--only', '-m', 'design: unrelated', '--', 'outline/Others.md')
    put(root, 'outline/temporary storage.md', 'Irrelevant temporary storage cannot be resubmitted\n')
    git(root, 'add', 'outline/temporary storage.md')
    const before = snapshot(root)
    const lost = inProcess(root, args, 'lost-response')
    expect(lost.status, lost.stderr || lost.stdout).toBe(88)
    const head = git(root, 'rev-parse', 'HEAD')
    const replay = inProcess(root, args)
    expect(replay.status, replay.stderr).toBe(0)
    expect(JSON.parse(replay.stdout).result).toMatchObject({ ok: true })
    expect(snapshot(root)).toEqual(before)
    expect(git(root, 'rev-parse', 'HEAD')).toBe(head)
    expect(git(root, 'diff', '--cached', '--name-only', '--', 'outline/temporary storage.md')).not.toBe('')
    expect(git(root, 'ls-files', '--', receipts)).toBe('')
  })

  it('Manually resubmitting all the output and retrying will no longer create a submission.', async () => {
    const { root, args } = await fixture(true)
    await failFirst(root, args)
    git(root, 'commit', '-m', 'The author manually resubmits')
    const before = snapshot(root)
    const head = git(root, 'rev-parse', 'HEAD')
    expect(await apply(root, args)).toMatchObject({ ok: true })
    expect(snapshot(root)).toEqual(before)
    expect(git(root, 'rev-parse', 'HEAD')).toBe(head)
  })

  it.each([summary, 'event', world, 'ledger/timeline.md', 'ledger/story line.md', 'book memory/restrain.md', 'book memory/Index.md'])('Modify or delete original output %s All rejected', async target => {
    const { root, args } = await fixture('all')
    await failFirst(root, args)
    const relative = target === 'event' ? 'Finalize/volume01/compensation/compensation-0001.md' : target
    const original = fs.readFileSync(path.join(root, relative), 'utf8')
    for (const mode of ['edit', 'delete']) {
      if (mode === 'edit') put(root, relative, original + '\nAuthornewModify.\n')
      else fs.unlinkSync(path.join(root, relative))
      const before = snapshot(root)
      const head = git(root, 'rev-parse', 'HEAD')
      expect(await apply(root, args)).toMatchObject({ ok: false, reason: expect.stringMatching(/conflict/) })
      expect(snapshot(root)).toEqual(before)
      expect(git(root, 'rev-parse', 'HEAD')).toBe(head)
    }
  })

  it.each(['candidate', 'receipt', 'metadata', 'missing-receipt'])('damaged or lost %s timereject,NoBuild anothercompensation', async target => {
    const { root, args } = await fixture(true)
    await failFirst(root, args)
    const receiptPath = path.join(root, receipts, fs.readdirSync(path.join(root, receipts))[0]!)
    if (target === 'candidate') {
      const dir = fs.readdirSync(path.join(root, 'Draft area/proposal')).find(name => name.startsWith('retcon-'))!
      put(root, `Draft area/proposal/${dir}/change of facts.md`, '# Candidates for author replacement\n')
    } else if (target === 'missing-receipt') fs.unlinkSync(receiptPath)
    else if (target === 'receipt') fs.writeFileSync(receiptPath, '{broken')
    else {
      const envelope = JSON.parse(fs.readFileSync(receiptPath, 'utf8')) as { receipt: ArchiveReceipt }
      const invalid = { ...envelope.receipt, retcon: { chapter, packageDir: '../escape', inputs: {} } }
      fs.writeFileSync(receiptPath, JSON.stringify({ receipt: invalid, checksum: contentHash(JSON.stringify(invalid)) }))
    }
    const before = snapshot(root)
    const head = git(root, 'rev-parse', 'HEAD')
    expect(await apply(root, args)).toMatchObject({ ok: false, reason: expect.stringMatching(/conflict|damaged|Trusted receipt/) })
    expect(snapshot(root)).toEqual(before)
    expect(git(root, 'rev-parse', 'HEAD')).toBe(head)
  })

  it('Unsubmitted corrections, candidates, proposals or abstracts cannot bypass the original receipt', async () => {
    const { root, args } = await fixture(true)
    await failFirst(root, args)
    const before = snapshot(root)
    const head = git(root, 'rev-parse', 'HEAD')
    for (const field of ['CorrectedText', 'CorrectedChapterSummary', 'ChangeOfFacts', 'Summary', 'ProposalNumber']) {
      expect(await apply(root, { ...args, [field]: 'another request' })).toMatchObject({ ok: false, reason: expect.stringMatching(/conflict/) })
      expect(snapshot(root)).toEqual(before)
      expect(git(root, 'rev-parse', 'HEAD')).toBe(head)
    }
  })

  it('The old low-level receipt refuses to be automatically rewritten when it cannot prove the tool\'s business identity.', async () => {
    const { root, args } = await fixture()
    put(root, '.git/hooks/pre-commit', '#!/bin/sh\nexit 1\n')
    fs.chmodSync(path.join(root, '.git/hooks/pre-commit'), 0o755)
    expect(archiveRetcon({ bookRoot: root, summary: 'Old version compensation', files: [
      { Target: chapter, Content: serializeDocument({ Role: 'Finalize', Version: 2, ...key }, String(args['CorrectedText'])) },
      { Target: 'Finalize/volume01/compensation/compensation-0001.md', Content: '# Compensation event record\nOld version compensation\n' },
    ] })).toMatchObject({ ok: false, written: true })
    fs.unlinkSync(path.join(root, '.git/hooks/pre-commit'))
    const before = snapshot(root)
    const head = git(root, 'rev-parse', 'HEAD')
    expect(await apply(root, args)).toMatchObject({ ok: false, reason: expect.stringMatching(/old receipt/) })
    expect(snapshot(root)).toEqual(before)
    expect(git(root, 'rev-parse', 'HEAD')).toBe(head)
  })

  it('Different requests will be compensated normally after the previous completion, and the evidence of the old request will continue to be retained.', async () => {
    const { root, args } = await fixture(true)
    expect(await apply(root, args)).toMatchObject({ ok: true })
    expect(await apply(root, { ...args, CorrectedText: 'Second explicit correction.' })).toMatchObject({ ok: true })
    const before = snapshot(root)
    const doc = parseDocument(before[chapter]!)
    expect(doc.ok && doc.data.fields['Version']).toBe(3)
    expect(fs.readdirSync(path.join(root, receipts))).toHaveLength(2)
    expect(await apply(root, args)).toMatchObject({ ok: false, reason: expect.stringMatching(/conflict/) })
    expect(snapshot(root)).toEqual(before)
  })

  it('Empty candidates and object key order are normalized; the expiration mark is only written once when the summary is not uploaded.', async () => {
    const { root, args } = await fixture()
    delete args['CorrectedChapterSummary']
    await failFirst(root, args)
    const before = snapshot(root)
    const reordered = Object.fromEntries(Object.entries(args).reverse())
    expect(await apply(root, { ...reordered, ChangeOfFacts: '\n ', MemoryCandidate: '' })).toMatchObject({ ok: true })
    expect(snapshot(root)).toEqual(before)
    expect(before[summary]!.match(/[SummaryExpired〕/g)).toHaveLength(1)
  })

  it('Textwhole filewithpureTextInheritsamewritereturnone,NoCan borrow frontmatter Re-upgrade', async () => {
    const { root, args } = await fixture()
    await failFirst(root, args)
    const before = snapshot(root)
    expect(await apply(root, { ...args, CorrectedText: serializeDocument({ Role: 'Finalize', Version: 99 }, String(args['CorrectedText'])) })).toMatchObject({ ok: true })
    expect(snapshot(root)).toEqual(before)
  })

  it.skipIf(process.platform !== 'win32')('Windows Uppercase and lowercase aliases for chapter names still reuse the original receipt and protect author changes', async () => {
    const { root, args } = await fixture(false, 'Bell')
    await failFirst(root, args)
    const before = snapshot(root)
    expect(await apply(root, { ...args, ChapterName: 'bell', Summary: 'another request' })).toMatchObject({ ok: false, reason: expect.stringMatching(/conflict/) })
    expect(await apply(root, { ...args, ChapterName: 'bell' })).toMatchObject({ ok: true })
    expect(snapshot(root)).toEqual(before)
    const relative = paths.FinalChapter(1, 1, 'Bell')
    put(root, relative, before[relative]! + '\nAuthornewwrite.\n')
    const edited = snapshot(root)
    expect(await apply(root, { ...args, ChapterName: 'BELL' })).toMatchObject({ ok: false, reason: expect.stringMatching(/conflict/) })
    expect(snapshot(root)).toEqual(edited)
  })

  it('Requests for another chapter and another book in the same book are independent and cannot be mistaken for the same request.', async () => {
    const { root, args } = await fixture()
    const secondChapter = paths.FinalChapter(1, 2, 'Follow-up')
    put(root, secondChapter, serializeDocument({ Role: 'Finalize', Version: 1, Volume: 1, Chapter: 2, ChapterName: 'Follow-up' }, 'Chapter 2 original text.'))
    git(root, 'add', secondChapter)
    git(root, 'commit', '-m', 'ch: second')
    await failFirst(root, args)
    const firstWritten = fs.readFileSync(path.join(root, chapter), 'utf8')
    expect(await apply(root, { ...args, Chapter: 2, ChapterName: 'Follow-up' })).toMatchObject({ ok: true })
    expect(fs.readFileSync(path.join(root, chapter), 'utf8')).toBe(firstWritten)
    expect(await apply(root, args)).toMatchObject({ ok: true })
    expect(fs.readdirSync(path.join(root, receipts))).toHaveLength(2)
    const other = await fixture()
    expect(await apply(other.root, other.args)).toMatchObject({ ok: true })
    expect(fs.readdirSync(path.join(other.root, receipts))).toHaveLength(1)
  })

  it('Refusal to resubmit due to change of identity during the waiting period for ruling', async () => {
    const { root, args } = await fixture()
    await failFirst(root, args)
    let expected = snapshot(root)
    const head = git(root, 'rev-parse', 'HEAD')
    const ask: AskFn = async request => {
      const contract = paths.Contract()
      const doc = parseDocument(fs.readFileSync(path.join(root, contract), 'utf8'))
      expect(doc.ok).toBe(true)
      if (!doc.ok) throw new Error('fixture contract invalid')
      put(root, contract, serializeDocument({ ...doc.data.fields, Bookid: 'changed-book-id' }, doc.data.body))
      expected = snapshot(root)
      return approve(request)
    }
    expect(await apply(root, args, {}, ask)).toMatchObject({ ok: false })
    expect(snapshot(root)).toEqual(expected)
    expect(git(root, 'rev-parse', 'HEAD')).toBe(head)
  })

  it.each(['reject', 'cancel', 'edit'])('Try againStillCheckAuthor\'s verdict:%s', async kind => {
    const { root, args } = await fixture()
    await failFirst(root, args)
    const controller = new AbortController()
    let expected = snapshot(root)
    const head = git(root, 'rev-parse', 'HEAD')
    const ask: AskFn = async request => {
      if (kind === 'cancel') controller.abort()
      if (kind === 'edit') {
        put(root, chapter, expected[chapter]! + '\nwaitperiodModified by the author.\n')
        expected = snapshot(root)
      }
      return { answers: [{ id: request.questions[0]!.id, selected: [kind === 'reject' ? REJECT_LABEL : APPROVE_LABEL] }] }
    }
    expect(await apply(root, args, { signal: controller.signal }, ask)).toMatchObject({ ok: false })
    expect(snapshot(root)).toEqual(expected)
    expect(git(root, 'rev-parse', 'HEAD')).toBe(head)
  })

  it('If the receipt writing fails, roll back to the original source, try again to reuse the preparation package and upgrade the version only once.', async () => {
    const { root, args } = await fixture(true)
    const before = snapshot(root)
    const failed = inProcess(root, args, 'write-fault')
    expect(failed.status, failed.stderr).toBe(0)
    expect(JSON.parse(failed.stdout)).toMatchObject({ faultHit: true, result: { ok: false } })
    const after = snapshot(root)
    for (const [file, text] of Object.entries(before)) expect(after[file], file).toBe(text)
    expect(fs.readdirSync(path.join(root, receipts))).toHaveLength(0)
    expect(await apply(root, args)).toMatchObject({ ok: true })
    expect(fs.readdirSync(path.join(root, 'Draft area/proposal'))).toHaveLength(1)
    const doc = parseDocument(fs.readFileSync(path.join(root, chapter), 'utf8'))
    expect(doc.ok && doc.data.fields['Version']).toBe(2)
  })

  it('After the first write fails, the preparation package is modified, and the changes are retained even if retried.', async () => {
    const { root, args } = await fixture(true)
    const failed = inProcess(root, args, 'write-fault')
    expect(failed.status, failed.stderr).toBe(0)
    expect(JSON.parse(failed.stdout)).toMatchObject({ faultHit: true, result: { ok: false } })
    const dir = fs.readdirSync(path.join(root, 'Draft area/proposal'))[0]!
    put(root, `Draft area/proposal/${dir}/change of facts.md`, '# Preparation package modified by the author\n')
    const before = snapshot(root)
    expect(await apply(root, args)).toMatchObject({ ok: false, reason: expect.stringMatching(/conflict/) })
    expect(snapshot(root)).toEqual(before)
  })
})
