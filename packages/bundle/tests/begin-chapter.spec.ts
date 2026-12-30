import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createHash } from 'node:crypto'
import { assertSupportedJsonSchema, validateJsonSchemaValue } from '@deepseek-ai/dsh-tools'
import * as core from '@webnovel/core'
import { removeSync } from '../../core/src/repo/remove'
import { createNovelTools, type ToolExecContext } from '../src/novel-tools'
import * as statusService from '../src/story-status'
import { MAINTENANCE_OUTPUT } from '../src/maintenance-output'

const roots: string[] = []
afterEach(() => vi.restoreAllMocks())
afterAll(() => { for (const root of roots) removeSync(root) })

function fixture() {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'opening-tools-'))
  roots.push(workspace)
  const created = core.createBook({ workspaceRoot: workspace, BookTitle: 'Read only opening chapter', concept: { Status: 'Confirmed', CoreIdeas: 'Looking for old friends', SubjectMatterAndTargetReaders: 'Suspense' } })
  if (!created.ok) throw new Error(created.reason)
  const writes = vi.fn(), asks = vi.fn(), indexManage = vi.fn()
  const tools = createNovelTools({ workspaceRoot: () => workspace, bookRootOfBookId: id => id === created.bookId ? created.bookRoot : undefined, nativeWrite: writes, askFn: asks, indexManage })
  const call = (name: string, args: Record<string, unknown> = { bookId: created.bookId }, context?: ToolExecContext) => tools.find(tool => tool.name === name)!.execute(args, context)
  return { ...created, tools, call, writes, asks, indexManage }
}

function filesystem(root: string): Record<string, string> {
  const result: Record<string, string> = {}
  const visit = (relative: string) => {
    const absolute = path.join(root, relative), stat = fs.lstatSync(absolute)
    if (stat.isDirectory()) {
      result[relative + '/'] = 'directory'
      for (const name of fs.readdirSync(absolute).sort()) visit(relative ? `${relative}/${name}` : name)
    } else if (stat.isSymbolicLink()) result[relative] = `link:${fs.readlinkSync(absolute)}`
    else result[relative] = createHash('sha256').update(fs.readFileSync(absolute)).digest('hex')
  }
  visit('')
  return result
}

const snapshot = { StartTime: '2026-10-31T00:00:00Z', EndTime: '2026-10-31T00:00:00Z', Fingerprint: 'test-snapshot', Stable: true, NumberOfFiles: 1, NumberOfDirectories: 1, Change: [] }
const healthy = (): core.BookInspection => ({ Status: 'checked', Conclusion: 'No known issues found', BookstoreFormat: { ok: true, version: 1 }, RuleVersion: 1, InspectionScope: [], UncheckedRange: [], TypeCoverage: [], Question: [], Snapshot: snapshot })
const ready = (): core.ChapterOpeningInspection => ({ Status: 'Boundaries checked', RuleVersion: 1, Question: [], ItemsInTransit: [], Snapshot: snapshot })
const issue = { Code: 'TEST_PENDING', Path: 'Draft area/draft/volume01-Not finished/manuscript1.Under drafting.txt', Description_2: 'There is an unfinished buffer' }

function checkSchema(value: unknown) {
  assertSupportedJsonSchema(MAINTENANCE_OUTPUT.schema)
  expect(validateJsonSchemaValue(MAINTENANCE_OUTPUT.schema, value)).toEqual([])
}

