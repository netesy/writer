import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { archiveChapter, archiveRetcon, type ArchiveOptions } from '../src/commit/archive'
import { ARCHIVE_RECEIPT_DIR } from '../src/commit/receipt'
import { parseDocument, serializeDocument } from '../src/repo/frontmatter'
import { removeSync } from '../src/repo/remove'
import { writeSettlementDecision } from '../src/settlement/decision'

const roots: string[] = []
function temp(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'archive-receipt-'))
  roots.push(root)
  return root
}
function put(root: string, relative: string, content: string): void {
  fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true })
  fs.writeFileSync(path.join(root, relative), content)
}
function git(root: string, ...args: string[]): string {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true })
  expect(result.status, result.stderr).toBe(0)
  return result.stdout.trim()
}
function fixture(): ArchiveOptions {
  const root = temp()
  git(root, 'init')
  git(root, 'config', 'user.name', 'test')
  git(root, 'config', 'user.email', 'test@example.com')
  git(root, 'config', 'commit.gpgsign', 'false')
  put(root, '.gitignore', 'Draft area/\n.webnovel/\n')
  put(root, 'ledger/timeline.md', '# timeline\n')
  put(root, 'ledger/story line.md', '# story line\n')
  put(root, 'world book/settings/copper bell.md', serializeDocument({ Name_2: 'copper bell', Nature: 'Facts', Version: 1 }, 'There are facts.'))
  git(root, 'add', '.')
  git(root, 'commit', '-m', 'vol: initialization')
  const packageDir = 'Draft area/Final preparation/volume01-first meeting'
  const candidates = {
    'Text.md': 'No.onceHear the bell.\n',
    'Chapter summary.md': 'first meetingSummary.\n',
    'change of facts.md': '# change of facts\n## settings\n### copper bell\ncopper bellincity gateringfrom.\n',
    'Timeline changes.md': '# Timeline changes\n## Hear the bell\nevent:copper bellringfrom\n',
    'Ledger changes.md': '# Ledger changes\n## story line\n### The Mystery of the Bronze Bell\nStatus:In progress\nPlan source:outline#1\nstarttuneCheck.\n',
    'Book layer memory candidate.md': '# Book layer memory candidate\n## style of writing\n### restrain\nStatus:candidate\nshort sentencesadvance.\n',
    'volume reconciliation.md': '# volume reconciliation\nNo deviation.\n',
    'Checklist.json': JSON.stringify({ File: [
      { Source_3: 'Text.md', Target: 'Finalize/volume01/0001-first meeting.md' },
      { Source_3: 'Chapter summary.md', Target: 'outline/Volume planning/volume01/Chapter summary/0001-first meeting.md' },
    ], schemaVersion: 1 }),
  }
  for (const [name, content] of Object.entries(candidates)) put(root, `${packageDir}/${name}`, content)
  return { bookRoot: root, packageDir, summary: 'First look at the archives', lines: ['Final draft approved by author'], settlement: { Chapter_2: { Volume: 1, Chapter: 1, ChapterName: 'first meeting' }, Approve: true, RecordOfDecision: 'first approval' } }
}
function failCommit(root: string): void {
  put(root, '.git/hooks/pre-commit', '#!/bin/sh\nexit 1\n')
  fs.chmodSync(path.join(root, '.git/hooks/pre-commit'), 0o755)
}
function receiptPath(root: string): string {
  const dir = path.join(root, ARCHIVE_RECEIPT_DIR)
  const names = fs.readdirSync(dir)
  expect(names).toHaveLength(1)
  return path.join(dir, names[0]!)
}
function written(root: string): Record<string, string> {
  return Object.fromEntries(['Finalize/volume01/0001-first meeting.md', 'outline/Volume planning/volume01/Chapter summary/0001-first meeting.md', 'ledger/timeline.md', 'ledger/story line.md', 'world book/settings/copper bell.md', 'book memory/restrain.md', 'book memory/Index.md']
    .map(relative => [relative, fs.readFileSync(path.join(root, relative), 'utf8')]))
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
afterAll(() => { for (const root of roots.reverse()) removeSync(root) })
function inProcess(options: ArchiveOptions, mode = 'normal'): ReturnType<typeof spawnSync> {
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
  return spawnSync(process.execPath, ['-e', source, archiveModule, JSON.stringify(options), mode], { encoding: 'utf8', windowsHide: true, timeout: 10000 })
}

describe('Archive trusted receipts(F06)', () => {
  it('true Git failedafternewThe process only makes up forSubmit;timeline,world bookversion,memoryYohararulingaveragewriteonce', () => {
    const options = fixture()
    failCommit(options.bookRoot)
    const failed = inProcess(options)
    expect(failed.status, String(failed.stderr)).toBe(0)
    expect(JSON.parse(String(failed.stdout)).result).toMatchObject({ ok: false, written: true })
    const before = written(options.bookRoot)
    const receipt = fs.readFileSync(receiptPath(options.bookRoot), 'utf8')
    fs.unlinkSync(path.join(options.bookRoot, '.git/hooks/pre-commit'))
    const manifest = path.join(options.bookRoot, options.packageDir!, 'Checklist.json')
    const originalManifest = fs.readFileSync(manifest, 'utf8')
    expect(writeSettlementDecision(options.bookRoot, { Volume: 1, ChapterName: 'first meeting' }, 'Approved')).toMatchObject({ ok: false, reason: expect.stringMatching(/Leave a file/) })
    expect(fs.readFileSync(manifest, 'utf8')).toBe(originalManifest)
    put(options.bookRoot, 'outline/Others.md', 'Archive another commit before retrying\n')
    git(options.bookRoot, 'add', 'outline/Others.md')
    git(options.bookRoot, 'commit', '--only', '-m', 'design: Insert other commits', '--', 'outline/Others.md')
    const retried = inProcess({ ...options, settlement: { ...options.settlement!, RecordOfDecision: 'Approval time after reopening' }, provenance: { callId: 'different-call' } })
    expect(retried.status, String(retried.stderr)).toBe(0)
    expect(JSON.parse(String(retried.stdout)).result).toMatchObject({ ok: true })
    expect(written(options.bookRoot)).toEqual(before)
    expect(fs.readFileSync(receiptPath(options.bookRoot), 'utf8')).toBe(receipt)
    expect(before['ledger/timeline.md']!.match(/^## Hear the bell$/gm)).toHaveLength(1)
    const world = parseDocument(before['world book/settings/copper bell.md']!)
    expect(world.ok && world.data.fields['Version']).toBe(2)
    expect(git(options.bookRoot, 'rev-list', '--count', 'HEAD')).toBe('3')
    expect(git(options.bookRoot, 'ls-files')).not.toContain('.archive-receipts')
  })

  it('After submission, the response is lost and other submissions intervene, but the replay is still successful according to the accurate receipt.', () => {
    const options = fixture()
    expect(inProcess(options, 'lost-response').status).toBe(88)
    const before = written(options.bookRoot)
    put(options.bookRoot, 'outline/Others.md', 'Another author revision\n')
    git(options.bookRoot, 'add', 'outline/Others.md')
    git(options.bookRoot, 'commit', '-m', 'design: Other changes')
    const head = git(options.bookRoot, 'rev-parse', 'HEAD')
    expect(archiveChapter(options)).toMatchObject({ ok: true, alreadyCommitted: true })
    expect(git(options.bookRoot, 'rev-parse', 'HEAD')).toBe(head)
    expect(written(options.bookRoot)).toEqual(before)
  })

  it('Git failedafterAuthoruseOthersDescriptionSubmitAll accurateoutput,Try againidentifyAlreadymake up paymentandNoAgainprecipitation', () => {
    const options = fixture()
    failCommit(options.bookRoot)
    expect(archiveChapter(options)).toMatchObject({ ok: false, written: true })
    const before = written(options.bookRoot)
    const receipt = fs.readFileSync(receiptPath(options.bookRoot), 'utf8')
    fs.unlinkSync(path.join(options.bookRoot, '.git/hooks/pre-commit'))
    git(options.bookRoot, 'commit', '-m', 'The author manually resubmits the last final draft')
    const head = git(options.bookRoot, 'rev-parse', 'HEAD')
    const retried = inProcess(options)
    expect(retried.status, String(retried.stderr)).toBe(0)
    expect(JSON.parse(String(retried.stdout)).result).toMatchObject({ ok: true, alreadyCommitted: true })
    expect(written(options.bookRoot)).toEqual(before)
    expect(fs.readFileSync(receiptPath(options.bookRoot), 'utf8')).toBe(receipt)
    expect(git(options.bookRoot, 'rev-parse', 'HEAD')).toBe(head)
    expect(git(options.bookRoot, 'rev-list', '--count', 'HEAD')).toBe('2')
  })

  it('The receipt and the business file are in the same transaction. If the receipt writing fails, the entire batch is rolled back and can be retried normally.', () => {
    const options = fixture()
    const original = fs.readFileSync(path.join(options.bookRoot, 'world book/settings/copper bell.md'), 'utf8')
    const failed = inProcess(options, 'write-fault')
    expect(failed.status, String(failed.stderr)).toBe(0)
    expect(JSON.parse(String(failed.stdout))).toMatchObject({ faultHit: true, result: { ok: false } })
    expect(fs.existsSync(path.join(options.bookRoot, 'Finalize/volume01/0001-first meeting.md'))).toBe(false)
    expect(fs.readFileSync(path.join(options.bookRoot, 'world book/settings/copper bell.md'), 'utf8')).toBe(original)
    expect(fs.readdirSync(path.join(options.bookRoot, ARCHIVE_RECEIPT_DIR))).toEqual([])
    expect(archiveChapter(options).ok).toBe(true)
  })

  it.each(['source', 'target', 'receipt', 'extra'])('After writing but not submitting %s Bereplacetimereject,andReserveAllevidence', (kind) => {
    const options: ArchiveOptions = { ...fixture(), ...(kind === 'extra' ? { extraPaths: ['outline/window.md'] } : {}) }
    if (kind === 'extra') put(options.bookRoot, 'outline/window.md', '# Consumed window\n')
    failCommit(options.bookRoot)
    expect(archiveChapter(options)).toMatchObject({ ok: false, written: true })
    if (kind === 'source') put(options.bookRoot, `${options.packageDir}/change of facts.md`, '# change of facts\n## settings\n### copper bell\nChangeintoanotherfacts.\n')
    if (kind === 'target') put(options.bookRoot, 'ledger/timeline.md', '# Timeline modified by the author\n')
    if (kind === 'receipt') fs.writeFileSync(receiptPath(options.bookRoot), '{"schema":1}')
    if (kind === 'extra') put(options.bookRoot, 'outline/window.md', '# Author modification window\n')
    const before = written(options.bookRoot)
    const receipt = fs.readFileSync(receiptPath(options.bookRoot), 'utf8')
    fs.unlinkSync(path.join(options.bookRoot, '.git/hooks/pre-commit'))
    expect(archiveChapter(options)).toMatchObject({ ok: false, reason: expect.stringMatching(/conflict|damaged/) })
    expect(written(options.bookRoot)).toEqual(before)
    expect(fs.readFileSync(receiptPath(options.bookRoot), 'utf8')).toBe(receipt)
    if (kind === 'extra') expect(fs.readFileSync(path.join(options.bookRoot, 'outline/window.md'), 'utf8')).toBe('# Author modification window\n')
    expect(git(options.bookRoot, 'rev-list', '--count', 'HEAD')).toBe('1')
  })

  it('When there is no credible receipt for the old failure, the precipitation is completed without relying on the same text.', () => {
    const options = fixture()
    failCommit(options.bookRoot)
    expect(archiveChapter(options)).toMatchObject({ ok: false, written: true })
    fs.unlinkSync(receiptPath(options.bookRoot))
    fs.unlinkSync(path.join(options.bookRoot, '.git/hooks/pre-commit'))
    const before = written(options.bookRoot)
    expect(archiveChapter(options)).toMatchObject({ ok: false, reason: expect.stringMatching(/Trusted receipt/) })
    expect(written(options.bookRoot)).toEqual(before)
  })

  it('Collision of old memory files causes the entire package to fail before writing, existing world books and memories remain intact', () => {
    const options = fixture()
    const legacy = '# style of writing\n\n## Old entry A\noriginal text\n\n## Old entry B\nYi original text\n'
    put(options.bookRoot, 'book memory/style of writing.md', legacy)
    put(options.bookRoot, `${options.packageDir}/Book layer memory candidate.md`, '# Book layer memory candidate\n## style of writing\n### style of writing\nStatus:candidate\nnewentrycannot overwriteClassification.\n')
    const world = fs.readFileSync(path.join(options.bookRoot, 'world book/settings/copper bell.md'), 'utf8')
    expect(archiveChapter(options)).toMatchObject({ ok: false, reason: expect.stringMatching(/old format|conflict/) })
    expect(fs.existsSync(path.join(options.bookRoot, 'Finalize/volume01/0001-first meeting.md'))).toBe(false)
    expect(fs.readFileSync(path.join(options.bookRoot, 'book memory/style of writing.md'), 'utf8')).toBe(legacy)
    expect(fs.readFileSync(path.join(options.bookRoot, 'world book/settings/copper bell.md'), 'utf8')).toBe(world)
  })

  it('Chishu corrections can also be resubmitted and replayed, and new explicit corrections are still allowed after submission.', () => {
    const options = fixture()
    const first: ArchiveOptions = { bookRoot: options.bookRoot, files: [{ Target: 'world book/settings/copper bell.md', Content: 'Correction 1\n' }], summary: 'Correction bell' }
    failCommit(options.bookRoot)
    expect(archiveRetcon(first)).toMatchObject({ ok: false, written: true })
    fs.unlinkSync(path.join(options.bookRoot, '.git/hooks/pre-commit'))
    expect(archiveRetcon(first).ok).toBe(true)
    expect(archiveRetcon(first)).toMatchObject({ ok: true, alreadyCommitted: true })
    expect(archiveRetcon({ ...first, files: [{ Target: 'world book/settings/copper bell.md', Content: 'Correction 2\n' }] }).ok).toBe(true)
    expect(fs.readFileSync(path.join(options.bookRoot, 'world book/settings/copper bell.md'), 'utf8')).toBe('Correction 2\n')
    expect(git(options.bookRoot, 'rev-list', '--count', 'HEAD')).toBe('3')
  })
})
