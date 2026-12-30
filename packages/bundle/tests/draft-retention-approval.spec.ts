import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { assertSupportedJsonSchema, validateJsonSchemaValue } from '@deepseek-ai/dsh-tools'
import { isJsonValue } from '@deepseek-ai/dsh-util-values'
import * as core from '@webnovel/core'
import { listArchiveReceipts } from '../../core/src/commit/receipt'
import { removeSync } from '../../core/src/repo/remove'
import { createNovelTools, type ToolExecContext } from '../src/novel-tools'

const roots: string[] = []
const key = { Volume: 1, Chapter: 1, ChapterName: 'ferry' }
const git = (root: string, ...args: string[]) => execFileSync('git', ['--no-optional-locks', '-c', 'core.quotepath=false', ...args], { cwd: root, encoding: 'utf8', windowsHide: true }).trim()
afterEach(() => vi.restoreAllMocks())
afterAll(() => { for (const root of roots) removeSync(root) })

function bytes(root: string): Record<string, string> {
  const found: Record<string, string> = {}
  const walk = (relative: string) => {
    const target = path.join(root, relative), stat = fs.lstatSync(target)
    if (stat.isDirectory()) {
      found[relative + '/'] = 'directory'
      for (const name of fs.readdirSync(target).sort()) walk(relative ? `${relative}/${name}` : name)
    } else found[relative] = createHash('sha256').update(fs.readFileSync(target)).digest('hex')
  }
  walk('')
  return found
}

function fixture() {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'retention-approval-')); roots.push(workspace)
  const book = core.createBook({ workspaceRoot: workspace, BookTitle: 'Leave a file for confirmation', concept: { Status: 'Confirmed', CoreIdeas: 'Arrive at Old Ferry', SubjectMatterAndTargetReaders: 'Suspense' } })
  if (!book.ok) throw new Error(book.reason)
  const put = (relative: string, text: string) => { fs.mkdirSync(path.dirname(path.join(book.bookRoot, relative)), { recursive: true }); fs.writeFileSync(path.join(book.bookRoot, relative), text) }
  const read = (relative: string) => fs.readFileSync(path.join(book.bookRoot, relative), 'utf8')
  const draftDir = core.paths.DraftDirectory(key.Volume, key.ChapterName)
  const source = `${draftDir}/manuscript1.md`, staging = `${draftDir}/manuscript1.Under drafting.txt`, risk = `${draftDir}/manuscript2.md`
  put(source, core.serializeDocument({ Identity: key, Role: 'ManuscriptToBeReviewed', Selected: true, Version: 1, ParentVersion: null }, 'Lin Zhou arrived at the ferry and checked the old ticket.'))
  put(staging, 'When Lin Zhou arrived at the ferry, he had not yet finished writing the beginning.')
  put(risk, core.serializeDocument({ Identity: key, Role: 'Draft', Selected: false, Version: 2, ParentVersion: 1, GenerateModule: 'Polish' }, 'Risky drafts that were not selected and could change the facts.'))
  let current: string | undefined = book.bookRoot
  const ask = vi.fn<core.AskFn>(async request => ({ answers: request.questions.map(question => ({ id: question.id, selected: ['Approve'] })) }))
  const locate = vi.fn((id: string) => id === book.bookId ? current : undefined)
  const tools = createNovelTools({ workspaceRoot: () => workspace, bookRootOfBookId: locate, askFn: ask })
  const args = { bookId: book.bookId, ...key }
  const definition = (name: string) => tools.find(tool => tool.name === name)!
  const call = async (name: string, params: Record<string, unknown> = args, exec?: ToolExecContext) => {
    const tool = definition(name), result = await tool.execute(params, exec)
    assertSupportedJsonSchema(tool.parameters); assertSupportedJsonSchema(tool.output.schema)
    expect(isJsonValue(result), JSON.stringify(result)).toBe(true)
    expect(validateJsonSchemaValue(tool.output.schema, result), JSON.stringify(result)).toEqual([])
    return result as Record<string, unknown>
  }
  const prepare = () => {
    const result = core.preparePack(book.bookRoot, key)
    expect(result.ok, result.reason).toBe(true)
    return result.dir
  }
  const legacy = () => {
    const final = core.paths.FinalChapter(key.Volume, key.Chapter, key.ChapterName), summary = core.paths.ChapterSummary(key.Volume, key.Chapter, key.ChapterName)
    const parsed = core.parseDocument(read(source))
    if (!parsed.ok) throw new Error(parsed.detail)
    put(final, core.serializeDocument({ Identity: key, Status: 'Finalized', ChapterNumber: key.Chapter, Version: 1, ParentVersion: null, GenerateModule: 'FinalizedAndArchived', RecoveryInformation: { SourceDraft: source }, SourceSnapshot: { SourceDraft: source } }, parsed.data.body))
    put(summary, '# Chapter summary\n\nLin ZhouArriveferry.\n')
    git(book.bookRoot, 'add', '--', final, summary); git(book.bookRoot, 'commit', '--quiet', '-m', 'ch: historical chapter')
    return { final, summary }
  }
  return { ...book, workspace, put, read, source, staging, risk, draftDir, ask, locate, args, definition, call, prepare, legacy, rebind: (root?: string) => { current = root } }
}

