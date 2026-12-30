import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'
import { scaffoldBookFiles } from '../src/book/scaffold'
import { prepareSkeleton, prepareVolumeLayout } from '../src/design/skeleton'
import { prepareRecentWindow } from '../src/design/volume'
import { prepareEntry } from '../src/design/worldbook'
import { writeCandidate, confirmOutline } from '../src/outline/write'
import { LocateSectionSection, UnitField } from '../src/outline/template'
import { preparePack } from '../src/prepare/pack'
import { archiveChapter, archiveRetcon } from '../src/commit/archive'
import { ARCHIVE_RECEIPT_DIR, contentHash } from '../src/commit/receipt'
import { parseDocument, serializeDocument } from '../src/repo/frontmatter'
import { paths } from '../src/repo/paths'
import { removeSync } from '../src/repo/remove'
import { inspectChapterOpening } from '../src/maintenance/opening'
import { inspectBookDocuments } from '../src/maintenance/inspection'
import { previewBookUpgrade } from '../src/maintenance/upgrade-plan'
import { documentHash, saveAuthorDocument } from '../src/revise/document'
import { decidePreExecute } from '../src/gate/preExecute'
import { writeBatchAtomic } from '../src/repo/atomic'

const temporary = fs.realpathSync.native(os.tmpdir())
const roots: string[] = []
const key = { Volume: 1, Chapter: 1, ChapterName: 'ferry' }
const draftDirectory = paths.DraftDirectory(key.Volume, key.ChapterName)
const source = `${draftDirectory}/manuscript1.md`
const staging = `${draftDirectory}/manuscript1.Under drafting.txt`
const risk = `${draftDirectory}/manuscript2.md`
const finalized = paths.FinalChapter(key.Volume, key.Chapter, key.ChapterName)

function put(root: string, relative: string, content: string): void {
  const file = path.join(root, relative)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, content)
}

function git(root: string, ...args: string[]): string {
  return execFileSync('git', ['--no-optional-locks', ...args], { cwd: root, windowsHide: true, encoding: 'utf8' }).trim()
}

function snapshot(root: string): Record<string, string> {
  const result: Record<string, string> = {}
  const walk = (relative: string): void => {
    for (const entry of fs.readdirSync(path.join(root, relative), { withFileTypes: true })) {
      const file = path.posix.join(relative, entry.name)
      if (entry.isSymbolicLink()) result[file] = `link:${fs.readlinkSync(path.join(root, file))}`
      else if (entry.isDirectory()) { result[`${file}/`] = ''; walk(file) }
      else result[file] = contentHash(fs.readFileSync(path.join(root, file)))
    }
  }
  walk('')
  return result
}

function addRetained(root: string, kind: 'staging' | 'risk'): string {
  const relative = kind === 'staging' ? staging : risk
  put(root, relative, kind === 'staging' ? 'VisitorsgoArriveferry,halfmanuscriptStillNowriteFinished.\n'
    : serializeDocument({ Identity: key, Version: 2, ParentVersion: 1, GenerateModule: 'Polish', Role: 'Draft', Selected: false, FidelityRisk: ['Changed trading conditions'] }, 'Another version of the transaction that was not selected.'))
  return relative
}

