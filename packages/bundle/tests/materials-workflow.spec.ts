import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { paths, serializeDocument, reviewRecordHashOf } from '@webnovel/core'
import { registerDefaultChecks, resetChecks } from '@webnovel/review'
import { makeFixtureBook } from '../../core/tests/helpers/fixture-book'
import { removeSync } from '../../core/src/repo/remove'
import { createNovelTools } from '../src/novel-tools'
import { materialsCli } from '../src/scripts/materials-cli'
import { runChecksCli } from '../src/scripts/deterministic-checks'
import { nativeWriteStub } from './fixtures/native-write-stub'

const roots: string[] = []
const key = { Volume: 1, Chapter: 2, ChapterName: 'Chapter2' }
beforeEach(() => { resetChecks(); registerDefaultChecks() })
afterEach(() => { vi.restoreAllMocks(); roots.splice(0).forEach(root => removeSync(root)) })

function fixture() {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'materials-workflow-')); roots.push(workspace)
  const root = path.join(workspace, 'book')
  makeFixtureBook(root, 2, { WritingAChapter: [key.Chapter] })
  fs.writeFileSync(path.join(root, paths.Outline(1)), '# outline\n## narrative structure\nGain momentumCovernumberChapter,Completecity gatehandover.[MacroOriginal text]\n')
  const tools = createNovelTools({ nativeWrite: nativeWriteStub, workspaceRoot: () => workspace, bookRootOfBookId: () => root })
  const call = async (name: string, args: Record<string, unknown> = {}) =>
    await tools.find(tool => tool.name === name)!.execute({ bookId: 'probe', ...key, ...args }) as Record<string, unknown>
  const argv = ['--book', root, '--volume', '1', '--Chapter', '2', '--Chapter name', 'Chapter2']
  return { root, call, argv, dir: path.join(root, paths.MaterialPackageCatalog(1, key.ChapterName)) }
}

function jsonOutput(run: () => number) {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  const code = run()
  expect(log).toHaveBeenCalledTimes(1)
  const data = JSON.parse(String(log.mock.calls[0]![0])) as Record<string, unknown>
  log.mockRestore()
  return { code, data }
}

