import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import childProcess from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { scaffoldBookFiles } from '../src/book/scaffold'
import { serializeDocument } from '../src/repo/frontmatter'
import { paths } from '../src/repo/paths'
import { removeSync } from '../src/repo/remove'
import { prepareSkeleton, prepareVolumeLayout } from '../src/design/skeleton'
import { prepareEntry } from '../src/design/worldbook'
import { prepareRecentWindow } from '../src/design/volume'
import { writeCandidate, confirmOutline } from '../src/outline/write'
import { LocateSectionSection, UnitField } from '../src/outline/template'
import { computePack } from '../src/prepare/pack'
import { computeMaterials } from '../src/assembly/assemble'
import { writeBookMemory } from '../src/memory/book'
import { planSettlement } from '../src/settlement'
import { archiveReceiptOp } from '../src/commit/receipt'
import { archiveChapter } from '../src/commit/archive'
import { emptyIndexState, INDEX_STATE_PATH } from '../src/retrieval/state'
import { SCENE_CACHE_PATH, SCENE_RULE_VERSION } from '../src/retrieval/scenes'
import { BOOK_INSPECTION_RULE_VERSION, inspectBookDocuments } from '../src/maintenance/inspection'
import { createReadonlyBookSnapshot } from '../src/maintenance/snapshot'

const temp = fs.realpathSync.native(os.tmpdir())
const concept = { Status: 'Confirmed' as const, CoreIdeas: 'Ferry passengers looking for old tickets.', SubjectMatterAndTargetReaders: 'Fantasy stories for adult readers.' }
const key = { Volume: 1, Chapter: 1, ChapterName: 'ferry' }
let root: string
const extra: string[] = []
const hash = (content: string | Buffer): string => createHash('sha256').update(content).digest('hex')

beforeEach(() => { root = fs.mkdtempSync(path.join(temp, 'maintenance-inspection-')) })
afterEach(() => {
  vi.restoreAllMocks(); syncBuiltinESMExports()
  for (const target of [root, ...extra.splice(0)]) {
    if (path.dirname(target) !== temp || !path.basename(target).startsWith('maintenance-inspection-')) throw new Error('Unexpected fixture path')
    removeSync(target)
  }
})
function put(relative: string, content: string | Buffer): void {
  const target = path.join(root, relative)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, content)
}
function initialize(git = false): void {
  scaffoldBookFiles(root, concept, { bookId: 'inspection-book' })
  if (git) initializeGit()
}
function fixtureGit(...args: string[]): string {
  return execFileSync('git', args, { cwd: root, windowsHide: true, encoding: 'utf8' }).trim()
}
function initializeGit(): void {
  fixtureGit('init', '--quiet')
  fixtureGit('config', 'user.name', 'Fixture')
  fixtureGit('config', 'user.email', 'fixture@example.invalid')
  fixtureGit('config', 'commit.gpgsign', 'false')
  fixtureGit('add', '.')
  fixtureGit('commit', '--quiet', '-m', 'vol: fixture')
}
function snapshot(): Record<string, string> {
  const result: Record<string, string> = {}
  const walk = (relative: string): void => {
    for (const entry of fs.readdirSync(path.join(root, relative), { withFileTypes: true })) {
      const file = path.posix.join(relative, entry.name)
      if (entry.isSymbolicLink()) result[file] = `link:${fs.readlinkSync(path.join(root, file))}`
      else if (entry.isDirectory()) { result[`${file}/`] = ''; walk(file) }
      else result[file] = hash(fs.readFileSync(path.join(root, file)))
    }
  }
  walk(''); return result
}
function completeDesign(): void {
  initialize()
  for (const op of [prepareSkeleton(root, '# Story skeleton\n## core proposition [Tentative〕\nlooking formemory.\n'), prepareVolumeLayout(root, '# Volume layout\n## story stage assignment [Confirmed〕\n- volume01 [Confirmed〕\n'), prepareRecentWindow(1, [{ Name_2: key.ChapterName, Status: 'Confirmed' }]), prepareEntry(root, 'Profile', 'Lin Zhou', { Type: 'Characters', Nature: 'Plan_2', Status: 'Confirmed', Source_2: 'Dialogue and co-creation' })]) put(op.relPath, op.content)
}
function preparedChapter(withLedger = false): ReturnType<typeof computePack> {
  completeDesign()
  const body = ['# Chapter details', '## positioning segment', ...LocateSectionSection.flatMap(name => [`### ${name}`, name === 'Chapter function' ? 'Check ferry tickets.\n- [soft〕gentleNarrate.' : 'The premise of this chapter has been checked.']), '## Detailed outline section', '### unit 1', ...UnitField.map(name => `- ${name}: Visitors check their tickets at the ferry port.`)].join('\n')
  writeCandidate(root, { ...key, SourceCited: ['Source:Dialogue and co-creation'], body })
  expect(confirmOutline(root, key)).toMatchObject({ ok: true })
  put(`${paths.DraftDirectory(1, key.ChapterName)}/manuscript1.md`, serializeDocument({ Identity: key, Role: 'ManuscriptToBeReviewed', Selected: true, Version: 1 }, 'The visitor found the old ticket at the ferry.'))
  const pack = computePack(root, key, { ChapterSummary: 'The visitor retrieves the ticket and leaves it at the ferry.', ...(withLedger ? { LedgerChanges: '# Ledger changes\n## story line\n### boat ticket\nStatus:In progress\nPlan source:outline\n\ntuneCheckboat ticket.\n' } : {}) })
  expect(pack.ok).toBe(true)
  for (const op of pack.File ?? []) put(op.relPath, op.content)
  return pack
}
function archivedFixture(pending = false): string {
  preparedChapter(true)
  initializeGit()
  if (pending) {
    put('.git/hooks/pre-commit', '#!/bin/sh\nexit 1\n')
    fs.chmodSync(path.join(root, '.git/hooks/pre-commit'), 0o755)
  }
  const archived = archiveChapter({ bookRoot: root, packageDir: paths.PendingPackageCatalog(1, key.ChapterName), summary: 'synthetic archive', settlement: { Chapter_2: key, Approve: true, RecordOfDecision: 'Synthetic Fixture Approval' } })
  expect(archived, JSON.stringify(archived)).toMatchObject(pending ? { ok: false, written: true } : { ok: true })
  const directory = 'Draft area/.archive-receipts'
  const names = fs.readdirSync(path.join(root, directory))
  expect(names).toHaveLength(1)
  return `${directory}/${names[0]}`
}

