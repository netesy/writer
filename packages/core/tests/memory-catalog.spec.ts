import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { removeSync } from '../src/repo/remove'
import {
  readAuthorMemoryCatalog,
  readBookMemoryCatalog,
  renderMemoryCatalog,
  writeAuthorMemory,
  writeBookMemory,
} from '../src/index'

const roots: string[] = []
function mkDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  roots.push(dir)
  return dir
}
afterAll(() => { for (const root of roots) removeSync(root) })

describe('memory directorySnapshot(15A)', () => {
  it('If the directory is occupied by a file, it is a read error. It is not reported and has no memory.', () => {
    const book = mkDir('webnovel-catalog-file-')
    fs.writeFileSync(path.join(book, 'BookMemory'), 'Not a directory')
    expect(readBookMemoryCatalog(book)).toMatchObject({ Status: 'read error', Entry: [] })
  })

  it('Directoryjunction,entryhard linkandIndexlinkNoacrossBelongread', () => {
    const outside = mkDir('webnovel-catalog-outside-')
    writeBookMemory(outside, { Class: 'decision making', Name_2: 'external entry', Text_2: 'external body', Source_2: 'conversation', RecordOfDecision: 'Approve' })
    const book = mkDir('webnovel-catalog-link-')
    const link = path.join(book, 'BookMemory')
    fs.symlinkSync(path.join(outside, 'BookMemory'), link, process.platform === 'win32' ? 'junction' : 'dir')
    expect(readBookMemoryCatalog(book)).toMatchObject({ Status: 'read error', Entry: [] })
    fs.unlinkSync(link)
    fs.mkdirSync(link)
    fs.linkSync(path.join(outside, 'BookMemory', 'external entry.md'), path.join(link, 'external entry.md'))
    expect(readBookMemoryCatalog(book)).toMatchObject({ Status: 'read error', Entry: [] })
    fs.unlinkSync(path.join(link, 'external entry.md'))
    fs.linkSync(path.join(outside, 'BookMemory', 'Index.md'), path.join(link, 'Index.md'))
    expect(readBookMemoryCatalog(book).Question.join(';')).toContain('Failed to read index')
    const workspace = mkDir('webnovel-catalog-parent-link-')
    fs.symlinkSync(outside, path.join(workspace, 'study room'), process.platform === 'win32' ? 'junction' : 'dir')
    expect(readAuthorMemoryCatalog(workspace)).toMatchObject({ Status: 'read error', Entry: [] })
  })

  it('Old format files will no longer be falsely reported as not existing when they appear in the index', () => {
    const book = mkDir('webnovel-catalog-legacy-')
    fs.mkdirSync(path.join(book, 'BookMemory'))
    fs.writeFileSync(path.join(book, 'book memory/style of writing.md'), '# old style of writing\nold text')
    fs.writeFileSync(path.join(book, 'book memory/Index.md'), '- [style of writing](style of writing.md)\n')
    expect(readBookMemoryCatalog(book).Status).toBe('read error')
  })
  it('No memory: The state has no memory, the index position is still given', () => {
    const ws = mkDir('webnovel-catalog-')
    const c = readAuthorMemoryCatalog(ws)
    expect(c.Status).toBe('no memory')
    expect(c.Entry).toHaveLength(0)
    expect(c.IndexPosition).toBe('study room/author memory/Index.md')
    const text = renderMemoryCatalog(c, 'At the beginning of the session')
    expect(text).toContain('[Author memory directory] When the session starts')
    expect(text).toContain(path.join(ws, 'study room', 'author memory', 'Index.md'))
    expect(text).toContain('There is currently no author memory')
  })

  it('Author level: The entry name, description, category, source, and file location are entered into the directory, but the text is not.', () => {
    const ws = mkDir('webnovel-catalog-')
    expect(writeAuthorMemory(ws, { Name_2: 'short sentence rhythm', Description: 'The author prefers short sentence endings', Class: 'style of writing', Label: ['stars'], Source_2: 'conversation', Text_2: 'The secret text cannot be leaked' }).ok).toBe(true)
    const c = readAuthorMemoryCatalog(ws)
    expect(c.Status).toBe('normal')
    expect(c.Entry).toEqual([{ Name_2: 'short sentence rhythm', Description: 'The author prefers short sentence endings', Class: 'style of writing', Source_2: 'conversation', Label: ['stars'], FullTextLocation: 'study room/author memory/short sentence rhythm.md' }])
    const text = renderMemoryCatalog(c, 'At the beginning of the session')
    expect(text).toContain('- short sentence rhythm - The author prefers short sentence endings|class:style of writing|Source:conversation|label:stars|File:study room/author memory/short sentence rhythm.md')
    expect(text).not.toContain('secret text')
  })

  it('This book layer: The description is missing and the description is accurately marked, the old format file is located in the entire file, and the main text is not included.', () => {
    const book = mkDir('webnovel-catalog-book-')
    expect(writeBookMemory(book, { Class: 'decision making', Name_2: 'The protagonist does not go down the mountain', Text_2: 'Chapter 3: Don\'t leave the mountain gate until now', Source_2: 'Finalize/volume01/0001-Beginning.md', RecordOfDecision: 'Author approval' }).ok).toBe(true)
    fs.writeFileSync(path.join(book, 'BookMemory', 'style of writing.md'), '## entry\n- Name: Old article\n', 'utf-8')
    const c = readBookMemoryCatalog(book)
    expect(c.Belong).toBe('book')
    expect(c.Status).toBe('read error')
    expect(c.Entry).toEqual([
      { Name_2: 'The protagonist does not go down the mountain', Class: 'decision making', Source_2: 'Finalize/volume01/0001-Beginning.md', FullTextLocation: 'book memory/The protagonist does not go down the mountain.md' },
    ])
    const text = renderMemoryCatalog(c, 'When choosing a book')
    expect(text).toContain('- The protagonist does not go down the mountain - (Missing description)|class:decision making')
    expect(text).toContain('book memory/style of writing.md')
    expect(text).toContain('Preview upgrade')
    expect(text).not.toContain('Chapter 3: Don\'t leave the mountain gate until now')
  })

  it('Index failure:New/Delete/Change nameafternot rebuiltIndex,StatusStandard invalidandColumnoutdifference,old entryStillreadable', () => {
    const ws = mkDir('webnovel-catalog-')
    writeAuthorMemory(ws, { Name_2: 'A', Description: 'A description', Class: 'decision making', Label: ['x'], Source_2: 'conversation', Text_2: 'a' })
    const dir = path.join(ws, 'study room', 'author memory')
    fs.renameSync(path.join(dir, 'A.md'), path.join(dir, 'B.md'))
    const c = readAuthorMemoryCatalog(ws)
    expect(c.Status).toBe('Index failure')
    expect(c.Question.join(';')).toContain('IndexNot yetreceiverecord:B.md')
    expect(c.Question.join(';')).toContain('Indexpoint todoes not existfiles:A.md')
    expect(c.Entry.map((e) => e.FullTextLocation)).toEqual(['study room/author memory/B.md'])
    expect(renderMemoryCatalog(c, 'At the beginning of the session')).toContain('Index failure:')
    fs.unlinkSync(path.join(dir, 'Index.md'))
    const noIndex = readAuthorMemoryCatalog(ws)
    expect(noIndex.Status).toBe('Index failure')
    expect(noIndex.Question.join(';')).toContain('Index file does not exist')
  })

  it('Read error: If the entry file is broken, report it clearly. The remaining entries will be listed as listed without forging descriptions.', () => {
    const ws = mkDir('webnovel-catalog-')
    writeAuthorMemory(ws, { Name_2: 'Good article', Description: 'good description', Class: 'decision making', Label: ['x'], Source_2: 'conversation', Text_2: 'a' })
    const dir = path.join(ws, 'study room', 'author memory')
    fs.writeFileSync(path.join(dir, 'Bad strip.md'), '---\nName: [\n---\nText', 'utf-8')
    const c = readAuthorMemoryCatalog(ws)
    expect(c.Status).toBe('read error')
    expect(c.Question.join(';')).toContain('Parsing failed:study room/author memory/Bad strip.md')
    expect(c.Entry.map((e) => e.Name_2)).toEqual(['Good article'])
    const text = renderMemoryCatalog(c, 'At the beginning of the session')
    expect(text).toContain('Read error:')
    expect(text).toContain('- Good article - good description')
  })
})
