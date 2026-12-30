import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { archiveChapter, inspectPendingSettlementRetention, type ArchiveOptions } from '../src/commit/archive'
import * as receiptModule from '../src/commit/receipt'
import {
  archiveReceiptCommit, archiveReceiptCommitted, archiveReceiptOp, contentHash,
  listArchiveReceipts, makeDraftRetentionReceipt, readArchiveReceipt, type ArchiveReceipt,
} from '../src/commit/receipt'
import { captureDraftRetention, draftRetentionDigest, type DraftRetentionManifest } from '../src/repo/draft-retention'
import { addDraftRetentionAnchor } from '../src/repo/retention-anchor'
import { parseDocument, serializeDocument } from '../src/repo/frontmatter'
import { paths } from '../src/repo/paths'
import { removeSync } from '../src/repo/remove'

const roots: string[] = []
const key = { Volume: 1, Chapter: 1, ChapterName: 'first meeting' }
const chapterPath = paths.FinalChapter(key.Volume, key.Chapter, key.ChapterName)
const summaryPath = paths.ChapterSummary(key.Volume, key.Chapter, key.ChapterName)
const directory = paths.DraftDirectory(key.Volume, key.ChapterName)
const sourceDraft = `${directory}/manuscript1.md`
const prose = 'The protagonist sees a bronze bell at the city gate.'

function temp(): string {
  const root = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'archive-retention-'))
  roots.push(root)
  return root
}

function put(root: string, relative: string, content: string): void {
  fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true })
  fs.writeFileSync(path.join(root, relative), content)
}

function git(root: string, ...args: string[]): string {
  const result = spawnSync('git', ['--no-optional-locks', '-c', 'core.quotepath=false', ...args], { cwd: root, encoding: 'utf8', windowsHide: true })
  expect(result.status, result.stderr).toBe(0)
  return result.stdout.trim()
}

function fixture(): { options: ArchiveOptions; manifest: DraftRetentionManifest } {
  const root = temp()
  git(root, 'init')
  git(root, 'config', 'user.name', 'retention-test')
  git(root, 'config', 'user.email', 'retention-test@example.com')
  git(root, 'config', 'commit.gpgsign', 'false')
  git(root, 'config', 'core.autocrlf', 'false')
  git(root, 'config', 'core.hooksPath', '.git/hooks')
  put(root, '.gitignore', 'Draft area/\n.webnovel/\n')
  put(root, paths.Contract(), serializeDocument({ Bookid: 'retention-test-book', BookstoreFormatVersion: 1 }, '# work contract'))
  put(root, 'ledger/timeline.md', '# timeline\n')
  git(root, 'add', '.')
  git(root, 'commit', '--quiet', '-m', 'vol: Synthesis Book Warehouse')
  put(root, sourceDraft, serializeDocument({ Identity: key, Version: 1, Role: 'ManuscriptToBeReviewed', Selected: true }, prose))
  put(root, `${directory}/manuscript2.md`, serializeDocument({ Identity: key, Version: 2, Role: 'Draft', Selected: false, FidelityRisk: ['another kind of transaction'] }, 'Another draft that was not selected.'))
  put(root, `${directory}/manuscript1.Under drafting.txt`, 'The protagonist has just arrived at the city gate.')
  const { manifest } = captureDraftRetention(root, { bookId: 'retention-test-book', chapter: key, sourceDraft })
  const packageDir = paths.PendingPackageCatalog(key.Volume, key.ChapterName)
  const finalText = serializeDocument({ Identity: key, Status: 'Finalized', Version: 1, GenerateModule: 'FinalizedAndArchived', RecoveryInformation: { SourceDraft: sourceDraft }, DraftSummary: draftRetentionDigest(manifest) }, prose)
  const summaryText = '# Chapter summary\n\nfirst meetingcopper bell.\n'
  for (const [name, content] of Object.entries({
    'Text.md': finalText,
    'Chapter summary.md': summaryText,
    'change of facts.md': '# change of facts\n\n(Nonechange of facts)\n',
    'Timeline changes.md': '# Timeline changes\n\n## Saw the copper bell\nevent:ProtagonistSaw the copper bell\n',
    'Ledger changes.md': '# Ledger changes\n\n(NoneLedger changes)\n',
    'Book layer memory candidate.md': '# Book layer memory candidate\n\n(no memorycandidate)\n',
    'volume reconciliation.md': '# volume reconciliation\n\nNo deviation\n',
    'Checklist.json': JSON.stringify({ schemaVersion: 1, SaveDraft: manifest, File: [
      { Source_3: 'Text.md', Target: chapterPath, sha256: contentHash(finalText) },
      { Source_3: 'Chapter summary.md', Target: summaryPath, sha256: contentHash(summaryText) },
    ] }),
  })) put(root, `${packageDir}/${name}`, content)
  return { options: { bookRoot: root, packageDir, summary: 'First sight of final draft', settlement: { Chapter_2: key, Approve: true, RecordOfDecision: 'Approve complete record keeping list' } }, manifest }
}