describe('readonly document inspection', () => {
  it('checks current scaffold with 35 explicit capabilities and legitimate blanks', () => {
    initialize()
    const before = snapshot(), start = performance.now()
    const result = inspectBookDocuments(root)
    expect(result.Conclusion, JSON.stringify(result.Question)).toBe('No known issues found')
    expect(result.Status).toBe('checked')
    expect(result.BookstoreFormat).toEqual({ ok: true, version: 1 })
    expect(result.RuleVersion).toBe(BOOK_INSPECTION_RULE_VERSION)
    expect(result.TypeCoverage).toHaveLength(35)
    expect(result.InspectionScope.length).toBeGreaterThan(15)
    expect(result.UncheckedRange).toEqual([])
    expect(result.Snapshot).toMatchObject({ Stable: true, Change: [] })
    expect(result.Snapshot.NumberOfFiles).toBeGreaterThan(15)
    expect(performance.now() - start).toBeGreaterThanOrEqual(0)
    expect(snapshot()).toEqual(before)
  })

  it('does not create runtime, acquire a lock or update Git metadata', () => {
    initialize(true)
    removeSync(path.join(root, '.webnovel'))
    const before = snapshot()
    const forbidden = ['writeFileSync', 'mkdirSync', 'renameSync', 'unlinkSync', 'appendFileSync', 'rmSync'] as const
    const spies = forbidden.map(name => vi.spyOn(fs, name).mockImplementation(() => { throw new Error(`unexpected ${name}`) }))
    syncBuiltinESMExports()
    expect(inspectBookDocuments(root).Conclusion).toBe('No known issues found')
    for (const spy of spies) expect(spy).not.toHaveBeenCalled()
    vi.restoreAllMocks(); syncBuiltinESMExports()
    expect(snapshot()).toEqual(before)
    expect(fs.existsSync(path.join(root, '.webnovel'))).toBe(false)
  })

  it('accepts real design, draft and finalized producer output without requiring literary completion', () => {
    const pack = preparedChapter()
    const prose = pack.File!.find(op => op.relPath.endsWith('/Text.md'))!.content
    const summary = pack.File!.find(op => op.relPath.endsWith('/Chapter summary.md'))!.content
    put(paths.FinalChapter(1, 1, key.ChapterName), prose)
    put(paths.ChapterSummary(1, 1, key.ChapterName), summary)
    const before = snapshot(), result = inspectBookDocuments(root)
    expect(result.Conclusion, JSON.stringify(result.Question)).toBe('No known issues found')
    expect(result.InspectionScope.some(item => item.DocumentType.includes('I16'))).toBe(true)
    expect(result.InspectionScope.some(item => item.DocumentType.includes('I26'))).toBe(true)
    expect(snapshot()).toEqual(before)
  })

  it('accepts real material sections and checks missing/hash-damaged attachments', () => {
    preparedChapter()
    const materials = computeMaterials(root, key)
    expect(materials.ok).toBe(true)
    for (const op of materials.File!) put(op.relPath, op.content)
    const good = inspectBookDocuments(root)
    expect(good.Conclusion, JSON.stringify(good.Question)).toBe('No known issues found')
    const material = materials.File!.find(op => op.relPath.endsWith('.md'))!
    fs.unlinkSync(path.join(root, material.relPath))
    expect(inspectBookDocuments(root).Question).toEqual(expect.arrayContaining([expect.objectContaining({ Path: material.relPath, Code: 'REQUIRED_MISSING' })]))
  })

  it('checks actual current memory entries and index coverage while preserving optional old fields', () => {
    initialize()
    expect(writeBookMemory(root, { Name_2: 'Tone', Description: 'Tone agreement', Class: 'style of writing', Source_2: 'The author explicitly requests', Text_2: 'Use short sentences.' })).toMatchObject({ ok: true })
    expect(inspectBookDocuments(root).Conclusion).toBe('No known issues found')
    put('book memory/Tone.md', serializeDocument({ Class: 'style of writing', AuthorExtension: [1, 'Reserve'] }, 'Use short sentences.'))
    expect(inspectBookDocuments(root).Conclusion).toBe('No known issues found')
    put('book memory/Index.md', '# Index\n')
    expect(inspectBookDocuments(root).Question.some(issue => issue.Description_2.includes('Missing entry'))).toBe(true)
  })

  it('accepts an unnumbered candidate outline without creating a chapter', () => {
    initialize()
    writeCandidate(root, { Volume: 1, ChapterName: 'Not yet numbered' })
    expect(inspectBookDocuments(root).Conclusion).toBe('No known issues found')
  })

  it('checks actual timeline and clue settlement fields but leaves prose field examples alone', () => {
    initialize()
    const dir = paths.PendingPackageCatalog(1, key.ChapterName)
    put(`${dir}/Timeline changes.md`, '# Timeline changes\n## Arrive\nevent:boatArriveGot it.\ntime point:Early next morning\n\nDescription.\nevent:This isTextinSame nameOK.\n')
    put(`${dir}/Ledger changes.md`, '# Ledger changes\n## clues\n### boat ticket\nStatus:Buried\nPlan source:outline\nembedding point:No.1Chapter\nExpected redemption range:No.2Chapter\n\nticket cornermissingGot itoneblock.\n')
    const plan = planSettlement(root, path.join(root, dir), { Approve: true, Chapter_2: key, RecordOfDecision: 'Only synthetic clamps approved' }, key)
    expect(plan.ok, JSON.stringify(plan)).toBe(true)
    if (!plan.ok) throw new Error(plan.reason)
    for (const op of plan.ops) put(op.relPath, op.content)
    const result = inspectBookDocuments(root)
    expect(result.Question.filter(issue => issue.Path.startsWith('ledger/'))).toEqual([])
    expect(result.InspectionScope.find(item => item.Path === 'ledger/timeline.md')?.Result).toBe('checked')
  })

  it.each([
    ['Timeline', '## Arrive\nChapter number:No.0001Chapter\nSource:Finalize/volume01/0001-ferry.md\nrecord of decision:originalapprove\n### Text\nevent:boatArriveGot it.\ntime point:that night\n\nDescription text.\n', 'Timeline body prefix'],
    ['Clues', '## boat ticket\nName:boat ticket\nType:clues\nStatus:Buried\nPlan source:outline\nActual landing point:No.1Chapter\nSource:Finalize/volume01/0001-ferry.md\nrecord of decision:originalapprove\n### Text\nembedding point:No.1Chapter\nExpected redemption range:No.2Chapter\n\nDescription text.\n', 'Lead text prefix'],
  ])('identifies old %s field placement without rewriting it', (category, body, sourceShape) => {
    initialize(); put(`ledger/${category}.md`, `# ${category}\n${body}`)
    const before = snapshot(), result = inspectBookDocuments(root)
    expect(result.Conclusion).toBe('Need to upgrade')
    expect(result.Question).toEqual(expect.arrayContaining([expect.objectContaining({ Code: 'LEGACY_SHAPE', SourceForm: sourceShape })]))
    if (category === 'Timeline') expect(result.Question.find(issue => issue.SourceForm === sourceShape)?.Description_2).toContain('This inspection will not be rewritten. A preview of the entire warehouse upgrade must be generated first; execution still requires the author\'s approval')
    expect(snapshot()).toEqual(before)
  })

  it('does not infer missing timeline metadata from prose or silently deduplicate fields', () => {
    initialize()
    put('ledger/timeline.md', '# timeline\n## Arrive\nChapter number:No.0001Chapter\nSource:Text\nrecord of decision:originalapprove\n### Text\nNarrate first.\nevent:afternoodlesofNoprefixField.\n')
    expect(inspectBookDocuments(root).Question.some(issue => issue.Code === 'LEGACY_SHAPE')).toBe(false)
    put('ledger/timeline.md', '# timeline\n## Arrive\nevent:boatArriveGot it.\nevent:boatArriveGot it.\ntime point:unknown\nChapter number:No.0001Chapter\nSource:Text\nrecord of decision:originalapprove\n### Text\nText\n')
    expect(inspectBookDocuments(root).Question.some(issue => issue.Description_2.includes('Duplicate fields'))).toBe(true)
  })

  it('keeps empty memory scaffolds current-compatible while identifying nonempty legacy classes', () => {
    initialize()
    expect(inspectBookDocuments(root).TypeCoverage.find(item => item.No === 'I21')?.NumberOfFiles).toBe(4)
    put('book memory/style of writing.md', '# style of writing\n## Tone\nStatus:Confirmed\n### Text\nold entryText.\n')
    const before = snapshot(), result = inspectBookDocuments(root)
    expect(result.Question).toEqual(expect.arrayContaining([expect.objectContaining({ Code: 'LEGACY_SHAPE', SourceForm: 'A type of multi-entry memory' })]))
    expect(result.Question.find(issue => issue.SourceForm === 'A type of multi-entry memory')?.Description_2).toContain('This inspection will not be rewritten. A preview of the entire warehouse upgrade must be generated first; execution still requires the author\'s approval')
    expect(snapshot()).toEqual(before)
  })

  it('preserves empty legacy files and their optional file metadata without requiring an index', () => {
    initialize(); put('book memory/style of writing.md', ''); put('book memory/decision making.md', serializeDocument({ AuthorSNote_2: 'Reserve' }, '# decision making\n'))
    expect(inspectBookDocuments(root).Conclusion).toBe('No known issues found')
  })

  it('does not turn duplicate legacy prefixes into an apparently unique migration candidate', () => {
    initialize()
    put('ledger/timeline.md', '# timeline\n## Arrive\nChapter number:No.0001Chapter\nSource:originalSource\nrecord of decision:originalapprove\n### Text\nevent:Arrive.\nevent:Arrive.\n')
    const result = inspectBookDocuments(root)
    expect(result.Conclusion).toBe('Need processing')
    expect(result.Question.some(issue => issue.Code === 'LEGACY_SHAPE')).toBe(false)
    expect(result.Question.some(issue => issue.Description_2.includes('Duplicate prefix field'))).toBe(true)
  })

  it('does not apply current domain semantics to an explicitly future-format book', () => {
    initialize(); put(paths.Contract(), serializeDocument({ Bookid: 'inspection-book', BookstoreFormatVersion: 2, Status: 'future state' }, '# Unknown new agreement\n'))
    put('book memory/future.md', serializeDocument({ NewClass: ['future'] }, 'Future expressed.'))
    const result = inspectBookDocuments(root)
    expect(result.Conclusion).toBe('Not supported')
    expect(result.Question.some(issue => issue.Code === 'DOCUMENT_INVALID')).toBe(false)
    expect(result.UncheckedRange.some(item => item.Path === 'book memory/future.md')).toBe(true)
  })

  it('does not impose current required paths on a future-format book', () => {
    put(paths.Contract(), serializeDocument({ Bookid: 'future-book', BookstoreFormatVersion: 2 }, 'Future documentation.'))
    const result = inspectBookDocuments(root)
    expect(result.Conclusion).toBe('Not supported')
    expect(result.Question.some(issue => issue.Code === 'REQUIRED_MISSING')).toBe(false)
  })

  it('flags malformed links without decoding bare percent filenames into a different file', () => {
    initialize()
    put('book memory/%41.md', serializeDocument({ Class: 'style of writing' }, 'original document.'))
    put('book memory/Index.md', '# Index\n- [original file](%41.md)\n')
    const legacy = inspectBookDocuments(root)
    expect(legacy.Conclusion).toBe('Need to upgrade')
    expect(legacy.Question.some(issue => issue.Description_2.includes('Target is not readable'))).toBe(false)
    put('book memory/Index.md', '# Index\n- [original file](<./%2Fsecret.md>)\n')
    expect(inspectBookDocuments(root).Question.some(issue => issue.Description_2.includes('Invalid link'))).toBe(true)
  })

  it('checks worldbook lifecycle fields and unmatched fences without inferring relation meaning', () => {
    initialize()
    const op = prepareEntry(root, 'CharacterRelationship', 'peers', { Type: 'Relationship', Nature: 'Plan_2', Status: 'Tentative', Source_2: 'Dialogue and co-creation', Text_2: '# peers\nspecific directionLeave blank.' })
    put(op.relPath, op.content)
    expect(inspectBookDocuments(root).Conclusion).toBe('No known issues found')
    put(op.relPath, op.content + '\n```\nhidden fact title\n')
    expect(inspectBookDocuments(root).Question.some(issue => issue.Description_2.includes('The fence is not closed'))).toBe(true)
  })

  it('compares package hashes against original BOM bytes and checks output/artifact consistency', () => {
    preparedChapter()
    const dir = paths.PendingPackageCatalog(1, key.ChapterName), manifestPath = `${dir}/Checklist.json`
    const bodyPath = `${dir}/Text.md`, content = `\uFEFF${fs.readFileSync(path.join(root, bodyPath), 'utf8')}`
    put(bodyPath, content)
    const manifest = JSON.parse(fs.readFileSync(path.join(root, manifestPath), 'utf8'))
    manifest.Artifact.find((item: { Name: string }) => item.Name === 'Text.md').sha256 = hash(content)
    manifest.File.find((item: { Source_3: string }) => item.Source_3 === 'Text.md').sha256 = hash(content)
    put(manifestPath, JSON.stringify(manifest))
    expect(inspectBookDocuments(root).Conclusion).toBe('No known issues found')
    manifest.File[0].sha256 = 'f'.repeat(64)
    put(manifestPath, JSON.stringify(manifest))
    expect(inspectBookDocuments(root).Question.some(issue => issue.Description_2.includes('output hash'))).toBe(true)
  })

  it('retains BOM in supplement attachment and source freshness hashes', () => {
    preparedChapter()
    const materials = computeMaterials(root, key)
    for (const op of materials.File!) put(op.relPath, op.content)
    const dir = paths.MaterialPackageCatalog(1, key.ChapterName), manifestPath = `${dir}/Material list.json`
    const sourcePath = 'world book/Profile/Lin Zhou.md', source = `\uFEFF${fs.readFileSync(path.join(root, sourcePath), 'utf8')}`
    const content = '﻿originalexcerpt.\r\n'
    put(sourcePath, source); put(`${dir}/supplement/bom.md`, content)
    const manifest = JSON.parse(fs.readFileSync(path.join(root, manifestPath), 'utf8'))
    manifest.SupplementaryAgreement = 1
    manifest.Segment.push({ Type: 'Supplement', No: 'bom', File: 'supplement/bom.md', Nature: 'OriginalText', ContentHash: hash(content), ApplicableChapterUpperLimit: 1, SourceSnapshot: { Domain: 'book', Path: sourcePath, ReadHash: hash(source), SetOff: 1, FinalTrip: 2 }, Segment: 'Character excerpts', Source_2: [sourcePath], Version: hash(source), ReasonForSelection: 'Check the original text', Integrity: 'complete', WordCount: Array.from(content).length })
    put(manifestPath, JSON.stringify(manifest))
    const before = snapshot(), result = inspectBookDocuments(root)
    expect(result.Conclusion, JSON.stringify(result.Question)).toBe('No known issues found')
    expect(snapshot()).toEqual(before)
  })

  it('does not remove BOM to rescue a machine protocol that disallows it', () => {
    initialize(); put('Draft area/review/volume01-ferry.json', '﻿{"schemaVersion":1,"Complete":false,"question":[],"module":{}}')
    expect(inspectBookDocuments(root).Question.some(issue => issue.Description_2.includes('JSON'))).toBe(true)
  })

  it('reports only the actual checks for plain-text staging and mixed Markdown protocols', () => {
    initialize()
    const staging = `${paths.DraftDirectory(1, key.ChapterName)}/manuscript1.Under drafting.txt`
    const supplement = `${paths.MaterialPackageCatalog(1, key.ChapterName)}/supplement/orphan.md`
    const prepared = `${paths.PendingPackageCatalog(1, key.ChapterName)}/Chapter summary.md`
    put(staging, '---\nNot yet finishedYAMLalsoYestoYesdraftOriginal text.')
    put(supplement, 'Unregistered excerpt.'); put(prepared, '# Chapter summary\nOriginal text.')
    const result = inspectBookDocuments(root)
    expect(result.InspectionScope.find(item => item.Path === staging)?.Check).toEqual(['UTF-8Read the original text', 'Temporary path shape while drafting'])
    expect(result.InspectionScope.find(item => item.Path === supplement)?.Check.join('')).not.toContain('Hash')
    expect(result.InspectionScope.find(item => item.Path === prepared)?.Check.join('')).not.toContain('JSON')
    expect(result.UncheckedRange.map(item => item.Path)).toEqual(expect.arrayContaining([supplement, prepared]))
    expect(result.Conclusion).toBe('Not supported')
  })

  it.each([
    ['version: 1\n', 'unversioned', 'Need to upgrade'],
    ['Bookstore format version: 2\n', 'unsupported-version', 'Not supported'],
    ['Bookstore format version: "1"\n', 'invalid-format', 'Need processing'],
    ['Bookstore format version: null\n', 'invalid-format', 'Need processing'],
  ])('distinguishes format identity %s without silently updating', (field, kind, conclusion) => {
    initialize(); put(paths.Contract(), `---
bookid: inspection-book
${field}---
# contract
`)
    const before = snapshot(), result = inspectBookDocuments(root)
    expect(result.BookstoreFormat).toMatchObject({ ok: false, kind })
    expect(result.Conclusion).toBe(conclusion)
    expect(snapshot()).toEqual(before)
  })

  it('preserves BOM and noncanonical author bytes on read', () => {
    initialize()
    const contract = fs.readFileSync(path.join(root, paths.Contract()), 'utf8')
    put(paths.Contract(), `\uFEFF${contract.replace(/\n/g, '\r\n')}`)
    const before = snapshot(), result = inspectBookDocuments(root)
    expect(result.BookstoreFormat).toEqual({ ok: true, version: 1 })
    expect(snapshot()).toEqual(before)
  })

  it('does not treat current-format marker as a proof of healthy files', () => {
    initialize(); put('world book/Profile/damaged.md', '---\nType: [\n---\nText\n')
    const result = inspectBookDocuments(root)
    expect(result.BookstoreFormat).toEqual({ ok: true, version: 1 })
    expect(result.Conclusion).toBe('Need processing')
    expect(result.Question.some(issue => issue.Path.endsWith('damaged.md'))).toBe(true)
  })

  it('reports all malformed files while retaining successfully inspected paths', () => {
    initialize(); put('book memory/Bad armor.md', '---\nclass: 7\n---\nText\n'); put('book memory/Bad B.md', '---\nclass: [\n---\nText\n')
    const result = inspectBookDocuments(root)
    expect(result.Question.map(issue => issue.Path)).toEqual(expect.arrayContaining(['book memory/Bad armor.md', 'book memory/Bad B.md']))
    expect(result.InspectionScope).toEqual(expect.arrayContaining([expect.objectContaining({ Path: paths.StorySkeleton(), Result: 'checked' })]))
  })

  it('reports missing required files separately from optional absent chapters', () => {
    initialize(); fs.unlinkSync(path.join(root, paths.StorySkeleton()))
    const result = inspectBookDocuments(root)
    expect(result.Question).toEqual(expect.arrayContaining([expect.objectContaining({ Path: paths.StorySkeleton(), Code: 'REQUIRED_MISSING' })]))
    expect(result.Question.some(issue => issue.Path.includes('ChapterSummary'))).toBe(false)
  })

  it('does not turn unsupported protocols or unread SQLite into success', () => {
    initialize(); put('Draft area/batch/Demo/batch.json', '{"schemaVersion":1}')
    put('.webnovel/finalized-search.sqlite', Buffer.from([0, 255, 1]))
    const before = snapshot(), result = inspectBookDocuments(root)
    expect(result.Conclusion).toBe('Not supported')
    expect(result.Status).toBe('partial failure')
    expect(result.UncheckedRange.map(item => item.DocumentType[0])).toEqual(expect.arrayContaining(['I27', 'I32']))
    expect(snapshot()).toEqual(before)
  })

  it('validates independent index and scene protocols without opening SQLite', () => {
    initialize(); put(INDEX_STATE_PATH, JSON.stringify(emptyIndexState()))
    put(SCENE_CACHE_PATH, JSON.stringify({ schema: 1, records: { ['a'.repeat(64)]: { rule: SCENE_RULE_VERSION, paragraphs: 1, ends: [1], model: 'fixture', status: 'ready' } } }))
    const partial = inspectBookDocuments(root)
    expect(partial.Status).toBe('partial failure')
    expect(partial.UncheckedRange).toEqual(expect.arrayContaining([expect.objectContaining({ Path: SCENE_CACHE_PATH, DocumentType: ['I33'] })]))
    expect(partial.InspectionScope.find(item => item.Path === SCENE_CACHE_PATH)?.Result).toBe('partial inspection')
    expect(partial.Question).toEqual([])
    put(INDEX_STATE_PATH, JSON.stringify({ ...emptyIndexState(), generation: -1 }))
    expect(inspectBookDocuments(root).Question.some(issue => issue.Path === INDEX_STATE_PATH)).toBe(true)
    put(SCENE_CACHE_PATH, JSON.stringify({ schema: 1, records: { ['a'.repeat(64)]: { rule: SCENE_RULE_VERSION, paragraphs: 2, ends: [1], model: 'fixture', status: 'ready' } } }))
    expect(inspectBookDocuments(root).Question.some(issue => issue.Path === SCENE_CACHE_PATH)).toBe(true)
  })

  it('validates receipt schema/checksum without demanding unchanged historical shared outputs', () => {
    const receiptPath = archivedFixture()
    const first = inspectBookDocuments(root)
    expect(first.Conclusion, JSON.stringify(first.Question)).toBe('No known issues found')
    expect(first.InspectionScope.find(item => item.Path === receiptPath)?.Result).toBe('checked')
    const current = fs.readFileSync(path.join(root, 'ledger/story line.md'), 'utf8')
    put('ledger/story line.md', current + '\nsubsequent chapterssupplementrecord.\n')
    fixtureGit('add', 'ledger/story line.md'); fixtureGit('commit', '--quiet', '-m', 'ch: subsequent chapters')
    const before = snapshot(), later = inspectBookDocuments(root)
    expect(later.Conclusion, JSON.stringify(later.Question)).toBe('No known issues found')
    expect(snapshot()).toEqual(before)
    const receipt = fs.readFileSync(path.join(root, receiptPath), 'utf8')
    put(receiptPath, receipt.replace('"checksum":"', '"checksum":"0'))
    expect(inspectBookDocuments(root).Question.some(issue => issue.Path === receiptPath)).toBe(true)
  })

  it('reports real written-but-uncommitted archive output without retrying its commit', () => {
    const receiptPath = archivedFixture(true)
    const before = snapshot(), result = inspectBookDocuments(root)
    expect(result.Conclusion, JSON.stringify(result.Question)).toBe('Need processing')
    expect(result.Question).toEqual(expect.arrayContaining([expect.objectContaining({ Code: 'RECEIPT_PENDING_COMMIT', Path: receiptPath })]))
    expect(result.InspectionScope.find(item => item.Path === receiptPath)?.Result).toBe('Failed')
    expect(snapshot()).toEqual(before)
  })

  it('reports missing Git history as an unchecked receipt facet', () => {
    initialize()
    const receipt = { schema: 1 as const, scope: 'a'.repeat(64), request: 'b'.repeat(64), mode: 'ch' as const, message: 'ch: fixture', baseHead: null, outputs: [{ relPath: 'ledger/story line.md', sha256: hash('# story line\n'), gitBlob: 'c'.repeat(40) }] }
    const saved = archiveReceiptOp(receipt); put(saved.relPath, saved.content)
    const before = snapshot(), result = inspectBookDocuments(root)
    expect(result.Conclusion).toBe('Unable to verify')
    expect(result.UncheckedRange).toEqual(expect.arrayContaining([expect.objectContaining({ Path: saved.relPath, DocumentType: ['I30'] })]))
    expect(result.InspectionScope.find(item => item.Path === saved.relPath)?.Result).toBe('partial inspection')
    expect(snapshot()).toEqual(before)
  })

  it('reports a receipt whose base commit is absent from the current history as unknown', () => {
    const receiptPath = archivedFixture()
    const envelope = JSON.parse(fs.readFileSync(path.join(root, receiptPath), 'utf8'))
    envelope.receipt.baseHead = 'f'.repeat(40)
    envelope.checksum = hash(JSON.stringify(envelope.receipt))
    put(receiptPath, JSON.stringify(envelope))
    const result = inspectBookDocuments(root)
    expect(result.Conclusion).toBe('Unable to verify')
    expect(result.Question.some(issue => issue.Code === 'RECEIPT_HISTORY_UNKNOWN')).toBe(true)
    expect(result.UncheckedRange.some(item => item.Path === receiptPath)).toBe(true)
  })

  it('detects Git changes between historical proof and final snapshot recheck', () => {
    const receiptPath = archivedFixture()
    const original = childProcess.spawnSync.bind(childProcess)
    let changed = false
    vi.spyOn(childProcess, 'spawnSync').mockImplementation(((command: string, args: readonly string[], options: unknown) => {
      const result = original(command, args, options as undefined)
      if (!changed && command === 'git' && args.includes('rev-list')) {
        changed = true
        fixtureGit('commit', '--allow-empty', '--quiet', '-m', 'fixture concurrent commit')
      }
      return result
    }) as typeof childProcess.spawnSync)
    syncBuiltinESMExports()
    const result = inspectBookDocuments(root)
    expect(changed).toBe(true)
    expect(result.Conclusion).toBe('Unable to verify')
    expect(result.Snapshot).toMatchObject({ Stable: false, Change: expect.arrayContaining(['.git']) })
    expect(result.InspectionScope.find(item => item.Path === receiptPath)?.Result).toBe('partial inspection')
  })

  it('keeps Git query failure distinct from an uncommitted receipt', () => {
    const receiptPath = archivedFixture()
    const original = childProcess.spawnSync.bind(childProcess)
    vi.spyOn(childProcess, 'spawnSync').mockImplementation(((command: string, args: readonly string[], options: unknown) => {
      if (command === 'git' && args.includes('rev-list')) return { status: 1, stdout: '', stderr: 'fixture history read failure' }
      return original(command, args, options as undefined)
    }) as typeof childProcess.spawnSync)
    syncBuiltinESMExports()
    const result = inspectBookDocuments(root)
    expect(result.Conclusion).toBe('Unable to verify')
    expect(result.Question.some(issue => issue.Code === 'RECEIPT_HISTORY_UNKNOWN')).toBe(true)
    expect(result.Question.some(issue => issue.Code === 'RECEIPT_PENDING_COMMIT')).toBe(false)
    expect(result.UncheckedRange.some(item => item.Path === receiptPath)).toBe(true)
  })

  it('uses only readonly Git queries and leaves native metadata unchanged during receipt inspection', () => {
    archivedFixture()
    const before = snapshot(), original = childProcess.spawnSync.bind(childProcess)
    const seen: string[][] = []
    vi.spyOn(childProcess, 'spawnSync').mockImplementation(((command: string, args: readonly string[], options: unknown) => {
      if (command === 'git') {
        seen.push([...args])
        expect(args).toContain('--no-optional-locks')
        expect(args).toContain('core.fsmonitor=false')
        expect(args.some(value => ['add', 'commit', 'init', 'reset', 'checkout', 'clean', 'gc', 'repack'].includes(value))).toBe(false)
      }
      return original(command, args, options as undefined)
    }) as typeof childProcess.spawnSync)
    for (const name of ['writeFileSync', 'appendFileSync', 'mkdirSync', 'renameSync', 'unlinkSync'] as const) vi.spyOn(fs, name).mockImplementation(() => { throw new Error(`unexpected ${name}`) })
    syncBuiltinESMExports()
    const result = inspectBookDocuments(root)
    expect(result.Conclusion, JSON.stringify(result.Question)).toBe('No known issues found')
    expect(seen.some(args => args.includes('rev-list'))).toBe(true)
    vi.restoreAllMocks(); syncBuiltinESMExports()
    expect(snapshot()).toEqual(before)
  })

  it('does not inspect Git when no archive receipt is present', () => {
    initialize(true)
    const spy = vi.spyOn(childProcess, 'spawnSync')
    syncBuiltinESMExports()
    expect(inspectBookDocuments(root).Conclusion).toBe('No known issues found')
    expect(spy).not.toHaveBeenCalled()
  })

  it('retains unreferenced old scene cache records while reporting the unverified source/freshness facet', () => {
    initialize()
    put(SCENE_CACHE_PATH, JSON.stringify({ schema: 1, records: { ['a'.repeat(64)]: { rule: 'historical-rule', paragraphs: 1, ends: [1], model: 'fixture-old', status: 'ready' } } }))
    const before = snapshot(), result = inspectBookDocuments(root)
    expect(result.Status).toBe('partial failure')
    expect(result.Conclusion).not.toBe('No known issues found')
    expect(result.Question).toEqual([])
    expect(result.UncheckedRange).toEqual(expect.arrayContaining([expect.objectContaining({ Path: SCENE_CACHE_PATH, Reason: expect.stringContaining('The source and cache freshness of the current finalization have not been verified.') })]))
    expect(result.InspectionScope.find(item => item.Path === SCENE_CACHE_PATH)?.Result).toBe('partial inspection')
    expect(snapshot()).toEqual(before)
  })

  it('never restores or removes pending runtime artifacts', () => {
    initialize(); put('.webnovel/transactions/pending/manifest.json', '{"phase":"committed"}'); put('.webnovel/writer.lock/owner.json', '{}')
    const before = snapshot(), result = inspectBookDocuments(root)
    expect(result.Question.filter(issue => issue.Code === 'RUNTIME_PENDING')).toHaveLength(2)
    expect(snapshot()).toEqual(before)
  })

  it('detects invalid UTF8 and IO errors instead of treating them as missing', () => {
    initialize(); put('book memory/Garbled characters.md', Buffer.from([0xc3, 0x28]))
    const result = inspectBookDocuments(root)
    expect(result.Conclusion).toBe('Unable to verify')
    expect(result.Question).toEqual(expect.arrayContaining([expect.objectContaining({ Path: 'book memory/Garbled characters.md', Code: 'READ_FAILED' })]))
  })

  it('reports unreadable directories rather than silently treating them as empty', () => {
    initialize()
    const original = fs.readdirSync.bind(fs)
    vi.spyOn(fs, 'readdirSync').mockImplementation(((target: fs.PathLike, options?: unknown) => {
      if (String(target) === path.join(root, 'WorldBook')) throw Object.assign(new Error('fixture denied'), { code: 'EACCES' })
      return original(target, options as undefined)
    }) as typeof fs.readdirSync)
    syncBuiltinESMExports()
    const result = inspectBookDocuments(root)
    expect(result.Conclusion).toBe('Unable to verify')
    expect(result.Question).toEqual(expect.arrayContaining([expect.objectContaining({ Path: 'WorldBook', Code: 'READ_FAILED' })]))
  })

  it('rejects file and directory links without following their targets', () => {
    initialize()
    const outside = fs.mkdtempSync(path.join(temp, 'maintenance-inspection-external-')); extra.push(outside)
    fs.writeFileSync(path.join(outside, 'secret.md'), 'external files.')
    fs.symlinkSync(outside, path.join(root, 'WorldBook', 'external'), process.platform === 'win32' ? 'junction' : 'dir')
    const result = inspectBookDocuments(root)
    expect(result.Conclusion).toBe('Unable to verify')
    expect(result.Question.some(issue => issue.Path === 'world book/external')).toBe(true)
    expect(result.InspectionScope.some(item => item.Path.includes('secret.md'))).toBe(false)
    fs.unlinkSync(path.join(root, 'WorldBook', 'external'))
  })

  it('detects a file changing while the inspection reads other files', () => {
    initialize()
    const read = fs.readFileSync.bind(fs)
    let changed = false
    vi.spyOn(fs, 'readFileSync').mockImplementation(((file: fs.PathOrFileDescriptor, options?: unknown) => {
      const result = read(file, options as BufferEncoding)
      if (!changed && typeof file === 'number') { changed = true; fs.appendFileSync(path.join(root, paths.Contract()), '\nNewcontent.\n') }
      return result
    }) as typeof fs.readFileSync)
    syncBuiltinESMExports()
    const result = inspectBookDocuments(root)
    expect(result.Snapshot.Stable).toBe(false)
    expect(result.Conclusion).toBe('Unable to verify')
  })
})

describe('shared optimistic read set', () => {
  it('tracks missing-to-present files and directory member changes', () => {
    const reader = createReadonlyBookSnapshot(root)
    expect(reader.readFile('new file.md')).toBeUndefined()
    expect(reader.listDirectory('')).toEqual([])
    put('new file.md', 'New.')
    const result = reader.finish()
    expect(result.Stable).toBe(false)
    expect(result.Change).toEqual(expect.arrayContaining(['.', 'new file.md']))
  })

  it.each(['../escape.md', 'C:\\escape.md', '/escape.md', 'a/../b.md', 'a//b.md'])('rejects unsafe path %s', relative => {
    const reader = createReadonlyBookSnapshot(root)
    expect(reader.readFile(relative)).toBeUndefined()
    expect(reader.issues).toHaveLength(1)
    expect(reader.finish().Stable).toBe(false)
  })

  it('keeps leading BOM text and raw bytes stable', () => {
    put('bom.md', '﻿Text\r\n')
    const reader = createReadonlyBookSnapshot(root)
    expect(reader.readFile('bom.md')).toBe('﻿Text\r\n')
    expect(reader.finish().Stable).toBe(true)
  })
})
