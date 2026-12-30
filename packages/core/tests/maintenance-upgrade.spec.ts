import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import childProcess, { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { syncBuiltinESMExports } from 'node:module'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { scaffoldBookFiles } from '../src/book/scaffold'
import { paths } from '../src/repo/paths'
import { removeSync } from '../src/repo/remove'
import { contentHash } from '../src/commit/receipt'
import { archiveChapter, archiveRetcon } from '../src/commit/archive'
import { retconEventOps } from '../src/revise/proposal'
import { parseDocument, serializeDocument } from '../src/repo/frontmatter'
import { previewBookUpgrade } from '../src/maintenance/upgrade-plan'
import { applyBookUpgrade, previewBookUpgradeResume, resumeBookUpgrade } from '../src/maintenance/upgrade'
import { inspectBookDocuments } from '../src/maintenance/inspection'
import { inspectChapterOpening } from '../src/maintenance/opening'
import { queryLedger, queryMemory } from '../src/ledger'
import { UPGRADE_RECEIPT_DIR } from '../src/maintenance/upgrade-reader'
import { readUpgradeReceipt, serializeUpgradeReceipt, upgradeReceiptPath } from '../src/maintenance/upgrade-receipt'
import { createReadonlyBookSnapshot } from '../src/maintenance/snapshot'
import { uniqueMaintenanceIssues } from '../src/maintenance/types'
import * as gitModule from '../src/commit/git'

const fixtures = fileURLToPath(new URL('./fixtures/maintenance-upgrade/', import.meta.url))
const temp = fs.realpathSync.native(os.tmpdir())
let root: string
beforeEach(() => { root = fs.mkdtempSync(path.join(temp, 'book-upgrade-flow-')) })
afterEach(() => {
  vi.restoreAllMocks(); syncBuiltinESMExports()
  if (path.dirname(root) !== temp || !path.basename(root).startsWith('book-upgrade-flow-')) throw new Error('Unsafe test cleanup')
  removeSync(root)
})
const get = (relative: string): string => fs.readFileSync(path.join(root, relative), 'utf8')
const put = (relative: string, text: string): void => { fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true }); fs.writeFileSync(path.join(root, relative), text) }
const git = (...args: string[]): string => execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true }).trim()
function init(legacy = true, memory = false): void {
  scaffoldBookFiles(root, { Status: 'Confirmed', CoreIdeas: 'Ferry passengers looking for old tickets.', SubjectMatterAndTargetReaders: 'Fantasy stories for adult readers.' }, { bookId: 'upgrade-fixture' })
  if (legacy) {
    put(paths.Contract(), '\uFEFF' + get(paths.Contract()).replace('Bookstore format version: 1\n', '').replace(/\n/g, '\r\n'))
    for (const [kind, name] of [['Clues', 'clue'], ['Timeline', 'timeline']]) put(`ledger/${kind}.md`, fs.readFileSync(path.join(fixtures, `historical-${name}.md`), 'utf8'))
  }
  if (memory) {
    put('book memory/decision making.md', fs.readFileSync(path.join(fixtures, 'historical-memory.md'), 'utf8'))
    put('book memory/Index.md', '# Book memory index\n\nReserveAuthor\'s note.\n- [decision making](decision making.md) - Classification entrance\n')
  }
  git('init', '--quiet'); git('config', 'user.name', 'Fixture'); git('config', 'user.email', 'fixture@example.invalid')
  git('config', 'commit.gpgsign', 'false'); git('config', 'core.hooksPath', '.git/hooks')
  git('config', 'core.autocrlf', 'false'); git('add', '.'); git('commit', '--quiet', '-m', 'vol: fixture')
}
function allBytes(): Record<string, string> {
  const result: Record<string, string> = {}
  const walk = (relative: string): void => {
    for (const entry of fs.readdirSync(path.join(root, relative), { withFileTypes: true })) {
      const file = path.posix.join(relative, entry.name)
      if (entry.isSymbolicLink()) result[file] = `link:${fs.readlinkSync(path.join(root, file))}`
      else if (entry.isDirectory()) { result[`${file}/`] = ''; walk(file) }
      else result[file] = contentHash(fs.readFileSync(path.join(root, file)))
    }
  }
  walk(''); return result
}
function ready(): ReturnType<typeof previewBookUpgrade> & { fingerprint: string } {
  const result = previewBookUpgrade(root)
  expect(result.state, JSON.stringify(result.issues)).toBe('ready')
  expect(result.fingerprint).toMatch(/^[a-f0-9]{64}$/)
  return result as typeof result & { fingerprint: string }
}
function apply(fingerprint: string) { return applyBookUpgrade(root, { bookId: 'upgrade-fixture', fingerprint }) }
function resume(operationId: string) {
  const preview = previewBookUpgradeResume(root, operationId)
  expect(preview.ok, preview.reason).toBe(true)
  return resumeBookUpgrade(root, { bookId: 'upgrade-fixture', operationId, fingerprint: preview.fingerprint! })
}

