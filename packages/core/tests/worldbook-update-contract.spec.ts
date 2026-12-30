import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { syncBuiltinESMExports } from 'node:module'
import {
  parseDocument, parseWorldbookHistory, planSettlement, prepareEntry, serializeDocument,
  writeBatchAtomic, writeEntry, type WorldbookEntryInput,
} from '../src'
import { removeSync } from '../src/repo/remove'

const temporary = fs.realpathSync.native(os.tmpdir())
const entry = 'world book/Profile/Lin Zhou.md'
const base = { Type: 'Characters', Nature: 'Plan_2', Status: 'Confirmed', Source_2: 'Dialogue and co-creation' } as const
const extension = { Version: 4, ParentVersion: 3, SourceSnapshot: null, SourceCited: ['world book/world rules/ferry.md@2'], AuthorSNote: { LeaveBlank: null }, Alias: ['small boat', 'boatman'] }
let root: string
beforeEach(() => { root = fs.mkdtempSync(path.join(temporary, 'webnovel-worldbook-update-')) })
afterEach(() => {
  vi.restoreAllMocks()
  syncBuiltinESMExports()
  if (path.dirname(root) !== temporary || !path.basename(root).startsWith('webnovel-worldbook-update-')) throw new Error('Unexpected fixture path')
  removeSync(root)
})

function put(text: string): void {
  fs.mkdirSync(path.dirname(path.join(root, entry)), { recursive: true })
  fs.writeFileSync(path.join(root, entry), text, 'utf8')
}
function prepare(fields: WorldbookEntryInput = {}) { return prepareEntry(root, 'Profile', 'Lin Zhou', fields) }
function raw() { return fs.readFileSync(path.join(root, entry), 'utf8') }
function settle(chapter = 3, mode: 'Append' | 'Correction' = 'Append'): string {
  fs.mkdirSync(path.dirname(path.join(root, entry)), { recursive: true })
  const dir = path.join(root, 'Draft area/Final preparation/test')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'change of facts.md'), '# change of facts\n## Profile\n### Lin Zhou\nkeepferry.\n', 'utf8')
  const key = { Volume: 1, Chapter: chapter, ChapterName: 'Shoudu' }
  const plan = planSettlement(root, dir, { Chapter_2: key, Approve: true, RecordOfDecision: 'test approval' }, key, mode)
  if (!plan.ok) throw new Error(plan.reason)
  writeBatchAtomic(root, plan.ops)
  return raw()
}

