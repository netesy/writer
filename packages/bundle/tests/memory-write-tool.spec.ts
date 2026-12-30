import { afterAll, describe, expect, it, vi } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { execFileSync } from 'node:child_process'
import { assertObjectJsonSchema } from '@deepseek-ai/dsh-tools'
import { paths, preparePack, serializeDocument } from '@webnovel/core'
import { createNovelTools } from '../src/novel-tools'
import { removeFixtureSync } from '../../core/tests/helpers/remove-fixture'

const roots: string[] = []
const root = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'memory-tool-')); roots.push(dir); return dir }
afterAll(() => { for (const dir of roots) removeFixtureSync(dir) })
const data = { Operation: 'New', Name_2: 'Range selection', Description: 'What perspective will be adopted in the future?', Class: 'style of writing', Source_2: 'conversation', Text_2: 'Adopt the protagonist\'s limited knowledge perspective.' }
function fixture() {
  const ws = root()
  const tool = createNovelTools({ workspaceRoot: () => ws, bookRootOfBookId: id => path.join(ws, id) }).find(item => item.name === 'novel_record_memory')!
  return { ws, call: async (args: Record<string, unknown>) => await tool.execute(args) as Record<string, unknown>, tool }
}
const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'core.quotepath=false', ...args], { cwd, windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
function initBook(dir: string) {
  fs.mkdirSync(dir)
  git(dir, 'init', '--quiet'); git(dir, 'config', 'user.name', 'Memory fixture'); git(dir, 'config', 'user.email', 'memory@example.test')
  fs.writeFileSync(path.join(dir, 'seed.md'), 'fixture')
  git(dir, 'add', 'seed.md'); git(dir, 'commit', '--quiet', '-m', 'fixture')
}

describe('Memory Tools Scope and Updates', () => {
  it('Tools schema forhostsupportofobject;illegalcombinationin IO Rejected before', async () => {
    const workspaceRoot = vi.fn(() => undefined)
    const tool = createNovelTools({ workspaceRoot, bookRootOfBookId: () => undefined }).find(item => item.name === 'novel_record_memory')!
    expect(() => assertObjectJsonSchema(tool.parameters)).not.toThrow()
    for (const args of [{ ...data }, { ...data, scope: 'book' }, { ...data, scope: 'author', bookId: 'a' },
      { ...data, scope: 'author', Operation: 'update' }, { ...data, scope: 'author', Class: 'wrong' }]) {
      expect(await tool.execute(args)).toMatchObject({ ok: false, code: 'invalid-argument' })
    }
    expect(workspaceRoot).not.toHaveBeenCalled()
  })

  it('Save author preference without book and give actual range', async () => {
    const { ws, call } = fixture()
    expect(await call({ ...data, scope: 'author' })).toMatchObject({ ok: true, scope: 'author', changed: true, commitState: 'not-required' })
    expect(fs.existsSync(path.join(ws, 'study room/author memory/Range selection.md'))).toBe(true)
    expect(fs.existsSync(path.join(ws, 'BookMemory'))).toBe(false)
  })

  it('The two books with the same name have independent memories; if the submission fails, the same input will only be resubmitted.', async () => {
    const { ws, call } = fixture(), a = path.join(ws, 'a'), b = path.join(ws, 'b')
    initBook(a); initBook(b)
    const hook = path.join(a, '.git/hooks/pre-commit')
    fs.writeFileSync(hook, '#!/bin/sh\nexit 1\n'); fs.chmodSync(hook, 0o755)
    const args = { ...data, scope: 'book', bookId: 'a' }
    expect(await call(args)).toMatchObject({ ok: false, changed: true, commitState: 'failed' })
    const file = path.join(a, 'book memory/Range selection.md'), text = fs.readFileSync(file, 'utf8')
    fs.utimesSync(file, 1000, 1000)
    fs.unlinkSync(hook)
    expect(await call(args)).toMatchObject({ ok: true, changed: false, commitState: 'committed' })
    expect(fs.readFileSync(file, 'utf8')).toBe(text)
    expect(fs.statSync(file).mtimeMs).toBe(1_000_000)
    expect(await call(args)).toMatchObject({ ok: true, changed: false, commitState: 'unchanged' })
    expect(await call({ ...args, bookId: 'b', Text_2: 'Adopt an omniscient perspective.' })).toMatchObject({ ok: true, scope: 'book' })
    expect(fs.readFileSync(path.join(b, 'book memory/Range selection.md'), 'utf8')).toContain('omniscient perspective')
    expect(fs.existsSync(path.join(ws, 'study room/author memory/Range selection.md'))).toBe(false)
    expect(git(a, 'ls-files')).toContain('book memory/Range selection.md')
    expect(await call({ ...args, Operation: 'update', OriginalText: text, Text_2: 'New valid conclusions.' })).toMatchObject({ ok: true, changed: true })
    expect(await call({ ...args, Operation: 'update', OriginalText: text, Text_2: 'Another overdue update.' })).toMatchObject({ ok: false, code: 'source-conflict' })
  })

  it.each(['author', 'book'])('%s Named and unknown target quarantine continues to block memory writes', async scope => {
    for (const mode of ['named', 'unknown']) {
      const { ws, call } = fixture(), writeRoot = path.join(ws, scope === 'book' ? 'a' : 'study room')
      const target = scope === 'book' ? 'book memory/Range selection.md' : 'author memory/Range selection.md'
      if (mode === 'unknown') {
        const interrupted = path.join(writeRoot, '.webnovel/transactions/bad')
        fs.mkdirSync(interrupted, { recursive: true }); fs.writeFileSync(path.join(interrupted, 'manifest.json'), '{bad')
      } else {
        const q = path.join(writeRoot, '.webnovel/quarantine/q')
        fs.mkdirSync(q, { recursive: true })
        fs.writeFileSync(path.join(q, 'quarantine.json'), JSON.stringify({ id: 'q', reason: 'conflict', targets: [target], location: '.webnovel/quarantine/q', quarantinedAt: '' }))
      }
      expect(await call({ ...data, scope, ...(scope === 'book' ? { bookId: 'a' } : {}) })).toMatchObject({ ok: false, code: 'transaction-conflict' })
      expect(fs.existsSync(path.join(writeRoot, target))).toBe(false)
    }
  })

  it('bookIndexsaveinoldUneditedcodetarget,damagedlinkoroldClassificationcontenttimereturnclassfor parse-error and zero is written', async () => {
    const memorySnapshot = (bookRoot: string) => {
      const dir = path.join(bookRoot, 'BookMemory')
      return Object.fromEntries(fs.readdirSync(dir).sort().map(name => [name, fs.readFileSync(path.join(dir, name), 'utf8')]))
    }

    const legacyWs = root(), legacyBook = path.join(legacyWs, 'legacy')
    initBook(legacyBook)
    const legacyDir = path.join(legacyBook, 'BookMemory')
    fs.mkdirSync(legacyDir)
    fs.writeFileSync(path.join(legacyDir, 'Some File Name.md'), serializeDocument({ Name_2: 'Some title', Class: 'style of writing', Source_2: 'conversation' }, 'Old memory text.'), 'utf8')
    fs.writeFileSync(path.join(legacyDir, 'Index.md'), '# Book memory index\n- [Some title](Some File Name.md)\n', 'utf8')
    const legacyBefore = memorySnapshot(legacyBook)
    const legacyTool = createNovelTools({ workspaceRoot: () => legacyWs, bookRootOfBookId: id => path.join(legacyWs, id) }).find(item => item.name === 'novel_record_memory')!
    const legacyResult = await legacyTool.execute({ ...data, scope: 'book', bookId: 'legacy' }) as Record<string, unknown>
    expect(legacyResult).toMatchObject({
      ok: false,
      code: 'parse-error',
      next: 'firstCheck the libraryorPreviewwholewarehouseUpgrade;press reason Check the original textafterAgaincall.',
    })
    expect(String(legacyResult['reason'])).toContain('No.2OKoldIndextargetUneditedcode(Some File Name.md)')
    expect(String(legacyResult['reason'])).toContain('Please check the book warehouse first and preview the entire warehouse upgrade. The index has not been rebuilt.')
    expect(memorySnapshot(legacyBook)).toEqual(legacyBefore)

    const malformedWs = root(), malformedBook = path.join(malformedWs, 'malformed')
    initBook(malformedBook)
    const malformedDir = path.join(malformedBook, 'BookMemory')
    fs.mkdirSync(malformedDir)
    fs.writeFileSync(path.join(malformedDir, 'Index.md'), '# Book memory index\n- [Invalid encoding](<./%ZZ.md>)\n', 'utf8')
    const malformedBefore = memorySnapshot(malformedBook)
    const malformedTool = createNovelTools({ workspaceRoot: () => malformedWs, bookRootOfBookId: id => path.join(malformedWs, id) }).find(item => item.name === 'novel_record_memory')!
    const malformedResult = await malformedTool.execute({ ...data, scope: 'book', bookId: 'malformed' }) as Record<string, unknown>
    expect(malformedResult).toMatchObject({ ok: false, code: 'parse-error' })
    expect(String(malformedResult['reason'])).toContain('No.2Row link is invalid or unclear')
    expect(String(malformedResult['reason'])).toContain('Please check the original text first and check the book warehouse. The index has not been rebuilt.')
    expect(memorySnapshot(malformedBook)).toEqual(malformedBefore)

    const categoryWs = root(), categoryBook = path.join(categoryWs, 'category')
    initBook(categoryBook)
    const categoryDir = path.join(categoryBook, 'BookMemory')
    fs.mkdirSync(categoryDir)
    fs.writeFileSync(path.join(categoryDir, 'style of writing.md'), '# style of writing\n\n## old habits\nStatus:Confirmed\n### Text\nold text.\n', 'utf8')
    const categoryBefore = memorySnapshot(categoryBook)
    const categoryTool = createNovelTools({ workspaceRoot: () => categoryWs, bookRootOfBookId: id => path.join(categoryWs, id) }).find(item => item.name === 'novel_record_memory')!
    const categoryResult = await categoryTool.execute({ ...data, scope: 'book', bookId: 'category' }) as Record<string, unknown>
    expect(categoryResult).toMatchObject({ ok: false, code: 'parse-error' })
    expect(String(categoryResult['reason'])).toContain('memoryentryParsing failed:book memory/style of writing.md')
    expect(memorySnapshot(categoryBook)).toEqual(categoryBefore)
  })

  it('novel_settle_chapter Transparent transmission when old uncoded memory index is encountered parse-error with exact line number', async () => {
    const ws = root(), book = path.join(ws, 'settle-legacy')
    initBook(book)
    const key = { Volume: 1, Chapter: 1, ChapterName: 'Beginning' }
    fs.mkdirSync(path.join(book, 'work contract'), { recursive: true })
    fs.writeFileSync(path.join(book, paths.Contract()), serializeDocument({ Bookid: 'settle-legacy' }, '# work contract\n'), 'utf8')
    const draftDir = paths.DraftDirectory(key.Volume, key.ChapterName)
    fs.mkdirSync(path.join(book, draftDir), { recursive: true })
    fs.writeFileSync(path.join(book, `${draftDir}/manuscript1.md`), serializeDocument({ Identity: key, Role: 'ManuscriptToBeReviewed', Selected: true, Version: 1, ParentVersion: null }, 'Text to be finalized.'), 'utf8')
    const memoryDir = path.join(book, 'BookMemory')
    fs.mkdirSync(memoryDir, { recursive: true })
    fs.writeFileSync(path.join(memoryDir, 'Some File Name.md'), serializeDocument({ Name_2: 'Some title', Class: 'style of writing', Source_2: 'conversation' }, 'Old memory text.'), 'utf8')
    fs.writeFileSync(path.join(memoryDir, 'Index.md'), '# Book memory index\n- [Some title](Some File Name.md)\n', 'utf8')
    const pack = preparePack(book, key, { MemoryCandidate: '## decision making\n### Precipitation new\nStatus:candidate\nDescription:Description\nindependentText.\n' })
    expect(pack.ok).toBe(true)

    const tools = createNovelTools({
      workspaceRoot: () => ws,
      bookRootOfBookId: id => id === 'settle-legacy' ? book : undefined,
      askFn: async request => ({ answers: request.questions.map(q => ({ id: q.id, selected: ['Approve'] })) }),
    })
    const settle = tools.find(item => item.name === 'novel_settle_chapter')!
    const result = await settle.execute({ bookId: 'settle-legacy', ...key, summary: 'Chapter 1 Beginning' }) as Record<string, unknown>
    expect(result).toMatchObject({ ok: false, code: 'parse-error' })
    expect(String(result['reason'])).toContain('No.2OKoldIndextargetUneditedcode(Some File Name.md)')
    expect(String(result['reason'])).toContain('Please check the book warehouse first and preview the entire warehouse upgrade. The index has not been rebuilt.')
    expect(fs.existsSync(path.join(book, paths.FinalChapter(key.Volume, key.Chapter, key.ChapterName)))).toBe(false)
    expect(fs.existsSync(path.join(memoryDir, 'Precipitation new.md'))).toBe(false)
  })
})