function book(): string {
  const root = fs.mkdtempSync(path.join(temporary, 'retention-opening-'))
  roots.push(root)
  scaffoldBookFiles(root, { Status: 'Confirmed', CoreIdeas: 'Ferry passengers looking for old tickets.', SubjectMatterAndTargetReaders: 'synthetic test' }, { bookId: 'retention-opening' })
  for (const op of [
    prepareSkeleton(root, '# Story skeleton\n## core proposition [Tentative〕\nlooking formemory.\n'),
    prepareVolumeLayout(root, '# Volume layout\n## story stage assignment [Confirmed〕\n- volume01 [Confirmed〕\n'),
    prepareRecentWindow(1, [{ Name_2: key.ChapterName, Status: 'Confirmed' }]),
    prepareEntry(root, 'Profile', 'Lin Zhou', { Type: 'Characters', Nature: 'Plan_2', Status: 'Confirmed', Source_2: 'Dialogue and co-creation' }),
  ]) put(root, op.relPath, op.content)
  const outline = ['# Chapter details', '## positioning segment', ...LocateSectionSection.flatMap(name => [`### ${name}`, name === 'Chapter function' ? 'Check ferry tickets.\n- [soft〕gentleNarrate.' : 'The premise of this chapter has been checked.']),
    '## Detailed outline section', '### unit 1', ...UnitField.map(name => `- ${name}: Visitors check their tickets at the ferry port.`)].join('\n')
  writeCandidate(root, { ...key, SourceCited: ['Source:Dialogue and co-creation'], body: outline })
  expect(confirmOutline(root, key)).toMatchObject({ ok: true })
  put(root, source, serializeDocument({ Identity: key, Version: 1, ParentVersion: null, GenerateModule: 'writing', Role: 'ManuscriptToBeReviewed', Selected: true, FidelityRisk: [] },
    'VisitorsinferryFindArriveGot itoldboat ticket.\n\n## draft candidate facts\n- facts:Looking for visitorsreturnboat ticket.'))
  git(root, 'init', '--quiet')
  git(root, 'config', 'user.name', 'Fixture')
  git(root, 'config', 'user.email', 'fixture@example.invalid')
  git(root, 'config', 'commit.gpgsign', 'false')
  git(root, 'config', 'core.autocrlf', 'false')
  git(root, 'config', 'core.hooksPath', '.git/hooks')
  git(root, 'add', '.')
  git(root, 'commit', '--quiet', '-m', 'vol: Synthetic fixture for keeping files and opening seals')
  return root
}

function archive(root: string): void {
  const prepared = preparePack(root, key, { ChapterSummary: 'The visitor retrieves the ticket and leaves it at the ferry.' })
  expect(prepared.ok, prepared.reason).toBe(true)
  const result = archiveChapter({ bookRoot: root, packageDir: prepared.dir, summary: 'End of ferry crossing',
    settlement: { Chapter_2: key, Approve: true, RecordOfDecision: 'Synthetic author approves text and listed artifacts' } })
  expect(result, JSON.stringify(result)).toMatchObject({ ok: true })
  expect(git(root, 'status', '--porcelain=v1')).toBe('')
}

function inspect(root: string) {
  const before = snapshot(root)
  const opening = inspectChapterOpening(root)
  const documents = inspectBookDocuments(root)
  const upgrade = previewBookUpgrade(root)
  expect(snapshot(root)).toEqual(before)
  return { opening, documents, upgrade }
}

function healthy(root: string) {
  const result = inspect(root)
  expect(result.opening, JSON.stringify(result.opening)).toMatchObject({ Status: 'Boundaries checked', Question: [], ItemsInTransit: [] })
  expect(result.documents, JSON.stringify(result.documents.Question)).toMatchObject({ Conclusion: 'No known issues found', Question: [] })
  expect(result.upgrade, JSON.stringify(result.upgrade.issues)).toMatchObject({ state: 'unchanged', issues: [] })
  return result
}

function receiptFile(root: string): string {
  const directory = path.join(root, ARCHIVE_RECEIPT_DIR)
  const files = fs.readdirSync(directory)
  expect(files).toHaveLength(1)
  return path.join(directory, files[0]!)
}

afterEach(() => {
  for (const root of roots.splice(0)) {
    if (path.dirname(path.resolve(root)) !== temporary || !path.basename(root).startsWith('retention-opening-')) throw new Error('Unsafe opening fixture cleanup')
    removeSync(root)
  }
})

