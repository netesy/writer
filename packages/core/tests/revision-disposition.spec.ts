import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { execFileSync } from 'node:child_process'
import {
  applyRevision, applyRevisionBatch, draftHashOf, normalizeFinding, parseDocument, loadReviewRecord,
  paths, reviewInputFingerprintOf, reviewRecordHashOf, scanChapter, serializeDocument,
  type ReviewRecord,
} from '../src/index'
import * as rename from '../src/repo/rename'
import { removeSync } from '../src/repo/remove'

const roots: string[] = []
const key = { Volume: 1, Chapter: 1, ChapterName: 'English disposal' }
const pendingRel = paths.DraftDirectory(1, key.ChapterName) + '/manuscript1.md'
const reviewRel = paths.AuditRecords(1, key.ChapterName)
afterAll(() => roots.forEach(root => removeSync(root)))
afterEach(() => vi.restoreAllMocks())

function fixture(count = 21, upstream = false) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-disposition-'))
  roots.push(root)
  const put = (rel: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
    fs.writeFileSync(path.join(root, rel), text)
  }
  const draft = serializeDocument({ Role: 'ManuscriptToBeReviewed', Selected: true, Version: 1 }, 'himstandincity gate.\n\n## draft candidate facts\n\n- facts:Bronze Talismanstill.')
  put(pendingRel, draft)
  const doc = parseDocument(draft)
  if (!doc.ok) throw new Error('bad fixture')
  const Plan = { Action: 'Full-dimensional review', Reason_2: 'Return', Skip: [], ExtendedDescription: 'cannot be lost' }
  const record = {
    schemaVersion: 1, Complete: true, ReviewHash: draftHashOf(doc.data.body),
    ReadingFingerprints: reviewInputFingerprintOf({ Text_2: doc.data.body, DetailedOutline: '', MaterialList: null, Plan }),
    Plan, ExtendedEvidence: { Source_2: 'test', Mark: ['Reserve'] },
    Module: { SetupCheck: { Complete: true, Failed: false, ToBeWrittenBack: false, ExtensionFields: 17 } },
    Question: Array.from({ length: count }, (_, i) => ({ ...normalizeFinding({
      ReviewNumber: 'trial-01-0001', ModuleName: 'SetupCheck', DiscoveryNumber: `f-${i + 1}`,
      Severity: 'in', IsItRecommendedToBlock: false, EvidenceLocation: `No.${i + 1}Segment`, BasedOnMaterialsAndVersions: 'manuscript1@1',
      ProblemStatement: `English,markpoint"Reserve"😀 é #${i}`, ScopeOfInfluence: upstream && i === 0 ? 'world book/Profile/Protagonist.md' : 'Text_2',
      UncertaintyStatement: 'To be judged by the author', ModificationSuggestions: 'Check sources', SuggestedReturnNode: 'Revise the manuscript', SuggestionReviewModule: 'SetupCheck',
      MaterialIntegrity: 'complete', DispositionStatus: i === 0 ? 'Pending' : 'Author reserved', DisposalInstructions: 'Original description',
    })!, ExtensionFields: { Positioning: i } })),
  }
  put(reviewRel, JSON.stringify(record, null, 2) + '\n')
  put('world book/Profile/Protagonist.md', 'There is a true source.')
  return { root, record, put, text: () => fs.readFileSync(path.join(root, reviewRel), 'utf8'), draft }
}

