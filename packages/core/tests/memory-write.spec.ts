import { afterAll, describe, expect, it, vi } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { writeAuthorMemory, writeBookMemory, parseDocument, serializeDocument, readAuthorMemoryCatalog } from '../src/index'
import * as rename from '../src/repo/rename'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
const root = () => { const value = fs.mkdtempSync(path.join(os.tmpdir(), 'memory-write-')); roots.push(value); return value }
afterAll(() => { for (const dir of roots) removeFixtureSync(dir) })
const input = { Name_2: 'limited knowledge boundary', Class: 'decision making' as const, Description: 'Maintain limited perspective', Source_2: 'conversation', Text_2: 'Only describe what the protagonist knows.', RecordOfDecision: 'Confirm' }

describe('conservative memory writing', () => {
  it.each(['author', 'book'] as const)('%s NewNot covered,completelyRepeatwithSameinputTry againNoheavywriteentryorIndex', scope => {
    const dir = root()
    const write = scope === 'book' ? writeBookMemory : writeAuthorMemory
    const folder = scope === 'book' ? 'BookMemory' : 'study room/author memory'
    expect(write(dir, input)).toMatchObject({ ok: true, changed: true })
    const file = path.join(dir, folder, `${input.Name_2}.md`), index = path.join(dir, folder, 'Index.md')
    const before = fs.readFileSync(file, 'utf8'), beforeIndex = fs.readFileSync(index, 'utf8')
    for (const p of [file, index]) fs.utimesSync(p, 1000, 1000)
    expect(write(dir, input)).toMatchObject({ ok: true, changed: false })
    expect(write(dir, { ...input, Name_2: 'Limited knowledge supplement' })).toMatchObject({ ok: true, changed: false, duplicate: true })
    expect(fs.existsSync(path.join(dir, folder, 'Limited knowledge supplement.md'))).toBe(false)
    expect(write(dir, { ...input, Text_2: 'Unauthorized changes to old conclusions.' })).toMatchObject({ ok: false })
    expect(fs.readFileSync(file, 'utf8')).toBe(before)
    expect(fs.readFileSync(index, 'utf8')).toBe(beforeIndex)
    for (const p of [file, index]) expect(fs.statSync(p).mtimeMs).toBe(1_000_000)
  })

  it.each(['author', 'book'] as const)('%s updateCheckold article,ReserveAuthorField,SameCompleteRequestYesTry again', scope => {
    const dir = root(), write = scope === 'book' ? writeBookMemory : writeAuthorMemory
    const folder = scope === 'book' ? 'BookMemory' : 'study room/author memory'
    expect(write(dir, input).ok).toBe(true)
    const file = path.join(dir, folder, `${input.Name_2}.md`)
    const parsed = parseDocument(fs.readFileSync(file, 'utf8'))
    if (!parsed.ok) throw new Error(parsed.detail)
    const original = serializeDocument({ ...parsed.data.fields, GenerateModule: 'AuthorSHandModification', AdditionalConstraints: 'Leave the villain identity blank' }, parsed.data.body)
    fs.writeFileSync(file, original)
    const update = { ...input, Operation: 'update' as const, OriginalText: original.replace(/\n/g, '\r\n'), Text_2: `${input.Text_2}
allowPassLetters indirectly reveal enemy information.` }
    expect(write(dir, { ...update, OriginalText: undefined })).toMatchObject({ ok: false })
    expect(write(dir, update)).toMatchObject({ ok: true, changed: true, updated: true })
    const changed = fs.readFileSync(file, 'utf8')
    const next = parseDocument(changed)
    expect(next.ok && next.data.fields).toMatchObject({ GenerateModule: 'AuthorSHandModification', AdditionalConstraints: 'Leave the villain identity blank' })
    expect(next.ok && next.data.body).toContain(input.Text_2)
    expect(write(dir, update)).toMatchObject({ ok: true, changed: false })
    fs.appendFileSync(file, '\nThe conditions just added by the author.\n')
    expect(write(dir, update)).toMatchObject({ ok: false, reason: expect.stringContaining('The original text has changed') })
    expect(fs.readFileSync(file, 'utf8')).toContain('The conditions just added by the author')
  })

  it('This book is independent of the author\'s scope; the directory of old author entries shows pending verification and original tags', () => {
    const ws = root(), a = path.join(ws, 'Letter A'), b = path.join(ws, 'Book B')
    fs.mkdirSync(a); fs.mkdirSync(b)
    expect(writeBookMemory(a, input).ok).toBe(true)
    expect(writeBookMemory(b, { ...input, Text_2: 'This book uses an omniscient perspective.' }).ok).toBe(true)
    expect(fs.existsSync(path.join(ws, 'study room/author memory'))).toBe(false)
    expect(writeAuthorMemory(ws, { ...input, Label: ['Letter A'] }).ok).toBe(true)
    const file = path.join(ws, 'study room/author memory', `${input.Name_2}.md`)
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/^Scope of application:.*\r?\n/m, ''))
    expect(readAuthorMemoryCatalog(ws).Entry[0]).toMatchObject({ ScopeToBeVerified: true, Label: ['Letter A'] })
    expect(fs.readFileSync(path.join(a, 'BookMemory', `${input.Name_2}.md`), 'utf8')).toContain(input.Text_2)
  })

  it('Linked index rejects write, original entry retained', () => {
    const dir = root(), target = root()
    expect(writeAuthorMemory(dir, input).ok).toBe(true)
    const index = path.join(dir, 'study room/author memory/Index.md')
    const before = fs.readFileSync(path.join(dir, 'study room/author memory', `${input.Name_2}.md`), 'utf8')
    fs.writeFileSync(path.join(target, 'index.md'), 'external index')
    fs.unlinkSync(index); fs.linkSync(path.join(target, 'index.md'), index)
    expect(writeAuthorMemory(dir, { ...input, Name_2: 'Another matter', Text_2: 'Another thing.' })).toMatchObject({ ok: false })
    expect(fs.readFileSync(path.join(target, 'index.md'), 'utf8')).toBe('external index')
    expect(fs.readFileSync(path.join(dir, 'study room/author memory', `${input.Name_2}.md`), 'utf8')).toBe(before)
  })

  it('When the index placement fails, the entries and index are rolled back together.', () => {
    const dir = root()
    expect(writeAuthorMemory(dir, input).ok).toBe(true)
    const index = path.join(dir, 'study room/author memory/Index.md')
    const before = fs.readFileSync(index, 'utf8')
    const original = rename.renameSync
    let injected = false
    const spy = vi.spyOn(rename, 'renameSync').mockImplementation((from, to) => {
      if (!injected && to === index) { injected = true; throw Object.assign(new Error('index replacement failed'), { code: 'EIO' }) }
      return original(from, to)
    })
    try { expect(() => writeAuthorMemory(dir, { ...input, Name_2: 'another decision', Text_2: 'Keep a long-term exception.' })).toThrow() }
    finally { spy.mockRestore() }
    expect(injected).toBe(true)
    expect(fs.readFileSync(index, 'utf8')).toBe(before)
    expect(fs.existsSync(path.join(dir, 'study room/author memory/another decision.md'))).toBe(false)
  })
})
