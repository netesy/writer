import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { execFileSync } from 'node:child_process'
import { classifyDocumentPath } from '../src/repo/document-types'
import { paths, LEDGER_NAMES } from '../src/repo/paths'
import { parseDocument, serializeDocument } from '../src/repo/frontmatter'
import { parseBookFormatVersion } from '../src/repo/book-format'
import { parseMachineJson } from '../src/repo/schema'
import { composeBody, listChapterDrafts, splitCandidateFacts } from '../src/repo/drafts'
import { removeSync } from '../src/repo/remove'
import { scaffoldBookFiles } from '../src/book/scaffold'
import { checkConceptCompleteness, parseConcept, serializeConcept, type Concept } from '../src/inspire/concept'
import { contractTemplate, prepareContract, readExistingContract } from '../src/design/contract'
import { prepareSkeleton, prepareVolumeLayout } from '../src/design/skeleton'
import { preparePlanTimeline, prepareRecentWindow, prepareVolumeOutline, prepareVolumeSummary, volumeOutlineGaps } from '../src/design/volume'
import { seedMinDesign } from '../src/design/seed'
import { parseWindow } from '../src/derive/scan'
import { writeCandidate, confirmOutline, checkConfirmable } from '../src/outline/write'
import { parseOutline } from '../src/outline/parse'
import { LocateSectionSection, UnitField } from '../src/outline/template'
import { computePack, PackageOfSevenPiecesToBeFinalized } from '../src/prepare/pack'
import { computeMaterials } from '../src/assembly/assemble'
import { loadMaterialPackage, parseMaterialManifest } from '../src/assembly/read'
import { TenSectionsOfMaterialPackage } from '../src/assembly/sections'
import { scanFinalized } from '../src/retrieval/source'
import { computeVolumeSummaryCandidate } from '../src/summary'
import { makeArchiveReceipt, archiveReceiptOp, readArchiveReceipt } from '../src/commit/receipt'
import { currentSceneRecord, readSceneRecords, writeSceneRecords, SCENE_RULE_VERSION, SCENE_CACHE_PATH, sceneBodyHash, type SceneRecord } from '../src/retrieval/scenes'
import { emptyIndexState, readIndexState, writeIndexState, INDEX_STATE_PATH } from '../src/retrieval/state'
import { registerProposal, resolveProposal, loadProposal, retconEventOps } from '../src/revise/proposal'
import { saveAuthorDocument, readAuthorSave, documentHash } from '../src/revise/document'

const temporary = fs.realpathSync.native(os.tmpdir())
let root: string
const key = { Volume: 1, Chapter: 1, ChapterName: 'ferry' }
const concept: Concept = { Status: 'Confirmed', CoreIdeas: 'People who lost their tickets found their names.', SubjectMatterAndTargetReaders: 'Fantasy stories for adult readers.' }

beforeEach(() => { root = fs.mkdtempSync(path.join(temporary, 'webnovel-document-types-')) })
afterEach(() => {
  if (path.dirname(root) !== temporary || !path.basename(root).startsWith('webnovel-document-types-')) throw new Error('Unexpected fixture path')
  removeSync(root)
})
function put(relative: string, content: string): void {
  const target = path.join(root, relative)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, content, 'utf8')
}
const read = (relative: string): string => fs.readFileSync(path.join(root, relative), 'utf8')
function initialize(): void {
  scaffoldBookFiles(root, concept, { bookId: 'catalog-book' })
  seedMinDesign(root, { Field_2: key.ChapterName })
}
function confirmFixtureOutline(): void {
  initialize()
  const body = ['# Chapter details', '## positioning segment',
    ...LocateSectionSection.flatMap(section => [`### ${section}`, section === 'Chapter function' ? 'Descriptionpurpose of visit.\n- [soft〕usegentleTone.' : 'The windows and materials in this chapter have been checked.']),
    '## Detailed outline section', '### unit 1', ...UnitField.map(field => `- ${field}: The protagonist checks the ticket at the ferry.`)].join('\n')
  writeCandidate(root, { ...key, SourceCited: ['work contract/contract.md@1', 'outline/Volume planning/volume01/outline.md@1'], body })
  expect(confirmOutline(root, key)).toMatchObject({ ok: true })
}