describe('The final and archived version use the same true author decision.', { timeout: 30_000 }, () => {
  it('Prepare the first half draft and the unselected risk draft and submit them completely in the same question and answer session. After approval, you can check and open the chapter.', async () => {
    const f = fixture(), packageDir = f.prepare(), originals = [f.source, f.staging, f.risk].map(f.read)
    const manifest = JSON.parse(f.read(`${packageDir}/Checklist.json`))['SaveDraft'] as core.DraftRetentionManifest
    f.ask.mockImplementationOnce(async request => {
      expect(request.questions).toHaveLength(1)
      const question = request.questions[0]!, detail = question.detail!
      expect(question.id).toBe('FinalizedAndArchived')
      const review = JSON.parse(detail.slice(detail.indexOf('json\n') + 5, detail.lastIndexOf('\n```')))
      expect(review.SourceManuscript).toBe(f.source); expect(review.SaveDraft).toEqual(manifest.files)
      expect(detail).toContain('SameConfirmation')
      expect(fs.existsSync(path.join(f.bookRoot, '.webnovel/book.lock'))).toBe(false)
      return { answers: [{ id: 'FinalizedAndArchived', selected: ['Approve'] }] }
    })
    expect(await f.call('novel_settle_chapter', { ...f.args, summary: 'This chapter is completed' })).toMatchObject({ ok: true })
    expect(f.ask).toHaveBeenCalledTimes(1)
    expect([f.source, f.staging, f.risk].map(f.read)).toEqual(originals)
    expect(git(f.bookRoot, 'status', '--porcelain')).toBe('')
    const opening = core.inspectChapterOpening(f.bookRoot)
    expect(opening.Status, JSON.stringify(opening)).toBe('Boundaries checked')
  })

  it.each(['new', 'changed', 'missing', 'old-package'] as const)('after preparation%sinQ&ARejected before,NobrushnewapproveChecklist', async kind => {
    const f = fixture(), packageDir = f.prepare()
    if (kind === 'new') f.put(`${f.draftDir}/manuscript3.Under drafting.txt`, 'New beginning.')
    if (kind === 'changed') fs.appendFileSync(path.join(f.bookRoot, f.risk), '\nafterComerewrite.')
    if (kind === 'missing') fs.unlinkSync(path.join(f.bookRoot, f.staging))
    if (kind === 'old-package') {
      const manifest = JSON.parse(f.read(`${packageDir}/Checklist.json`)); delete manifest['SaveDraft']
      f.put(`${packageDir}/Checklist.json`, JSON.stringify(manifest))
    }
    const before = bytes(f.bookRoot)
    expect(await f.call('novel_settle_chapter', { ...f.args, summary: 'ToBeVerified' })).toMatchObject({ ok: false, code: 'source-conflict' })
    expect(f.ask).not.toHaveBeenCalled(); expect(bytes(f.bookRoot)).toEqual(before)
  })

  it('If non-source manuscripts are missing after the submission is interrupted, precise manual recovery guidance will be provided before the Q&A and the results can be checked using the chapter opening portal.', async () => {
    const f = fixture(); f.prepare()
    git(f.bookRoot, 'config', 'core.hooksPath', '.git/hooks')
    const hook = path.join(f.bookRoot, '.git/hooks/pre-commit')
    fs.writeFileSync(hook, '#!/bin/sh\nexit 1\n'); fs.chmodSync(hook, 0o755)
    const args = { ...f.args, summary: 'This chapter is completed' }
    expect(await f.call('novel_settle_chapter', args)).toMatchObject({ ok: false, code: 'partial-commit' })
    const receipt = listArchiveReceipts(f.bookRoot)[0]!
    fs.unlinkSync(path.join(f.bookRoot, f.risk))
    f.ask.mockClear()
    const before = bytes(f.bookRoot), retry = await f.call('novel_settle_chapter', args)
    expect(retry).toMatchObject({ ok: false, code: 'source-conflict', reason: expect.stringContaining('Non-source files are missing'), next: expect.stringContaining('One-time manual submission') })
    for (const output of receipt.outputs) expect(retry.next).toContain(output.relPath)
    expect(retry.next).toContain(`${receipt.scope}.json`)
    expect(retry.next).toContain('Do not execute the model Git write')
    expect(retry.next).toContain('novel_begin_chapter')
    expect(f.ask).not.toHaveBeenCalled()
    expect(bytes(f.bookRoot)).toEqual(before)
    fs.unlinkSync(hook)
    git(f.bookRoot, '--literal-pathspecs', 'commit', '--only', '--quiet', '-m', 'The author checks the original receipt and resubmits it once', '--', ...receipt.outputs.map(output => output.relPath))
    const head = git(f.bookRoot, 'rev-parse', 'HEAD')
    const verified = await f.call('novel_begin_chapter', { bookId: f.bookId })
    expect(verified).toMatchObject({ ok: true, ChapterOpeningAndVerification: { Status: 'Boundaries checked', Question: [] } })
    expect(git(f.bookRoot, 'rev-parse', 'HEAD')).toBe(head)
    expect(listArchiveReceipts(f.bookRoot)).toEqual([receipt])
  }, 60_000)

  it('When the manuscript is missing and there is an output conflict, the pre-check will retain the evidence and no manual resubmission suggestions will be provided.', async () => {
    const f = fixture(); f.prepare()
    git(f.bookRoot, 'config', 'core.hooksPath', '.git/hooks')
    const hook = path.join(f.bookRoot, '.git/hooks/pre-commit')
    fs.writeFileSync(hook, '#!/bin/sh\nexit 1\n'); fs.chmodSync(hook, 0o755)
    const args = { ...f.args, summary: 'This chapter is completed' }
    expect(await f.call('novel_settle_chapter', args)).toMatchObject({ ok: false, code: 'partial-commit' })
    fs.unlinkSync(path.join(f.bookRoot, f.risk))
    const output = core.paths.FinalChapter(key.Volume, key.Chapter, key.ChapterName)
    fs.appendFileSync(path.join(f.bookRoot, output), '\nAuthorafterComechangepassed.')
    f.ask.mockClear()
    const before = bytes(f.bookRoot), retry = await f.call('novel_settle_chapter', args)
    expect(retry).toMatchObject({ ok: false, code: 'source-conflict', reason: expect.stringContaining('goal conflict'), next: expect.stringContaining('Don\'t prepare again') })
    expect(retry.next).not.toContain('One-time manual submission')
    expect(f.ask).not.toHaveBeenCalled()
    expect(bytes(f.bookRoot)).toEqual(before)
  })

  it('When the submission is interrupted and the archives are complete, the same finalization request can only be resubmitted, and the reverse ruling cannot overwrite the sealed list.', async () => {
    const fixtureBook = fixture(), packageDir = fixtureBook.prepare()
    const { bookRoot, args, call, put, read } = fixtureBook
    git(bookRoot, 'config', 'core.hooksPath', '.git/hooks')
    const hook = '.git/hooks/pre-commit', request = { ...args, summary: 'This chapter is completed' }
    put(hook, '#!/bin/sh\nexit 1\n'); fs.chmodSync(path.join(bookRoot, hook), 0o755)
    expect(await call('novel_settle_chapter', request)).toMatchObject({ ok: false, code: 'partial-commit' })
    const receipt = listArchiveReceipts(bookRoot)[0]!
    const evidence = [`${packageDir}/Checklist.json`, `Draft area/.archive-receipts/${receipt.scope}.json`, ...receipt.outputs.map(item => item.relPath)]
    const before = evidence.map(read), head = git(bookRoot, 'rev-parse', 'HEAD')
    expect(core.writeSettlementDecision(bookRoot, key, 'Returned')).toMatchObject({ ok: false, reason: expect.stringMatching(/Leave a file/) })
    fs.unlinkSync(path.join(bookRoot, hook))
    expect(await call('novel_settle_chapter', request)).toMatchObject({ ok: true })
    expect(git(bookRoot, 'rev-list', '--count', `${head}..HEAD`)).toBe('1')
    expect(evidence.map(read)).toEqual(before)
    expect(core.inspectChapterOpening(bookRoot).Status).toBe('Boundaries checked')
  }, 120_000)

  it.each(['source', 'new'] as const)('While waiting for approval%schangemakeold approvalInvalid,afterComewordFestivalReserve', async kind => {
    const f = fixture(); f.prepare()
    const initialHead = git(f.bookRoot, 'rev-parse', 'HEAD')
    f.ask.mockImplementationOnce(async () => {
      if (kind === 'source') fs.appendFileSync(path.join(f.bookRoot, f.source), '\nRewritten while the author is waiting.')
      else f.put(`${f.draftDir}/manuscript3.Under drafting.txt`, 'New drafts appear while you wait.')
      return { answers: [{ id: 'FinalizedAndArchived', selected: ['Approve'] }] }
    })
    const result = await f.call('novel_settle_chapter', { ...f.args, summary: 'this chapter' })
    expect(result).toMatchObject({ ok: false, code: 'approval-stale' })
    expect(fs.existsSync(path.join(f.bookRoot, core.paths.FinalChapter(1, 1, key.ChapterName)))).toBe(false)
    expect(git(f.bookRoot, 'rev-parse', 'HEAD')).toBe(initialHead)
    expect(f.read(kind === 'source' ? f.source : `${f.draftDir}/manuscript3.Under drafting.txt`)).toContain(kind === 'source' ? 'Rewritten while the author is waiting' : 'New articles that appear while you wait')
  })

  it('If the author returns the draft after changes are made during the waiting period, the return decision will still be recorded and will not be archived.', async () => {
    const f = fixture(), packageDir = f.prepare()
    f.ask.mockImplementationOnce(async () => {
      fs.appendFileSync(path.join(f.bookRoot, f.risk), '\nRewritten while the author is waiting.')
      return { answers: [{ id: 'FinalizedAndArchived', selected: ['return'] }] }
    })
    expect(await f.call('novel_settle_chapter', { ...f.args, summary: 'this chapter' })).toMatchObject({ ok: false, code: 'author-declined' })
    expect(JSON.parse(f.read(`${packageDir}/Checklist.json`))['Ruling']).toBe('Returned')
    expect(fs.existsSync(path.join(f.bookRoot, core.paths.FinalChapter(1, 1, key.ChapterName)))).toBe(false)
  })

  it('If the final draft is canceled without writing the ruling, receipt or text, late approval will not take effect.', async () => {
    const f = fixture(); f.prepare()
    const before = bytes(f.bookRoot), controller = new AbortController()
    let answer!: (value: core.AskResponse) => void
    f.ask.mockImplementationOnce(async () => new Promise(resolve => { answer = resolve }))
    const pending = f.call('novel_settle_chapter', { ...f.args, summary: 'Cancel' }, { signal: controller.signal })
    controller.abort()
    expect(await pending).toMatchObject({ ok: false, code: 'author-cancelled' })
    answer({ answers: [{ id: 'FinalizedAndArchived', selected: ['Approve'] }] }); await Promise.resolve()
    expect(bytes(f.bookRoot)).toEqual(before)
  })
})