describe('whole-book maintenance preview and execution', { timeout: 90_000 }, () => {
  it('previews historical producers with no file or Git metadata writes', () => {
    init(true, true)
    const before = allBytes()
    for (const name of ['writeFileSync', 'appendFileSync', 'mkdirSync', 'renameSync', 'unlinkSync'] as const) vi.spyOn(fs, name).mockImplementation(() => { throw new Error(`unexpected ${name}`) })
    syncBuiltinESMExports()
    const plan = ready()
    expect(plan.inspectionBefore?.BookstoreFormat).toMatchObject({ ok: false, kind: 'unversioned' })
    expect(plan.inspectionBefore?.Question.some(issue => issue.Code === 'LEGACY_SHAPE')).toBe(true)
    expect(plan.inspectionAfter?.BookstoreFormat).toEqual({ ok: true, version: 1 })
    expect(plan.inspectionAfter?.Conclusion).toBe('No known issues found')
    expect(plan).not.toHaveProperty('inspection')
    expect(plan.changes.map(change => change.relPath)).toContain(paths.Contract())
    expect(plan.changes.some(change => change.rules.includes('C5-v1'))).toBe(true)
    vi.restoreAllMocks(); syncBuiltinESMExports()
    expect(allBytes()).toEqual(before)
  })

  it('commits marker and all transformations together, preserves source bytes and current consumers', () => {
    init(true, true)
    const plan = ready(), initial = git('rev-parse', 'HEAD')
    const result = apply(plan.fingerprint)
    expect(result, JSON.stringify(result)).toMatchObject({ ok: true, state: 'committed', operationId: plan.fingerprint })
    expect(git('rev-list', '--count', `${initial}..HEAD`)).toBe('1')
    const changed = git('-c', 'core.quotepath=false', 'diff-tree', '--no-commit-id', '--name-only', '-r', 'HEAD').split('\n').sort()
    expect(changed).toEqual(plan.changes.map(change => change.relPath).sort())
    for (const change of plan.changes) expect(get(change.relPath)).toBe(change.after)
    expect(get(paths.Contract()).startsWith('\uFEFF---\r\n')).toBe(true)
    expect(parseDocument(get(paths.Contract()))).toMatchObject({ ok: true, data: { fields: { BookstoreFormatVersion: 1 } } })
    expect(queryLedger(root, { Classification: 'Clues' }).entries[0]?.Field['ExpectedRedemptionRange']).toBe('No.4-8Chapter')
    expect(queryLedger(root, { Classification: 'Timeline' }).entries[0]?.Field['Event']).toContain('Lin Zhou')
    const memory = queryMemory(root)
    expect(memory.ok).toBe(true); expect(memory.entries.every(entry => entry.Format !== 'old')).toBe(true)
    expect(git('status', '--porcelain')).toBe('')
    expect(git('ls-files', '--', UPGRADE_RECEIPT_DIR)).toBe('')
    expect(inspectBookDocuments(root).Conclusion).toBe('No known issues found')
    expect(inspectChapterOpening(root).Status).toBe('Boundaries checked')
    expect(previewBookUpgrade(root).state).toBe('unchanged')
    const completed = git('rev-parse', 'HEAD')
    expect(resume(plan.fingerprint)).toMatchObject({ ok: true, state: 'already-committed' })
    expect(git('rev-parse', 'HEAD')).toBe(completed)
  })

  it('leaves an already current clean book unchanged', () => {
    init(false)
    const before = allBytes()
    expect(previewBookUpgrade(root)).toMatchObject({ state: 'unchanged', changes: [], issues: [] })
    expect(allBytes()).toEqual(before)
  })

  it('keeps both inspection stages on blocked drafts and removes duplicate shared diagnostics', () => {
    init()
    const draft = 'Draft area/draft/volume01-Not completed/manuscript1.md'
    put(draft, '---\nidentity: volume01-Not completed\nversion: 8\n---\nOriginal textReserve.\n')
    const before = allBytes(), result = previewBookUpgrade(root)
    expect(result).toMatchObject({ state: 'blocked', changes: [] })
    expect(result.fingerprint).toBeUndefined()
    expect(result.inspectionBefore?.BookstoreFormat).toMatchObject({ ok: false, kind: 'unversioned' })
    expect(result.inspectionAfter?.BookstoreFormat).toMatchObject({ ok: true, version: 1 })
    expect(result.issues.filter(issue => issue.Code === 'OPENING_DRAFT_IDENTITY' && issue.Path === draft)).toHaveLength(1)
    expect(result.inspectionBefore?.Question.some(issue => issue.Path === draft && issue.Field === 'Identity')).toBe(true)
    expect(result.inspectionAfter?.Question.some(issue => issue.Path === draft && issue.Field === 'Identity')).toBe(true)
    expect(result.issues).toEqual(uniqueMaintenanceIssues(result.issues))
    expect(allBytes()).toEqual(before)
  })

  // #213: an early block used to carry undefined-valued keys, which the host rejects as non-lossless JSON.
  it.each([
    ['an unreadable receipt directory throws mid-preview', () => put(`${UPGRADE_RECEIPT_DIR}/unexpected.txt`, 'x'), 'UPGRADE_PREVIEW_FAILED', true],
    ['the contract has no book identity', () => { put(paths.Contract(), get(paths.Contract()).replace(/^bookid:.*\r?\n/m, '')); git('commit', '--quiet', '-am', 'fixture: no id') }, 'UPGRADE_BOOK_IDENTITY', false],
  ] as const)('omits unavailable keys when %s', (_name, setup, code, identified) => {
    init(); setup()
    const before = allBytes(), result = previewBookUpgrade(root)
    expect(result).toMatchObject({ ok: true, state: 'blocked', changes: [], issues: [expect.objectContaining({ Code: code })] })
    expect(JSON.parse(JSON.stringify(result))).toStrictEqual(result)
    for (const key of ['fingerprint', 'inspectionBefore', 'inspectionAfter']) expect(result).not.toHaveProperty(key)
    if (identified) expect(result).toMatchObject({ bookId: 'upgrade-fixture', baseHead: git('rev-parse', 'HEAD') })
    else for (const key of ['bookId', 'baseHead']) expect(result).not.toHaveProperty(key)
    expect(allBytes()).toEqual(before)
  })

  it('keeps independent document diagnostics when Git capability is unavailable, without cascading Git claims', () => {
    init()
    const draft = 'Draft area/draft/volume01-Not completed/manuscript1.md'
    put(draft, '---\nidentity: volume01-0001-Not completed\nversion: 1\n---\nOriginal textReserve.\n')
    const before = allBytes(), calls: string[][] = []
    vi.spyOn(gitModule, 'runGit').mockImplementation((_directory, args) => {
      calls.push([...args])
      return { status: 129, stdout: '', stderr: 'unknown option: --no-lazy-fetch\nprivate diagnostic text' }
    })
    const result = previewBookUpgrade(root)
    expect(result).toMatchObject({ state: 'blocked', changes: [], inspectionBefore: expect.any(Object), inspectionAfter: expect.any(Object) })
    expect(result).not.toHaveProperty('baseHead')
    expect(result).not.toHaveProperty('fingerprint')
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ Code: 'OPENING_GIT_READONLY_UNAVAILABLE', Description_2: expect.stringContaining('--no-lazy-fetch') }),
      expect.objectContaining({ Code: 'UPGRADE_RULE_UNSUPPORTED', Path: draft }),
    ]))
    const codes = result.issues.map(item => item.Code)
    for (const code of ['UPGRADE_GIT_CONFIG', 'UPGRADE_GIT_NOT_CLEAN', 'UPGRADE_GIT_HIDDEN_CHANGES', 'UPGRADE_GIT_ENTRY', 'UPGRADE_STALE', 'UPGRADE_PREVIEW_FAILED']) expect(codes).not.toContain(code)
    expect(calls.length).toBeGreaterThan(0)
    expect(calls.every(args => args.includes('--version') && args.includes('--no-lazy-fetch'))).toBe(true)
    expect(JSON.stringify(result)).not.toContain('private diagnostic text')
    expect(JSON.parse(JSON.stringify(result))).toStrictEqual(result)
    expect(allBytes()).toEqual(before)
  })

  it('parses existing maintenance receipts without trying unavailable Git history', () => {
    init(); const first = ready()
    expect(apply(first.fingerprint).ok).toBe(true)
    const draft = 'Draft area/draft/volume01-damaged/manuscript1.md'
    put(draft, '---\nidentity: [\n---\nsynthesisbadmetadata.\n')
    const before = allBytes(), calls: string[][] = []
    vi.spyOn(gitModule, 'runGit').mockImplementation((_directory, args) => {
      calls.push([...args])
      return { status: 1, stdout: '', stderr: 'spawnSync git ENOENT' }
    })
    const result = previewBookUpgrade(root)
    expect(result.state).toBe('blocked')
    expect(result.resumable).toEqual([])
    expect(result.issues.some(item => item.Code === 'OPENING_GIT_READONLY_UNAVAILABLE' && item.Description_2.includes('ENOENT'))).toBe(true)
    expect(result.issues.some(item => item.Path === draft)).toBe(true)
    expect(result.issues.some(item => item.Code === 'UPGRADE_PREVIEW_FAILED' || item.Code === 'OPENING_UPGRADE_RECEIPT')).toBe(false)
    expect(calls.every(args => args.includes('--version'))).toBe(true)
    expect(allBytes()).toEqual(before)
  })

  it('deduplicates exact issues without merging different fields, lines or explanations', () => {
    const a = { Code: 'DOCUMENT_INVALID', Path: 'ledger/clues.md', Description_2: 'Field conflict', Field: 'Status', OK: 5 }
    const b = { ...a, OK: 15 }, c = { ...a, Field: 'Source_2' }, d = { ...a, Description_2: 'Field is empty' }
    expect(uniqueMaintenanceIssues([a, { ...a }, b, c, d, { ...b }])).toEqual([a, b, c, d])
  })

  it.each(['world book/Profile/bad.md', 'Draft area/batch/unknown/batch.json'])('blocks all writes if any document is unsupported or damaged: %s', relative => {
    init(); put(relative, relative.endsWith('.json') ? '{"schemaVersion":1}' : '---\nType: [\n---\nText')
    if (!relative.startsWith('Draft area/')) { git('add', '.'); git('commit', '--quiet', '-m', 'fixture: invalid input') }
    const before = allBytes(), result = previewBookUpgrade(root)
    expect(result).toMatchObject({ state: 'blocked', changes: [] })
    expect(result.fingerprint).toBeUndefined(); expect(allBytes()).toEqual(before)
  })

  it('reports missing source data instead of silently skipping one legacy category', () => {
    init(); put('book memory/decision making.md', '# decision making\n## Missing source\nclass:decision making\nStatus:Confirmed\n### Text\nNocan supplementmakeSource.\n')
    git('add', '.'); git('commit', '--quiet', '-m', 'fixture: missing memory source')
    expect(previewBookUpgrade(root)).toMatchObject({ state: 'blocked', changes: [] })
  })

  it.each(['untracked', 'staged', 'invalid-draft', 'hidden-index', 'future'])('refuses non-executable window: %s', kind => {
    init()
    if (kind === 'untracked') put('note.txt', 'No other documents were submitted.')
    if (kind === 'staged') { put('note.txt', 'Other temporary files.'); git('add', 'note.txt') }
    if (kind === 'invalid-draft') put('Draft area/draft/volume01-Not completed/manuscript1.Under drafting.txt', '---\nidentity: Unable to locate\n---\nNot completedmanuscript.')
    if (kind === 'hidden-index') git('update-index', '--assume-unchanged', 'ledger/clues.md')
    if (kind === 'future') { put(paths.Contract(), get(paths.Contract()).replace('bookid:', 'Bookstore format version: 2\r\nbookid:')); git('add', '.'); git('commit', '--quiet', '-m', 'fixture: future version') }
    const before = allBytes(); expect(previewBookUpgrade(root).state).toBe('blocked'); expect(allBytes()).toEqual(before)
  })

  it('detects changes to an unrelated ignored source while waiting for approval', () => {
    init(); const plan = ready()
    put('Draft area/draft/volume01-New/manuscript1.Under drafting.txt', 'Add new artifacts.')
    const before = get('ledger/clues.md')
    expect(apply(plan.fingerprint)).toMatchObject({ ok: false, code: 'UPGRADE_STALE' })
    expect(get('ledger/clues.md')).toBe(before)
  })

  it('checks identity and cancellation before acquiring a writing lock', () => {
    init(); const plan = ready(), before = allBytes()
    const controller = new AbortController(); controller.abort()
    expect(applyBookUpgrade(root, { bookId: 'upgrade-fixture', fingerprint: plan.fingerprint, signal: controller.signal }).ok).toBe(false)
    expect(applyBookUpgrade(root, { bookId: 'another-book', fingerprint: plan.fingerprint }).ok).toBe(false)
    expect(applyBookUpgrade(root, { bookId: 'upgrade-fixture', fingerprint: plan.fingerprint, validateIdentity: () => false }).ok).toBe(false)
    expect(allBytes()).toEqual(before)
  })

  it('rechecks the actual workspace identity inside the acquired lock', () => {
    init(); const plan = ready(), before = get('ledger/clues.md')
    let checks = 0
    const result = applyBookUpgrade(root, { bookId: 'upgrade-fixture', fingerprint: plan.fingerprint, validateIdentity: () => ++checks < 2 })
    expect(result.ok).toBe(false); expect(checks).toBe(2); expect(get('ledger/clues.md')).toBe(before)
  })

  it('never invokes an external clean filter, including for a newly created memory target', () => {
    init(true, true)
    const plan = ready(), created = plan.changes.find(change => change.before === null)!.relPath
    put('.gitattributes', `"${created}" filter=fixture\n`)
    git('add', '.gitattributes'); git('commit', '--quiet', '-m', 'fixture: attributes')
    git('config', 'filter.fixture.clean', 'this-external-filter-must-not-run')
    const original = childProcess.spawnSync.bind(childProcess), seen: string[][] = []
    vi.spyOn(childProcess, 'spawnSync').mockImplementation(((command: string, args: readonly string[], options: unknown) => {
      seen.push([...args]); return original(command, args, options as undefined)
    }) as typeof childProcess.spawnSync)
    syncBuiltinESMExports()
    expect(previewBookUpgrade(root).state).toBe('blocked')
    expect(seen.some(args => args.includes('hash-object') && args.includes(`--path=${created}`))).toBe(false)
  })

  it('allows upgrading a legacy book with finalized retcon events and legacy memory index links', () => {
    init(false)
    put(paths.Contract(), get(paths.Contract()).replace('Bookstore format version: 1\n', ''))
    git('commit', '--quiet', '-am', 'fixture: unversioned contract')
    const key = { Volume: 1, Chapter: 1, ChapterName: 'first meeting' }
    const finalPath = paths.FinalChapter(key.Volume, key.Chapter, key.ChapterName)
    const summaryPath = paths.ChapterSummary(key.Volume, key.Chapter, key.ChapterName)
    const draftPath = `${paths.DraftDirectory(key.Volume, key.ChapterName)}/manuscript1.md`
    const summaryText = '# Chapter summary\n\nfirst meetingcopper bell.\n'
    put(draftPath, serializeDocument({ Identity: key, Role: 'ManuscriptToBeReviewed', Version: 1 }, 'The bell rings.'))
    const archived = archiveChapter({
      bookRoot: root,
      files: [
        { Target: finalPath, Content: serializeDocument({ Identity: key, ChapterNumber: 1, Status: 'Finalized', Version: 1, GenerateModule: 'FinalizedAndArchived', RecoveryInformation: { SourceDraft: draftPath } }, 'The bell rings.') },
        { Target: summaryPath, Content: summaryText },
      ],
      summary: 'First glimpse of the ending',
    })
    expect(archived.ok).toBe(true)
    const event = retconEventOps(root, { ProposalNumber: '0001', AffectedArtifacts: [finalPath], Volume: 1, LedgerTraces: 'Correction bell', Summary: 'Corrected the status of the first copper bell' })
    expect(event.relPath).toBe('Finalize/volume01/compensation/compensation-0001.md')
    const retconned = archiveRetcon({
      bookRoot: root,
      files: [
        { Target: finalPath, Content: serializeDocument({ Identity: key, ChapterNumber: 1, Status: 'Finalized', Version: 2, GenerateModule: 'CompensationForEatingBooks', RecoveryInformation: { SourceDraft: draftPath } }, 'The bell did not ring.') },
        { Target: event.relPath, Content: event.content },
        { Target: summaryPath, Content: `> [SummaryExpired〕Final textAlreadybyCompensation for eating booksCorrection,This summary will be redone(Related proposals 0001)

${summaryText}` },
      ],
      summary: 'Eating books as compensation for the first time',
    })
    expect(retconned.ok).toBe(true)
    put('book memory/Some File Name.md', serializeDocument({ Name_2: 'Some File Name', Class: 'decision making', Status: 'Confirmed', Source_2: 'Conception/Idea Snapshot.md' }, 'ReserveacrossChapterdecision making.\n'))
    put(paths.BookMemoryIndex(), '# Book memory index\n\n- [Some title](Some File Name.md)\n')
    git('add', '.')
    git('commit', '--quiet', '-m', 'fixture: legacy memory index link')

    const plan = ready()
    expect(plan.issues).toEqual([])
    expect(plan.changes).toEqual(expect.arrayContaining([
      expect.objectContaining({ relPath: paths.BookMemoryIndex(), rules: ['C3-v1'] }),
      expect.objectContaining({ relPath: paths.Contract(), rules: ['C6-v1'] }),
    ]))
    const result = apply(plan.fingerprint)
    expect(result, JSON.stringify(result)).toMatchObject({ ok: true, state: 'committed' })
    expect(get(paths.BookMemoryIndex())).toContain('<./Some%20File%20Name.md>')
    expect(parseDocument(get(paths.Contract()))).toMatchObject({ ok: true, data: { fields: { BookstoreFormatVersion: 1 } } })
    expect(queryMemory(root)).toMatchObject({ ok: true })
    expect(inspectBookDocuments(root).Conclusion).toBe('No known issues found')
    expect(inspectChapterOpening(root).Status).toBe('Boundaries checked')
  })
})