function failCommit(root: string): void {
  put(root, '.git/hooks/pre-commit', '#!/bin/sh\nexit 1\n')
  fs.chmodSync(path.join(root, '.git/hooks/pre-commit'), 0o755)
}

function removeFailure(root: string): void { fs.unlinkSync(path.join(root, '.git/hooks/pre-commit')) }

function savedReceipt(root: string): ArchiveReceipt {
  const receipts = listArchiveReceipts(root)
  expect(receipts).toHaveLength(1)
  return receipts[0]!
}

function outputs(root: string, receipt: ArchiveReceipt): Record<string, string> {
  return Object.fromEntries(receipt.outputs.map(output => [output.relPath, fs.readFileSync(path.join(root, output.relPath), 'utf8')]))
}

function packageJson(options: ArchiveOptions): { file: string; data: Record<string, any> } {
  const file = path.join(options.bookRoot, options.packageDir!, 'Checklist.json')
  return { file, data: JSON.parse(fs.readFileSync(file, 'utf8')) }
}

let archiveModule: string
beforeAll(() => {
  const local = createRequire(import.meta.url)
  const vitest = createRequire(local.resolve('vitest/package.json'))
  const vite = createRequire(vitest.resolve('vite/package.json'))
  const { buildSync } = vite('esbuild') as { buildSync(options: Record<string, unknown>): unknown }
  archiveModule = path.join(temp(), 'archive.cjs')
  buildSync({ entryPoints: [fileURLToPath(new URL('../src/commit/archive.ts', import.meta.url))], outfile: archiveModule, bundle: true, platform: 'node', format: 'cjs' })
})

afterEach(() => vi.restoreAllMocks())

afterAll(() => {
  const parent = fs.realpathSync.native(os.tmpdir())
  for (const root of roots.reverse()) {
    if (path.dirname(path.resolve(root)) !== parent || !path.basename(root).startsWith('archive-retention-')) throw new Error('Unsafe fixture cleanup')
    removeSync(root)
  }
})

function inProcess(options: ArchiveOptions, mode: 'lost-response' | 'write-fault'): ReturnType<typeof spawnSync> {
  const source = `
    const fs = require('node:fs');
    const [modulePath, input, mode] = process.argv.slice(1);
    let faultHit = false;
    const rename = fs.renameSync;
    if (mode === 'write-fault') fs.renameSync = (from, to) => {
      if (!faultHit && String(to).replaceAll('\\\\', '/').includes('/.archive-receipts/') && String(from).includes('.webnovel-txn-')) {
        faultHit = true;
        throw Object.assign(new Error('injected receipt write failure'), { code: 'EIO' });
      }
      return rename(from, to);
    };
    const result = require(modulePath).archiveChapter(JSON.parse(input));
    if (mode === 'lost-response' && result.ok) process.exit(88);
    process.stdout.write(JSON.stringify({ result, faultHit }));
  `
  return spawnSync(process.execPath, ['-e', source, archiveModule, JSON.stringify(options), mode], { encoding: 'utf8', windowsHide: true, timeout: 20_000 })
}

