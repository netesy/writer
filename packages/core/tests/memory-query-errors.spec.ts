import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { syncBuiltinESMExports } from 'node:module'
import { queryMemory, renderStatusCard, serializeDocument } from '../src/index'
import { removeSync } from '../src/repo/remove'

const temporary = fs.realpathSync.native(os.tmpdir())
let root: string
beforeEach(() => {
  root = fs.mkdtempSync(path.join(temporary, 'webnovel-memory-query-'))
  fs.mkdirSync(path.join(root, 'BookMemory'))
})
afterEach(() => {
  vi.restoreAllMocks()
  syncBuiltinESMExports()
  if (path.dirname(root) !== temporary || !path.basename(root).startsWith('webnovel-memory-query-')) throw new Error('Unexpected fixture path')
  removeSync(root)
})

function put(name: string, text: string): void { fs.writeFileSync(path.join(root, 'BookMemory', name), text, 'utf8') }
function healthy(name = 'normal entry', kind = 'decision making', status = 'Confirmed'): void {
  put(`${name}.md`, serializeDocument({ Name_2: name, Class: kind, Status: status }, `${name}Original text.`))
}
function snapshot(): Record<string, string> {
  return Object.fromEntries(fs.readdirSync(path.join(root, 'BookMemory')).sort().map(name => [name, fs.readFileSync(path.join(root, 'BookMemory', name), 'utf8')]))
}
function readOnlyQuery(filter?: Parameters<typeof queryMemory>[1]) {
  const before = snapshot()
  const result = queryMemory(root, filter)
  expect(snapshot()).toEqual(before)
  return result
}

