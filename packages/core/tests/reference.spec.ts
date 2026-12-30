import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { randomUUID } from 'node:crypto'
import { importReference, planReference, runReference, referenceStatus, recoverReference, reportReference, queryReferences, saveReferenceIdea, resolveReference, readReferenceEvidence, readReferenceManifest, referenceRoot, deleteReference, referenceHash, type ModelInput, type InspirationReference } from '../src'
import { listNotes, ingestNote, searchNotes, deleteNote } from '../src/inspire'
import { saveAuthorDocument } from '../src/revise/document'
import { parseDocument } from '../src/repo/frontmatter'
import { removeSync } from '../src/repo/remove'
import { FakeReferenceRunner, extractionFor, referenceMetadata, referenceText } from './fixtures/reference'

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'reference-test-'))
afterAll(() => removeSync(scratch))
async function setup(text = referenceText) {
  const workspace = fs.mkdtempSync(path.join(scratch, 'workspace-'))
  const imported = await importReference(workspace, { bytes: Buffer.from(text), filename: 'sample.txt', metadata: referenceMetadata })
  return { workspace, imported, runner: new FakeReferenceRunner() }
}
async function complete(workspace: string, sourceId: string, runner: FakeReferenceRunner) {
  const plan = await planReference(workspace, sourceId, 'all', runner)
  for (let i = 0; i < plan.batches; i++) await runReference(workspace, sourceId, plan.planId, runner, i === 0)
  return plan
}
describe('Progressive book unpacking and versioning inspiration', () => {
  it('Partial to whole, repeated import and batch idempotence, the mechanism does not automatically enter the pool', async () => {
    const { workspace, imported, runner } = await setup()
    const again = await importReference(workspace, { bytes: Buffer.from(referenceText), filename: 'renamed.txt', metadata: referenceMetadata })
    expect(again.sourceId).toBe(imported.sourceId); expect(again.reused).toBe(true)
    const unit = imported.units[0]!, plan = await planReference(workspace, imported.sourceId, [{ unitId: unit.id, start: 0, end: unit.characters }], runner)
    await expect(runReference(workspace, imported.sourceId, plan.planId, runner)).rejects.toMatchObject({ code: 'processing-required' })
    expect(runner.calls).toBe(0)
    const status = await runReference(workspace, imported.sourceId, plan.planId, runner, true)
    expect(status.selectedRangeComplete).toBe(true); expect(status.fullBookEligible).toBe(false)
    await runReference(workspace, imported.sourceId, plan.planId, runner)
    expect(runner.calls).toBe(1)
    expect(reportReference(workspace, imported.sourceId).fullBookComplete).toBe(false)
    await complete(workspace, imported.sourceId, runner)
    expect(runner.calls).toBe(2)
    const report = reportReference(workspace, imported.sourceId)
    expect(report.fullBookComplete).toBe(true)
    expect(listNotes(workspace)).toEqual([])
    expect(fs.readFileSync(report.reportPath, 'utf8')).not.toContain('Ship owner needs navigation chart')
  })
  it('The old license will not be used if the source version changes in length or model.', async () => {
    const { workspace, imported, runner } = await setup()
    const plan = await planReference(workspace, imported.sourceId, 'all', runner)
    runner.current = { ...runner.current, service: 'different-endpoint' }
    await expect(runReference(workspace, imported.sourceId, plan.planId, runner, true)).rejects.toMatchObject({ code: 'route-changed' })
    expect(runner.calls).toBe(0)
    await importReference(workspace, { bytes: Buffer.from(referenceText.replace('aeronautical chart', 'nautical chart')), filename: 'sample.txt', metadata: referenceMetadata, sourceId: imported.sourceId })
    await expect(runReference(workspace, imported.sourceId, plan.planId, runner, true)).rejects.toMatchObject({ code: 'plan-stale' })
  })
  it('Evidence location and forgery can be repaired up to two times, and failure will not be covered.', async () => {
    const { workspace, imported, runner } = await setup()
    runner.handler = async input => { const value = extractionFor(input); value.evidence[0]!.quote = 'forged citations'; return JSON.stringify(value) }
    const plan = await planReference(workspace, imported.sourceId, 'all', runner)
    await expect(runReference(workspace, imported.sourceId, plan.planId, runner, true)).rejects.toMatchObject({ code: 'invalid-analysis' })
    expect(runner.calls).toBe(3); expect(referenceStatus(workspace, imported.sourceId).verifiedBatches).toBe(0)
  })
  it('Cancellations and late replies are not submitted, and the previous batches are retained and can be restored.', async () => {
    const { workspace, imported, runner } = await setup()
    const plan = await planReference(workspace, imported.sourceId, 'all', runner)
    await runReference(workspace, imported.sourceId, plan.planId, runner, true)
    let release!: (value: string) => void, entered!: () => void, input!: ModelInput
    const ready = new Promise<void>(resolve => { entered = resolve })
    runner.handler = request => { input = request; entered(); return new Promise(resolve => { release = resolve }) }
    const abort = new AbortController(), running = runReference(workspace, imported.sourceId, plan.planId, runner, false, abort.signal)
    await ready; abort.abort()
    await expect(running).rejects.toMatchObject({ code: 'cancelled' })
    release(JSON.stringify(extractionFor(input)))
    expect(referenceStatus(workspace, imported.sourceId).verifiedBatches).toBe(1)
    recoverReference(workspace, imported.sourceId); runner.handler = undefined
    await runReference(workspace, imported.sourceId, plan.planId, runner)
    expect(referenceStatus(workspace, imported.sourceId).fullBookEligible).toBe(true)
  })
  it('As a result, the file is damaged and subsequent dependencies and mechanisms are invalidated. Recovery only redoes the corresponding range.', async () => {
    const { workspace, imported, runner } = await setup()
    const plan = await complete(workspace, imported.sourceId, runner)
    reportReference(workspace, imported.sourceId)
    const root = referenceRoot(workspace, imported.sourceId), manifest = readReferenceManifest(root)
    const first = manifest.batches[plan.batches ? Object.keys(manifest.batches)[0]! : '']!
    fs.writeFileSync(path.join(root, `.analysis/batches/${first.id}/${first.resultHash}.json`), '{}')
    expect(referenceStatus(workspace, imported.sourceId).verifiedBatches).toBe(0)
    expect(queryReferences(workspace, 'cooperation').mechanisms).toEqual([])
    recoverReference(workspace, imported.sourceId)
    await runReference(workspace, imported.sourceId, plan.planId, runner)
    await runReference(workspace, imported.sourceId, plan.planId, runner)
    expect(referenceStatus(workspace, imported.sourceId).fullBookEligible).toBe(true)
  })
  it('Long reading units are divided into continuous blocks, with overlapping and non-duplicate statistical coverage.', async () => {
    const { workspace, imported, runner } = await setup('Chapter 1 long chapter\n' + 'boatLordinwait.\n'.repeat(2100))
    await complete(workspace, imported.sourceId, runner)
    const status = referenceStatus(workspace, imported.sourceId)
    expect(status.units[0]!.covered).toBe(imported.units[0]!.characters)
    expect(status.fullBookEligible).toBe(true); expect(runner.calls).toBeGreaterThan(1)
  })
  it('The old pool format, optional tags and unknown fields are retained, and the reference metadata is damaged and the text can still be read.', async () => {
    const { workspace } = await setup()
    const dir = path.join(workspace, 'study room/inspiration pool'); fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'old.md'), 'Old free ideas.')
    const id = ingestNote(workspace, 'The two exchange.', { type: 'Candidates for dialogue', tags: ['reciprocity'], fields: { AuthorCustomized: 'Reserve' } })
    expect(searchNotes(workspace, 'reciprocity')[0]!.id).toBe(id)
    expect(listNotes(workspace).find(note => note.id === 'old')!.body).toBe('Old free ideas.')
    const file = path.join(dir, `${id}.md`), before = fs.readFileSync(file, 'utf8'), date = listNotes(workspace).find(note => note.id === id)!.createdAt
    saveAuthorDocument(path.join(workspace, 'study room'), { path: `inspiration pool/${id}.md`, expectedHash: referenceHash(before), body: 'Changed ideas.', shared: true })
    const note = listNotes(workspace).find(note => note.id === id)!
    expect(note.fields?.['AuthorCustomized']).toBe('Reserve'); expect(note.createdAt).toBe(date)
    fs.writeFileSync(path.join(dir, 'bad.md'), '---\nReference basis: wrong\n---\nStillYeslook.')
    expect(listNotes(workspace).find(note => note.id === 'bad')).toMatchObject({ body: 'Still viewable.', issues: expect.any(Array) })
  })
  it('Specific mechanism reference, same retry, multiple ideas from the same source, author mechanism editing and upgrading and two-way deletion are independent', async () => {
    const { workspace, imported, runner } = await setup()
    await complete(workspace, imported.sourceId, runner); reportReference(workspace, imported.sourceId)
    const mechanism = queryReferences(workspace, 'cooperation').mechanisms[0]!
    const ref: InspirationReference = { ReferenceBooks: imported.sourceId, OriginalVersion: mechanism.revision, Mechanism: mechanism.mechanismId, MechanismVersion: mechanism.version }
    const input = { body: 'A cargo owner without a port tried to jointly operate a ferry.', operationId: 'idea-once', references: [ref] }
    const first = saveReferenceIdea(workspace, input)
    expect(saveReferenceIdea(workspace, input).noteId).toBe(first.noteId)
    saveReferenceIdea(workspace, { ...input, operationId: 'idea-twice', body: 'Another different idea.' })
    expect(listNotes(workspace)).toHaveLength(2)
    const before = fs.readFileSync(mechanism.path, 'utf8'), body = parseDocument(before)
    expect(body.ok).toBe(true)
    const saved = saveAuthorDocument(path.join(workspace, 'study room'), { path: path.relative(path.join(workspace, 'study room'), mechanism.path), expectedHash: referenceHash(before), body: (body.ok ? body.data.body : '') + '\nAuthorAnotheroneexplain.', shared: true, operationId: randomUUID(), provenance: { sessionId: 'test' } })
    expect(saved.version).toBe(2); expect(resolveReference(workspace, ref).state).toBe('stale')
    expect(fs.readFileSync(first.path, 'utf8')).toContain('cargo owner')
    deleteNote(workspace, first.noteId); expect(fs.existsSync(mechanism.path)).toBe(true)
    deleteReference(workspace, imported.sourceId)
    expect(listNotes(workspace)).toHaveLength(1); expect(resolveReference(workspace, ref).state).toBe('unavailable')
  })
  it('Evidence review must be explicitly requested and within the scope of the service permission. The default search is without the original text.', async () => {
    const { workspace, imported, runner } = await setup()
    await complete(workspace, imported.sourceId, runner); reportReference(workspace, imported.sourceId)
    const root = referenceRoot(workspace, imported.sourceId), manifest = readReferenceManifest(root), record = Object.values(manifest.mechanisms)[0]![0]!
    expect(() => readReferenceEvidence(workspace, imported.sourceId, record.evidence[0]!, runner.current, false)).toThrow()
    expect(() => readReferenceEvidence(workspace, imported.sourceId, record.evidence[0]!, { ...runner.current, service: 'changed' }, true)).toThrow()
    expect(readReferenceEvidence(workspace, imported.sourceId, record.evidence[0]!, runner.current, true).text.length).toBeGreaterThan(0)
    expect(JSON.stringify(queryReferences(workspace, 'cooperation'))).not.toContain('Ship owner needs navigation chart')
  })
  it('When a report is continuously edited by an author, it is rebuilt and saved, retaining each author\'s text.', async () => {
    const { workspace, imported, runner } = await setup()
    await complete(workspace, imported.sourceId, runner)
    const first = reportReference(workspace, imported.sourceId)
    fs.appendFileSync(first.reportPath, '\nFirst author comment.')
    const second = reportReference(workspace, imported.sourceId)
    fs.appendFileSync(second.reportPath, '\nSecond author\'s comment.')
    const third = reportReference(workspace, imported.sourceId)
    expect(new Set([first.reportPath, second.reportPath, third.reportPath]).size).toBe(3)
    expect(fs.readFileSync(first.reportPath, 'utf8')).toContain('First author comment')
    expect(fs.readFileSync(second.reportPath, 'utf8')).toContain('Second author\'s comment')
    const root = referenceRoot(workspace, imported.sourceId), manifest = readReferenceManifest(root)
    expect(fs.readFileSync(path.join(root, `.analysis/reports/${manifest.report!.inputHash}.md`), 'utf8')).not.toContain('Author comments')
  })
  it('The source is cleared while the model is waiting, without recreating the directory or submitting a late response', async () => {
    const { workspace, imported, runner } = await setup()
    const plan = await planReference(workspace, imported.sourceId, 'all', runner)
    let release!: () => void, entered!: () => void
    const ready = new Promise<void>(resolve => { entered = resolve })
    runner.handler = async input => { await new Promise<void>(resolve => { release = resolve; entered() }); return JSON.stringify(extractionFor(input)) }
    const running = runReference(workspace, imported.sourceId, plan.planId, runner, true)
    await ready; deleteReference(workspace, imported.sourceId); release()
    await expect(running).rejects.toMatchObject({ code: 'source-deleted' })
    expect(fs.existsSync(referenceRoot(workspace, imported.sourceId))).toBe(false)
  })
})