describe('Read-only check with the actual wiring of the chapter opening tool', () => {
  it('newbooknormalOpen chapterread onlytake,RepeatcallNogenerateruntime,Gitchanges or chapters', async () => {
    const f = fixture()
    removeSync(path.join(f.bookRoot, '.webnovel'))
    const before = filesystem(f.bookRoot)
    expect(fs.existsSync(path.join(f.bookRoot, '.webnovel'))).toBe(false)
    const inspect = vi.spyOn(core, 'inspectBookDocuments')
    const opening = vi.spyOn(core, 'inspectChapterOpening')
    const status = vi.spyOn(statusService, 'readStoryStatus')
    for (let count = 0; count < 2; count++) {
      const result = await f.call('novel_begin_chapter')
      expect(result).toMatchObject({ ok: true, StatusReading: { ok: true }, ChapterOpeningAndVerification: { Status: 'Boundaries checked' }, BookWarehouseInspection: { Status: 'checked', Conclusion: 'No known issues found' } })
      checkSchema(result)
    }
    expect(inspect).toHaveBeenCalledTimes(2)
    expect(opening).toHaveBeenCalledTimes(4)
    expect(status).toHaveBeenCalledTimes(2)
    expect(filesystem(f.bookRoot)).toEqual(before)
    expect(f.writes).not.toHaveBeenCalled(); expect(f.asks).not.toHaveBeenCalled(); expect(f.indexManage).not.toHaveBeenCalled()
  })

  it('The normal state maintains the original facts and audit hashes, and does not enter any maintenance checks.', async () => {
    const f = fixture(), before = filesystem(f.bookRoot)
    const selection = core.selectCurrentVolume(f.bookRoot)
    const derived = core.deriveDesign(core.scanDesign(f.bookRoot, selection.kind === 'active' ? selection.Volume : selection.kind === 'planning' ? selection.PlanningVolume : 1))
    const empty = core.listConfirmedEmpty(core.scanDesignDetail(f.bookRoot))
    const diagnostic = core.diagnoseBookRuntime(f.bookRoot)
    const expected = {
      ok: true, bookId: f.bookId, design: empty.length === 0 ? derived : { ...derived, ConfirmedNoContent: empty },
      chapters: core.listResumable(f.bookRoot).map(r => ({ key: r.key, Suggestions: r.derived.Suggestions, FactualItem: r.derived.FactualItem, OverlayMark: r.derived.OverlayMark, statusCard: core.renderStatusCard(f.bookRoot, r.key), ...(r.facts.AuditRecordHash === undefined ? {} : { AuditRecordHash: r.facts.AuditRecordHash }) })),
      ...(diagnostic.length === 0 ? {} : { ShucangDiagnosis: diagnostic }),
    }
    const inspect = vi.spyOn(core, 'inspectBookDocuments'), opening = vi.spyOn(core, 'inspectChapterOpening')
    expect(await f.call('novel_get_story_status')).toEqual(expected)
    expect(inspect).not.toHaveBeenCalled(); expect(opening).not.toHaveBeenCalled()
    expect(filesystem(f.bookRoot)).toEqual(before)
    const value = { design: expected.design, chapters: [{ key: { Volume: 1, Chapter: 1, ChapterName: 'To be changed' }, Suggestions: 'Revise the manuscript' as const, FactualItem: [], OverlayMark: [], statusCard: 'To be changed', AuditRecordHash: 'fresh-review-hash' }] }
    vi.spyOn(statusService, 'readStoryStatus').mockReturnValue(value)
    expect(await f.call('novel_get_story_status')).toEqual({ ok: true, bookId: f.bookId, ...value })
    expect(inspect).not.toHaveBeenCalled(); expect(opening).not.toHaveBeenCalled()
  })

  it('New chapters can only be restored if they are temporarily saved during drafting; active inspections can still be reported and the temporary saves will not be deleted.', async () => {
    const f = fixture()
    const dir = path.join(f.bookRoot, 'Draft area/draft/volume01-Not finished')
    fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'manuscript1.Under drafting.txt'), 'Not finished yet.')
    const before = filesystem(f.bookRoot), inspect = vi.spyOn(core, 'inspectBookDocuments')
    const begun = await f.call('novel_begin_chapter')
    expect(begun).toMatchObject({ ok: true, ChapterOpeningAndVerification: { Status: 'Need to restore' }, BookWarehouseInspection: { Status: 'Not checked' } })
    expect(inspect).not.toHaveBeenCalled()
    checkSchema(begun)
    const manual = await f.call('novel_check_book')
    expect(manual).toMatchObject({ ok: true, BookWarehouseInspection: { RuleVersion: 1 } })
    expect(inspect).toHaveBeenCalledTimes(1)
    checkSchema(manual)
    expect(filesystem(f.bookRoot)).toEqual(before)
  })

  it('every timeManualCheckreadcurrentFormat,old/Future tags are not overwritten or considered healthy', async () => {
    const f = fixture(), contract = path.join(f.bookRoot, 'work contract/contract.md')
    const initial = fs.readFileSync(contract, 'utf8')
    for (const value of [initial.replace(/Bookstore format version: 1\r?\n/, ''), initial.replace('Bookstore format version: 1', 'Bookstore format version: 99')]) {
      fs.writeFileSync(contract, value)
      const before = filesystem(f.bookRoot), result = await f.call('novel_check_book')
      expect(result).toMatchObject({ ok: true, BookWarehouseInspection: { BookstoreFormat: { ok: false } } })
      expect((result as { ToBeVerified: string[] }).ToBeVerified.length).toBeGreaterThan(0)
      checkSchema(result)
      expect(filesystem(f.bookRoot)).toEqual(before)
    }
  })

  it.each(['draft', 'transaction'])('Added after document check%s,terminal retestNoInheritoldOpen chapterborder', async kind => {
    const f = fixture(), original = core.inspectBookDocuments
    vi.spyOn(core, 'inspectBookDocuments').mockImplementation(root => {
      const result = original(root)
      const target = kind === 'draft' ? 'Draft area/draft/volume01-Later I started writing/manuscript1.Under drafting.txt' : '.webnovel/transactions/inflight/manifest.json'
      const absolute = path.join(root, target)
      fs.mkdirSync(path.dirname(absolute), { recursive: true })
      fs.writeFileSync(absolute, kind === 'draft' ? 'Other writers create new temporary stores.' : '{}')
      return result
    })
    const result = await f.call('novel_begin_chapter') as { ChapterOpeningAndVerification: { Status: string }; ToBeVerified: string[] }
    expect(result.ChapterOpeningAndVerification.Status).not.toBe('Boundaries checked')
    expect(result.ToBeVerified.length).toBeGreaterThan(0)
    checkSchema(result)
  })
})

