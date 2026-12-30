import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { inspectChapterOpening } from '../src/maintenance/opening'
import { archiveChapter, archiveRetcon } from '../src/commit/archive'
import { ARCHIVE_RECEIPT_DIR } from '../src/commit/receipt'
import { emptyContractBody } from '../src/book/scaffold'
import { parseDocument, serializeDocument } from '../src/repo/frontmatter'
import { paths } from '../src/repo/paths'
import { removeSync } from '../src/repo/remove'
import * as gitModule from '../src/commit/git'
import { retconEventOps } from '../src/revise/proposal'
import { assembleMaterials, computeMaterials } from '../src/assembly/assemble'
import type { SupplementEdit } from '../src/assembly/sections'

const roots: string[] = []
const key = { Volume: 1, Chapter: 1, ChapterName: 'first meeting' }
const finalPath = paths.FinalChapter(key.Volume, key.Chapter, key.ChapterName)
const summaryPath = paths.ChapterSummary(key.Volume, key.Chapter, key.ChapterName)
const draftPath = `${paths.DraftDirectory(key.Volume, key.ChapterName)}/manuscript1.md`
const summaryText = '# Chapter summary\n\nfirst meetingcopper bell.\n'

function put(root: string, relative: string, content: string): void {
  const file = path.join(root, relative)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, content)
}

function git(root: string, ...args: string[]): string {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true })
  expect(result.status, result.stderr).toBe(0)
  return result.stdout.trim()
}

function book(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'maintenance-opening-'))
  roots.push(root)
  git(root, 'init')
  git(root, 'config', 'user.name', 'test')
  git(root, 'config', 'user.email', 'test@example.com')
  git(root, 'config', 'commit.gpgsign', 'false')
  git(root, 'config', 'core.autocrlf', 'false')
  put(root, '.gitignore', 'Draft area/\n.webnovel/\n')
  put(root, paths.Contract(), emptyContractBody('opening-test'))
  put(root, 'ledger/timeline.md', '# timeline\n')
  git(root, 'add', '.')
  git(root, 'commit', '-m', 'vol: initialization')
  return root
}

function finalizedText(body = 'The bell rings.'): string {
  return serializeDocument({ Identity: key, ChapterNumber: 1, Status: 'Finalized', Version: 1, GenerateModule: 'FinalizedAndArchived', RecoveryInformation: { SourceDraft: draftPath } }, body)
}

function finish(root: string, extraPaths: readonly string[] = []): void {
  put(root, draftPath, serializeDocument({ Identity: key, Role: 'ManuscriptToBeReviewed', Version: 1 }, 'The bell rings.'))
  expect(archiveChapter({
    bookRoot: root,
    files: [{ Target: finalPath, Content: finalizedText() }, { Target: summaryPath, Content: summaryText }],
    summary: 'First glimpse of the ending', extraPaths,
  })).toMatchObject({ ok: true })
}

function snapshot(root: string): Record<string, string> {
  const result: Record<string, string> = {}
  const visit = (relative: string): void => {
    const absolute = path.join(root, relative)
    const stat = fs.lstatSync(absolute)
    if (stat.isSymbolicLink()) { result[relative] = `link:${fs.readlinkSync(absolute)}`; return }
    if (stat.isDirectory()) {
      const children = fs.readdirSync(absolute).sort()
      result[relative] = `directory:${JSON.stringify(children)}`
      for (const name of children) visit(relative ? `${relative}/${name}` : name)
    } else result[relative] = createHash('sha256').update(fs.readFileSync(absolute)).digest('hex')
  }
  visit('')
  return result
}

function checkedWithoutWrites(root: string): ReturnType<typeof inspectChapterOpening> {
  const before = snapshot(root)
  const result = inspectChapterOpening(root)
  expect(snapshot(root)).toEqual(before)
  return result
}

function removeReceipts(root: string): void {
  for (const name of fs.readdirSync(path.join(root, ARCHIVE_RECEIPT_DIR))) fs.unlinkSync(path.join(root, ARCHIVE_RECEIPT_DIR, name))
}

function supplementedBook(removeBeforeArchive = false): { root: string; directory: string; source: string } {
  const root = book()
  const source = 'world book/Profile/Reference.md'
  put(root, source, '# Reference original text\nReservethissegmentOriginal text.\n')
  put(root, paths.ConfirmDetails(key.Volume, key.Chapter, key.ChapterName), serializeDocument({ Identity: key, Status: 'Confirmed', Version: 1 }, '# Chapter details\n\nfirst meetingcopper bell.'))
  git(root, 'add', '.')
  git(root, 'commit', '-m', 'design: Source of material preparation')
  saveSupplementEdit(root, [{ Operation: 'settings', No: 'registered', Title: 'Reference original text', Reason_2: 'Check the original text', Nature: 'OriginalText', Source_2: { Domain: 'book', Path: source } }])
  if (removeBeforeArchive) saveSupplementEdit(root, [{ Operation: 'Remove', No: 'registered' }])
  finish(root)
  return { root, directory: paths.MaterialPackageCatalog(key.Volume, key.ChapterName), source }
}

