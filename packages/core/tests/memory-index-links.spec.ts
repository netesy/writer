import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { createRequire } from 'node:module'
import { removeSync } from '../src/repo/remove'
import { readAuthorMemoryCatalog, readBookMemoryCatalog } from '../src/memory/catalog'
import { bookMemoryOps, rebuildBookMemoryIndex, writeBookMemory } from '../src/memory/book'
import { writeAuthorMemory } from '../src/memory/author'
import { MemoryWriteError } from '../src/memory/write'
import { planSettlement } from '../src/settlement'
import { paths } from '../src/repo/paths'
import { parseDocument, serializeDocument } from '../src/repo/frontmatter'
import { memoryIndexLink, memoryIndexText, parseMemoryIndexLinks } from '../src/repo/memory-index-links'

const temporary = fs.realpathSync.native(os.tmpdir())
let root: string
beforeEach(() => { root = fs.mkdtempSync(path.join(temporary, 'webnovel-memory-links-')) })
afterEach(() => {
  if (path.dirname(root) !== temporary || !path.basename(root).startsWith('webnovel-memory-links-')) throw new Error('Unexpected fixture path')
  removeSync(root)
})

const input = (name: string) => ({ Class: 'decision making' as const, Name_2: name, Source_2: 'conversation', RecordOfDecision: 'Author approval', Description: 'Keep confirmed selections', Text_2: `About${name}independent decision.` })
const indexPath = () => path.join(root, 'BookMemory', 'Index.md')
function snapshot(): Record<string, string> {
  const directory = path.join(root, 'BookMemory')
  return Object.fromEntries(fs.readdirSync(directory).sort().map(name => [name, fs.readFileSync(path.join(directory, name), 'utf8')]))
}
const encoded = (name: string) => encodeURIComponent(`${name}.md`).replace(/[!'()*]/g, character => `%${character.charCodeAt(0).toString(16).toUpperCase()}`)

interface MarkdownToken {
  readonly type: string
  attrGet(name: string): string | null
}
const MarkdownIt = createRequire(new URL('../../bundle/package.json', import.meta.url))('markdown-it') as new () => {
  parseInline(text: string, environment: object): readonly { readonly children: readonly MarkdownToken[] }[]
}

describe('memory index filenames roundtrip through actual writers and catalogs', () => {
  it.each(['plan(alternative)', 'plan[alternative]', 'plan]alternative', 'plan#alternative', 'plan%alternative', 'plan alternative', 'plan😀[alternative]%41', 'Name.md) - another', 'plan(not closed', 'plan](', 'A&B'])('keeps the exact legal filename %s in a usable link', name => {
    expect(writeBookMemory(root, input(name))).toMatchObject({ ok: true, changed: true, relPath: `book memory/${name}.md` })
    const before = snapshot()
    expect(readBookMemoryCatalog(root)).toMatchObject({ Status: 'normal', Question: [], Entry: [{ Name_2: name, FullTextLocation: `book memory/${name}.md` }] })
    expect(before['Index.md']).toContain(`](<./${encoded(name)}>)`)
    expect(snapshot()).toEqual(before)
    expect(writeBookMemory(root, input(name))).toMatchObject({ ok: true, changed: false })
    expect(snapshot()).toEqual(before)
  })

  it('leaves ordinary existing English index lines byte-compatible', () => {
    expect(writeBookMemory(root, input('Normal entry')).ok).toBe(true)
    expect(fs.readFileSync(indexPath(), 'utf8')).toBe('# Book memory index\n\n- [Normal entry](Normal entry.md) - Keep confirmed selections|class:decision making|Source:conversation\n')
    expect(readBookMemoryCatalog(root).Status).toBe('normal')
  })

  it.each([
    ['plan(alternative)', '- [old entry](plan(alternative).md) - old description\n'],
    ['plan[alternative]', '- [old label[inner layer]](plan[alternative].md) - old description\n'],
    ['plan#alternative', '- [old entry](plan#alternative.md)\n'],
    ['%41', '- [old entry](%41.md)\n'],
    ['plan alternative', '- [old entry](plan alternative.md)\n'],
    ['plan)alternative', '- [old entry](plan)alternative.md) - old description\n'],
    ['plan(alternative', '- [old entry](plan(alternative.md) - old description\n'],
  ])('rejects legacy raw destination %s without rewriting it', (name, line) => {
    expect(writeBookMemory(root, input(name)).ok).toBe(true)
    fs.writeFileSync(indexPath(), `# original index
${line}`, 'utf8')
    const before = snapshot()
    expect(readBookMemoryCatalog(root)).toMatchObject({ Status: 'read error' })
    expect(snapshot()).toEqual(before)
  })

  it('keeps literal percent filenames distinct from decoded-looking siblings', () => {
    for (const name of ['A', '%41', 'a b', 'a%20b']) expect(writeBookMemory(root, input(name)).ok).toBe(true)
    expect(readBookMemoryCatalog(root).Status).toBe('normal')
    fs.writeFileSync(indexPath(), '- [old entry](%41.md)\n- [old entry](a%20b.md)\n', 'utf8')
    const before = snapshot()
    const catalog = readBookMemoryCatalog(root)
    expect(catalog.Status).toBe('read error')
    expect(catalog.Question.join(';')).toContain('Failed to parse index')
    expect(snapshot()).toEqual(before)
  })

  it('does not reinterpret a deleted legacy percent filename as an existing sibling', () => {
    expect(writeBookMemory(root, input('A')).ok).toBe(true)
    fs.writeFileSync(indexPath(), '- [old entry](%41.md)\n', 'utf8')
    const before = snapshot()
    const catalog = readBookMemoryCatalog(root)
    expect(catalog.Status).toBe('read error')
    expect(catalog.Question.join(';')).toContain('Failed to parse index')
    expect(snapshot()).toEqual(before)
  })

  it('does not let an encoded percent filename cover its decoded-looking sibling', () => {
    for (const name of ['A', '%41']) expect(writeBookMemory(root, input(name)).ok).toBe(true)
    fs.writeFileSync(indexPath(), '- [Coding entry](<./%2541.md>)\n', 'utf8')
    const catalog = readBookMemoryCatalog(root)
    expect(catalog.Status).toBe('Index failure')
    expect(catalog.Question).toEqual(['IndexNot yetreceiverecord:A.md'])
    fs.unlinkSync(path.join(root, 'BookMemory', '%41.md'))
    expect(readBookMemoryCatalog(root).Question).toContain('Indexpoint todoes not existfiles:%41.md')
  })

  it('uses the same safe links for authors without changing memory ownership', () => {
    const name = 'Author(exception)[A]%'
    expect(writeAuthorMemory(root, input(name))).toMatchObject({ ok: true, changed: true, relPath: `study room/author memory/${name}.md` })
    expect(readAuthorMemoryCatalog(root)).toMatchObject({ Belong: 'Author', Status: 'normal', Question: [], Entry: [{ Name_2: name, FullTextLocation: `study room/author memory/${name}.md` }] })
    expect(fs.existsSync(path.join(root, 'BookMemory'))).toBe(false)
    expect(fs.readFileSync(path.join(root, 'study room', 'author memory', 'Index.md'), 'utf8')).toContain(`](<./${encoded(name)}>)`)
  })

  it('keeps link-like descriptive text on one row without changing stored metadata', () => {
    const request = { ...input('Normal entry'), Description: 'Aboutnote.md) - [Sample]decision', Source_2: 'conversation\n- [pseudo-entry](Error.md) - Keep the original text' }
    expect(writeBookMemory(root, request).ok).toBe(true)
    const file = path.join(root, 'BookMemory', 'Normal entry.md')
    const original = fs.readFileSync(file, 'utf8')
    const parsed = parseDocument(original)
    expect(parsed).toMatchObject({ ok: true, data: { fields: { Description: request.Description, Source_2: request.Source_2 }, body: `${request.Text_2}\n` } })
    const index = fs.readFileSync(indexPath(), 'utf8')
    expect(index.split('\n').filter(line => line.startsWith('- ['))).toHaveLength(1)
    expect(index).toContain('note.md\\) - \\[Sample\\]')
    expect(index).toContain('Source:conversation - \\[pseudo-entry\\]\\(Error.md\\)')
    expect(readBookMemoryCatalog(root)).toMatchObject({ Status: 'normal', Question: [] })
    expect(fs.readFileSync(file, 'utf8')).toBe(original)
  })

  it('rebuilds unusual display labels without modifying their original document', () => {
    expect(writeBookMemory(root, input('Normal entry')).ok).toBe(true)
    const file = path.join(root, 'BookMemory', 'Normal entry.md')
    const original = serializeDocument({ Name_2: 'Alias.md) - [Sample]\nnext line', Class: 'decision making', Source_2: 'Original value saved' }, 'Keep the text.')
    fs.writeFileSync(file, original, 'utf8')
    rebuildBookMemoryIndex(root)
    const index = fs.readFileSync(indexPath(), 'utf8')
    expect(index).toContain('- [Alias.md\\) - \\[Sample\\] next line](Normal entry.md)')
    expect(readBookMemoryCatalog(root)).toMatchObject({ Status: 'normal', Question: [] })
    expect(fs.readFileSync(file, 'utf8')).toBe(original)
  })

  it('does not add a suffix-based length restriction to existing authored filenames', () => {
    // Keep 100 characters while respecting POSIX's 255-byte filename limit.
    const name = 'A'.repeat(60) + 'a'.repeat(40)
    const directory = path.join(root, 'BookMemory')
    fs.mkdirSync(directory)
    fs.writeFileSync(path.join(directory, `${name}.md`), serializeDocument({ Class: 'decision making', Name_2: name }, 'The original text by the author is available.'), 'utf8')
    fs.writeFileSync(indexPath(), `- ${memoryIndexLink(name, `${name}.md`)}\n`, 'utf8')
    const before = snapshot()
    expect(readBookMemoryCatalog(root)).toMatchObject({ Status: 'normal', Question: [], Entry: [{ Name_2: name, FullTextLocation: `book memory/${name}.md` }] })
    expect(snapshot()).toEqual(before)
  })

  it.each([
    '- [Ambiguity](A.md) - Lost files.md) - old description\n',
    '- [Invalid encoding](<./%ZZ.md>)\n',
    '- [Path out of bounds](<./..%2Fexternal.md>)\n',
  ])('reports malformed or ambiguous index rows instead of accepting a sibling: %s', line => {
    expect(writeBookMemory(root, input('A')).ok).toBe(true)
    fs.writeFileSync(indexPath(), line, 'utf8')
    const before = snapshot()
    const catalog = readBookMemoryCatalog(root)
    expect(catalog).toMatchObject({ Status: 'read error', Entry: [{ Name_2: 'A' }] })
    expect(catalog.Question.join(';')).toContain('Failed to parse index:book memory/Index.md')
    expect(snapshot()).toEqual(before)
  })

  it.each([
    ['Some File Name', '- [Some title](Some File Name.md)\n'],
    ['plan(alternative)', '- [old entry](plan(alternative).md) - old description\n'],
  ])('diagnoses legacy unencoded index target %s with exact line and upgrade guide without writes', (name, line) => {
    expect(writeBookMemory(root, input(name)).ok).toBe(true)
    fs.writeFileSync(indexPath(), `# Book memory index
${line}`, 'utf8')
    const key = { Volume: 1, Chapter: 1, ChapterName: 'Beginning' } as const
    const pkgAbs = path.join(root, paths.PendingPackageCatalog(key.Volume, key.ChapterName))
    fs.mkdirSync(pkgAbs, { recursive: true })
    fs.writeFileSync(path.join(pkgAbs, 'Book layer memory candidate.md'), '# Book layer memory candidate\n\n## decision making\n### Precipitation new\nStatus:candidate\nDescription:Description\nindependentText.\n', 'utf8')
    const before = snapshot()
    const expectedLine = `No.2OKoldIndextargetUneditedcode(${name}.md)`
    const expectedGuide = 'Please check the book warehouse first and preview the entire warehouse upgrade. The index has not been rebuilt.'

    const writeResult = writeBookMemory(root, input('New entry'))
    expect(writeResult).toMatchObject({ ok: false })
    if (!writeResult.ok) {
      expect(writeResult.reason).toContain('memoryIndex parsing failed:book memory/Index.md')
      expect(writeResult.reason).toContain(expectedLine)
      expect(writeResult.reason).toContain(expectedGuide)
    }
    expect(snapshot()).toEqual(before)

    let rebuildError: unknown
    try { rebuildBookMemoryIndex(root) } catch (error) { rebuildError = error }
    expect(rebuildError).toBeInstanceOf(MemoryWriteError)
    expect((rebuildError as Error).message).toContain(expectedLine)
    expect((rebuildError as Error).message).toContain(expectedGuide)
    expect(snapshot()).toEqual(before)

    let opsError: unknown
    try { bookMemoryOps(root, [input('New entry')]) } catch (error) { opsError = error }
    expect(opsError).toBeInstanceOf(MemoryWriteError)
    expect((opsError as Error).message).toContain(expectedLine)
    expect((opsError as Error).message).toContain(expectedGuide)
    expect(snapshot()).toEqual(before)

    const settled = planSettlement(root, pkgAbs, { Chapter_2: key, Approve: true, RecordOfDecision: 'Author approval' }, key)
    expect(settled.ok).toBe(false)
    if (!settled.ok) {
      expect(settled.reason).toContain(expectedLine)
      expect(settled.reason).toContain(expectedGuide)
    }
    expect(snapshot()).toEqual(before)
  })

  it('diagnoses malformed index links with exact line and verification guide without writes', () => {
    expect(writeBookMemory(root, input('A')).ok).toBe(true)
    fs.writeFileSync(indexPath(), '# Book memory index\n- [Invalid encoding](<./%ZZ.md>)\n', 'utf8')
    const before = snapshot()
    const expectedLine = 'No.2Row link is invalid or unclear'
    const expectedGuide = 'Please check the original text first and check the book warehouse. The index has not been rebuilt.'

    const writeResult = writeBookMemory(root, input('New entry'))
    expect(writeResult.ok).toBe(false)
    if (!writeResult.ok) {
      expect(writeResult.reason).toContain('memoryIndex parsing failed:book memory/Index.md')
      expect(writeResult.reason).toContain(expectedLine)
      expect(writeResult.reason).toContain(expectedGuide)
    }
    expect(() => rebuildBookMemoryIndex(root)).toThrow(expectedLine)
    expect(() => rebuildBookMemoryIndex(root)).toThrow(expectedGuide)
    expect(() => bookMemoryOps(root, [input('New entry')])).toThrow(expectedLine)
    expect(() => bookMemoryOps(root, [input('New entry')])).toThrow(expectedGuide)
    expect(snapshot()).toEqual(before)
  })

  it('reports both legacy and malformed index lines together while guiding toward upgrade', () => {
    expect(writeBookMemory(root, input('Some File Name')).ok).toBe(true)
    fs.writeFileSync(indexPath(), '# Book memory index\r\n- [Some title](Some File Name.md)\r\n- [Invalid encoding](<./%ZZ.md>)\r\n', 'utf8')
    const before = snapshot()
    const writeResult = writeBookMemory(root, input('New entry'))
    expect(writeResult.ok).toBe(false)
    if (!writeResult.ok) {
      expect(writeResult.reason).toContain('No.2OKoldIndextargetUneditedcode(Some File Name.md)')
      expect(writeResult.reason).toContain('No.3Row link is invalid or unclear')
      expect(writeResult.reason).toContain('Please check the book warehouse first and preview the entire warehouse upgrade. The index has not been rebuilt.')
    }
    expect(snapshot()).toEqual(before)
  })
})

describe('bounded memory index link grammar', () => {
  it('keeps wiki-only legacy rows distinct from inline links with nested labels', () => {
    expect(parseMemoryIndexLinks('- [[old entry]]|class:style of writing\n')).toEqual({ filenames: [], problems: [] })
    expect(parseMemoryIndexLinks('- [[label]](actual.md) - class:style of writing\n')).toEqual({ filenames: ['actual.md'], problems: [] })
    expect(parseMemoryIndexLinks('- [[label]](<./%ZZ.md>) - class:style of writing\n').problems).toEqual(['No.1Row link is invalid or unclear'])
  })

  it.each(['a`b', 'a``b', 'a`b#c', '`code`', 'x`[y]z'])('renders a real Markdown link for the legal filename %s', name => {
    const filename = `${name}.md`
    const link = memoryIndexLink(name, filename)
    const links = new MarkdownIt().parseInline(link, {})[0]!.children.filter(token => token.type === 'link_open')
    expect(links).toHaveLength(1)
    expect(decodeURIComponent(links[0]!.attrGet('href')!.replace(/^\.\//, ''))).toBe(filename)
    expect(parseMemoryIndexLinks(`- ${link}\n`)).toEqual({ filenames: [filename], problems: [] })
  })

  it.each([
    '<./%2e%2e%2Foutside.md>', '<./dir%2Ffile.md>', '<./dir%5Cfile.md>', '<./C%3Afile.md>', '<./%00file.md>',
    '<./bad%.md>', '<./bad%GG.md>', '<./%C0%AF.md>', '<./has space.md>', '<./has#fragment.md>',
    '<./plain.json>', '<encoded.md>', '../outside.md', 'dir/file.md', 'dir\\file.md', 'C:file.md', 'CON.md', '<./NUL.md>',
  ])('rejects unsafe or malformed destination %s', destination => {
    const result = parseMemoryIndexLinks(`- [Example](${destination})\n`)
    expect(result.filenames).toEqual([])
    expect(result.problems).toEqual(['No.1Row link is invalid or unclear'])
  })

  it('decodes explicit URIs once and keeps legacy percent characters literal', () => {
    expect(parseMemoryIndexLinks('- [old](%41.md)\n- [new](<./%41.md>)\n- [Literal value](<./%2541.md>)\n- [non-path](<./%252F.md>)\n')).toEqual({
      filenames: ['A.md', '%41.md', '%2F.md'], problems: ['No.1Row link is invalid or unclear'],
    })
  })

  it('handles escaped nested labels and ignores headings and non-index prose', () => {
    const label = 'label[Nested](A)\\end\nnext line'
    const link = memoryIndexLink(label, 'actual[target].md')
    expect(parseMemoryIndexLinks(`# Title

- ${link} — ${memoryIndexText('[Description](File.md)')}
Description does not constitute an index
`)).toEqual({ filenames: ['actual[target].md'], problems: [] })
    expect(label).toContain('\n')
  })

  it('validates filename stems, including the existing 100-character contract', () => {
    const maximum = `${'a'.repeat(100)}.md`
    expect(parseMemoryIndexLinks(`- ${memoryIndexLink('maximum name', maximum)}\n`)).toEqual({ filenames: [maximum], problems: [] })
    const excessive = `${'a'.repeat(101)}.md`
    expect(() => memoryIndexLink('Extra long', excessive)).toThrow('The memory index target must be a single legal Markdown file name')
    expect(parseMemoryIndexLinks(`- [Extra long](${excessive})\n`).problems).toHaveLength(1)
  })

  it.each(['../bad.md', 'bad/name.md', 'bad\\name.md', 'bad.json', 'bad.md\n', 'CON.md', 'nul.md', 'COM1.md', '.md'])('refuses unsafe write-side filename %s', filename => {
    expect(() => memoryIndexLink('Name_2', filename)).toThrow('The memory index target must be a single legal Markdown file name')
  })
})