describe('Archiving list andschema3Submit in the same batch', () => {
  it('ArchiveCopyFreezeChecklistandbindingSubmitbeforeafterTree,draftoriginalwordFestivalNoenterGit', () => {
    const { options, manifest } = fixture(), root = options.bookRoot
    const before = Object.fromEntries(manifest.files.map(file => [file.relPath, fs.readFileSync(path.join(root, file.relPath), 'utf8')]))
    const base = git(root, 'rev-parse', 'HEAD')
    expect(archiveChapter(options).ok).toBe(true)
    const receipt = savedReceipt(root)
    expect(receipt).toMatchObject({ schema: 3, kind: 'archive', mode: 'ch', baseHead: base, retention: manifest })
    expect(receipt.outputs).toEqual(expect.arrayContaining([
      expect.objectContaining({ relPath: chapterPath, beforeGitBlob: null }),
      expect.objectContaining({ relPath: summaryPath, beforeGitBlob: null }),
      expect.objectContaining({ relPath: 'ledger/timeline.md', beforeGitBlob: git(root, 'rev-parse', `${base}:ledger/timeline.md`) }),
    ]))
    expect(archiveReceiptCommit(root, receipt)).toBe(git(root, 'rev-parse', 'HEAD'))
    expect(git(root, 'ls-files')).not.toContain('Draft area/')
    for (const [relative, text] of Object.entries(before)) expect(fs.readFileSync(path.join(root, relative), 'utf8')).toBe(text)
  })

  it.each(['manifest', 'marker', 'changed', 'new', 'missing', 'book'] as const)('After preparation%sconflictintrue sourcewriteRejected before,NoexpandBigChecklist', kind => {
    const { options } = fixture(), root = options.bookRoot
    const base = git(root, 'rev-parse', 'HEAD')
    const input = packageJson(options)
    if (kind === 'manifest') delete input.data['SaveDraft']
    if (kind === 'marker') {
      const file = path.join(root, options.packageDir!, 'Text.md')
      const doc = parseDocument(fs.readFileSync(file, 'utf8'))
      if (!doc.ok) throw new Error(doc.detail)
      const text = serializeDocument(Object.fromEntries(Object.entries(doc.data.fields).filter(([name]) => name !== 'DraftSummary')), doc.data.body)
      fs.writeFileSync(file, text)
      input.data['File'][0].sha256 = contentHash(text)
    }
    if (kind === 'changed') put(root, `${directory}/manuscript1.Under drafting.txt`, 'Half draft revised after preparation.')
    if (kind === 'new') put(root, `${directory}/manuscript3.md`, serializeDocument({ Identity: key, Version: 3 }, 'Added after preparation.'))
    if (kind === 'missing') fs.unlinkSync(path.join(root, `${directory}/manuscript2.md`))
    if (kind === 'book') put(root, paths.Contract(), serializeDocument({ Bookid: 'another-book' }, '# work contract'))
    fs.writeFileSync(input.file, JSON.stringify(input.data))
    expect(archiveChapter(options)).toMatchObject({ ok: false, reason: expect.stringMatching(/Leave a file|draft|Summary|book identity/) })
    expect(fs.existsSync(path.join(root, chapterPath))).toBe(false)
    expect(git(root, 'rev-parse', 'HEAD')).toBe(base)
  })

  it('Recalculation after list is expandedchecksum,alsoNonelegal borrowingoriginalSubmitprovenewcollection', () => {
    const { options } = fixture(), root = options.bookRoot
    expect(archiveChapter(options).ok).toBe(true)
    const receipt = savedReceipt(root)
    if (receipt.schema !== 3) throw new Error('Missing schema3')
    const forged = { ...receipt, retention: { ...receipt.retention, files: [
      ...receipt.retention.files, { relPath: `${directory}/manuscript3.md`, kind: 'draft' as const, sha256: 'a'.repeat(64) },
    ] } }
    const op = archiveReceiptOp(forged)
    put(root, op.relPath, op.content)
    const reread = readArchiveReceipt(root, forged.scope)!
    expect(archiveReceiptCommitted(root, reread)).toBe(false)
    expect(archiveChapter(options).ok).toBe(false)
  })

  it('The new receipt is changed to the old oneschemaand recalculatechecksum,Try againCan\'t go backoldprove', () => {
    const { options } = fixture(), root = options.bookRoot
    expect(archiveChapter(options).ok).toBe(true)
    const receipt = savedReceipt(root)
    const downgraded: ArchiveReceipt = {
      schema: 1, mode: 'ch', scope: receipt.scope, request: receipt.request, message: receipt.message, baseHead: receipt.baseHead,
      outputs: receipt.outputs.map(({ relPath, sha256, gitBlob }) => ({ relPath, sha256, gitBlob })),
    }
    const op = archiveReceiptOp(downgraded)
    put(root, op.relPath, op.content)
    const head = git(root, 'rev-parse', 'HEAD')
    expect(archiveChapter(options)).toMatchObject({ ok: false, reason: expect.stringMatching(/Can't go back/) })
    expect(git(root, 'rev-parse', 'HEAD')).toBe(head)
  })

  it('New formats with missing prefixes, wrong categories, future fields, or existing new chapter prefixes will be rejected.', () => {
    const { options } = fixture(), root = options.bookRoot
    expect(archiveChapter(options).ok).toBe(true)
    const receipt = savedReceipt(root), location = archiveReceiptOp(receipt).relPath
    const mutations = [
      (value: Record<string, any>) => { delete value.outputs[0].beforeGitBlob },
      (value: Record<string, any>) => { value.mode = 'retcon' },
      (value: Record<string, any>) => { value.futureEvidence = true },
      (value: Record<string, any>) => { value.outputs.find((output: { relPath: string }) => output.relPath === chapterPath).beforeGitBlob = 'a'.repeat(40) },
    ]
    for (const mutate of mutations) {
      const value = JSON.parse(JSON.stringify(receipt))
      mutate(value)
      put(root, location, JSON.stringify({ checksum: contentHash(JSON.stringify(value)), receipt: value }))
      expect(() => readArchiveReceipt(root, receipt.scope)).toThrow(/Damaged receipt/)
    }
  })

  it('After the actual submission fails, irrelevant submissions are allowed to intervene, and only the original output and original list are supplemented.', () => {
    const { options } = fixture(), root = options.bookRoot
    failCommit(root)
    expect(archiveChapter(options)).toMatchObject({ ok: false, written: true })
    const receipt = savedReceipt(root), before = outputs(root, receipt)
    removeFailure(root)
    put(root, 'outline/Others.md', 'irrelevant design.\n')
    git(root, 'add', 'outline/Others.md')
    git(root, 'commit', '--only', '--quiet', '-m', 'design: irrelevant design', '--', 'outline/Others.md')
    expect(archiveChapter(options)).toMatchObject({ ok: true })
    expect(outputs(root, receipt)).toEqual(before)
    expect(savedReceipt(root)).toEqual(receipt)
    expect(before['ledger/timeline.md']!.match(/^## Saw the copper bell$/gm)).toHaveLength(1)
    expect(archiveReceiptCommitted(root, receipt)).toBe(true)
  })

  it('If the non-source files are missing, tool resubmission will still be rejected, and the author will be given a complete batch of verifiable recovery paths.', () => {
    const { options } = fixture(), root = options.bookRoot
    failCommit(root)
    expect(archiveChapter(options)).toMatchObject({ ok: false, written: true })
    const receipt = savedReceipt(root), before = outputs(root, receipt), head = git(root, 'rev-parse', 'HEAD')
    fs.unlinkSync(path.join(root, directory, 'manuscript2.md'))
    const retry = archiveChapter(options)
    expect(retry).toMatchObject({ ok: false, written: true, reason: expect.stringContaining('Non-source files are missing'), next: expect.stringContaining('One-time manual submission') })
    if (retry.ok) throw new Error('Unexpected archive')
    for (const output of receipt.outputs) expect(retry.next).toContain(output.relPath)
    expect(inspectPendingSettlementRetention(root, key)).toEqual({ reason: retry.reason, next: retry.next })
    expect(outputs(root, receipt)).toEqual(before)
    expect(savedReceipt(root)).toEqual(receipt)
    expect(git(root, 'rev-parse', 'HEAD')).toBe(head)

    removeFailure(root)
    put(root, 'outline/Others.md', 'irrelevanttemporary storage.\n')
    git(root, 'add', '--', 'outline/Others.md')
    git(root, '--literal-pathspecs', 'commit', '--only', '--quiet', '-m', 'Submit once after verification by the author', '--', ...receipt.outputs.map(output => output.relPath))
    expect(git(root, 'diff', '--cached', '--name-only')).toBe('outline/Others.md')
    expect(archiveChapter(options)).toMatchObject({ ok: true, alreadyCommitted: true })
    expect(outputs(root, receipt)).toEqual(before)
  }, 30_000)

  it('Recovery prompts do not apply to sources missing, changed, new files, repackaged, output conflicts, or batch commits', () => {
    const { options } = fixture(), root = options.bookRoot
    failCommit(root)
    expect(archiveChapter(options)).toMatchObject({ ok: false, written: true })
    const receipt = savedReceipt(root), original = outputs(root, receipt), sourceText = fs.readFileSync(path.join(root, sourceDraft), 'utf8')
    fs.unlinkSync(path.join(root, directory, 'manuscript2.md'))
    fs.unlinkSync(path.join(root, sourceDraft))
    expect(inspectPendingSettlementRetention(root, key)).toBeUndefined()
    put(root, sourceDraft, sourceText + '\nchangechangepassedofSource.')
    expect(inspectPendingSettlementRetention(root, key)).toBeUndefined()
    put(root, sourceDraft, sourceText)
    put(root, `${directory}/manuscript3.md`, 'Newly written draft.')
    expect(inspectPendingSettlementRetention(root, key)).toBeUndefined()
    fs.unlinkSync(path.join(root, directory, 'manuscript3.md'))
    const candidatePath = `${options.packageDir}/Timeline changes.md`, candidate = fs.readFileSync(path.join(root, candidatePath), 'utf8')
    put(root, candidatePath, candidate + '\nafterComechangechangeofRequest.')
    expect(inspectPendingSettlementRetention(root, key)).toBeUndefined()
    put(root, candidatePath, candidate)
    put(root, chapterPath, original[chapterPath]! + '\nAuthorchangepassedFinalize.')
    expect(() => inspectPendingSettlementRetention(root, key)).toThrow('goal conflict')
    put(root, chapterPath, original[chapterPath]!)
    removeFailure(root)
    git(root, '--literal-pathspecs', 'commit', '--only', '--quiet', '-m', 'Pay part first', '--', chapterPath)
    expect(() => inspectPendingSettlementRetention(root, key)).toThrow('Submit in batches')
    expect(outputs(root, receipt)).toEqual(original)
  }, 45_000)

  it('Existing targets that appear before receipt construction are rejected before writing and do not falsely report atomic write failures.', () => {
    const { options } = fixture(), root = options.bookRoot
    const make = receiptModule.makeArchiveReceipt
    let introduced = false
    vi.spyOn(receiptModule, 'makeArchiveReceipt').mockImplementation((...args) => {
      introduced = true
      put(root, chapterPath, 'externalfirstSubmitofFinalize.\n')
      put(root, summaryPath, 'externalfirstSubmitofSummary.\n')
      git(root, 'add', '--', chapterPath, summaryPath)
      git(root, 'commit', '--quiet', '-m', 'External first entry')
      return make(...args)
    })
    const result = archiveChapter(options)
    expect(introduced).toBe(true)
    expect(result).toMatchObject({ ok: false, reason: expect.stringContaining('The check before archive writing failed, no writing was done this time: the new archive must create a final version of the chapter and a summary of the chapter at the same time.') })
    expect(result).not.toHaveProperty('written')
    expect(fs.readFileSync(path.join(root, chapterPath), 'utf8')).toBe('externalfirstSubmitofFinalize.\n')
    expect(fs.readFileSync(path.join(root, 'ledger/timeline.md'), 'utf8')).toBe('# timeline\n')
    expect(listArchiveReceipts(root)).toEqual([])
  })

  it('A manual resubmission does not require the original submission description, and resubmission will not be repeated if called again.', () => {
    const { options } = fixture(), root = options.bookRoot
    failCommit(root)
    expect(archiveChapter(options)).toMatchObject({ ok: false, written: true })
    const receipt = savedReceipt(root)
    removeFailure(root)
    git(root, 'commit', '--quiet', '-m', 'The author makes a one-time supplementary submission')
    const head = git(root, 'rev-parse', 'HEAD')
    expect(archiveReceiptCommit(root, receipt)).toBe(head)
    expect(archiveChapter(options)).toMatchObject({ ok: true, alreadyCommitted: true })
    expect(git(root, 'rev-parse', 'HEAD')).toBe(head)
  })

  it('The complete trees after two manual submissions are not the same batch; retrying is not allowed to add another submission to make up the number.', () => {
    const { options } = fixture(), root = options.bookRoot
    failCommit(root)
    expect(archiveChapter(options)).toMatchObject({ ok: false, written: true })
    const receipt = savedReceipt(root), before = outputs(root, receipt)
    removeFailure(root)
    git(root, 'reset', '--quiet')
    git(root, 'add', '--', chapterPath)
    git(root, 'commit', '--quiet', '-m', 'The author submits the final draft first')
    git(root, 'add', '--', ...receipt.outputs.filter(output => output.relPath !== chapterPath).map(output => output.relPath))
    git(root, 'commit', '--quiet', '-m', 'The author also submits an abstract and summary')
    const head = git(root, 'rev-parse', 'HEAD')
    expect(archiveReceiptCommitted(root, receipt)).toBe(false)
    expect(archiveChapter(options)).toMatchObject({ ok: false, written: true, reason: expect.stringMatching(/in batches|Antecedent/) })
    expect(outputs(root, receipt)).toEqual(before)
    expect(git(root, 'rev-parse', 'HEAD')).toBe(head)
  })

  it('newprocessSubmitafterresponse lost,heavyputstill recognizeoutoriginalschema3Submit', () => {
    const { options } = fixture(), root = options.bookRoot
    const first = inProcess(options, 'lost-response')
    expect(first.status, String(first.stderr)).toBe(88)
    const head = git(root, 'rev-parse', 'HEAD')
    expect(archiveChapter(options)).toMatchObject({ ok: true, alreadyCommitted: true })
    expect(git(root, 'rev-parse', 'HEAD')).toBe(head)
  })

  it('When writing a new receipt fails, the text, precipitation and receipt are rolled back in the same batch.', () => {
    const { options } = fixture(), root = options.bookRoot
    const timeline = fs.readFileSync(path.join(root, 'ledger/timeline.md'), 'utf8')
    const first = inProcess(options, 'write-fault')
    expect(first.status, String(first.stderr)).toBe(0)
    expect(JSON.parse(String(first.stdout))).toMatchObject({ result: { ok: false }, faultHit: true })
    expect(fs.existsSync(path.join(root, chapterPath))).toBe(false)
    expect(fs.readFileSync(path.join(root, 'ledger/timeline.md'), 'utf8')).toBe(timeline)
    expect(listArchiveReceipts(root)).toEqual([])
    expect(archiveChapter(options).ok).toBe(true)
  })

  it('Stable missing non-origin archive does not re-archive completed exact retries', () => {
    const { options } = fixture(), root = options.bookRoot
    expect(archiveChapter(options).ok).toBe(true)
    fs.unlinkSync(path.join(root, `${directory}/manuscript2.md`))
    const head = git(root, 'rev-parse', 'HEAD')
    expect(archiveChapter(options)).toMatchObject({ ok: true, alreadyCommitted: true })
    expect(git(root, 'rev-parse', 'HEAD')).toBe(head)
  })
})

describe('Old chapter metadata archive receipt', () => {
  function oldChapter() {
    const f = fixture(), root = f.options.bookRoot
    const before = '\uFEFF' + serializeDocument({ Identity: key, Status: 'Finalized', Version: 2, GenerateModule: 'CompensationForEatingBooks', RecoveryInformation: { SourceDraft: sourceDraft } }, 'Text that was later legally compensated.').replace(/\n/g, '\r\n')
    put(root, chapterPath, before)
    put(root, summaryPath, '# Chapter summary\r\n\r\nold chapterAlreadybyComplete.\r\n')
    git(root, 'add', '--', chapterPath, summaryPath)
    git(root, 'commit', '--quiet', '-m', 'ch: Synthesize old chapters')
    const origin = { head: git(root, 'rev-parse', 'HEAD'), chapterGitBlob: git(root, 'rev-parse', `HEAD:${chapterPath}`),
      summaryPath, summaryGitBlob: git(root, 'rev-parse', `HEAD:${summaryPath}`) }
    const after = addDraftRetentionAnchor(before, draftRetentionDigest(f.manifest))
    const op = { relPath: chapterPath, content: after }
    const identity = { scope: 'c'.repeat(64), request: 'd'.repeat(64), message: 'fix: The author now confirms the record' }
    const receipt = makeDraftRetentionReceipt(root, identity, op, f.manifest, origin)
    return { ...f, root, before, op, identity, origin, receipt }
  }

  it('only proveThis timemetadataSubmit,saveOriginal text/BOM/CRLFand allow unrelated commits to intervene', () => {
    const f = oldChapter()
    put(f.root, f.op.relPath, f.op.content)
    const receiptOp = archiveReceiptOp(f.receipt)
    put(f.root, receiptOp.relPath, receiptOp.content)
    put(f.root, 'outline/Others.md', 'independent modification\n')
    git(f.root, 'add', '--', 'outline/Others.md')
    git(f.root, 'commit', '--quiet', '-m', 'design: Irrelevant modifications')
    git(f.root, 'add', '--', chapterPath)
    git(f.root, 'commit', '--quiet', '-m', f.receipt.message)
    expect(archiveReceiptCommit(f.root, readArchiveReceipt(f.root, f.receipt.scope)!)).toBe(git(f.root, 'rev-parse', 'HEAD'))
    expect(fs.readFileSync(path.join(f.root, chapterPath), 'utf8')).toBe(f.op.content)
    expect(f.op.content.startsWith('\uFEFF---\r\n')).toBe(true)
    expect(f.op.content.endsWith('afterComelegalcompensationpassedthe text of.\r\n')).toBe(true)
  })

  it('actualfatherSubmitinold chapterSummarychange,rejectInheritoriginalorigin', () => {
    const f = oldChapter()
    put(f.root, chapterPath, f.op.content)
    put(f.root, summaryPath, '# Chapter summary\n\nOthersModify.\n')
    git(f.root, 'add', '--', summaryPath)
    git(f.root, 'commit', '--quiet', '-m', 'Change the old chapter summary first')
    git(f.root, 'add', '--', chapterPath)
    git(f.root, 'commit', '--quiet', '-m', f.receipt.message)
    expect(archiveReceiptCommitted(f.root, f.receipt)).toBe(false)
  })

  it('Metadata confirmation must not correct the text or rearrange the original header space.', () => {
    const f = oldChapter()
    for (const content of [f.op.content.replace('Text that was later legally compensated.', 'The text has been revised.'), f.op.content.replace('version: 2', 'version:   2')]) {
      expect(() => makeDraftRetentionReceipt(f.root, f.identity, { ...f.op, content }, f.manifest, f.origin)).toThrow(/Reserve|can only/)
    }
  })
})
