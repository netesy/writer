import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {
  assembleMaterials, computeMaterials, loadMaterialPackage, rebuildResume, scanChapter,
  serializeDocument, writeReviewRecord, type SupplementEdit,
} from '../src/index'
import { removeSync } from '../src/repo/remove'
import { makeFixtureBook } from './helpers/fixture-book'
import { loadDraftContext } from '../../drafting/src/context'
import { computeReview, registerCheck, registerDefaultChecks, resetChecks } from '../../review/src/index'
import * as rename from '../src/repo/rename'

const roots: string[] = []
const key = { Volume: 1, Chapter: 3, ChapterName: 'Chapter3' }
afterAll(() => roots.forEach(root => removeSync(root)))
beforeEach(() => { resetChecks(); registerDefaultChecks() })
afterEach(() => vi.restoreAllMocks())

function fixture() {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-supplements-'))
  roots.push(workspace)
  const root = path.join(workspace, 'test book')
  makeFixtureBook(root, 3, { WritingAChapter: [key.Chapter] })
  const put = (base: string, rel: string, body: string) => {
    fs.mkdirSync(path.dirname(path.join(base, rel)), { recursive: true })
    fs.writeFileSync(path.join(base, rel), body)
  }
  put(root, 'outline/Volume planning/volume01/outline.md', '# outline\n\n' + ['narrative structure', 'arc', 'Clues advance', 'CashOutAtTheEndOfTheRoll'].map(name => `## ${name}

Chapter3Undertake the city gate incident,CheckBronze Talisman.
`).join('\n'))
  put(root, 'Draft area/draft/volume01-Chapter3/manuscript1.md', serializeDocument({ Role: 'ManuscriptToBeReviewed', Version: 1 }, 'The protagonist continues to move forward, the bronze talisman still in his sleeve.'))
  put(root, 'world book/Profile/Relationship supplement.md', '# Relationship original text\nChapter 2aftertwo peopleAgreementtotalSamegatekeeper.[relationship change sample]\n')
  put(workspace, 'study room/author memory/early decision.md', '# Author decides\nProtagonistalwaysrejectaddenterwithinguard.[Early Decision Sample]\n')
  const earlier = path.join(root, 'Finalize/volume01/0001-Chapter1.md')
  fs.appendFileSync(earlier, '\ngatekeeperpeoplelegacyfallonepiecesoldBronze Talisman.[Foreshadowing recycling sample]\n')
  const operations: SupplementEdit[] = [
    { Operation: 'settings', No: 'earlier', Title: 'early foreshadowing', Reason_2: 'This chapter recycles clues from Chapter 1', Nature: 'OriginalText', Source_2: { Domain: 'book', Path: 'Finalize/volume01/0001-Chapter1.md' } },
    { Operation: 'settings', No: 'relationship', Title: 'relationship changes', Reason_2: 'Check the current agreement between the two people', Nature: 'OriginalText', Source_2: { Domain: 'book', Path: 'world book/Profile/Relationship supplement.md' } },
    { Operation: 'settings', No: 'decision', Title: 'Author Early Decision', Reason_2: 'keep early rulings', Nature: 'Suggestions', Source_2: { Domain: 'study room', Path: 'author memory/early decision.md' } },
  ]
  const preview = (edits = operations) => computeMaterials(root, { ...key, PreviewOnly: true, SupplementaryOperations: edits })
  const save = (edits = operations) => {
    const prepared = preview(edits)
    expect(prepared.ok, prepared.gaps.join(';')).toBe(true)
    return assembleMaterials(root, { ...key, BillOfMaterialsHash: prepared.AlreadyHasAManifestHash, SupplementaryOperations: prepared.SupplementaryPreview!.map(item => item.Operation) })
  }
  return { workspace, root, put, operations, preview, save, dir: path.join(root, 'Draft area/Material package/volume01-Chapter3') }
}