describe('document directory with real domain producers and consumers', () => {
  it('classifies generated book files without treating blank planning sections as completed', () => {
    scaffoldBookFiles(root, concept, { bookId: 'catalog-book' })
    expect(parseBookFormatVersion(read(paths.Contract()))).toEqual({ ok: true, version: 1 })
    const snapshot = parseConcept(read(paths.IdeaSnapshot()))
    expect(snapshot).toMatchObject(concept)
    expect(checkConceptCompleteness(snapshot)).toEqual({ ok: true })
    expect(checkConceptCompleteness(parseConcept(serializeConcept({ ...concept, CoreIdeas: '' })))).toMatchObject({ ok: false })
    const contract = readExistingContract(root)
    expect(Object.values(contract.parts).every(part => part?.state === 'LeaveBlank')).toBe(true)
    for (const relative of [paths.Contract(), paths.IdeaSnapshot(), paths.StorySkeleton(), paths.VolumeLayout(), paths.Outline(1), paths.PlanningTimeline(1), paths.RecentWindow(1), 'world book/module declaration.md', ...LEDGER_NAMES.map(paths.Ledger)]) {
      expect(classifyDocumentPath(relative), relative).toBeDefined()
      expect(parseDocument(read(relative)).ok).toBe(true)
    }
  })

  it('preserves current contract and design metadata through real prepare and read functions', () => {
    put(paths.Contract(), contractTemplate({ 'SubjectMatterAndReaderPositioning': { state: 'Tentative', body: 'Original positioning' } }, { Bookid: 'catalog-book', AuthorExtension: ['Reserve'] }))
    const contract = prepareContract(root, { 'SubjectMatterAndReaderPositioning': { state: 'Confirmed', body: 'New positioning' } })
    expect(classifyDocumentPath(contract.relPath)?.units).toEqual(['I01'])
    put(contract.relPath, contract.content)
    expect(readExistingContract(root)).toMatchObject({ fields: { Bookid: 'catalog-book', AuthorExtension: ['Reserve'] }, parts: { 'SubjectMatterAndReaderPositioning': { state: 'Confirmed', body: 'New positioning' } } })
    const volumeBody = '# outline\n## narrative structure\ninferryphasesee.\n## arc\nLeave blank\n## Clues advance\nLeave blank\n## Cash out at the end of the roll\nLeave blank\n'
    const writes = [prepareSkeleton(root, '# skeleton\ncurrentdirection.'), prepareVolumeLayout(root, '# Divide into volumes\nFollow-upLeave blank.'), prepareVolumeOutline(root, 1, volumeBody), preparePlanTimeline(root, 1, '# planning timeline\n## window overlay\n- ferry\n')]
    expect(volumeOutlineGaps(writes[2]!.content)).toEqual([])
    for (const op of writes) {
      expect(classifyDocumentPath(op.relPath)).toBeDefined()
      const parsed = parseDocument(op.content)
      expect(parsed).toMatchObject({ ok: true, data: { fields: { Version: 1 } } })
      put(op.relPath, op.content)
    }
    expect(prepareVolumeOutline(root, 1, volumeBody).content).toBe(writes[2]!.content)
  })

  it('keeps window lifecycle markers in the existing line protocol', () => {
    const entries = [{ Name_2: 'ferry', Status: 'Confirmed' }, { Name_2: 'past events', Status: 'Consumed' }, { Name_2: 'old road', Status: 'Expired' }]
    const op = prepareRecentWindow(1, entries)
    expect(classifyDocumentPath(op.relPath)?.units).toEqual(['I07'])
    expect(parseWindow(op.content)).toEqual(entries.map(item => ({ name: item.Name_2, state: item.Status })))
    expect(parseDocument(op.content)).toMatchObject({ ok: true, data: { fields: {} } })
  })

  it('routes both outline stages while the existing contextual gate still decides confirmation', () => {
    initialize()
    const candidate = writeCandidate(root, { ...key })
    expect(classifyDocumentPath(candidate)?.units).toEqual(['I08'])
    expect(checkConfirmable(root, key).ok).toBe(false)
    expect(fs.existsSync(path.join(root, candidate))).toBe(true)
    confirmFixtureOutline()
    const confirmed = paths.ConfirmDetails(key.Volume, key.Chapter, key.ChapterName)
    expect(classifyDocumentPath(confirmed)?.units).toEqual(['I09'])
    expect(fs.existsSync(path.join(root, candidate))).toBe(false)
    const parsed = parseOutline(read(confirmed))
    expect(parsed.Status).toBe('Confirmed')
    expect(parsed.SourceCited).toHaveLength(2)
    expect(parsed.units).toHaveLength(1)
  })

  it('routes draft, prepared files, finalized prose and chapter/volume summaries without conflating them', async () => {
    confirmFixtureOutline()
    const draft = `${paths.DraftDirectory(1, key.ChapterName)}/manuscript1.md`
    const prose = 'ProtagonistinferryCheck ferry tickets.\n\nboatmanrememberdownhimofname.'
    put(draft, serializeDocument({ Identity: key, Role: 'ManuscriptToBeReviewed', Selected: true, Version: 1 }, composeBody(prose, ['Characters: The protagonist arrives at the ferry.'])))
    expect(classifyDocumentPath(draft)?.units).toEqual(['I22'])
    expect(splitCandidateFacts(listChapterDrafts(root, key)[0]!.body)).toEqual({ prose, facts: ['Characters: The protagonist arrives at the ferry.'] })
    const prepared = computePack(root, key, { ChapterSummary: 'ProtagonistArriveferryCheck ferry tickets.\nChapterendStatus:stopinferry,Waitwaitboatman.' })
    expect(prepared.ok, prepared.reason).toBe(true)
    const ops = prepared.File!
    expect(ops).toHaveLength(PackageOfSevenPiecesToBeFinalized.length + 1)
    expect(ops.every(op => classifyDocumentPath(op.relPath)?.units[0] === 'I26')).toBe(true)
    const main = ops.find(op => op.relPath.endsWith('/Text.md'))!.content
    const summary = ops.find(op => op.relPath.endsWith('/Chapter summary.md'))!.content
    const manifest = parseMachineJson(ops.find(op => op.relPath.endsWith('/Checklist.json'))!.content, 1)
    expect(manifest.ok).toBe(true)
    put(paths.FinalChapter(1, 1, key.ChapterName), main)
    put(paths.ChapterSummary(1, 1, key.ChapterName), summary)
    const finalized = await scanFinalized(root)
    expect(finalized.issues).toEqual([])
    expect(finalized.documents[0]).toMatchObject({ prose, path: paths.FinalChapter(1, 1, key.ChapterName) })
    expect(classifyDocumentPath(finalized.documents[0]!.path)?.units).toEqual(['I16'])
    expect(classifyDocumentPath(paths.ChapterSummary(1, 1, key.ChapterName))?.units).toEqual(['I17'])
    const candidate = computeVolumeSummaryCandidate(root, 1)
    expect(candidate.ok).toBe(true)
    if (!candidate.ok) throw new Error(candidate.reason)
    expect(candidate.Candidate).toContain('The protagonist goes to the ferry to check the ticket.')
    const volume = prepareVolumeSummary(root, 1, candidate.Candidate)
    expect(classifyDocumentPath(volume.relPath)?.units).toEqual(['I18'])
    expect(parseDocument(volume.content)).toMatchObject({ ok: true, data: { fields: { Version: 1 } } })
  })

  it('routes actual material output and still uses the shared material loader', () => {
    confirmFixtureOutline()
    const materials = computeMaterials(root, key)
    expect(materials.ok).toBe(true)
    for (const op of materials.File!) {
      expect(['I23', 'I24']).toContain(classifyDocumentPath(op.relPath)?.units[0])
      put(op.relPath, op.content)
    }
    const loaded = loadMaterialPackage(root, key)
    expect(Object.keys(loaded.Segment)).toHaveLength(TenSectionsOfMaterialPackage.length)
    expect(loaded.Segment['TasksAndConfirmationDetailsOfThisChapter']).toContain('Source fields and merge relationships')
    expect(parseMaterialManifest(loaded.Checklist!).raw['schemaVersion']).toBe(1)
  })

  it('keeps proposal decisions and formal compensation metadata in their own contracts', () => {
    const proposal = registerProposal(root, { Domain: 'Content revision', Type: 'Modify plan', Source_2: 'The author explicitly requests', Content: 'Change the meeting place to the ferry.' })
    expect(classifyDocumentPath(proposal.relPath)?.units).toEqual(['I28'])
    expect(resolveProposal(root, proposal.No, 'Pass', 'Approval of this plan modification.')).toEqual({ ok: true })
    const loaded = loadProposal(root, proposal.No)
    expect(loaded.ok).toBe(true)
    if (!loaded.ok) throw new Error(loaded.reason)
    expect(parseDocument(loaded.text)).toMatchObject({ ok: true, data: { fields: { Status: 'Passed', Source_2: 'The author explicitly requests' } } })
    const compensation = retconEventOps(root, { Volume: 1, ProposalNumber: proposal.No, AffectedArtifacts: [paths.FinalChapter(1, 1, key.ChapterName)], Summary: 'Correct place names.', LedgerTraces: 'Keep the rest of the facts.' })
    expect(classifyDocumentPath(compensation.relPath)?.units).toEqual(['I29'])
    expect(parseDocument(compensation.content)).toMatchObject({ ok: true, data: { fields: { RelatedProposals: proposal.No, AffectedArtifacts: [paths.FinalChapter(1, 1, key.ChapterName)] } } })
  })

  it('does not substitute the common JSON envelope for archive receipt evidence', () => {
    execFileSync('git', ['init', '--quiet'], { cwd: root, windowsHide: true })
    const op = { relPath: paths.FinalChapter(1, 1, key.ChapterName), content: 'ReserveOriginal text.\n' }
    put(op.relPath, op.content)
    const scope = 'a'.repeat(64)
    const receipt = makeArchiveReceipt(root, { scope, request: 'b'.repeat(64), mode: 'ch', message: 'ch: Synthetic acceptance' }, [op], [])
    const saved = archiveReceiptOp(receipt)
    put(saved.relPath, saved.content)
    expect(classifyDocumentPath(saved.relPath)?.units).toEqual(['I30'])
    expect(parseMachineJson(saved.content, 1).ok).toBe(false)
    expect(readArchiveReceipt(root, scope)).toEqual(receipt)
    const corrupted = saved.content + 'broken'
    put(saved.relPath, corrupted)
    expect(() => readArchiveReceipt(root, scope)).toThrow(/Damaged receipt/)
    expect(read(saved.relPath)).toBe(corrupted)
  })

  it('keeps scene cache freshness separate from runtime index settings', () => {
    fs.mkdirSync(path.join(root, '.webnovel'))
    const hash = sceneBodyHash('Text_2')
    const record: SceneRecord = { rule: SCENE_RULE_VERSION, paragraphs: 2, ends: [1, 2], model: 'synthetic', status: 'ready' }
    writeSceneRecords(root, { [hash]: record })
    expect(classifyDocumentPath(SCENE_CACHE_PATH)?.units).toEqual(['I33'])
    const records = readSceneRecords(root)
    expect(currentSceneRecord(records, hash, 2)).toEqual(record)
    expect(currentSceneRecord(records, hash, 3)).toBeUndefined()
    const state = { ...emptyIndexState(), auto: true, phase: 'queued' as const, generation: 3 }
    writeIndexState(root, state)
    expect(classifyDocumentPath(INDEX_STATE_PATH)?.units).toEqual(['I34'])
    expect(readIndexState(root)).toEqual(state)
    const corrupt = JSON.stringify({ ...state, generation: -1 })
    put(INDEX_STATE_PATH, corrupt)
    expect(() => readIndexState(root)).toThrow(/Index status cannot be read/)
    expect(read(INDEX_STATE_PATH)).toBe(corrupt)
    expect(readSceneRecords(root)).toEqual(records)
  })

  it('routes a real author save receipt but leaves session and retry validation to its reader', () => {
    const draft = `${paths.DraftDirectory(1, key.ChapterName)}/manuscript1.md`
    const before = serializeDocument({ Identity: key, Role: 'Draft', Version: 1 }, composeBody('Old text.', ['Clue: Ferry ticket.']))
    put(draft, before)
    const input = { path: draft, expectedHash: documentHash(before), body: composeBody('New text.', ['Clue: Ferry ticket.']), operationId: 'catalog-save-0001', provenance: { sessionId: 'catalog-session', toolName: 'author-editor' } }
    const saved = saveAuthorDocument(root, input)
    const receipt = `Draft area/.author-edits/${input.operationId}.json`
    expect(classifyDocumentPath(receipt)?.units).toEqual(['I35'])
    expect(readAuthorSave(root, input.operationId, input.provenance.sessionId)).toEqual(saved)
    expect(() => readAuthorSave(root, input.operationId, 'another-session')).toThrow(/Not part of current session/)
    expect(saveAuthorDocument(root, input)).toEqual(saved)
  })
})
