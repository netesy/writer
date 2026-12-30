import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {
  paths,
  queryMemory,
  rebuildBookMemoryIndex,
  writeBookMemory,
  writeFileAtomic,
  parseDocument,
} from '../src/index'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
function mkDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  roots.push(dir)
  return dir
}
afterAll(() => { for (const root of roots) { try { removeFixtureSync(root) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })

describe('This book remembers every event and file(A10)', () => {
  it('The description is entered into the entry and index, and the existing value is retained if no description is provided later.', () => {
    const root = mkDir('webnovel-memory-description-')
    const input = { Class: 'decision making' as const, Name_2: 'reject inner defense', Source_2: 'conversation', RecordOfDecision: 'Approve', Text_2: 'Do not join the inner guard.' }
    expect(writeBookMemory(root, { ...input, Description: 'Protagonist camp boundary' }).ok).toBe(true)
    const OriginalText = fs.readFileSync(path.join(root, 'book memory/reject inner defense.md'), 'utf8')
    expect(writeBookMemory(root, { ...input, Operation: 'update', OriginalText, Text_2: 'Not joining the inner guard, nor accepting solicitations.' }).ok).toBe(true)
    const doc = parseDocument(fs.readFileSync(path.join(root, 'book memory/reject inner defense.md'), 'utf8'))
    expect(doc.ok && doc.data.fields['Description']).toBe('Protagonist camp boundary')
    expect(fs.readFileSync(path.join(root, 'book memory/Index.md'), 'utf8')).toContain('Protagonist camp boundary|Category: Decision-making')
    expect(writeBookMemory(root, { ...input, Description: 'multiple lines\nDescription' }).ok).toBe(false)
  })
  it('writeafterentryFilesavein,IndexContainstheOK;queryMemory readable', () => {
    const root = mkDir('webnovel-membook-')
    const r = writeBookMemory(root, {
      Class: 'style of writing',
      Name_2: 'RestrainNarrative',
      Text_2: 'Short sentences and less explanatory narration. Example: He didn\'t look back.',
      Source_2: 'Finalize/volume01/0001-opening mission.md',
      RecordOfDecision: 'The author approves the first chapter precipitation',
    })
    expect(r.ok).toBe(true)
    const entryText = fs.readFileSync(path.join(root, 'book memory/restrain narrative.md'), 'utf-8')
    expect(entryText).toContain('Short sentences, less explanatory narration')
    expect(entryText).toContain('Status: Confirmed')
    const indexText = fs.readFileSync(path.join(root, 'book memory/Index.md'), 'utf-8')
    expect(indexText).toContain('[restrain narrative]')
    expect(indexText).toContain('Category: style of writing')

    const q = queryMemory(root, { Class: 'style of writing' })
    expect(q.ok).toBe(true)
    if (q.ok) {
      expect(q.entries.find((entry) => entry.Name_2 === 'RestrainNarrative')?.Text_2).toContain('He didn\'t look back')
      expect(q.entries.find((entry) => entry.Name_2 === 'RestrainNarrative')?.Format).toBeUndefined()
    }
  })

  it('rebuildBookMemoryIndex Idempotent:Index contents remain unchanged after rebuilding twice', () => {
    const root = mkDir('webnovel-membook-rebuild-')
    writeBookMemory(root, { Class: 'decision making', Name_2: 'opening perspective', Text_2: 'The protagonist is only known.', Source_2: 'x', RecordOfDecision: 'y' })
    const first = fs.readFileSync(path.join(root, paths.BookMemoryIndex()), 'utf-8')
    rebuildBookMemoryIndex(root)
    const second = fs.readFileSync(path.join(root, paths.BookMemoryIndex()), 'utf-8')
    expect(second).toBe(first)
    rebuildBookMemoryIndex(root)
    expect(fs.readFileSync(path.join(root, paths.BookMemoryIndex()), 'utf-8')).toBe(first)
  })

  it('The old classification text will not enter the normal query, and the upgrade guide will be retained.', () => {
    const root = mkDir('webnovel-membook-old-')
    writeFileAtomic(root, paths.Memory('style of writing'), '# style of writing\n\n## old entry\nStatus:Confirmed\n### Text\nold style of writingmemory.\n')
    const q = queryMemory(root, { Class: 'style of writing' })
    expect(q).toMatchObject({ ok: false, kind: 'parse-error', entries: [] })
    expect(!q.ok && q.reason).toContain('Preview upgrade')
  })

  it('Entry named "index" or empty was rejected', () => {
    const root = mkDir('webnovel-membook-guard-')
    expect(writeBookMemory(root, { Class: 'style of writing', Name_2: 'Index', Text_2: 'x', Source_2: 'x', RecordOfDecision: 'x' }).ok).toBe(false)
    expect(writeBookMemory(root, { Class: 'style of writing', Name_2: '  ', Text_2: 'x', Source_2: 'x', RecordOfDecision: 'x' }).ok).toBe(false)
  })

  it('Reject new entries with the same name as old category files, retaining all old memories and indexes', () => {
    const root = mkDir('webnovel-membook-collision-')
    const legacy = '# style of writing\n\n## Old entry A\nStatus:Confirmed\n### Text\noriginal text.\n\n## Old entry B\nStatus:Confirmed\n### Text\nYi original text.\n'
    writeFileAtomic(root, paths.Memory('style of writing'), legacy)
    writeFileAtomic(root, paths.BookMemoryIndex(), '# The author already has an index\n')
    expect(writeBookMemory(root, { Class: 'style of writing', Name_2: 'style of writing', Text_2: 'new memory', Source_2: 'x', RecordOfDecision: 'y' }))
      .toMatchObject({ ok: false, reason: expect.stringMatching(/old format|conflict/) })
    expect(fs.readFileSync(path.join(root, paths.Memory('style of writing')), 'utf8')).toBe(legacy)
    expect(fs.readFileSync(path.join(root, paths.BookMemoryIndex()), 'utf8')).toBe('# The author already has an index\n')
    expect(queryMemory(root, { Class: 'style of writing' }).entries.map(entry => entry.Name_2)).toEqual([])
  })

  it.each(['---\nclass: style of writing\nName: another name\n---\nOriginal text\n', '---\nclass: unknown\nName: Same name\n---\nOriginal text\n', '---\nName: [bad format\n---\nOriginal text\n'])('Unconfirmed file formats will not be overwritten', (original) => {
    const root = mkDir('webnovel-membook-unknown-')
    writeFileAtomic(root, paths.BookMemoryEntries('Same name'), original)
    expect(writeBookMemory(root, { Class: 'style of writing', Name_2: 'Same name', Text_2: 'replace', Source_2: 'x', RecordOfDecision: 'y' }).ok).toBe(false)
    expect(fs.readFileSync(path.join(root, paths.BookMemoryEntries('Same name')), 'utf8')).toBe(original)
  })
})
