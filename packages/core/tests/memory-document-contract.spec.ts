import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { parseDocument, serializeDocument } from '../src/repo/frontmatter'
import { MEMORY_KINDS } from '../src/repo/paths'
import { removeSync } from '../src/repo/remove'
import { queryMemory } from '../src/ledger'
import { bookMemoryOps, listBookMemoryEntries, rebuildBookMemoryIndex, writeBookMemory } from '../src/memory/book'
import { readAuthorMemoryCatalog, readBookMemoryCatalog } from '../src/memory/catalog'
import { listAuthorMemory, writeAuthorMemory } from '../src/memory/author'
import { MemoryWriteError } from '../src/memory/write'

const temporary = fs.realpathSync.native(os.tmpdir())
let root: string
beforeEach(() => {
  root = fs.mkdtempSync(path.join(temporary, 'webnovel-memory-contract-'))
  fs.mkdirSync(path.join(root, 'BookMemory'))
})
afterEach(() => {
  if (path.dirname(root) !== temporary || !path.basename(root).startsWith('webnovel-memory-contract-')) throw new Error('Unexpected fixture path')
  removeSync(root)
})

const input = { Class: 'decision making' as const, Name_2: 'New entry', Source_2: 'conversation', RecordOfDecision: 'Author approval', Text_2: 'Keep the protagonist\'s choice.' }
function put(name: string, text: string): void { fs.writeFileSync(path.join(root, 'BookMemory', name), text, 'utf8') }
function snapshot(): Record<string, string> {
  return Object.fromEntries(fs.readdirSync(path.join(root, 'BookMemory')).sort().map(name => [name, fs.readFileSync(path.join(root, 'BookMemory', name), 'utf8')]))
}
function putGood(): void {
  put('good entry.md', serializeDocument({ Name_2: 'good entry', Class: 'style of writing' }, 'Does not enter the body of the table of contents.'))
}
const invalidShapes = [
  { name: 'Unknown class.md', fields: { Class: 'Unknown category' } },
  { name: 'Empty class.md', fields: { Class: null } },
  { name: 'Numbers.md', fields: { Class: 42 } },
  { name: 'Array class.md', fields: { Class: ['style of writing'] } },
  { name: 'Object class.md', fields: { Class: { Value: 'style of writing' } } },
  { name: 'Missing category.md', fields: { Name_2: 'Missing category' } },
  { name: 'style of writing.md', fields: { Class: null } },
  { name: 'decision making.md', fields: { Class: 'Unknown category' } },
  { name: 'dialogue.md', fields: { Class: 42 } },
  { name: 'inspiration.md', fields: { Class: ['inspiration'] } },
] satisfies readonly { name: string; fields: Record<string, unknown> }[]