describe('worldbook typed partial input and preservation', () => {
  it('declares a closed input type, separate from persisted extension fields', () => {
    expectTypeOf<keyof WorldbookEntryInput>().toEqualTypeOf<'Type' | 'Nature' | 'Status' | 'Source_2' | 'Alias' | 'Text_2'>()
    expectTypeOf<WorldbookEntryInput['Nature']>().toEqualTypeOf<'Plan_2' | 'Facts' | undefined>()
  })

  it('prepares new plans without writing; synchronous writer reuses the preparation', () => {
    const op = prepare({ ...base, Alias: 'small boat' })
    expect(fs.readdirSync(root)).toEqual([])
    expect(parseDocument(op.content)).toMatchObject({ ok: true, data: { fields: { ...base, Name_2: 'Lin Zhou', Alias: 'small boat' }, body: '# Lin Zhou\n' } })
    writeEntry(root, 'Profile', 'Lin Zhou', { ...base, Alias: 'small boat' })
    expect(raw()).toBe(op.content)
  })

  it.each(['Type', 'Nature', 'Status', 'Source_2'] as const)('requires %s for creation, not for a partial update', key => {
    const fields: WorldbookEntryInput = { ...base, [key]: undefined }
    expect(() => prepare(fields)).toThrow(new RegExp(`${key}Required`))
    expect(fs.readdirSync(root)).toEqual([])
    put(serializeDocument({ Name_2: 'Lin Zhou', ...base }, 'Original text'))
    expect(parseDocument(prepare({ Text_2: 'NewText' }).content)).toMatchObject({ ok: true, data: { fields: { [key]: base[key] } } })
  })

  it.each([null, {}, { Hash: 'abc', Version: 2 }])('preserves source snapshots and extensions on body updates: %j', snapshot => {
    const fields = { Name_2: 'Lin Zhou', ...base, ...extension, SourceSnapshot: snapshot }
    const before = serializeDocument(fields, 'Original text')
    put(before)
    const op = prepare({ Text_2: 'New text\nSource:Textinnote\n' })
    expect(parseDocument(op.content)).toEqual({ ok: true, data: { fields, body: 'New text\nSource:Textinnote\n' } })
    expect(raw()).toBe(before)
  })

  it('does not synthesize omitted source/version fields', () => {
    put(serializeDocument({ Name_2: 'Lin Zhou', ...base }, 'OriginalText'))
    const doc = parseDocument(prepare({ Text_2: 'rewrite' }).content)
    expect(doc.ok && doc.data.fields).toEqual({ Name_2: 'Lin Zhou', ...base })
  })

  it.each(['', 'Original text without end line break', 'Original text\r\n\r\n  \r\n', '~~~md\r\n### facts@No.0009Chapter\r\n~~~\r\n'])('field-only updates retain exact raw prose: %j', body => {
    const before = '\uFEFF' + serializeDocument({ Name_2: 'Lin Zhou', ...base, ...extension }, '').replace(/\n/g, '\r\n').replace(/\r\n$/, '') + body
    put(before)
    const op = prepare({ Alias: 'ferryman' })
    expect(op.content.slice(op.content.indexOf('\n---\n') + 5)).toBe(body)
    expect(parseDocument(op.content)).toMatchObject({ ok: true, data: { fields: { ...extension, Alias: 'ferryman' } } })
    expect(raw()).toBe(before)
  })

  it('empty alias and empty prose are values, not field deletion; same content retains original bytes', () => {
    const before = '\uFEFF' + serializeDocument({ Name_2: 'Lin Zhou', ...base, ...extension }, 'Original text\n').replace(/\n/g, '\r\n') + '\r\n'
    put(before)
    expect(prepare().content).toBe(before)
    expect(prepare({ Text_2: 'Original text\n\n' }).content).toBe(before)
    const cleared = prepare({ Alias: '', Text_2: '' })
    expect(parseDocument(cleared.content)).toMatchObject({ ok: true, data: { fields: { Alias: '' }, body: '\n' } })
    put(cleared.content)
    expect(prepare({ Alias: '', Text_2: '' }).content).toBe(cleared.content)
  })

  it.each([
    { Alias: null }, { Alias: ['small boat'] }, { Source_2: null }, { Source_2: 23 }, { Source_2: '' }, { Type: ' ' },
    { Text_2: null }, { Text_2: ['Text_2'] }, { Nature: 'Already a fact' }, { Status: 'In progress' },
    { Type: 'characters\nnature:facts' }, { Alias: 'small boat\rboatman' }, { BothPartiesToTheRelationship: ['Lin Zhou', 'Shen Qing'] },
    { SourceSnapshot: undefined }, { Name_2: 'Shen Qing' },
  ])('rejects invalid or unmanaged inputs without changing bytes: %j', fields => {
    const before = serializeDocument({ Name_2: 'Lin Zhou', ...base }, 'OriginalText')
    put(before)
    expect(() => prepare(fields as unknown as WorldbookEntryInput)).toThrow()
    expect(raw()).toBe(before)
  })
})