describe('archive retention versus new work at chapter opening', { timeout: 120000 }, () => {
  it('refuses editor, native, batch and preparation writes after finalization without changing the archive', () => {
    const root = book()
    archive(root)
    const before = snapshot(root)
    const original = fs.readFileSync(path.join(root, source), 'utf8')
    expect(() => saveAuthorDocument(root, { path: source, expectedHash: documentHash(original), body: 'Modify source manuscript' })).toThrow(/Leave a file|Finalized/)
    const pack = paths.PendingPackageCatalog(key.Volume, key.ChapterName)
    for (const target of [source, staging, `${draftDirectory}/manuscript9.md`, `${pack}/Checklist.json`, paths.AuditRecords(1, key.ChapterName),
      `${paths.DraftDirectory(1, 'cross mouth')}/manuscript9.md`, `${paths.MaterialPackageCatalog(1, key.ChapterName)}/Checklist.json`]) {
      expect(decidePreExecute(root, { name: 'write', arguments: { file_path: path.join(root, target) } })).toMatchObject({ kind: 'deny' })
    }
    const first = 'Draft area/batch/Partial writing is not possible.md'
    expect(() => writeBatchAtomic(root, [{ relPath: first, content: 'first item' }, { relPath: source, content: 'Second item' }])).toThrow(/Leave a file/)
    expect(preparePack(root, { ...key, Chapter: 9 }, { ChapterSummary: 'Archived backup packages cannot be overwritten.' })).toMatchObject({ ok: false, dir: pack })
    expect(fs.readFileSync(path.join(root, source), 'utf8')).toBe(original)
    expect(fs.existsSync(path.join(root, first))).toBe(false)
    const after = snapshot(root)
    for (const [file, hash] of Object.entries(before).filter(([file]) => file.startsWith('Draft area/') || file.startsWith('Finalize/'))) expect(after[file], file).toBe(hash)
    healthy(root)
    for (const directory of [paths.DraftDirectory(1, 'Follow-up'), paths.DraftDirectory(2, key.ChapterName)]) {
      expect(decidePreExecute(root, { name: 'write', arguments: { file_path: path.join(root, directory, 'manuscript1.md') } })).toMatchObject({ kind: 'allow' })
    }
    const alias = path.join(root, 'DraftArea', 'Alias')
    fs.symlinkSync(path.join(root, draftDirectory), alias, process.platform === 'win32' ? 'junction' : 'dir')
    try {
      expect(() => writeBatchAtomic(root, [{ relPath: 'Draft area/Alias/manuscript9.md', content: 'Alias writing' }])).toThrow(/Leave a file/)
      expect(fs.existsSync(path.join(alias, 'manuscript9.md'))).toBe(false)
    } finally { fs.unlinkSync(alias) }
    fs.unlinkSync(path.join(root, finalized))
    expect(() => writeBatchAtomic(root, [{ relPath: source, content: 'The original receipt is still there' }])).toThrow(/Leave a file/)
  })
  it.each(['staging', 'risk'] as const)('accepts %s present before preparation, while preserving its original bytes', kind => {
    const root = book(), relative = addRetained(root, kind)
    const original = fs.readFileSync(path.join(root, relative))
    archive(root)
    expect(fs.readFileSync(path.join(root, relative))).toEqual(original)
    healthy(root)
  })

  it.each(['staging', 'risk'] as const)('rejects the same %s when created only after the clean archive', kind => {
    const root = book()
    archive(root)
    healthy(root)
    const relative = addRetained(root, kind), result = inspect(root)
    expect(result.opening.Status).toBe('Unable to verify')
    expect(result.opening.Question).toContainEqual(expect.objectContaining({ Code: 'DRAFT_RETENTION_NEW_FILE', Path: relative }))
    expect(result.upgrade.state).toBe('blocked')
    expect(git(root, 'status', '--porcelain=v1')).toBe('')
  })

  it.each(['changed', 'renamed'] as const)('does not hide %s evidence under the historical inventory', change => {
    const root = book()
    addRetained(root, 'staging'); addRetained(root, 'risk'); archive(root)
    if (change === 'changed') fs.appendFileSync(path.join(root, risk), '\nafterComeNewthe text of.')
    else fs.renameSync(path.join(root, staging), path.join(root, draftDirectory, 'manuscript3.Under drafting.txt'))
    const result = inspect(root)
    expect(result.opening.Status).toBe('Unable to verify')
    expect(result.opening.Question.some(item => item.Code.startsWith('DRAFT_RETENTION_'))).toBe(true)
    expect(result.upgrade.state).toBe('blocked')
  })

  it.each(['staging', 'risk'] as const)('reports stable missing non-source %s only as notices across all three inspections', kind => {
    const root = book(), relative = addRetained(root, kind)
    archive(root)
    fs.unlinkSync(path.join(root, relative))
    const result = healthy(root)
    expect(result.opening.Tips).toContainEqual(expect.objectContaining({ Code: 'DRAFT_RETENTION_ABSENT', Path: relative }))
    expect(result.documents.Tips).toContainEqual(expect.objectContaining({ Code: 'DRAFT_RETENTION_ABSENT', Path: relative }))
    expect(result.upgrade.notices).toContainEqual(expect.objectContaining({ Code: 'DRAFT_RETENTION_ABSENT', Path: relative }))
  })

  // Drafts are not in Git; once the archive is trusted, deleting the source or the whole chapter directory cannot be undone
  // and hides no new work, so it is reported separately instead of blocking every later chapter.
  it.each(['source', 'directory'] as const)('reports a deleted %s of a trusted archive only as notices', gone => {
    const root = book()
    addRetained(root, 'staging'); archive(root)
    removeSync(path.join(root, gone === 'source' ? source : draftDirectory))
    const result = healthy(root)
    const expected = gone === 'source' ? [source] : [source, staging]
    for (const relative of expected) for (const notices of [result.opening.Tips, result.documents.Tips, result.upgrade.notices]) {
      expect(notices).toContainEqual(expect.objectContaining({ Code: 'DRAFT_RETENTION_ABSENT', Path: relative }))
    }
    fs.mkdirSync(path.join(root, draftDirectory), { recursive: true })
    put(root, `${draftDirectory}/manuscript3.md`, serializeDocument({ Identity: key, Version: 3, ParentVersion: 1, GenerateModule: 'writing', Role: 'Draft', Selected: false }, 'Newly written manuscript after deletion.'))
    expect(inspect(root).opening.Question).toContainEqual(expect.objectContaining({ Code: 'DRAFT_RETENTION_NEW_FILE', Path: `${draftDirectory}/manuscript3.md` }))
  })

  // Receipts live in the Git-ignored draft area. A fresh clone or a cleaned draft area keeps only the committed digest;
  // the chapter must still open under the pre-retention rules instead of blocking forever.
  it.each(['receipts', 'draft-area'] as const)('falls back to pre-retention rules with a notice when the local %s is gone', gone => {
    const root = book()
    archive(root)
    removeSync(path.join(root, gone === 'receipts' ? ARCHIVE_RECEIPT_DIR : 'DraftArea'))
    const result = healthy(root)
    const notice = expect.objectContaining({ Code: 'DRAFT_RETENTION_RECEIPT_ABSENT', Path: finalized })
    expect(result.opening.Tips).toContainEqual(notice)
    expect(result.documents.Tips).toContainEqual(notice)
    expect(result.upgrade.notices).toContainEqual(notice)
  })

  it('treats a malformed committed digest without a receipt as unverifiable in opening and document inspection alike', () => {
    const root = book()
    archive(root)
    removeSync(path.join(root, ARCHIVE_RECEIPT_DIR))
    const text = fs.readFileSync(path.join(root, finalized), 'utf8')
    put(root, finalized, text.replace(/^Draft summary:.*$/m, 'Draft summary: "abc"'))
    git(root, 'add', '--', finalized); git(root, 'commit', '--quiet', '-m', 'fix: hand-edited digest')
    const result = inspect(root)
    expect(result.opening.Status).toBe('Unable to verify')
    expect(result.documents.Conclusion).not.toBe('No known issues found')
    expect(result.documents.Question).toContainEqual(expect.objectContaining({ Code: 'DRAFT_RETENTION_UNPROVEN', Path: finalized }))
    expect(result.documents.Tips ?? []).not.toContainEqual(expect.objectContaining({ Code: 'DRAFT_RETENTION_RECEIPT_ABSENT' }))
    expect(result.upgrade.state).toBe('blocked')
  })

  it('applies the stricter pre-retention draft rules once the receipt is gone', () => {
    const root = book(), relative = addRetained(root, 'staging')
    archive(root)
    removeSync(path.join(root, ARCHIVE_RECEIPT_DIR))
    const result = inspect(root)
    expect(result.opening.Status).toBe('Unable to verify')
    expect(result.opening.Question).toContainEqual(expect.objectContaining({ Code: 'OPENING_STAGING_UNPROVEN', Path: relative }))
    expect(result.upgrade.state).toBe('blocked')
  })

  it('does not accept an enlarged manifest when its local receipt checksum is recomputed', () => {
    const root = book()
    archive(root)
    const file = receiptFile(root), envelope = JSON.parse(fs.readFileSync(file, 'utf8'))
    const relative = addRetained(root, 'risk')
    expect(envelope.receipt.schema).toBe(3)
    envelope.receipt.retention.files.push({ relPath: relative, kind: 'draft', sha256: contentHash(fs.readFileSync(path.join(root, relative))) })
    envelope.checksum = contentHash(JSON.stringify(envelope.receipt))
    fs.writeFileSync(file, JSON.stringify(envelope))
    const result = inspect(root)
    expect(result.opening.Status).toBe('Unable to verify')
    expect(result.upgrade.state).toBe('blocked')
    expect(git(root, 'status', '--porcelain=v1')).toBe('')
  })

  it.each(['receipt', 'manifest', 'marker'] as const)('refuses a missing %s instead of falling back to draft-number heuristics', missing => {
    const root = book()
    addRetained(root, 'staging'); archive(root)
    const file = receiptFile(root)
    if (missing === 'receipt') fs.unlinkSync(file)
    else if (missing === 'manifest') {
      const envelope = JSON.parse(fs.readFileSync(file, 'utf8'))
      delete envelope.receipt.retention
      envelope.checksum = contentHash(JSON.stringify(envelope.receipt))
      fs.writeFileSync(file, JSON.stringify(envelope))
    } else {
      const text = fs.readFileSync(path.join(root, finalized), 'utf8')
      put(root, finalized, text.replace(/^Draft summary:.*\r?\n/m, ''))
      git(root, 'add', '--', finalized)
      git(root, 'commit', '--quiet', '-m', 'fix: Synthesize lost archive summary')
    }
    const result = inspect(root)
    expect(result.opening.Status).toBe('Unable to verify')
    expect(result.upgrade.state).toBe('blocked')
    expect(git(root, 'status', '--porcelain=v1')).toBe('')
  })

  it('preserves the original retention evidence after a legitimate later retcon', () => {
    const root = book()
    addRetained(root, 'staging'); addRetained(root, 'risk'); archive(root)
    const originalSource = fs.readFileSync(path.join(root, source))
    const previous = parseDocument(fs.readFileSync(path.join(root, finalized), 'utf8'))
    if (!previous.ok) throw new Error('Invalid fixture final')
    const changed = serializeDocument({ ...previous.data.fields, Version: 2, ParentVersion: 1, GenerateModule: 'CompensationForEatingBooks' }, 'The visitor did not retrieve the old ticket and instead stayed at the ferry to wait.')
    expect(archiveRetcon({ bookRoot: root, files: [{ Target: finalized, Content: changed }], summary: 'Correct ferry results' })).toMatchObject({ ok: true })
    healthy(root)
    expect(fs.readFileSync(path.join(root, source))).toEqual(originalSource)
  })
})