describe('Long-lasting feedingwithactualconsumption(15B)', () => {
  it('Macrooutlinechoosematerialsaveaftershareconsumption,OrdinarysupplementNoeliminatenotch,Remove/Drift is still missing', () => {
    const f = fixture()
    const source = 'outline/Volume planning/volume01/outline.md'
    const original = '# outline\n## narrative structure\nGain momentumCovernumberChapter:CheckBronze TalismanOrigin,Completecity gatehandover.[Macro planning original text]\n'
    f.put(f.root, source, original)
    const base = computeMaterials(f.root, key)
    expect(base).toMatchObject({ ok: true, Status: 'Duan Youque', OutlineReference: { AutomaticPositioning: 'miss', Registered: [] } })
    expect(base.File?.find(file => file.relPath.includes('TentativeAndWarning'))?.content).not.toContain('Macro planning original text')
    expect(f.save().gaps.join(';')).toContain('Syllabus reference not registered')
    const selected: SupplementEdit = { Operation: 'settings', No: 'volume', Title: 'Starting period', Reason_2: 'This chapter takes over the city gate handover', Nature: 'OriginalText',
      Purpose: 'References to this chapter\'s outline', Source_2: { Domain: 'book', Path: source, SetOff: 2, FinalTrip: 3 } }
    const saved = f.save([selected])
    expect(saved).toMatchObject({ ok: true, Status: 'Duan Qibei', OutlineReference: { AutomaticPositioning: 'miss', Registered: [{ No: 'volume', Status: 'valid' }] } })
    expect(saved.gaps).toEqual([])
    expect(fs.readFileSync(path.join(f.root, source), 'utf8')).toBe(original)
    expect(assembleMaterials(f.root, key).OutlineReference).toEqual(saved.OutlineReference)
    const draft = loadDraftContext(f.root, key).MaterialSection
    const resume = rebuildResume(f.root, key).injection.MaterialSection
    const review = computeReview(f.root, key).MaterialSection!
    const section = Object.keys(draft).find(name => name.startsWith('supplement/volume'))!
    expect(draft[section]).toContain('Macro planning original text')
    expect(draft[section]).toContain('Purpose: Reference for this chapter\'s outline')
    expect(resume[section]).toBe(draft[section])
    expect(review[section]).toBe(draft[section])
    const read = computeReview(f.root, key)
    writeReviewRecord(f.root, key, read.record!)
    f.put(f.root, source, original + 'newNot plannedCheck.\n')
    expect(assembleMaterials(f.root, key)).toMatchObject({ ok: true, Status: 'Expired', OutlineReference: { Registered: [{ No: 'volume', Status: 'Expired' }] } })
    expect(scanChapter(f.root, key).AuditEvidenceExpired).toBe(true)
    expect(computeReview(f.root, key).ok).toBe(false)
    expect(f.save([selected]).ok).toBe(true)
    const removed = f.save([{ Operation: 'Remove', No: 'volume' }])
    expect(removed).toMatchObject({ ok: true, Status: 'Duan Youque', OutlineReference: { Registered: [] } })
    expect(JSON.stringify(loadMaterialPackage(f.root, key).Segment)).not.toContain('Macro planning original text')
  })

  it('Registration outline reference does not cover up gaps in other contract divisions', () => {
    const f = fixture()
    f.put(f.root, 'work contract/contract.md', '# contract\n## Creative forbidden areas and non-negotiable items\nReservecharacter motivation.\n')
    const saved = f.save([{ Operation: 'settings', No: 'volume', Title: 'Original outline', Reason_2: 'Undertake the city gate incident', Nature: 'OriginalText',
      Purpose: 'References to this chapter\'s outline', Source_2: { Domain: 'book', Path: 'outline/Volume planning/volume01/outline.md' } }])
    expect(saved).toMatchObject({ ok: true, Status: 'Duan Youque', OutlineReference: { Registered: [{ No: 'volume', Status: 'valid' }] } })
    expect(saved.gaps.join(';')).toContain('contract style')
    expect(saved.gaps.join(';')).not.toContain('Syllabus reference not registered')
    expect(loadMaterialPackage(f.root, key).Supplement).toHaveLength(1)
  })

  it.each(['OtherVolumes', 'Suggestions', 'WorldBook'])('The purpose of the outline cannot be used fraudulently%s,failedNot coveredoriginalpackage', kind => {
    const f = fixture()
    f.save()
    const before = fs.readFileSync(path.join(f.dir, 'Material list.json'), 'utf8')
    const op: SupplementEdit = { Operation: 'settings', No: 'wrong-volume', Title: 'misquote', Reason_2: 'Check purpose', Nature: kind === 'Suggestions' ? 'Suggestions' : 'OriginalText',
      Purpose: 'References to this chapter\'s outline', Source_2: { Domain: 'book', Path: kind === 'OtherVolumes' ? 'outline/Volume planning/volume02/outline.md' : kind === 'WorldBook' ? 'world book/Profile/Relationship supplement.md' : 'outline/Volume planning/volume01/outline.md' } }
    const preview = f.preview([op])
    expect(preview.ok).toBe(false)
    expect(preview.gaps.join(';')).toContain('Reference purpose of this chapter\'s outline')
    expect(preview.File).toBeUndefined()
    expect(fs.readFileSync(path.join(f.dir, 'Material list.json'), 'utf8')).toBe(before)
  })

  it('Public preview entry does not enter write lock or transaction recovery', () => {
    const f = fixture()
    const lock = path.join(f.root, '.webnovel/book.lock')
    fs.writeFileSync(lock, JSON.stringify({ pid: process.pid }))
    const before = fs.readFileSync(lock, 'utf8')
    expect(assembleMaterials(f.root, { ...key, PreviewOnly: true, SupplementaryOperations: f.operations }).ok).toBe(true)
    expect(fs.readFileSync(lock, 'utf8')).toBe(before)
    expect(fs.existsSync(f.dir)).toBe(false)
    fs.unlinkSync(lock)
  })
  it('PreviewZero write disk;threespeciesSourceenterwriting,restoreandactualreviewmodule/output', () => {
    const f = fixture()
    const beforeSource = fs.readFileSync(path.join(f.root, 'Finalize/volume01/0001-Chapter1.md'), 'utf8')
    const preview = f.preview()
    expect(preview.ok, preview.gaps.join(';')).toBe(true)
    expect(fs.existsSync(f.dir)).toBe(false)
    expect(preview.SupplementaryPreview).toHaveLength(3)
    expect(f.save().ok).toBe(true)
    let seen: Readonly<Record<string, string>> | undefined
    registerCheck({ Name_2: 'Supplementary material consumption acceptance', WhatToInterrogate: 'actual material', DependOnMaterial: [], ExecutionForm: 'deterministic code', ScopeOfApplication: 'Chapter', run(input) { seen = input.MaterialSection; return [] } })
    const draft = loadDraftContext(f.root, key)
    const restored = rebuildResume(f.root, key)
    const review = computeReview(f.root, key)
    expect(review.ok).toBe(true)
    for (const materials of [draft.MaterialSection, restored.injection.MaterialSection, review.MaterialSection, seen]) {
      const text = JSON.stringify(materials)
      expect(text).toContain('Foreshadowing recycling sample')
      expect(text).toContain('relationship change sample')
      expect(text).toContain('Early Decision Sample')
      expect(text).toContain('Not an automatically confirmed fact')
    }
    expect(fs.readFileSync(path.join(f.root, 'Finalize/volume01/0001-Chapter1.md'), 'utf8')).toBe(beforeSource)
  })

  it('Ordinary reconstruction retains snapshots, repeated submissions will not be added repeatedly, and legacy attachments will not be read after removal.', () => {
    const f = fixture()
    const p = f.preview()
    const input = { ...key, BillOfMaterialsHash: p.AlreadyHasAManifestHash, SupplementaryOperations: p.SupplementaryPreview!.map(item => item.Operation) }
    expect(assembleMaterials(f.root, input).ok).toBe(true)
    const manifestPath = path.join(f.dir, 'Material list.json')
    const first = fs.readFileSync(manifestPath, 'utf8')
    expect(assembleMaterials(f.root, input).ok).toBe(true)
    expect(assembleMaterials(f.root, key).ok).toBe(true)
    expect(fs.readFileSync(manifestPath, 'utf8')).toBe(first)
    expect(f.save([{ Operation: 'Remove', No: 'decision' }]).ok).toBe(true)
    expect(fs.existsSync(path.join(f.dir, 'supplement/decision.md'))).toBe(true)
    expect(JSON.stringify(loadMaterialPackage(f.root, key).Segment)).not.toContain('Early Decision Sample')
    expect(loadMaterialPackage(f.root, key).Supplement).toHaveLength(2)
  })

  it('Source drift retains the old excerpt and reports it as expired. The three consumers are consistent and the old review becomes invalid.', () => {
    const f = fixture()
    expect(f.save().ok).toBe(true)
    const reviewed = computeReview(f.root, key)
    expect(reviewed.ok).toBe(true)
    writeReviewRecord(f.root, key, reviewed.record!)
    expect(scanChapter(f.root, key).AuditEvidenceExpired).toBe(false)
    const snapshot = fs.readFileSync(path.join(f.dir, 'supplement/relationship.md'), 'utf8')
    f.put(f.root, 'world book/Profile/Relationship supplement.md', '# Relationship original text\ntwo peopleAlreadybypointsTaopart ways.[New relationships cannot be replaced silently]\n')
    const rebuilt = assembleMaterials(f.root, key)
    expect(rebuilt).toMatchObject({ ok: true, Status: 'Expired' })
    expect(fs.readFileSync(path.join(f.dir, 'supplement/relationship.md'), 'utf8')).toBe(snapshot)
    expect(JSON.stringify(rebuildResume(f.root, key).injection)).toContain('Expired')
    expect(JSON.stringify(loadDraftContext(f.root, key))).not.toContain('New relationships cannot be replaced silently')
    expect(scanChapter(f.root, key)).toMatchObject({ AuditEvidenceExpired: true, MaterialPackageStatus: 'Expired' })
    expect(computeReview(f.root, key)).toMatchObject({ ok: false, reason: expect.stringContaining('Materials need to be checked') })
    expect(f.save([f.operations[1]!]).ok).toBe(true)
    expect(JSON.stringify(loadDraftContext(f.root, key))).toContain('New relationships cannot be replaced silently')
  })

  it('Just changing the attachment will also invalidate the old review, and the damaged content will not be regarded as verified for original consumption.', () => {
    const f = fixture()
    f.save()
    const review = computeReview(f.root, key)
    writeReviewRecord(f.root, key, review.record!)
    fs.appendFileSync(path.join(f.dir, 'supplement/earlier.md'), 'Tampering with attachments')
    expect(scanChapter(f.root, key).AuditEvidenceExpired).toBe(true)
    const loaded = loadMaterialPackage(f.root, key)
    expect(loaded.Question.join(';')).toContain('Attachment hash mismatch')
    expect(JSON.stringify(loaded.Segment)).not.toContain('Tampering with attachments')
    expect(computeReview(f.root, key).ok).toBe(false)
  })

  it('Source after preview/Material packageBeModifytimerejectOld versionBen,ChecklistNoBeCover', () => {
    const f = fixture()
    const p = f.preview()
    fs.appendFileSync(path.join(f.workspace, 'study room/author memory/early decision.md'), 'Modify')
    const stale = assembleMaterials(f.root, { ...key, BillOfMaterialsHash: p.AlreadyHasAManifestHash, SupplementaryOperations: p.SupplementaryPreview!.map(item => item.Operation) })
    expect(stale.ok).toBe(false)
    expect(fs.existsSync(f.dir)).toBe(false)
    f.save()
    const old = f.preview([{ Operation: 'Remove', No: 'decision' }])
    f.save([{ Operation: 'Remove', No: 'relationship' }])
    const before = fs.readFileSync(path.join(f.dir, 'Material list.json'), 'utf8')
    expect(assembleMaterials(f.root, { ...key, BillOfMaterialsHash: old.AlreadyHasAManifestHash, SupplementaryOperations: old.SupplementaryPreview!.map(item => item.Operation) }).ok).toBe(false)
    expect(fs.readFileSync(path.join(f.dir, 'Material list.json'), 'utf8')).toBe(before)
  })

  it.each(['escape', 'index', 'future', 'range', 'duplicate', 'link'])('%sSource/The operation was rejected and the disk was dropped.', kind => {
    const f = fixture()
    let op = structuredClone(f.operations[0]!)
    if (op.Operation !== 'settings') throw new Error('fixture')
    if (kind === 'escape') op = { ...op, Source_2: { Domain: 'book', Path: '../another book/Text.md' } }
    if (kind === 'index') op = { ...op, Source_2: { Domain: 'book', Path: 'book memory/Index.md' } }
    if (kind === 'future') { f.put(f.root, 'Finalize/volume01/0004-future.md', 'Future text'); op = { ...op, Source_2: { Domain: 'book', Path: 'Finalize/volume01/0004-future.md' } } }
    if (kind === 'range') op = { ...op, Source_2: { ...op.Source_2, SetOff: 99999 } }
    if (kind === 'link') {
      fs.symlinkSync(path.join(f.workspace, 'study room'), path.join(f.root, 'link'), process.platform === 'win32' ? 'junction' : 'dir')
      op = { ...op, Source_2: { Domain: 'book', Path: 'link/author memory/early decision.md' } }
    }
    const p = f.preview(kind === 'duplicate' ? [op, op] : [op])
    expect(p.ok).toBe(false)
    expect(p.File).toBeUndefined()
    expect(fs.existsSync(f.dir)).toBe(false)
  })

  it('The old ten-part package retains the original reviewer status, and the newly added words are included in the same list.', () => {
    const f = fixture()
    expect(assembleMaterials(f.root, key).ok).toBe(true)
    const old = loadMaterialPackage(f.root, key)
    expect(old.ReviewMaterialIdentification).toBe(old.Checklist)
    const result = f.save()
    const manifest = JSON.parse(fs.readFileSync(path.join(f.dir, 'Material list.json'), 'utf8'))
    expect(manifest.Segment).toHaveLength(13)
    expect(result.TotalWordCount).toBe(manifest.Segment.reduce((sum: number, item: { WordCount: number }) => sum + item.WordCount, 0))
  })

  it('When the final placement of the list fails, the updated attachments and basic materials are rolled back together.', () => {
    const f = fixture()
    f.save()
    const manifestPath = path.join(f.dir, 'Material list.json')
    const oldManifest = fs.readFileSync(manifestPath, 'utf8')
    const oldAttachment = fs.readFileSync(path.join(f.dir, 'supplement/relationship.md'), 'utf8')
    f.put(f.root, 'world book/Profile/Relationship supplement.md', 'Relationship updates are waiting to be written.')
    const prepared = f.preview([f.operations[1]!])
    const original = rename.renameSync
    let failed = false
    vi.spyOn(rename, 'renameSync').mockImplementation((source, target) => {
      if (!failed && target === manifestPath) { failed = true; throw new Error('material manifest write failed') }
      return original(source, target)
    })
    expect(() => assembleMaterials(f.root, { ...key, BillOfMaterialsHash: prepared.AlreadyHasAManifestHash, SupplementaryOperations: prepared.SupplementaryPreview!.map(p => p.Operation) })).toThrow('material manifest write failed')
    expect(failed).toBe(true)
    expect(fs.readFileSync(manifestPath, 'utf8')).toBe(oldManifest)
    expect(fs.readFileSync(path.join(f.dir, 'supplement/relationship.md'), 'utf8')).toBe(oldAttachment)
  })

  it('The bad list, missing attachments and future fact range are clearly reported, and unregistered documents will not be collected.', () => {
    const f = fixture()
    f.save()
    fs.unlinkSync(path.join(f.dir, 'supplement/earlier.md'))
    expect(loadMaterialPackage(f.root, key).Question.join(';')).toContain('Supplementary attachment is not readable')
    const manifestPath = path.join(f.dir, 'Material list.json')
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    manifest.Segment.find((item: { No?: string }) => item.No === 'decision').File = '../../Author information.md'
    fs.writeFileSync(manifestPath, JSON.stringify(manifest))
    expect(computeReview(f.root, key).ok).toBe(false)
    expect(loadMaterialPackage(f.root, key).Question.join(';')).toContain('Supplementary material fields')
    const future = fixture()
    future.put(future.root, 'world book/Profile/Relationship supplement.md', '# relationship\ncurrentAgreement.\n### facts@No. 4 Chapter\nfuturerelationship.\n')
    expect(future.preview([future.operations[1]!]).ok).toBe(false)
    future.put(future.root, 'world book/Profile/Relationship supplement.md', '---\nSource: Finalize/volume01/0004-future.md\n---\nfutureSourceNoCan make up for itChapter 3.')
    expect(future.preview([future.operations[1]!]).ok).toBe(false)
  })
})