describe('worldbook history and fact write boundaries', () => {
  it('updates the plan head after real settlement without changing any appended bytes', () => {
    put(serializeDocument({ Name_2: 'Lin Zhou', ...base, ...extension }, 'Future plans.'))
    settle(3)
    const before = settle(8).replace(/\n/g, '\r\n') + '\r\n  '
    put(before)
    const tail = before.slice(before.indexOf('### facts@No.0003Chapter'))
    const op = prepare({ Text_2: 'new plan.\n~~~md\n### facts@No.0009Chapter\nSource:thisinsideonlyYesExample\n~~~', Alias: 'ferryman' })
    expect(op.content.endsWith(tail)).toBe(true)
    expect(parseWorldbookHistory(op.content)).toMatchObject({ ok: true, data: {
      Field: { ...extension, Version: 6, ParentVersion: 5, Alias: 'ferryman', Nature: 'Plan_2', Source_2: base.Source_2 },
      Append: [{ Chapter: 3, Source_2: 'Finalize/volume01/0003-Shoudu.md', Text_2: 'Hold the ferry.' }, { Chapter: 8, Source_2: 'Finalize/volume01/0008-Shoudu.md', Text_2: 'Hold the ferry.' }],
    } })
    expect(raw()).toBe(before)
    put(op.content)
    expect(prepare({ Text_2: 'new plan.\n~~~md\n### facts@No.0009Chapter\nSource:thisinsideonlyYesExample\n~~~', Alias: 'ferryman' }).content).toBe(op.content)
    const metadataOnly = prepare({ Status: 'Tentative' }).content
    expect(metadataOnly.slice(metadataOnly.indexOf('\n---\n') + 5)).toBe(op.content.slice(op.content.indexOf('\n---\n') + 5))
  })

  it.each(['new plan\n```', 'new plan\n~~~markdown', '### facts@No.0002Chapter\nfake facts'])('rejects changed history boundaries: %j', body => {
    put(serializeDocument({ Name_2: 'Lin Zhou', ...base }, 'old plan'))
    const before = settle()
    expect(() => prepare({ Text_2: body })).toThrow(/facts.*border/)
    expect(raw()).toBe(before)
  })

  it('rejects direct new facts, plan-to-fact conversion and injected facts', () => {
    expect(() => prepare({ ...base, Nature: 'Facts' })).toThrow(/Finalized and archived/)
    expect(() => prepare({ ...base, Text_2: '### facts@No.0001Chapter\nfalsify facts' })).toThrow(/facts.*border/)
    put(prepare({ ...base }).content)
    expect(() => prepare({ Nature: 'Facts' })).toThrow(/Finalized and archived/)
  })

  it.each(['```md\nExample', '~~~\nExample'])('does not let unfinished plan fences swallow future settled facts: %j', body => {
    expect(() => prepare({ ...base, Text_2: body })).toThrow(/facts.*border/)
    // A pre-fix file may already hide real settlement appends; do not erase them to repair prose.
    put(serializeDocument({ Name_2: 'Lin Zhou', ...base }, body))
    const before = settle()
    expect(parseWorldbookHistory(before)).toMatchObject({ ok: true, data: { UnclosedFence: true, Append: [] } })
    expect(() => prepare({ Text_2: 'Replace first paragraph' })).toThrow(/The old fence is not closed/)
    expect(raw()).toBe(before)
  })

  it('protects settled facts, including metadata; true no-op is allowed and retcon still works', () => {
    const before = settle()
    expect(prepare().content).toBe(before)
    expect(prepare({ Text_2: 'Hold the ferry.' }).content).toBe(before)
    for (const fields of [{ Text_2: 'rewrite the facts' }, { Alias: 'small boat' }, { Source_2: 'conversation' }, { Nature: 'Plan_2' }] as const) {
      expect(() => prepare(fields)).toThrow(/Correction\/Eat books/)
      expect(raw()).toBe(before)
    }
    const corrected = settle(8, 'Correction')
    expect(parseWorldbookHistory(corrected)).toMatchObject({ ok: true, data: { Field: { Nature: 'Facts', Version: 2 }, FirstParagraph: 'Hold the ferry.' } })
  })

  it('keeps a corrected plan head factual after the next settlement append', () => {
    put(prepare({ ...base, Text_2: 'original plan' }).content)
    const corrected = settle(3, 'Correction')
    expect(parseDocument(corrected)).toMatchObject({ ok: true, data: { fields: { Nature: 'Facts', GenerateModule: 'CompensationForEatingBooks' } } })
    expect(() => prepare({ Text_2: 'Corrected facts must not be overwritten' })).toThrow(/Correction\/Eat books/)
    const appended = settle(8)
    expect(parseDocument(appended)).toMatchObject({ ok: true, data: { fields: { Nature: 'Facts', GenerateModule: 'Facts settled' } } })
    expect(() => prepare({ Text_2: 'Still not allowed to overwrite' })).toThrow(/Correction\/Eat books/)
    expect(raw()).toBe(appended)
  })

  it('protects an evidenced old correction marker and retains fact ownership on its next append', () => {
    const before = serializeDocument({ Name_2: 'Lin Zhou', ...base, GenerateModule: 'CompensationForEatingBooks' }, 'Facts previously corrected.')
    put(before)
    expect(prepare().content).toBe(before)
    expect(() => prepare({ Text_2: 'new plan' })).toThrow(/Correction\/Eat books/)
    const appended = settle(8)
    expect(parseDocument(appended)).toMatchObject({ ok: true, data: { fields: { Nature: 'Facts', GenerateModule: 'Facts settled' } } })
    expect(appended).toContain('Facts previously corrected.')
    expect(() => prepare({ Alias: 'new alias' })).toThrow(/Correction\/Eat books/)
  })
})