describe('Only the selected fields are changed in the disposal, and the audit evidence retains the original scope of application.', () => {
  it.each([21, 128])('%iA fixed-point update of records retains all non-disposal fields and valid evidence', count => {
    const f = fixture(count)
    const hash = scanChapter(f.root, key).AuditRecordHash!
    expect(hash).toBe(reviewRecordHashOf(f.text()))
    const result = applyRevisionBatch(f.root, { ...key, AuditRecordHash: hash, Dispose: [{ DiscoveryNumber: 'f-1', Dispose: 'Author reserved', ChangeDescription: 'The authors confirm the reservation.' }] })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.NumberOfUpdates).toBe(1)
    expect(result.AuditRecordHash).toBe(reviewRecordHashOf(f.text()))
    const expected = structuredClone(f.record)
    expected.Question[0]!.Dispose = expected.Question[0]!.DispositionStatus = 'Author reserved'
    expected.Question[0]!.DisposalInstructions = 'The authors confirm the reservation.'
    expect(JSON.parse(f.text())).toEqual(expected)
    expect(scanChapter(f.root, key)).toMatchObject({ ReviewCompleted: true, AuditEvidenceExpired: false })
    expect(fs.readFileSync(path.join(f.root, pendingRel), 'utf8')).toBe(f.draft)
  })

  it('Upstream entries allow pure retention/Dismiss,true sourceandGit HEADunchanged,batchVerifyvalueYescontinue', () => {
    const f = fixture(21, true)
    const git = (...args: string[]) => execFileSync('git', args, { cwd: f.root, windowsHide: true, encoding: 'utf8' }).trim()
    git('init', '--quiet'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.invalid')
    git('config', 'commit.gpgsign', 'false'); git('add', '.'); git('commit', '--quiet', '-m', 'fixture')
    const head = git('rev-parse', 'HEAD')
    const first = applyRevision(f.root, key, { DiscoveryNumber: 'f-1', Dispose: 'Author reserved', ChangeDescription: 'Do not change upstream', AuditRecordHash: reviewRecordHashOf(f.text()) })
    expect(first.ok).toBe(true)
    if (!first.ok) return
    const second = applyRevisionBatch(f.root, { ...key, AuditRecordHash: first.AuditRecordHash, Dispose: [{ DiscoveryNumber: 'f-1', Dispose: 'Dismissed' }] })
    expect(second.ok).toBe(true)
    expect(JSON.parse(f.text()).Question[0]).toMatchObject({ DispositionStatus: 'Dismissed', DisposalInstructions: 'Do not change upstream' })
    expect(fs.readFileSync(path.join(f.root, 'world book/Profile/Protagonist.md'), 'utf8')).toBe('There is a true source.')
    expect(git('rev-parse', 'HEAD')).toBe(head)
  })

  it('Text changes retain old review fingerprints without forging that the new manuscript has been reviewed', () => {
    const f = fixture()
    const result = applyRevisionBatch(f.root, { ...key, NewManuscriptText: 'She left the city gate.', Dispose: [{ DiscoveryNumber: 'f-1', Dispose: 'Resolved' }] })
    expect(result.ok).toBe(true)
    expect(JSON.parse(f.text()).ReadingFingerprints).toBe(f.record.ReadingFingerprints)
    expect(scanChapter(f.root, key)).toMatchObject({ ReviewCompleted: false, AuditEvidenceExpired: true })
  })

  it('Old check values and illegal check values are rejected and do not overwrite the disposition of other writers.', () => {
    const f = fixture()
    const oldHash = reviewRecordHashOf(f.text())
    expect(applyRevision(f.root, key, { DiscoveryNumber: 'f-2', Dispose: 'Dismissed', AuditRecordHash: oldHash }).ok).toBe(true)
    const before = f.text()
    expect(applyRevisionBatch(f.root, { ...key, AuditRecordHash: oldHash, Dispose: [{ DiscoveryNumber: 'f-1', Dispose: 'Author reserved' }] })).toMatchObject({ ok: false, reason: expect.stringContaining('changed') })
    expect(applyRevision(f.root, key, { DiscoveryNumber: 'f-1', Dispose: 'Author reserved', AuditRecordHash: 'bad' })).toMatchObject({ ok: false, reason: expect.stringContaining('Invalid format') })
    expect(f.text()).toBe(before)
  })

  it.each(['duplicate-input', 'unknown-id', 'invalid-state', 'duplicate-record', 'broken-record', 'invalid-module'])('%sinanyRevise the manuscriptRejected before,recordYoharamanuscriptunchanged', condition => {
    const f = fixture()
    let dispositions = [{ DiscoveryNumber: 'f-1', Dispose: 'Resolved' as const }]
    if (condition === 'duplicate-input') dispositions = [...dispositions, ...dispositions]
    if (condition === 'unknown-id') dispositions.push({ DiscoveryNumber: 'missing', Dispose: 'Resolved' })
    if (condition === 'invalid-state') dispositions[0]!.Dispose = 'arbitrary' as never
    if (condition === 'duplicate-record') { f.record.Question[1]!.DiscoveryNumber = 'f-1'; f.put(reviewRel, JSON.stringify(f.record)) }
    if (condition === 'broken-record') f.put(reviewRel, '{broken')
    if (condition === 'invalid-module') f.put(reviewRel, JSON.stringify({ ...f.record, Module: { broken: null } }))
    const before = f.text()
    const result = applyRevisionBatch(f.root, { ...key, NewManuscriptText: 'Not writable', Dispose: dispositions })
    expect(result.ok).toBe(false)
    expect(f.text()).toBe(before)
    expect(fs.readFileSync(path.join(f.root, pendingRel), 'utf8')).toBe(f.draft)
    expect(fs.readdirSync(path.join(f.root, paths.DraftDirectory(1, key.ChapterName)))).toEqual(['manuscript1.md'])
  })

  it('Disposal status is illegal: Name the found items, list legal values and correction methods', () => {
    const f = fixture(2)
    for (const result of [
      applyRevision(f.root, key, { DiscoveryNumber: 'f-1', Dispose: 'Confirmed' as never }),
      applyRevisionBatch(f.root, { ...key, Dispose: [{ DiscoveryNumber: 'f-2', Dispose: 'Confirmed' as never }] }),
    ]) {
      expect(result.ok).toBe(false)
      if (result.ok) continue
      expect(result.reason).toMatch(/^Discovery f-[12]:Disposition statusillegal「Confirmed"/)
      expect(result.reason).toContain('Legal values: Pending, Modified Accepted, Resolved, Author Reserved, Rejected, Unable to Determine')
      expect(result.reason).toContain('Correction method:')
    }
  })

  it('The actual modifications in the upstream cannot be released through pure disposal.', () => {
    const f = fixture(21, true)
    const before = f.text()
    for (const disposition of ['Resolved', 'Changes accepted'] as const) {
      expect(applyRevision(f.root, key, { DiscoveryNumber: 'f-1', Dispose: disposition })).toMatchObject({ ok: false, reason: expect.stringMatching(/^Reportable to upstream/) })
    }
    expect(applyRevisionBatch(f.root, { ...key, NewManuscriptText: 'NewManuscript', Dispose: [{ DiscoveryNumber: 'f-1', Dispose: 'Author reserved' }] })).toMatchObject({ ok: false, reason: expect.stringMatching(/^Discovery f-1:Reportable to upstream/) })
    expect(f.text()).toBe(before)
  })

  it.each(['single', 'batch'])('%sRoll back the downgrade of the old manuscript and the new manuscript when failing to delete the audit record', mode => {
    const f = fixture()
    const before = f.text()
    const original = rename.renameSync
    let failed = false
    vi.spyOn(rename, 'renameSync').mockImplementation((source, target) => {
      if (!failed && target === path.join(f.root, reviewRel)) { failed = true; throw Object.assign(new Error('injected failure'), { code: 'EIO' }) }
      return original(source, target)
    })
    expect(() => mode === 'single'
      ? applyRevision(f.root, key, { DiscoveryNumber: 'f-1', Dispose: 'Resolved', Patch: { old: 'He stood at the city gate.', new: 'She left.' } })
      : applyRevisionBatch(f.root, { ...key, NewManuscriptText: 'She left.', Dispose: [{ DiscoveryNumber: 'f-1', Dispose: 'Resolved' }] })).toThrow('injected failure')
    expect(failed).toBe(true)
    expect(f.text()).toBe(before)
    expect(fs.readFileSync(path.join(f.root, pendingRel), 'utf8')).toBe(f.draft)
    expect(fs.readdirSync(path.join(f.root, paths.DraftDirectory(1, key.ChapterName)))).toEqual(['manuscript1.md'])
  })
})

describe('Discoveries that affect the true source: Afterword of the proposal\'s approval "Proposal has been forwarded"', () => {
  it('Entries without a proposal number, proposals that have not been passed, and non-authentic source entries are rejected; they can be credited after the proposal is passed', async () => {
    const { registerProposal, resolveProposal } = await import('../src/index')
    const f = fixture(3, true)
    const hash = () => scanChapter(f.root, key).AuditRecordHash!
    const run = (ChangeDescription?: string, id = 'f-1') => applyRevisionBatch(f.root, { ...key, AuditRecordHash: hash(), Dispose: [{ DiscoveryNumber: id, Dispose: 'Proposal forwarded', ...(ChangeDescription === undefined ? {} : { ChangeDescription }) }] })
    expect(run()).toMatchObject({ ok: false, reason: expect.stringContaining('Missing proposal number') })
    const reg = registerProposal(f.root, { Domain: 'Content revision', Type: 'Modify plan', Content: 'Change protagonist settings', Source_2: 'No.1Chapter review f-1', RelatedFindings: [{ ...key, DiscoveryNumber: 'f-1' }] })
    expect(reg.ok).toBe(true)
    if (!reg.ok) return
    expect(run(`proposal ${reg.No}`)).toMatchObject({ ok: false, reason: expect.stringContaining('Not "passed"') })
    expect(resolveProposal(f.root, reg.No, 'Pass', 'Author agrees').ok).toBe(true)
    expect(run(`proposal ${reg.No}`, 'f-2')).toMatchObject({ ok: false, reason: expect.stringContaining('Only used to affect the true source') })
    expect(run(`proposal ${reg.No}`)).toMatchObject({ ok: true })
    expect(JSON.parse(f.text()).Question[0]).toMatchObject({ DispositionStatus: 'Pending', Dispose: 'Pending', ForwardProposal: { ProposalNumber: reg.No } })
    expect(loadReviewRecord(f.root, key)!.Question[0]!.DispositionStatus).toBe('Proposal forwarded')
    expect(scanChapter(f.root, key).ReviewCompleted).toBe(true)
    const withDraft = applyRevisionBatch(f.root, { ...key, AuditRecordHash: hash(), NewManuscriptText: 'New text.', Dispose: [{ DiscoveryNumber: 'f-1', Dispose: 'Proposal forwarded', ChangeDescription: `proposal ${reg.No}` }] })
    expect(withDraft).toMatchObject({ ok: false, reason: expect.stringContaining('Reportable to upstream') })
    const single = applyRevision(f.root, key, { DiscoveryNumber: 'f-1', Dispose: 'Proposal forwarded', ChangeDescription: `proposal ${reg.No}`, AuditRecordHash: hash() })
    expect(single.ok).toBe(true)
  })

  it('Proposals from other chapters, forged ranges, five-digit numbers, or write-back entrance direct write-in transfer status will not be accepted.', async () => {
    const { registerProposal, resolveProposal } = await import('../src/index')
    const { ingestFindings } = await import('../../review/src')
    const f = fixture(2, true)
    const reg = registerProposal(f.root, { Domain: 'Content revision', Type: 'Modify plan', Content: 'another chapter', Source_2: 'Other findings', RelatedFindings: [{ ...key, Chapter: 2, DiscoveryNumber: 'f-1' }] })
    resolveProposal(f.root, reg.No, 'Pass', 'approve another chapter')
    const before = f.text()
    expect(applyRevision(f.root, key, { DiscoveryNumber: 'f-1', Dispose: 'Proposal forwarded', ProposalNumber: reg.No })).toMatchObject({ ok: false, reason: expect.stringContaining('Not associated') })
    expect(applyRevision(f.root, key, { DiscoveryNumber: 'f-2', Dispose: 'Proposal forwarded', Range: 'WorldBook', ProposalNumber: reg.No })).toMatchObject({ ok: false, reason: expect.stringContaining('Only used to affect the true source') })
    expect(applyRevision(f.root, key, { DiscoveryNumber: 'f-1', Dispose: 'Proposal forwarded', ChangeDescription: `proposal ${reg.No}9` })).toMatchObject({ ok: false, reason: expect.stringContaining('Illegal number') })
    for (const injected of [{ DispositionStatus: 'Proposal forwarded' }, { Dispose: 'Proposal forwarded' }, { DispositionStatus: 'Pending', ForwardProposal: { ProposalNumber: reg.No } }]) {
      expect(ingestFindings(f.root, key, 'AuthorSOpinion', [injected])).toMatchObject({ ok: false, reason: expect.stringContaining('Do not accept transfer for disposal') })
    }
    expect(f.text()).toBe(before)
  })

  it('The old version of the field remains pending, and the extension can be round-tripped; the old version will not be restored after the old version is explicitly disposed of.', async () => {
    const { registerProposal, resolveProposal } = await import('../src/index')
    const f = fixture(1, true)
    const reg = registerProposal(f.root, { Domain: 'Content revision', Type: 'Modify plan', Content: 'Set revision', Source_2: 'Review', RelatedFindings: [{ ...key, DiscoveryNumber: 'f-1' }] })
    resolveProposal(f.root, reg.No, 'Pass', 'Approve')
    expect(applyRevision(f.root, key, { DiscoveryNumber: 'f-1', Dispose: 'Proposal forwarded', ProposalNumber: reg.No }).ok).toBe(true)
    const legacy = JSON.parse(f.text())
    // 2b585f3 scan ofoldJudgmentJust look at thistwoaField;NoWill misjudge the transferCompleted.
    expect(legacy.Question.every((item: { Dispose: string }) => item.Dispose !== '' && item.Dispose !== 'Pending')).toBe(false)
    f.put(reviewRel, JSON.stringify(legacy))
    expect(loadReviewRecord(f.root, key)!.Question[0]!.DispositionStatus).toBe('Proposal forwarded')
    legacy.Question[0].Dispose = legacy.Question[0].DispositionStatus = 'Author reserved'
    f.put(reviewRel, JSON.stringify(legacy))
    expect(loadReviewRecord(f.root, key)!.Question[0]!.DispositionStatus).toBe('Author reserved')
    expect(applyRevision(f.root, key, { DiscoveryNumber: 'f-1', Dispose: 'Dismissed' }).ok).toBe(true)
    expect(JSON.parse(f.text()).Question[0]).not.toHaveProperty('ForwardProposal')
  })
})