describe('RW07: memory queries report partial failures rather than silent absence', () => {
  it.each([
    '---\nName: [\nclass: decision making\n---\nbad entryOriginal text.\n',
    '---\nName: bad entry\nclass: decision making\nbad entryOriginal text.\n',
    '---\n- The top level is not a mapping\n---\nbad entryOriginal text.\n',
    '---\nName: bad entry\nclass: decision making\nclass: style of writing\n---\nbad entryOriginal text.\n',
  ])('reports malformed frontmatter beside a readable entry: %s', broken => {
    healthy()
    put('bad entry.md', broken)
    const result = readOnlyQuery()
    expect(result).toMatchObject({ ok: false, kind: 'parse-error', file: 'book memory/bad entry.md' })
    expect(!result.ok && result.reason).toMatch(/book memory\/bad entry\.md.*(?:YAML|frontmatter)/s)
    expect(result.entries.map(entry => entry.Name_2)).toEqual(['normal entry'])
    expect(result.files).toEqual(['book memory/normal entry.md'])
  })

  it('reports parse-error rather than missing when the only entry is broken', () => {
    put('bad entry.md', '---\nclass: [\n---\nbad entryOriginal text.\n')
    expect(readOnlyQuery()).toMatchObject({ ok: false, kind: 'parse-error', file: 'book memory/bad entry.md', entries: [], files: [] })
  })

  it.each([false, true])('the recovery card exposes memory parse failure (readable entry=%s)', readable => {
    if (readable) healthy()
    put('bad entry.md', '---\nclass: [\n---\nbad entryOriginal text.\n')
    const before = snapshot()
    const card = renderStatusCard(root, { Volume: 1, Chapter: 1, ChapterName: 'memory check' })
    expect(card).toContain(readable ? 'book memory:Partial parsing failed(1 ArticleAvailable)' : 'book memory:Parsing failed(0 ArticleAvailable)')
    expect(snapshot()).toEqual(before)
  })

  it.each(['Unknown category', 42, null, ['decision making']])('reports an invalid declared class without assuming legacy: %j', kind => {
    healthy()
    put('bad entry.md', serializeDocument({ Name_2: 'bad entry', Class: kind }, 'The original text still needs to be preserved.'))
    const result = readOnlyQuery({ Class: 'decision making' })
    expect(result).toMatchObject({ ok: false, kind: 'parse-error', file: 'book memory/bad entry.md' })
    expect(!result.ok && result.reason).toMatch(/class.*(?:Invalid|illegal|legal)/)
    expect(result.entries.map(entry => entry.Name_2)).toEqual(['normal entry'])
  })

  it('reports a missing class on a non-legacy file rather than silently skipping it', () => {
    healthy()
    put('bad entry.md', serializeDocument({ Name_2: 'bad entry' }, 'Original text.'))
    const result = readOnlyQuery()
    expect(result).toMatchObject({ ok: false, kind: 'parse-error', file: 'book memory/bad entry.md' })
    expect(!result.ok && result.reason).toMatch(/missing.*class/)
  })

  it.each([
    [{ Class: 'style of writing' as const }, ['match']],
    [{ Name_2: 'match' }, ['match']],
    [{ Status: 'Confirmed' }, ['match']],
    [{ Name_2: 'does not exist' }, []],
  ])('still applies filters to readable entries when another entry fails: %j', (filter, expected) => {
    healthy('match', 'style of writing', 'Confirmed')
    healthy('no match', 'decision making', 'Candidate')
    put('bad entry.md', '---\nclass: [\n---\nOriginal text.\n')
    const result = readOnlyQuery(filter)
    expect(result).toMatchObject({ ok: false, kind: 'parse-error', file: 'book memory/bad entry.md' })
    expect(result.entries.map(entry => entry.Name_2)).toEqual(expected)
    expect([...result.files].sort()).toEqual(['book memory/no match.md', 'book memory/match.md'].sort())
  })

  it('aggregates multiple failed paths and preserves every readable file', () => {
    healthy()
    put('Bad entry A.md', '---\nclass: [\n---\nOriginal textA.\n')
    put('Bad entry B.md', serializeDocument({ Class: 'unknown' }, 'Original text B.'))
    const result = readOnlyQuery()
    expect(result).toMatchObject({ ok: false, kind: 'parse-error' })
    expect(!result.ok && result.reason).toContain('book memory/Bad entry A.md')
    expect(!result.ok && result.reason).toContain('book memory/Bad entry B.md')
    expect(result.entries.map(entry => entry.Name_2)).toEqual(['normal entry'])
  })

  it('rejects populated legacy memory while allowing empty scaffolds', () => {
    healthy()
    put('style of writing.md', '# style of writing\n')
    put('decision making.md', '# decision making\n## old entry\nStatus:Confirmed\n### Text\noldOriginal text.\n')
    const result = readOnlyQuery()
    expect(result).toMatchObject({ ok: false, kind: 'parse-error' })
    expect(result.entries.find(entry => entry.Name_2 === 'old entry')).toBeUndefined()
    expect(result.entries.find(entry => entry.Name_2 === 'normal entry')?.Format).toBeUndefined()
    expect(result.files).toHaveLength(2)
  })

  it.each([
    '---\nclass: [\n---\n## Can\'t go back\nStatus:Confirmed\noldshapeText.\n',
    '---\nclass: Unknown category\n---\n## Can\'t go back\nStatus:Confirmed\noldshapeText.\n',
  ])('does not hide broken or explicitly invalid frontmatter behind a legacy filename: %s', broken => {
    healthy()
    put('style of writing.md', broken)
    const result = readOnlyQuery()
    expect(result).toMatchObject({ ok: false, kind: 'parse-error', file: 'book memory/style of writing.md' })
    expect(result.entries.map(entry => entry.Name_2)).toEqual(['normal entry'])
  })

  it('retains legacy parse errors and does not lose the readable filtered entries', () => {
    healthy('match', 'style of writing')
    put('decision making.md', '# decision making\n## bad old entry\nStatus:Confirmed\nStatus:candidate\n')
    const result = readOnlyQuery({ Class: 'style of writing' })
    expect(result).toMatchObject({ ok: false, kind: 'parse-error', file: 'book memory/decision making.md' })
    expect(result.entries.map(entry => entry.Name_2)).toEqual(['match'])
  })

  it.each(['ENOENT', 'EACCES'])('reports a discovered entry that cannot be read (%s)', code => {
    healthy()
    put('bad entry.md', serializeDocument({ Class: 'decision making' }, 'Original text.'))
    const before = snapshot()
    const readFile = fs.readFileSync
    let faultHit = false
    vi.spyOn(fs, 'readFileSync').mockImplementation(((filename, ...args) => {
      if (String(filename) === path.join(root, 'book memory/bad entry.md')) {
        faultHit = true
        throw Object.assign(new Error('injected read failure'), { code })
      }
      return readFile(filename, ...args)
    }) as typeof fs.readFileSync)
    syncBuiltinESMExports()
    const result = queryMemory(root, { Class: 'decision making' })
    vi.restoreAllMocks()
    syncBuiltinESMExports()
    expect(faultHit).toBe(true)
    expect(result).toMatchObject({ ok: false, kind: code === 'ENOENT' ? 'missing' : 'parse-error', file: 'book memory/bad entry.md' })
    expect(result.entries.map(entry => entry.Name_2)).toEqual(['normal entry'])
    expect(snapshot()).toEqual(before)
  })

  it('reports directory enumeration failures rather than claiming the memory is absent', () => {
    healthy()
    const before = snapshot()
    let faultHit = false
    vi.spyOn(fs, 'readdirSync').mockImplementation(dir => {
      if (String(dir) !== path.join(root, 'BookMemory')) throw new Error('Unexpected enumeration target')
      faultHit = true
      throw Object.assign(new Error('injected directory failure'), { code: 'EACCES' })
    })
    syncBuiltinESMExports()
    const result = queryMemory(root)
    vi.restoreAllMocks()
    syncBuiltinESMExports()
    expect(faultHit).toBe(true)
    expect(result).toMatchObject({ ok: false, kind: 'parse-error', file: 'BookMemory' })
    expect(snapshot()).toEqual(before)
  })

  it('ignores the catalog and still distinguishes an empty directory from parse failure', () => {
    put('Index.md', '---\nintentionally not an entry YAML: [\n')
    expect(readOnlyQuery()).toMatchObject({ ok: false, kind: 'missing', entries: [], files: [] })
    healthy()
    expect(readOnlyQuery()).toMatchObject({ ok: true })
  })
})