describe('Material preparation and discovery item handover tool chain', () => {
  it('Macrooutlinenotch:CLI normaloutput,ToolsPreviewread only,savesuccessandReturnreadyreport', async () => {
    const f = fixture()
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const computed = jsonOutput(() => materialsCli(f.argv))
    expect(computed.code).toBe(0)
    expect(error).not.toHaveBeenCalled()
    expect(computed.data).toMatchObject({ ok: true, Status: 'Duan Youque', OutlineReference: { AutomaticPositioning: 'miss' } })
    const preview = await f.call('novel_assemble_materials', { Mode: 'Preview' })
    expect(preview).toMatchObject({ ok: true, Status: 'Duan Youque' })
    expect(fs.existsSync(f.dir)).toBe(false)
    const saved = await f.call('novel_assemble_materials')
    expect(saved).toMatchObject({ ok: true, Status: 'Duan Youque', dir: paths.MaterialPackageCatalog(1, key.ChapterName), readiness: { DetailsConfirmed: true, MaterialPackageStatus: 'Duan Youque' } })
    expect(saved.reason).toBeUndefined()
    expect(saved.message).toContain('saved')
    expect(fs.readdirSync(f.dir)).toHaveLength(11)
    for (const value of Object.values(saved)) expect(value).not.toBeUndefined()
    const selected = await f.call('novel_assemble_materials', { Mode: 'Preview', SupplementaryOperations: [{
      Operation: 'settings', No: 'volume', Title: 'The original text of Qi Shi', Reason_2: 'This chapter takes over the city gate handover', Nature: 'OriginalText', Purpose: 'References to this chapter\'s outline',
      Source_2: { Domain: 'book', Path: paths.Outline(1), SetOff: 2, FinalTrip: 3 },
    }] })
    const operations = (selected.SupplementaryPreview as { Operation: unknown }[]).map(item => item.Operation)
    const updated = await f.call('novel_assemble_materials', { Mode: 'save', BillOfMaterialsHash: selected.BillOfMaterialsHash, SupplementaryOperations: operations })
    expect(updated).toMatchObject({ ok: true, Status: 'Duan Qibei', OutlineReference: { AutomaticPositioning: 'miss', Registered: [{ No: 'volume', Status: 'valid' }] } })
    expect(updated.readiness).toMatchObject({ MaterialPackageStatus: 'Duan Qibei' })
  })

  it('deterministic script→write back→Dispose:twomoduleNo.consistent,ReturnLatestHash,Unknown numberNochangerecord', async () => {
    const f = fixture()
    const outline = path.join(f.root, paths.ConfirmDetails(1, 2, key.ChapterName))
    fs.appendFileSync(outline, '\n- [Hard〕The protagonist is not allowed to kill anyone in this chapter.\n')
    const draftDir = path.join(f.root, paths.DraftDirectory(1, key.ChapterName))
    fs.mkdirSync(draftDir, { recursive: true })
    fs.writeFileSync(path.join(draftDir, 'manuscript1.md'), serializeDocument({ Role: 'ManuscriptToBeReviewed', Version: 1 }, 'To sum up, the protagonist avoids the fight and puts down the bronze talisman in front of the city gate.'))
    await f.call('novel_assemble_materials')
    const checked = jsonOutput(() => runChecksCli([...f.argv, '--Review materials', 'true']))
    expect(checked.code).toBe(0)
    const payloads = checked.data.WriteBackPayload as { ModuleName: string; ReadingFingerprints: string; Discovery: { DiscoveryNumber: string }[] }[]
    expect(payloads).toHaveLength(2)
    let hash: unknown
    const ids: string[] = []
    const recordPath = path.join(f.root, paths.AuditRecords(1, key.ChapterName))
    for (const payload of payloads) {
      expect(payload.Discovery.length).toBeGreaterThan(0)
      for (const item of payload.Discovery) expect(item.DiscoveryNumber).toContain(`-${payload.ModuleName}-`)
      const written = await f.call('novel_record_review_findings', payload)
      expect(written.ok).toBe(true)
      expect(written.DiscoveryNumber).toEqual(payload.Discovery.map(item => item.DiscoveryNumber))
      expect(written.AuditRecordHash).toBe(reviewRecordHashOf(fs.readFileSync(recordPath, 'utf8')))
      hash = written.AuditRecordHash
      ids.push(...written.DiscoveryNumber as string[])
    }
    const before = fs.readFileSync(recordPath, 'utf8')
    const rejected = await f.call('novel_apply_revision_batch', { AuditRecordHash: hash, Dispose: [{ DiscoveryNumber: 'trial-01-0002-settings-1', Dispose: 'Unable to judge' }] })
    expect(rejected.ok).toBe(false)
    expect(rejected.reason).toContain('Found item does not exist')
    expect(fs.readFileSync(recordPath, 'utf8')).toBe(before)
    const applied = await f.call('novel_apply_revision_batch', { AuditRecordHash: hash, Dispose: ids.map(id => ({ DiscoveryNumber: id, Dispose: 'Unable to judge', ChangeDescription: 'Keep records pending author judgment' })) })
    expect(applied).toMatchObject({ ok: true, NumberOfUpdates: ids.length })
    const record = JSON.parse(fs.readFileSync(recordPath, 'utf8'))
    expect(record.Question.every((item: { DispositionStatus: string }) => item.DispositionStatus === 'Unable to judge')).toBe(true)
    const stale = await f.call('novel_apply_revision_batch', { AuditRecordHash: hash, Dispose: [{ DiscoveryNumber: ids[0], Dispose: 'Unable to judge' }] })
    expect(stale.ok).toBe(false)
    expect(stale.reason).toContain('The audit record has changed')
  })
})