describe('book memory document shape is shared by real consumers and writers', () => {
  it.each(invalidShapes)('keeps good entries and reports invalid shape $name without writes', ({ name, fields }) => {
    putGood()
    put(name, serializeDocument(fields, 'Text that cannot be masked in the old format.'))
    put('Index.md', `- [good entry](good entry.md)
- [bad entry](${name})\n`)
    const before = snapshot()
    const queried = queryMemory(root)
    expect(queried).toMatchObject({ ok: false, kind: 'parse-error', file: `book memory/${name}` })
    expect(queried.entries.map(entry => entry.Name_2)).toEqual(['good entry'])
    const catalog = readBookMemoryCatalog(root)
    expect(catalog.Status).toBe('read error')
    expect(catalog.Question.join(';')).toContain(`book memory/${name}`)
    expect(catalog.Entry.map(entry => entry.Name_2)).toEqual(['good entry'])
    expect(() => listBookMemoryEntries(root)).toThrow(`book memory/${name}`)
    expect(snapshot()).toEqual(before)
  })

  it.each(invalidShapes)('does not claim an all-invalid catalog is normal or empty: $name', ({ name, fields }) => {
    put(name, serializeDocument(fields, 'Original text.'))
    const before = snapshot()
    expect(readBookMemoryCatalog(root)).toMatchObject({ Status: 'read error', Entry: [] })
    expect(snapshot()).toEqual(before)
  })

  it.each(invalidShapes)('rejects write planning, writing and index rebuild before changing files: $name', ({ name, fields }) => {
    putGood()
    put(name, serializeDocument(fields, 'The original text must be retained.'))
    put('Index.md', '# original index\n')
    const before = snapshot()
    expect(() => bookMemoryOps(root, [input])).toThrow(MemoryWriteError)
    expect(snapshot()).toEqual(before)
    expect(writeBookMemory(root, input)).toMatchObject({ ok: false, reason: expect.stringContaining(`book memory/${name}`) })
    expect(snapshot()).toEqual(before)
    expect(() => rebuildBookMemoryIndex(root)).toThrow(`book memory/${name}`)
    expect(snapshot()).toEqual(before)
  })

  it.each(MEMORY_KINDS)('accepts current %s entries without requiring optional historical fields', kind => {
    put('minimal entry.md', serializeDocument({ Class: kind }, 'class:Nometadata\nText fidelity.'))
    const before = snapshot()
    expect(queryMemory(root).entries).toMatchObject([{ Class: kind, Name_2: 'minimal entry', Text_2: 'class:Nometadata\nText fidelity.\n' }])
    expect(listBookMemoryEntries(root)).toMatchObject([{ Class: kind, Name_2: 'minimal entry', Source_2: '', Status: '' }])
    expect(readBookMemoryCatalog(root)).toMatchObject({ Status: 'Index failure', Entry: [{ Class: kind, Name_2: 'minimal entry' }] })
    expect(snapshot()).toEqual(before)
    expect(rebuildBookMemoryIndex(root)).toBe('book memory/Index.md')
    expect(readBookMemoryCatalog(root).Status).toBe('normal')
    expect(snapshot()['minimal entry.md']).toBe(before['minimal entry.md'])
  })

  it('refuses writes while populated legacy memory remains and preserves all source bytes', () => {
    const empty = '# style of writing\n'
    const populated = '# decision making\n\n## old conclusion\nStatus:Confirmed\n### Text\nold text.\n'
    put('style of writing.md', empty)
    put('decision making.md', populated)
    const before = snapshot()
    expect(writeBookMemory(root, input).ok).toBe(false)
    expect(queryMemory(root)).toMatchObject({ ok: false, kind: 'parse-error', entries: [] })
    expect(readBookMemoryCatalog(root).Status).toBe('read error')
    expect(() => listBookMemoryEntries(root)).toThrow('old format')
    expect(() => rebuildBookMemoryIndex(root)).toThrow('old format')
    expect(snapshot()).toEqual(before)
  })

  it('does not mistake shape classification for validation of legacy section contents', () => {
    put('style of writing.md', '# style of writing\n## bad old entry\nStatus:Confirmed\nStatus:candidate\n')
    expect(queryMemory(root)).toMatchObject({ ok: false, kind: 'parse-error' })
    expect(readBookMemoryCatalog(root)).toMatchObject({ Status: 'read error', Entry: [] })
    expect(() => listBookMemoryEntries(root)).toThrow('old format')
  })

  it('preserves extensions and omitted fields through update, exact retry and stale-input rejection', () => {
    expect(writeBookMemory(root, { ...input, Description: 'Choices in this book', Label: ['Protagonist'] }).ok).toBe(true)
    const file = path.join(root, 'BookMemory', `${input.Name_2}.md`)
    const parsed = parseDocument(fs.readFileSync(file, 'utf8'))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const original = serializeDocument({ ...parsed.data.fields, Expand_2: { AuthorValue: 7 }, GenerateModule: 'AuthorSHandModification' }, parsed.data.body)
    fs.writeFileSync(file, original, 'utf8')
    const update = { ...input, Operation: 'update' as const, OriginalText: original, Text_2: 'Preserves the protagonist\'s choice and also allows for long-term exceptions.' }
    expect(writeBookMemory(root, update)).toMatchObject({ ok: true, changed: true, updated: true })
    const updated = fs.readFileSync(file, 'utf8')
    const result = parseDocument(updated)
    expect(result.ok && result.data.fields).toMatchObject({ Description: 'Choices in this book', Label: ['Protagonist'], Expand_2: { AuthorValue: 7 }, GenerateModule: 'AuthorSHandModification' })
    expect(queryMemory(root, { Class: 'decision making' }).entries).toMatchObject([{ Name_2: input.Name_2, Text_2: `${update.Text_2}\n` }])
    expect(readBookMemoryCatalog(root)).toMatchObject({ Status: 'normal', Entry: [{ Name_2: input.Name_2, Description: 'Choices in this book', Label: ['Protagonist'] }] })
    expect(listBookMemoryEntries(root)).toMatchObject([{ Name_2: input.Name_2, Description: 'Choices in this book', Text_2: `${update.Text_2}\n` }])
    const beforeRetry = snapshot()
    expect(writeBookMemory(root, update)).toMatchObject({ ok: true, changed: false, updated: true })
    expect(snapshot()).toEqual(beforeRetry)
    expect(writeBookMemory(root, { ...update, Text_2: 'Another modification using the old original text.' })).toMatchObject({ ok: false, reason: expect.stringContaining('The original text has changed') })
    expect(snapshot()).toEqual(beforeRetry)
  })

  it('does not apply the book-only shape contract to author documents', () => {
    const directory = path.join(root, 'study room', 'author memory')
    fs.mkdirSync(directory, { recursive: true })
    const old = serializeDocument({ Name_2: 'OldAuthorEntries', Class: null }, 'Original text by the author is available.')
    const missing = serializeDocument({ Name_2: 'Uncategorized author entry' }, 'Author\'s old records.')
    fs.writeFileSync(path.join(directory, 'Old author entries.md'), old, 'utf8')
    fs.writeFileSync(path.join(directory, 'Uncategorized author entry.md'), missing, 'utf8')
    expect(readAuthorMemoryCatalog(root)).toMatchObject({ Status: 'Index failure', Question: ['Index file does not exist, directory listed by entry file'] })
    expect(listAuthorMemory(root)).toHaveLength(2)
    expect(writeAuthorMemory(root, { Name_2: 'Cross-book preference', Description: 'Author preference', Class: 'style of writing', Source_2: 'conversation', Text_2: 'Restrained narrative is used across the books.' }).ok).toBe(true)
    expect(readAuthorMemoryCatalog(root).Status).toBe('normal')
    expect(fs.readFileSync(path.join(directory, 'Old author entries.md'), 'utf8')).toBe(old)
    expect(fs.readFileSync(path.join(directory, 'Uncategorized author entry.md'), 'utf8')).toBe(missing)
  })
})