describe('maintenance commit continuation', { timeout: 90_000 }, () => {
  function pending() {
    init(); const plan = ready()
    put('.git/hooks/pre-commit', '#!/bin/sh\nexit 1\n')
    if (process.platform !== 'win32') fs.chmodSync(path.join(root, '.git/hooks/pre-commit'), 0o755)
    const result = apply(plan.fingerprint)
    expect(result, JSON.stringify(result)).toMatchObject({ ok: false, state: 'written-pending-commit' })
    return plan
  }
  it('retains exact bytes after Git failure and resumes only the missing commit', () => {
    const plan = pending(), source = Object.fromEntries(plan.changes.map(change => [change.relPath, get(change.relPath)]))
    expect(inspectBookDocuments(root).Question.some(item => item.Code === 'UPGRADE_PENDING_COMMIT')).toBe(true)
    expect(inspectChapterOpening(root).Status).not.toBe('Boundaries checked')
    expect(previewBookUpgrade(root).resumable).toContain(plan.fingerprint)
    fs.unlinkSync(path.join(root, '.git/hooks/pre-commit'))
    expect(resume(plan.fingerprint)).toMatchObject({ ok: true, state: 'committed' })
    expect(Object.fromEntries(plan.changes.map(change => [change.relPath, get(change.relPath)]))).toEqual(source)
    expect(inspectChapterOpening(root).Status).toBe('Boundaries checked')
  })
  it('recognizes an author-completed exact commit after an earlier Git failure', () => {
    const plan = pending(); fs.unlinkSync(path.join(root, '.git/hooks/pre-commit'))
    git('commit', '--only', '--quiet', '-m', 'fix: author finished maintenance', '--', ...plan.changes.map(change => change.relPath))
    const head = git('rev-parse', 'HEAD')
    expect(resume(plan.fingerprint)).toMatchObject({ ok: true, state: 'already-committed', commit: head })
    expect(git('rev-parse', 'HEAD')).toBe(head)
  })
  it.each(['target', 'unrelated', 'ignored', 'receipt'])('refuses changed %s on continuation without overwriting it', kind => {
    const plan = pending()
    const file = kind === 'target' ? 'ledger/clues.md' : kind === 'unrelated' ? 'note.txt'
      : kind === 'ignored' ? 'Draft area/draft/volume01-later draft/manuscript1.Under drafting.txt' : upgradeReceiptPath(plan.fingerprint)
    put(file, kind === 'target' ? get(file) + '\nAuthorafterComewrite.\n' : 'The author later wrote.')
    const before = allBytes(), preview = previewBookUpgradeResume(root, plan.fingerprint)
    expect(preview.ok).toBe(false); expect(allBytes()).toEqual(before)
  })
  it('rejects cross-book receipt identity even when its checksum was recomputed', () => {
    const plan = pending(), reader = createReadonlyBookSnapshot(root), receipt = readUpgradeReceipt(reader, plan.fingerprint)!
    put(upgradeReceiptPath(plan.fingerprint), serializeUpgradeReceipt({ ...receipt, bookId: 'other-book' }))
    expect(previewBookUpgradeResume(root, plan.fingerprint)).toMatchObject({ ok: false, state: 'blocked' })
  })
})