// Each confirm spawns ~160 Git processes (preview, locked re-check, commit proof); alone these cases take 30-55 s on Windows.
describe('Old chapter archive preview and current confirmation tool', { timeout: 180_000 }, () => {
  it('Preview with zero writes, authors see the same manifest with full diffs; confirmation only changes final metadata', async () => {
    const f = fixture(), { final, summary } = f.legacy(), before = bytes(f.bookRoot), head = git(f.bookRoot, 'rev-parse', 'HEAD')
    const originalSummary = f.read(summary), preview = await f.call('novel_preview_draft_retention')
    expect(preview).toMatchObject({ ok: true, state: 'ready', action: 'confirm', bookId: f.bookId, chapter: key })
    expect(bytes(f.bookRoot)).toEqual(before); expect(f.ask).not.toHaveBeenCalled()
    const exec = { agent: { id: 'retention-agent', session: { header: { id: 'retention-session' } } }, callId: 'retention-call', name: 'novel_confirm_draft_retention', signal: new AbortController().signal }
    f.ask.mockImplementationOnce(async request => {
      expect(request.agent).toBe(exec.agent); expect(request.signal).toBe(exec.signal)
      const detail = request.questions[0]?.detail ?? ''
      const lines = detail.split('\n'), review = JSON.parse(lines.slice(3, -1).join('\n'))
      expect(request.questions[0]?.id).toBe('KeepDraftForConfirmation')
      expect(review.FileList).toEqual(preview.manifest); expect(review.FileDifferences).toEqual(preview.change)
      expect(detail).toContain('Do not redo past author approval')
      expect(fs.existsSync(path.join(f.bookRoot, '.webnovel/book.lock'))).toBe(false)
      return { answers: [{ id: 'KeepDraftForConfirmation', selected: ['Approve'] }] }
    })
    const result = await f.call('novel_confirm_draft_retention', { ...f.args, fingerprint: preview.fingerprint }, exec)
    expect(result).toMatchObject({ ok: true, state: 'committed' })
    expect(git(f.bookRoot, 'diff', '--name-only', `${head}..HEAD`)).toBe(final)
    expect(git(f.bookRoot, 'log', '-1', '--format=%s')).toMatch(/^fix:/)
    expect(f.read(summary)).toBe(originalSummary)
    const after = bytes(f.bookRoot), replay = await f.call('novel_confirm_draft_retention', { ...f.args, fingerprint: preview.fingerprint })
    expect(replay).toMatchObject({ ok: true, state: 'already-committed' })
    expect(f.ask).toHaveBeenCalledTimes(1); expect(bytes(f.bookRoot)).toEqual(after)
  })

  it('Parameters are closed. Illegal parameters will not parse the bookstore, preview, or ask the author.', async () => {
    const f = fixture(); f.legacy()
    const preview = vi.spyOn(core, 'previewDraftRetention')
    f.locate.mockClear()
    for (const name of ['novel_preview_draft_retention', 'novel_confirm_draft_retention']) {
      const base = { ...f.args, ...(name.includes('confirm') ? { fingerprint: 'a'.repeat(64) } : {}) }
      for (const extra of [{ approved: true }, { paths: [f.source] }, { manifest: {} }, { content: 'rewrite' }, { Volume: '1' }, { Chapter: 0 }, { Chapter: 1.5 }, { ChapterName: '../escape' }, { bookId: '' }]) {
        expect(await f.call(name, { ...base, ...extra })).toMatchObject({ ok: false, code: 'invalid-argument' })
      }
    }
    expect(preview).not.toHaveBeenCalled(); expect(f.locate).not.toHaveBeenCalled(); expect(f.ask).not.toHaveBeenCalled()
  })

  it('Expired fingerprints and author returns are written with zero, and wrong answers cannot be used instead of confirmations.', async () => {
    const f = fixture(); f.legacy()
    const before = bytes(f.bookRoot), preview = await f.call('novel_preview_draft_retention')
    expect(await f.call('novel_confirm_draft_retention', { ...f.args, fingerprint: 'a'.repeat(64) })).toMatchObject({ ok: false, code: 'approval-stale' })
    expect(f.ask).not.toHaveBeenCalled()
    f.ask.mockResolvedValueOnce({ answers: [{ id: 'KeepDraftForConfirmation', selected: ['return'] }] })
    expect(await f.call('novel_confirm_draft_retention', { ...f.args, fingerprint: preview.fingerprint })).toMatchObject({ ok: false, code: 'author-declined' })
    expect(bytes(f.bookRoot)).toEqual(before)
  })

  it('waitperiodsourcemanuscriptchangeNowritemetadata,bookidThe old approval will also be rejected even if the bond is changed.', async () => {
    const f = fixture(), { final } = f.legacy(), preview = await f.call('novel_preview_draft_retention'), original = f.read(final)
    f.ask.mockImplementationOnce(async () => {
      fs.appendFileSync(path.join(f.bookRoot, f.source), '\nLater writing.')
      return { answers: [{ id: 'KeepDraftForConfirmation', selected: ['Approve'] }] }
    })
    expect(await f.call('novel_confirm_draft_retention', { ...f.args, fingerprint: preview.fingerprint })).toMatchObject({ ok: false, state: 'blocked' })
    expect(f.read(final)).toBe(original); expect(f.read(f.source)).toContain('Later writing')
    const other = fixture(); other.legacy()
    const otherPreview = await other.call('novel_preview_draft_retention'), before = bytes(other.bookRoot)
    other.ask.mockImplementationOnce(async () => { other.rebind(f.bookRoot); return { answers: [{ id: 'KeepDraftForConfirmation', selected: ['Approve'] }] } })
    expect(await other.call('novel_confirm_draft_retention', { ...other.args, fingerprint: otherPreview.fingerprint })).toMatchObject({ ok: false, code: 'approval-stale' })
    expect(bytes(other.bookRoot)).toEqual(before)
  })

  it('Pre-cancellation is not positioned, waiting for cancellation and late approval are not written.', async () => {
    const f = fixture(); f.legacy()
    const preview = await f.call('novel_preview_draft_retention'), before = bytes(f.bookRoot), controller = new AbortController()
    let answer!: (value: core.AskResponse) => void
    f.ask.mockImplementationOnce(async () => new Promise(resolve => { answer = resolve }))
    const pending = f.call('novel_confirm_draft_retention', { ...f.args, fingerprint: preview.fingerprint }, { signal: controller.signal })
    controller.abort()
    expect(await pending).toMatchObject({ ok: false, code: 'author-cancelled' })
    answer({ answers: [{ id: 'KeepDraftForConfirmation', selected: ['Approve'] }] }); await Promise.resolve()
    f.locate.mockClear()
    expect(await f.call('novel_preview_draft_retention', f.args, { signal: controller.signal })).toMatchObject({ ok: false, code: 'author-cancelled' })
    expect(f.locate).not.toHaveBeenCalled(); expect(bytes(f.bookRoot)).toEqual(before)
  })

  it('After the submission fails, the new preview will only renew the original list; the new file cannot be swallowed by the original renewal.', async () => {
    const f = fixture(); f.legacy()
    const preview = await f.call('novel_preview_draft_retention')
    const hook = path.join(f.bookRoot, '.git/hooks/pre-commit')
    fs.writeFileSync(hook, '#!/bin/sh\nexit 1\n'); fs.chmodSync(hook, 0o755)
    const failed = await f.call('novel_confirm_draft_retention', { ...f.args, fingerprint: preview.fingerprint })
    expect(failed).toMatchObject({ ok: false, state: 'written-pending-commit', operationId: expect.any(String) })
    fs.unlinkSync(hook)
    const resume = await f.call('novel_preview_draft_retention')
    expect(resume).toMatchObject({ ok: true, state: 'ready', action: 'resume', operationId: failed.operationId, manifest: preview.manifest })
    expect(resume.fingerprint).not.toBe(preview.fingerprint)
    const drift = `${f.draftDir}/manuscript3.Under drafting.txt`
    f.put(drift, 'new developments.')
    expect(await f.call('novel_preview_draft_retention')).toMatchObject({ ok: false, state: 'blocked' })
    fs.unlinkSync(path.join(f.bookRoot, drift))
    const exact = await f.call('novel_preview_draft_retention')
    f.ask.mockImplementationOnce(async request => {
      expect(request.questions[0]?.detail).toContain('Only the original submission will be supplemented and the list will not be expanded.')
      expect(request.questions[0]?.detail).toContain(String(failed.operationId))
      return { answers: [{ id: 'KeepDraftForConfirmation', selected: ['Approve'] }] }
    })
    expect(await f.call('novel_confirm_draft_retention', { ...f.args, fingerprint: exact.fingerprint })).toMatchObject({ ok: true, state: 'committed', operationId: failed.operationId })
  })

  it('Stable missing non-source archive prompts can be output losslessly, and new additions or revised manuscripts will continue to be blocked.', async () => {
    const f = fixture(); f.legacy()
    const preview = await f.call('novel_preview_draft_retention')
    expect(await f.call('novel_confirm_draft_retention', { ...f.args, fingerprint: preview.fingerprint })).toMatchObject({ ok: true })
    fs.unlinkSync(path.join(f.bookRoot, f.staging))
    const missing = await f.call('novel_preview_draft_retention')
    expect(missing).toMatchObject({ ok: true, state: 'unchanged', issues: [], notices: [expect.objectContaining({ Path: f.staging })] })
    f.put(`${f.draftDir}/manuscript3.Under drafting.txt`, 'Write a new draft.')
    expect(await f.call('novel_preview_draft_retention')).toMatchObject({ ok: false, state: 'blocked' })
    expect(f.ask).toHaveBeenCalledTimes(1)
  })

  it('The author\'s original article cannot close the code fence for confirming details.', async () => {
    const f = fixture(); f.legacy()
    const fingerprint = 'a'.repeat(64)
    const preview = core.previewDraftRetention(f.bookRoot, key)
    const before = 'old article\r\n``````\n# Title\n', after = 'new article\n```````json\n'
    vi.spyOn(core, 'previewDraftRetention').mockReturnValue({ ...preview, ok: true, state: 'ready', action: 'confirm', fingerprint, bookId: f.bookId, change: { relPath: core.paths.FinalChapter(1, 1, key.ChapterName), before, after } })
    f.ask.mockImplementationOnce(async request => {
      const lines = request.questions[0]!.detail!.split('\n'), fence = lines[2]!.replace(/json$/, '')
      expect(fence.length).toBeGreaterThan(7); expect(lines.at(-1)).toBe(fence)
      expect(JSON.parse(lines.slice(3, -1).join('\n')).FileDifferences).toMatchObject({ before, after })
      return { answers: [{ id: 'KeepDraftForConfirmation', selected: ['return'] }] }
    })
    expect(await f.call('novel_confirm_draft_retention', { ...f.args, fingerprint })).toMatchObject({ ok: false, code: 'author-declined' })
  })
})