describe('worldbook reads fail closed before preparing content', () => {
  it.each(['---\nName: [\n---\nText', '---\nName: Lin Zhou\nName: Shen Qing\n---\nText', '---\nName: Shen Qing\n---\nText', '---\nnature: false value\n---\nText', '---\nStatus: damage value\n---\nText'])('retains invalid existing metadata: %j', text => {
    put(text)
    expect(() => prepare(base)).toThrow()
    expect(raw()).toBe(text)
  })

  it('rejects directories, non-directory parents and read failures rather than treating them as new', () => {
    fs.mkdirSync(path.join(root, entry), { recursive: true })
    expect(() => prepare(base)).toThrow(/independent ordinary file/)
    fs.rmdirSync(path.join(root, entry))
    fs.rmdirSync(path.dirname(path.join(root, entry)))
    fs.writeFileSync(path.dirname(path.join(root, entry)), 'Not a directory')
    expect(() => prepare(base)).toThrow(/Directory/)
    fs.unlinkSync(path.dirname(path.join(root, entry)))
    put(serializeDocument({ Name_2: 'Lin Zhou', ...base }, 'Reserve'))
    const read = fs.readFileSync
    vi.spyOn(fs, 'readFileSync').mockImplementation((...args: Parameters<typeof fs.readFileSync>) => {
      if (String(args[0]) === path.join(root, entry)) throw Object.assign(new Error('denied'), { code: 'EACCES' })
      return read(...args)
    })
    syncBuiltinESMExports()
    expect(() => prepare({ Text_2: 'update' })).toThrow('denied')
  })

  it('rejects hardlinks before reading content', () => {
    const original = path.join(root, 'Author\'s original.md')
    fs.writeFileSync(original, serializeDocument({ Name_2: 'Lin Zhou', ...base }, 'Link to original text'))
    fs.mkdirSync(path.dirname(path.join(root, entry)), { recursive: true })
    fs.linkSync(original, path.join(root, entry))
    expect(() => prepare()).toThrow(/independent ordinary file/)
    expect(fs.readFileSync(original, 'utf8')).toContain('Link to original text')
  })

  it('rejects linked parents, inside or outside the book, without reading their content', () => {
    const module = path.join(root, 'world book/Profile')
    fs.mkdirSync(path.dirname(module), { recursive: true })
    for (const dest of [root, temporary]) {
      fs.symlinkSync(dest, module, process.platform === 'win32' ? 'junction' : 'dir')
      try { expect(() => prepare(base)).toThrow(/link|escape/) }
      finally { fs.unlinkSync(module) }
    }
  })
})