describe('Domain error and cancellation of read-only entry', () => {
  it.each(['novel_check_book', 'novel_begin_chapter'])('%s Strictly only accepted written confirmationid,failedtimeNoreadOthersrange', async name => {
    const f = fixture(), inspect = vi.spyOn(core, 'inspectBookDocuments'), opening = vi.spyOn(core, 'inspectChapterOpening')
    for (const args of [{}, { bookId: '' }, { bookId: 1 }, { bookId: f.bookId, path: f.bookRoot }, { bookId: f.bookId, approved: true }, { bookId: f.bookId, Chapter: 1 }, { bookId: 'missing' }]) {
      const result = await f.call(name, args)
      expect(result).toMatchObject({ ok: false, reason: expect.any(String), code: expect.any(String), next: expect.any(String) })
      checkSchema(result)
    }
    expect(inspect).not.toHaveBeenCalled(); expect(opening).not.toHaveBeenCalled()
  })

  it('Absolute paths will not be accepted when security positioning fails, and identity errors will not be swallowed up.', async () => {
    const tools = createNovelTools({ workspaceRoot: () => undefined, bookRootOfBookId: () => { throw new Error('bookidRepeat') } })
    for (const name of ['novel_check_book', 'novel_begin_chapter']) {
      expect(await tools.find(tool => tool.name === name)!.execute({ bookId: 'duplicate' })).toMatchObject({ ok: false, code: 'book-not-found', reason: expect.stringContaining('bookidRepeat') })
    }
  })

  it.each(['Need to restore', 'Unable to verify'] as const)('Open chapter%sKeep status but do not fake full position check', async state => {
    const f = fixture(), inspect = vi.spyOn(core, 'inspectBookDocuments')
    vi.spyOn(core, 'inspectChapterOpening').mockReturnValue({ ...ready(), Status: state, Question: [issue], ItemsInTransit: [{ Path: issue.Path, Kind: 'drafting temporary', Description_2: issue.Description_2 }] })
    const result = await f.call('novel_begin_chapter')
    expect(result).toMatchObject({ ok: true, StatusReading: { ok: true }, ChapterOpeningAndVerification: { Status: state }, BookWarehouseInspection: { Status: 'Not checked' }, ToBeVerified: expect.arrayContaining([issue.Description_2]) })
    expect(inspect).not.toHaveBeenCalled(); checkSchema(result)
  })

  it('Status read exceptions do not erase independent diagnostics; check exceptions also retain the obtained status.', async () => {
    const f = fixture()
    vi.spyOn(core, 'inspectChapterOpening').mockReturnValue(ready())
    const inspect = vi.spyOn(core, 'inspectBookDocuments').mockReturnValue({ ...healthy(), Conclusion: 'Need processing', Question: [issue] })
    const status = vi.spyOn(statusService, 'readStoryStatus').mockImplementation(() => { throw new Error('Status data is not readable') })
    const first = await f.call('novel_begin_chapter')
    expect(first).toMatchObject({ ok: true, StatusReading: { ok: false, reason: expect.stringContaining('Status data is not readable') }, BookWarehouseInspection: { Conclusion: 'Need processing' } })
    checkSchema(first)
    status.mockRestore()
    inspect.mockImplementation(() => { throw new Error('Directory enumeration failed') })
    const second = await f.call('novel_begin_chapter')
    expect(second).toMatchObject({ ok: true, StatusReading: { ok: true }, ChapterOpeningAndVerification: { Status: 'Boundaries checked' }, BookWarehouseInspection: { Status: 'partial failure', Reason: expect.stringContaining('Directory enumeration failed') } })
    checkSchema(second)
  })

  it('The abnormal reading of the chapter opening evidence cannot be verified and will not be converted to empty in transit or healthy.', async () => {
    const f = fixture(), inspect = vi.spyOn(core, 'inspectBookDocuments')
    vi.spyOn(core, 'inspectChapterOpening').mockImplementation(() => { throw new Error('Receipt is unreadable') })
    const result = await f.call('novel_begin_chapter')
    expect(result).toMatchObject({ ok: true, ChapterOpeningAndVerification: { Status: 'Unable to verify', Reason: expect.stringContaining('Receipt is unreadable') }, BookWarehouseInspection: { Status: 'Not checked' } })
    expect(inspect).not.toHaveBeenCalled(); checkSchema(result)
  })

  it('Two chapter opening snapshots that are each stable but have different fingerprints cannot be combined to pass.', async () => {
    const f = fixture()
    vi.spyOn(core, 'inspectBookDocuments').mockReturnValue(healthy())
    vi.spyOn(core, 'inspectChapterOpening').mockReturnValueOnce(ready()).mockReturnValue({ ...ready(), Snapshot: { ...snapshot, Fingerprint: 'changed' } })
    const result = await f.call('novel_begin_chapter')
    expect(result).toMatchObject({ ok: true, ChapterOpeningAndVerification: { Status: 'Unable to verify', Snapshot: { Stable: false }, Question: [expect.objectContaining({ Code: 'opening-snapshot-changed' })] } })
    checkSchema(result)
  })

  it.each(['novel_check_book', 'novel_begin_chapter'])('%s Pre-cancellation does not continue positioning or checking', async name => {
    const resolve = vi.fn(), inspect = vi.spyOn(core, 'inspectBookDocuments'), opening = vi.spyOn(core, 'inspectChapterOpening')
    const tools = createNovelTools({ workspaceRoot: () => undefined, bookRootOfBookId: resolve })
    const controller = new AbortController(); controller.abort()
    const result = await tools.find(tool => tool.name === name)!.execute({ bookId: 'cancelled' }, { signal: controller.signal })
    expect(result).toMatchObject({ ok: false, code: 'author-cancelled' }); checkSchema(result)
    expect(resolve).not.toHaveBeenCalled(); expect(inspect).not.toHaveBeenCalled(); expect(opening).not.toHaveBeenCalled()
  })

  it('After cancellation during verification, the status or full position check will not be read, and the read result will not be reported as successful.', async () => {
    const f = fixture(), controller = new AbortController()
    vi.spyOn(core, 'inspectChapterOpening').mockImplementation(() => { controller.abort(); return ready() })
    const inspect = vi.spyOn(core, 'inspectBookDocuments'), status = vi.spyOn(statusService, 'readStoryStatus')
    const result = await f.call('novel_begin_chapter', { bookId: f.bookId }, { signal: controller.signal })
    expect(result).toMatchObject({ ok: false, code: 'author-cancelled', ChapterOpeningAndVerification: { Status: 'Boundaries checked' } })
    expect(inspect).not.toHaveBeenCalled(); expect(status).not.toHaveBeenCalled(); checkSchema(result)
  })
})