function saveSupplementEdit(root: string, edits: SupplementEdit[]): void {
  const preview = computeMaterials(root, { ...key, PreviewOnly: true, SupplementaryOperations: edits })
  expect(preview.ok, preview.gaps.join(';')).toBe(true)
  const saved = assembleMaterials(root, { ...key, BillOfMaterialsHash: preview.AlreadyHasAManifestHash, SupplementaryOperations: preview.SupplementaryPreview!.map(item => item.Operation) })
  expect(saved.ok, saved.gaps.join(';')).toBe(true)
}

afterEach(() => { vi.restoreAllMocks() })
afterAll(() => {
  for (const root of roots.reverse()) {
    expect(path.dirname(root)).toBe(path.resolve(os.tmpdir()))
    expect(path.basename(root).startsWith('maintenance-opening-')).toBe(true)
    removeSync(root)
  }
})

describe('Open Chapter Read Only Fact Check', () => {
  it('Chapter 1NonePrevious chapteralsoNoneNeedrunDirectory,CheckNocreate Git exclude or runtime', () => {
    const root = book()
    const result = checkedWithoutWrites(root)
    expect(result).toMatchObject({ Status: 'Boundaries checked', RuleVersion: 1, Question: [], ItemsInTransit: [], Snapshot: { Stable: true } })
    expect(result.PreviousChapter).toBeUndefined()
    expect(fs.existsSync(path.join(root, '.webnovel'))).toBe(false)
  })

  it('After complete archiving, the source draft and consistent drafting are retained temporarily to avoid false reporting of incompleteness.', () => {
    const root = book()
    finish(root)
    put(root, draftPath.replace('.md', '.Under drafting.txt'), 'copper bellringfrom.\n')
    expect(checkedWithoutWrites(root)).toMatchObject({ Status: 'Boundaries checked', PreviousChapter: key, Question: [], ItemsInTransit: [] })
  })

  it('The future window and candidate outline have not started writing, and the next chapter number has not been pre-selected.', () => {
    const root = book()
    put(root, 'outline/Volume planning/volume02/recent window.md', '# recent window\n- next chapter [Confirmed〕\n')
    git(root, 'add', 'Outline_2')
    git(root, 'commit', '-m', 'design: Planning for the future')
    put(root, 'Draft area/Chapter details/volume02-next chapter.md', '# Candidate outline\n')
    expect(checkedWithoutWrites(root)).toMatchObject({ Status: 'Boundaries checked', Question: [] })
  })

  it('The shared ledger of the old receipt later submitted changes normally and was blocked by mistake by not following the old output hash.', () => {
    const root = book()
    put(root, 'ledger/timeline.md', '# timeline\n\nChapter 1facts.\n')
    finish(root, ['ledger/timeline.md'])
    put(root, 'ledger/timeline.md', '# timeline\n\nChapter 1facts.\nChapter 2facts.\n')
    git(root, 'add', 'ledger/timeline.md')
    git(root, 'commit', '-m', 'ch: Subsequent legal precipitation')
    expect(checkedWithoutWrites(root)).toMatchObject({ Status: 'Boundaries checked', Question: [] })
  })

  it('NonenewreceiveAccording toofAlreadysupporthistoryArchive,YesbytrueSametimes ch Submission and product certification', () => {
    const root = book()
    finish(root)
    removeReceipts(root)
    expect(checkedWithoutWrites(root)).toMatchObject({ Status: 'Boundaries checked', Question: [] })
  })

  it('Subsequent official changes to the final version of the book will be made, and the original source manuscript can still be related through the historical manuscript.', () => {
    const root = book()
    finish(root)
    const parsed = parseDocument(finalizedText())
    if (!parsed.ok) throw new Error('fixture')
    const changed = serializeDocument({ ...parsed.data.fields, Version: 2, GenerateModule: 'CompensationForEatingBooks' }, 'The bell did not ring.')
    expect(archiveRetcon({ bookRoot: root, files: [{ Target: finalPath, Content: changed }], summary: 'Correct the first meeting' })).toMatchObject({ ok: true })
    expect(checkedWithoutWrites(root)).toMatchObject({ Status: 'Boundaries checked', Question: [] })
  })

  it('When Chishu writes the official compensation catalog and the expired chapter summary banner, whether there is a local receipt will be checked by opening the chapter.', () => {
    const root = book()
    finish(root)
    const parsed = parseDocument(finalizedText())
    if (!parsed.ok) throw new Error('fixture')
    const changed = serializeDocument({ ...parsed.data.fields, Version: 2, GenerateModule: 'CompensationForEatingBooks' }, 'The bell did not ring.')
    const event = retconEventOps(root, { ProposalNumber: '0001', AffectedArtifacts: [finalPath], Volume: 1, LedgerTraces: 'Correction bell', Summary: 'Corrected the status of the first copper bell' })
    expect(event.relPath).toBe('Finalize/volume01/compensation/compensation-0001.md')
    const staleSummary = `> [SummaryExpired〕Final textAlreadybyCompensation for eating booksCorrection,This summary will be redone(Related proposals 0001)

${summaryText}`
    expect(archiveRetcon({
      bookRoot: root,
      files: [{ Target: finalPath, Content: changed }, { Target: event.relPath, Content: event.content }, { Target: summaryPath, Content: staleSummary }],
      summary: 'Eating books as compensation for the first time',
    })).toMatchObject({ ok: true })
    expect(checkedWithoutWrites(root)).toMatchObject({ Status: 'Boundaries checked', Question: [], ItemsInTransit: [], PreviousChapter: key })

    put(root, 'Finalize/volume01/compensation/.gitkeep', '')
    git(root, 'add', 'Finalize/volume01/compensation/.gitkeep')
    git(root, 'commit', '-m', 'design: Reserve compensation directory placeholder')
    removeReceipts(root)
    expect(checkedWithoutWrites(root)).toMatchObject({ Status: 'Boundaries checked', Question: [], ItemsInTransit: [], PreviousChapter: key })
  })

  it.each(['unknown.md', 'compensation-0000.md', 'subdirectory/compensation-0002.md'])('Illegal paths or directories within the finalized compensation directory %s still triggered OPENING_FINAL_PATH', (entry) => {
    const root = book()
    finish(root)
    put(root, `Finalize/volume01/compensation/${entry}`, 'content.\n')
    git(root, 'add', '.')
    git(root, 'commit', '-m', 'ch: Illegal compensation documents')
    const expectedPath = entry === 'subdirectory/compensation-0002.md' ? 'Finalize/volume01/compensation/subdirectory' : `Finalize/volume01/compensation/${entry}`
    expect(checkedWithoutWrites(root)).toMatchObject({
      Status: 'Unable to verify',
      Question: expect.arrayContaining([expect.objectContaining({ Code: 'OPENING_FINAL_PATH', Path: expectedPath })]),
    })
  })

  it('Ordinary documents under the final volume compensation still triggered OPENING_FINAL_PATH', () => {
    const root = book()
    finish(root)
    put(root, 'Finalize/volume01/compensation', 'OrdinaryFile.\n')
    git(root, 'add', '.')
    git(root, 'commit', '-m', 'ch: Illegal Compensation Ordinary Documents')
    expect(checkedWithoutWrites(root)).toMatchObject({
      Status: 'Unable to verify',
      Question: expect.arrayContaining([expect.objectContaining({ Code: 'OPENING_FINAL_PATH', Path: 'Finalize/volume01/compensation' })]),
    })
  })

  it.each(['manuscript1.md', 'manuscript1.Under drafting.txt'])('New chapter only %s timestill recognizedtrueOn the way,Don\'tSeek firstYes Markdown Completed manuscript', (name) => {
    const root = book()
    put(root, `Draft area/draft/volume01-first meeting/${name}`, 'copper bellringfrom.\n')
    const result = checkedWithoutWrites(root)
    expect(result.Status).toBe('Need to restore')
    expect(result.ItemsInTransit).toContainEqual(expect.objectContaining({ Path: `Draft area/draft/volume01-first meeting/${name}` }))
  })

  it('Archive Git failedtimeFileandreceivekeepinalsoNoCalculateComplete,CheckNomake up payment', () => {
    const root = book()
    put(root, '.git/hooks/pre-commit', '#!/bin/sh\nexit 1\n')
    fs.chmodSync(path.join(root, '.git/hooks/pre-commit'), 0o755)
    expect(archiveChapter({ bookRoot: root, files: [{ Target: finalPath, Content: finalizedText() }, { Target: summaryPath, Content: summaryText }], summary: 'First glimpse of the ending' })).toMatchObject({ ok: false, written: true })
    const result = checkedWithoutWrites(root)
    expect(result.Status).toBe('Need to restore')
    expect(result.ItemsInTransit).toContainEqual(expect.objectContaining({ Kind: 'The archive has not been submitted yet' }))
  })

  it('When the current source of truth is not submitted but the historical archive exists, the report still needs to be restored and verified.', () => {
    const root = book()
    finish(root)
    put(root, 'ledger/timeline.md', '# Not saved to Git the fact\n')
    const result = checkedWithoutWrites(root)
    expect(result.Status).toBe('Need to restore')
    expect(result.ItemsInTransit).toContainEqual(expect.objectContaining({ Path: 'ledger/timeline.md', Kind: 'The true source has not been submitted yet' }))
  })

  it('Irrelevant untracked notes do not pretend to be unfinished true sources.', () => {
    const root = book()
    put(root, 'private notes.txt', 'Notes.\n')
    expect(checkedWithoutWrites(root).Status).toBe('Boundaries checked')
  })

  it.each(['book.lock', 'acquire.lock', 'writer.lock', '.writer-test.stage'])('read %s onlyreport,Noreceivelockorrestore', (name) => {
    const root = book()
    if (name === 'writer.lock' || name.endsWith('.stage')) put(root, `.webnovel/${name}/owner-test.json`, JSON.stringify({ pid: 99999999, hostname: 'old-machine' }))
    else put(root, `.webnovel/${name}`, JSON.stringify({ pid: 99999999, hostname: 'old-machine' }))
    expect(checkedWithoutWrites(root)).toMatchObject({ Status: 'Need to restore', ItemsInTransit: [expect.objectContaining({ Path: `.webnovel/${name}` })] })
  })

  it.each(['transactions/task', 'transactions/task.done', 'quarantine/task'])('%s Existing restorers are not triggered when they are not cleaned', (relative) => {
    const root = book()
    put(root, `.webnovel/${relative}/manifest.json`, '{"phase":"committed"}\n')
    expect(checkedWithoutWrites(root).Status).toBe('Need to restore')
  })

  it.each(['index.lock', 'MERGE_HEAD'])('Git internal %s Also enter the pending result and keep the original bytes', (name) => {
    const root = book()
    put(root, `.git/${name}`, name === 'MERGE_HEAD' ? `${git(root, 'rev-parse', 'HEAD')}\n` : '')
    expect(checkedWithoutWrites(root).Status).toBe('Need to restore')
  })

  it('Cannot put the parent directory Git The warehouse serves as the book warehouse\'s own archived evidence.', () => {
    const root = book()
    const nested = path.join(root, 'Zi Shu')
    put(nested, paths.Contract(), emptyContractBody('child'))
    expect(checkedWithoutWrites(nested)).toMatchObject({ Status: 'Unable to verify', Question: expect.arrayContaining([expect.objectContaining({ Code: 'OPENING_GIT_UNAVAILABLE' })]) })
  })

  it('only ch TitleandFinalize,Summary of missing chapterstimefailed', () => {
    const root = book()
    put(root, finalPath, finalizedText())
    git(root, 'add', 'Finalize')
    git(root, 'commit', '-m', 'ch: claimed to be completed')
    expect(checkedWithoutWrites(root).Status).toBe('Unable to verify')
  })

  it('Only if the chapter abstract has been submitted but not finalized, it will not be mistakenly considered as a short position in the first chapter.', () => {
    const root = book()
    put(root, summaryPath, summaryText)
    git(root, 'add', '.')
    git(root, 'commit', '-m', 'ch: Missing text')
    expect(checkedWithoutWrites(root)).toMatchObject({ Status: 'Unable to verify', Question: expect.arrayContaining([expect.objectContaining({ Code: 'OPENING_ORPHAN_SUMMARY' })]) })
  })

  it('The final and abstract are saved separately in the two submissions and do not pretend to be a complete old archive.', () => {
    const root = book()
    put(root, finalPath, finalizedText())
    git(root, 'add', 'Finalize')
    git(root, 'commit', '-m', 'ch: Partial archive')
    put(root, summaryPath, summaryText)
    git(root, 'add', 'Outline_2')
    git(root, 'commit', '-m', 'design: Supplementary summary')
    expect(checkedWithoutWrites(root)).toMatchObject({ Status: 'Unable to verify', Question: expect.arrayContaining([expect.objectContaining({ Code: 'OPENING_ARCHIVE_UNPROVEN' })]) })
  })

  it('Existing products were later reused ch Title submission does not create proof of first filing', () => {
    const root = book()
    put(root, finalPath, finalizedText())
    put(root, summaryPath, summaryText)
    git(root, 'add', '.')
    git(root, 'commit', '-m', 'design: Temporary products')
    put(root, finalPath, finalizedText('Another version.'))
    put(root, summaryPath, '# Chapter summary\nanother version.\n')
    git(root, 'add', '.')
    git(root, 'commit', '-m', 'ch: Only copywriting')
    expect(checkedWithoutWrites(root).Status).toBe('Unable to verify')
  })

  it('When there is no receipt and the final header cannot prove that the format is supported, it will be released based not only on the path and text.', () => {
    const root = book()
    put(root, finalPath, 'Only text.\n')
    put(root, summaryPath, summaryText)
    git(root, 'add', '.')
    git(root, 'commit', '-m', 'ch: unknown source')
    expect(checkedWithoutWrites(root).Status).toBe('Unable to verify')
  })

  it('Later, when I added the current header, I could not reverse the unknown old text to support the old archive.', () => {
    const root = book()
    put(root, finalPath, 'NoMingold text.\n')
    put(root, summaryPath, summaryText)
    git(root, 'add', '.')
    git(root, 'commit', '-m', 'ch: unknown source')
    put(root, finalPath, finalizedText())
    git(root, 'add', '.')
    git(root, 'commit', '-m', 'retcon: Supplement the current head')
    expect(checkedWithoutWrites(root).Status).toBe('Unable to verify')
  })

  it('When the source manuscript is rewritten after it is finalized, the changes are retained and reported as unverifiable.', () => {
    const root = book()
    finish(root)
    put(root, draftPath, serializeDocument({ Identity: key, Role: 'ManuscriptToBeReviewed' }, 'The text was rewritten later.'))
    expect(checkedWithoutWrites(root)).toMatchObject({ Status: 'Unable to verify', Question: expect.arrayContaining([expect.objectContaining({ Code: 'OPENING_DRAFT_SOURCE_CHANGED' })]) })
  })

  it('A source draft pointing to another chapter cannot rely on the same text to borrow its historical identity.', () => {
    const root = book()
    const final = serializeDocument({ Identity: key, Status: 'Finalized', RecoveryInformation: { SourceDraft: 'Draft area/draft/volume02-another chapter/manuscript1.md' } }, 'Same text.')
    expect(archiveChapter({ bookRoot: root, files: [{ Target: finalPath, Content: final }, { Target: summaryPath, Content: summaryText }], summary: 'Error source' })).toMatchObject({ ok: true })
    expect(checkedWithoutWrites(root)).toMatchObject({ Status: 'Unable to verify', Question: expect.arrayContaining([expect.objectContaining({ Code: 'OPENING_DRAFT_SOURCE' })]) })
  })

  it.each(['manuscript2.md', 'manuscript1.Under drafting.txt'])('New or unmatched in history directory %s Not considered as a record', (name) => {
    const root = book()
    finish(root)
    put(root, `Draft area/draft/volume01-first meeting/${name}`, 'new content.\n')
    expect(checkedWithoutWrites(root).Status).toBe('Unable to verify')
  })

  it('Damaged receipts do not become missing or healthy', () => {
    const root = book()
    finish(root)
    const receipt = fs.readdirSync(path.join(root, ARCHIVE_RECEIPT_DIR))[0]!
    put(root, `${ARCHIVE_RECEIPT_DIR}/${receipt}`, '{"receipt":{}}\n')
    expect(checkedWithoutWrites(root)).toMatchObject({ Status: 'Unable to verify', Question: expect.arrayContaining([expect.objectContaining({ Code: 'OPENING_RECEIPT_INVALID' })]) })
  })

  it('If the chapter number is repeated in the whole book, the previous chapter cannot be selected by sorting the table of contents.', () => {
    const root = book()
    finish(root)
    put(root, 'Finalize/volume02/0001-Another chapter.md', finalizedText())
    git(root, 'add', '.')
    git(root, 'commit', '-m', 'ch: Conflict Archive')
    expect(checkedWithoutWrites(root)).toMatchObject({ Status: 'Unable to verify', Question: expect.arrayContaining([expect.objectContaining({ Code: 'OPENING_CHAPTER_CONFLICT' })]) })
  })

  it.each(['Material package', 'Review', 'Final preparation'])('New chapter only%sThe chain cannot be opened normally even when the workpiece is in use.', (kind) => {
    const root = book()
    const relative = kind === 'Review' ? 'Draft area/review/volume01-first meeting.json' : `Draft area/${kind}/volume01-first meeting/${kind === 'Material package' ? 'Material list.json' : 'Checklist.json'}`
    put(root, relative, '{"schemaVersion":1}\n')
    expect(checkedWithoutWrites(root).Status).toBe('Need to restore')
  })

  it('No receipts submitted retcon Prepare package for separate submission', () => {
    const root = book()
    put(root, `Draft area/proposal/retcon-${'a'.repeat(64)}/Text.md`, 'To be replenishedcompensate.\n')
    expect(checkedWithoutWrites(root)).toMatchObject({ Status: 'Need to restore', ItemsInTransit: [expect.objectContaining({ Kind: 'Compensation preparation to be verified' })] })
  })

  it('Unimplemented batch artifacts cannot be ignored by the inspector', () => {
    const root = book()
    put(root, 'Draft area/batch/Pending.json', '{}\n')
    expect(checkedWithoutWrites(root).Status).toBe('Unable to verify')
  })

  it('An unreadable draft directory does not mean that there are no drafts', () => {
    const root = book()
    fs.mkdirSync(path.join(root, 'Draft area/draft'), { recursive: true })
    const original = fs.readdirSync.bind(fs)
    vi.spyOn(fs, 'readdirSync').mockImplementation(((target: fs.PathLike, options?: unknown) => {
      if (String(target) === path.join(root, 'Draft area/draft')) throw Object.assign(new Error('denied'), { code: 'EACCES' })
      return original(target, options as never)
    }) as typeof fs.readdirSync)
    expect(inspectChapterOpening(root)).toMatchObject({ Status: 'Unable to verify', Question: expect.arrayContaining([expect.objectContaining({ Code: 'READ_FAILED' })]) })
  })

  it('Adding new manuscripts during reading makes the snapshot unstable and the previous empty directory conclusion is not reused.', () => {
    const root = book()
    fs.mkdirSync(path.join(root, 'Draft area/draft'), { recursive: true })
    const original = fs.readdirSync.bind(fs)
    let inserted = false
    vi.spyOn(fs, 'readdirSync').mockImplementation(((target: fs.PathLike, options?: unknown) => {
      const result = original(target, options as never)
      if (!inserted && String(target) === path.join(root, 'Draft area/draft')) {
        inserted = true
        put(root, draftPath, 'readperiodofnew manuscript.\n')
      }
      return result
    }) as typeof fs.readdirSync)
    expect(inspectChapterOpening(root)).toMatchObject({ Status: 'Unable to verify', Snapshot: { Stable: false } })
  })

  it('Git No stable conclusion can be given when the status changes during the inspection', () => {
    const root = book()
    const original = gitModule.runGit
    let changed = false
    vi.spyOn(gitModule, 'runGit').mockImplementation((directory, args, env) => {
      const result = original(directory, args, env)
      if (!changed && args.includes('status')) {
        changed = true
        put(root, 'ledger/timeline.md', '# external modification\n')
      }
      return result
    })
    expect(inspectChapterOpening(root)).toMatchObject({ Status: 'Unable to verify', Snapshot: { Stable: false }, Question: expect.arrayContaining([expect.objectContaining({ Code: 'OPENING_GIT_CHANGED' })]) })
  })

  it('If the book root does not exist, only an error will be returned and the table of contents will not be created.', () => {
    const root = book()
    const missing = path.join(root, 'does not exist')
    expect(inspectChapterOpening(missing).Status).toBe('Unable to verify')
    expect(fs.existsSync(missing)).toBe(false)
  })

  it('Git worktree The shared metadata also remains zero written', () => {
    const root = book()
    const linked = path.join(root, 'linked')
    git(root, 'worktree', 'add', '--detach', linked, 'HEAD')
    const before = snapshot(root)
    expect(inspectChapterOpening(linked)).toMatchObject({ Status: 'Boundaries checked', Question: [] })
    expect(snapshot(root)).toEqual(before)
  })

  it('Close optional Git The lock may still operate clean program;Open chapterCheckin status reject the path before', () => {
    const root = book()
    put(root, '.gitattributes', 'ledger/*.md filter=openingProbe\n')
    git(root, 'add', '.gitattributes')
    git(root, 'commit', '-m', 'design: test properties')
    git(root, 'config', 'filter.openingProbe.clean', 'node -e "require(\'fs\').writeFileSync(\'filter-ran.txt\',\'ran\');process.stdout.write(require(\'fs\').readFileSync(0))"')
    // Equal-sized content makes status compare blobs instead of only file size.
    put(root, 'ledger/timeline.md', '# beat line\n')
    git(root, '--no-optional-locks', 'status', '--porcelain')
    expect(fs.existsSync(path.join(root, 'filter-ran.txt'))).toBe(true)
    fs.unlinkSync(path.join(root, 'filter-ran.txt'))
    expect(checkedWithoutWrites(root)).toMatchObject({ Status: 'Unable to verify', Question: expect.arrayContaining([expect.objectContaining({ Code: 'OPENING_EXTERNAL_FILTER', Path: 'ledger/timeline.md' })]) })
    expect(fs.existsSync(path.join(root, 'filter-ran.txt'))).toBe(false)
  })

  it('Filters configured but not applied to any files do not block normal bookstores', () => {
    const root = book()
    git(root, 'config', 'filter.unused.clean', 'node -e "require(\'fs\').writeFileSync(\'filter-ran.txt\',\'ran\')"')
    expect(checkedWithoutWrites(root)).toMatchObject({ Status: 'Boundaries checked', Question: [] })
    expect(fs.existsSync(path.join(root, 'filter-ran.txt'))).toBe(false)
  })

  it('process filter with clean Filters adopt the same rejection boundary', () => {
    const root = book()
    put(root, '.gitattributes', 'ledger/*.md filter=openingProcess\n')
    git(root, 'add', '.gitattributes')
    git(root, 'commit', '-m', 'design: test properties')
    git(root, 'config', 'filter.openingProcess.process', 'node -e "require(\'fs\').writeFileSync(\'filter-ran.txt\',\'ran\')"')
    put(root, 'ledger/timeline.md', '# change\n')
    expect(checkedWithoutWrites(root)).toMatchObject({ Status: 'Unable to verify', Question: expect.arrayContaining([expect.objectContaining({ Code: 'OPENING_EXTERNAL_FILTER' })]) })
    expect(fs.existsSync(path.join(root, 'filter-ran.txt'))).toBe(false)
  })

  it('read only Git parametersshielding visanameVerify,externaldifference procedureandimplicit complementtake,NoModifyConfiguration', () => {
    const root = book()
    finish(root)
    removeReceipts(root)
    git(root, 'config', 'log.showSignature', 'true')
    const original = gitModule.runGit
    const calls: Array<{ args: readonly string[]; env?: NodeJS.ProcessEnv }> = []
    vi.spyOn(gitModule, 'runGit').mockImplementation((directory, args, env) => {
      calls.push({ args, env })
      return original(directory, args, env)
    })
    expect(checkedWithoutWrites(root)).toMatchObject({ Status: 'Boundaries checked', Question: [] })
    expect(calls.length).toBeGreaterThan(0)
    for (const call of calls) {
      expect(call.args).toEqual(expect.arrayContaining(['--no-optional-locks', '--no-lazy-fetch', '--no-pager', 'core.fsmonitor=false', 'log.showSignature=false']))
      expect(call.env).toMatchObject({ GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' })
    }
    const diffs = calls.filter(call => call.args.includes('diff-tree'))
    expect(diffs.length).toBeGreaterThan(0)
    for (const call of diffs) expect(call.args).toEqual(expect.arrayContaining(['--no-ext-diff', '--no-textconv']))
    expect(git(root, 'config', '--get', 'log.showSignature')).toBe('true')
  })

  it('promisor MissingobjecttimereportUnable to verify,NofromlocalfarEnd compensationtakeorwrite objects', () => {
    const root = book()
    finish(root)
    const remote = path.join(root, '.git', 'promisor-fixture')
    git(root, 'clone', '--bare', '--no-hardlinks', root, remote)
    git(root, 'config', 'remote.origin.url', remote)
    git(root, 'config', 'remote.origin.promisor', 'true')
    git(root, 'config', 'remote.origin.partialclonefilter', 'blob:none')
    git(root, 'config', 'core.repositoryformatversion', '1')
    git(root, 'config', 'extensions.partialClone', 'origin')
    const blob = git(root, 'rev-parse', `HEAD:${finalPath}`)
    expect(blob).toMatch(/^[a-f0-9]{40}$/)
    const object = path.join(root, '.git', 'objects', blob.slice(0, 2), blob.slice(2))
    expect(fs.existsSync(object)).toBe(true)
    fs.unlinkSync(object)
    expect(checkedWithoutWrites(root)).toMatchObject({ Status: 'Unable to verify', Question: expect.arrayContaining([expect.objectContaining({ Code: 'OPENING_HISTORY_UNAVAILABLE' })]) })
    expect(fs.existsSync(object)).toBe(false)
  })

  it('old Git Security parameters are not supportedtimeDescriptionAbilityNot available,NoFalse positivebookrootconflict', () => {
    const root = book()
    const original = gitModule.runGit
    vi.spyOn(gitModule, 'runGit').mockImplementation((directory, args, env) => args.includes('--version')
      ? { status: 129, stdout: '', stderr: 'unknown option: --no-lazy-fetch' }
      : original(directory, args, env))
    const result = checkedWithoutWrites(root)
    expect(result).toMatchObject({ Status: 'Unable to verify', Question: expect.arrayContaining([expect.objectContaining({ Code: 'OPENING_GIT_READONLY_UNAVAILABLE' })]) })
    expect(result.Question.some(item => item.Code === 'OPENING_GIT_ROOT')).toBe(false)
    expect(result.Question.find(item => item.Code === 'OPENING_GIT_READONLY_UNAVAILABLE')?.Description_2).toContain('--no-lazy-fetch')
  })

  it.each([
    ['spawnSync git ENOENT', 'ENOENT'],
    ['spawnSync git EACCES', 'Not executed Git permissions'],
    ['fatal: private/path/secret-value', 'Exit code 129'],
  ])('AbilityfailedonlyreportsafeClassification,originalErrorNoleak:%s', (stderr, hint) => {
    const root = book(), original = gitModule.runGit
    vi.spyOn(gitModule, 'runGit').mockImplementation((directory, args, env) => args.includes('--version')
      ? { status: 129, stdout: '', stderr }
      : original(directory, args, env))
    const result = checkedWithoutWrites(root)
    expect(result.Question.find(item => item.Code === 'OPENING_GIT_READONLY_UNAVAILABLE')?.Description_2).toContain(hint)
    expect(JSON.stringify(result)).not.toContain('private/path/secret-value')
  })

  it('The real materials are saved and supplemented and then archived, so that the legal supplementary catalog will not be misjudged and unknown.', () => {
    const { root, directory } = supplementedBook()
    expect(fs.existsSync(path.join(root, directory, 'supplement/registered.md'))).toBe(true)
    expect(checkedWithoutWrites(root)).toMatchObject({ Status: 'Boundaries checked', Question: [], ItemsInTransit: [] })
  })

  it('The source of the closed historical supplementary information later changed, and expired excerpts are not regarded as unarchived.', () => {
    const { root, source } = supplementedBook()
    put(root, source, '# The source later changed\nsubsequent chaptersofnewfacts.\n')
    git(root, 'add', source)
    git(root, 'commit', '-m', 'design: Subsequent source changes')
    expect(checkedWithoutWrites(root)).toMatchObject({ Status: 'Boundaries checked', Question: [] })
  })

  it('The supplement is truly removed before archiving and only retires the list. The retained attachments do not become new in-transit evidence.', () => {
    const { root, directory } = supplementedBook(true)
    expect(fs.existsSync(path.join(root, directory, 'supplement/registered.md'))).toBe(true)
    const before = fs.readFileSync(path.join(root, directory, 'Material list.json'))
    expect(assembleMaterials(root, key)).toMatchObject({ ok: false, gaps: [expect.stringMatching(/Leave a file/)] })
    expect(fs.readFileSync(path.join(root, directory, 'Material list.json'))).toEqual(before)
    expect(checkedWithoutWrites(root)).toMatchObject({ Status: 'Boundaries checked', Question: [], ItemsInTransit: [] })
  })

  it('Unregistered general attachments do not participate in materials or closing certificates', () => {
    const { root, directory } = supplementedBook()
    put(root, `${directory}/supplement/unregistered.md`, 'Unregistered content cannot bebecome automaticConfirmthe factorOn the wayinstructions.\n')
    const result = checkedWithoutWrites(root)
    expect(result).toMatchObject({ Status: 'Boundaries checked', Question: [], ItemsInTransit: [] })
    expect(JSON.stringify(result)).not.toContain('Unregistered content cannot be')
  })

  it.each(['changed', 'missing', 'wrong-chapter', 'unknown-directory'])('supplementary%sStillclearreject,NoborrowlegalDirectoryputwide allartifact', (kind) => {
    const { root, directory } = supplementedBook()
    if (kind === 'changed') put(root, `${directory}/supplement/registered.md`, 'RegisteredAccessoriesBechange.\n')
    if (kind === 'missing') fs.unlinkSync(path.join(root, directory, 'supplement/registered.md'))
    if (kind === 'wrong-chapter') {
      const manifestPath = path.join(root, directory, 'Material list.json')
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as { Segment: Array<Record<string, unknown>> }
      manifest.Segment.find(item => item['Type'] === 'Supplement')!['ApplicableChapterUpperLimit'] = 2
      fs.writeFileSync(manifestPath, JSON.stringify(manifest))
    }
    if (kind === 'unknown-directory') put(root, `${directory}/supplement/unknown/nested.md`, 'unknownNested.\n')
    expect(checkedWithoutWrites(root).Status).toBe('Unable to verify')
  })
})
