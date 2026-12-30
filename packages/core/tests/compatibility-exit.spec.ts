import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { queryLedger, queryMemory, queryDueLedger } from '../src/ledger'
import { planUpgradeRules } from '../src/maintenance/upgrade-rules'
import { readBookMemoryCatalog, readAuthorMemoryCatalog, renderMemoryCatalog } from '../src/memory/catalog'
import { listBookMemoryEntries, rebuildBookMemoryIndex, writeBookMemory, bookMemoryOps } from '../src/memory/book'
import { parseMemoryIndexLinks } from '../src/repo/memory-index-links'
import { parseLegacyMemoryIndexLinks } from '../src/repo/legacy-memory-index-links'
import { inspectBookDocuments } from '../src/maintenance/inspection'
import { serializeDocument } from '../src/repo/frontmatter'
import { LEDGER_NAMES } from '../src/repo/paths'
import { removeSync } from '../src/repo/remove'

let root: string | undefined
afterEach(() => { if (root) removeSync(root); root = undefined })
it('retired producer shapes are refused until explicit migration, then use the current query/catalog chain', () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'compat-exit-'))
  const files = new Map(LEDGER_NAMES.map(name => [`ledger/${name}.md`, `# ${name}\n`]))
  for (const [name, file] of [['clue', 'ledger/clues.md'], ['timeline', 'ledger/timeline.md'], ['memory', 'book memory/decision making.md']]) {
    files.set(file!, fs.readFileSync(path.join(__dirname, `fixtures/maintenance-upgrade/historical-${name}.md`), 'utf8'))
  }
  files.set('book memory/Index.md', '# Book memory index\n- [decision making](decision making.md)\n')
  const put = (relative: string, text: string) => { const target = path.join(root!, relative); fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, text) }
  for (const [file, text] of files) put(file, text)
  expect(queryLedger(root)).toMatchObject({ ok: false, kind: 'parse-error', entries: [] })
  expect(queryDueLedger(root, { Volume: 1, Chapter: 5 })).toMatchObject({ ok: false, Expiration: [], Overdue_2: [] })
  expect(queryMemory(root)).toMatchObject({ ok: false, entries: [] })
  expect(readBookMemoryCatalog(root).Status).toBe('read error')
  expect(() => listBookMemoryEntries(root!)).toThrow('Preview upgrade')
  for (const [file, text] of files) expect(fs.readFileSync(path.join(root, file), 'utf8')).toBe(text)
  expect(fs.existsSync(path.join(root, '.webnovel'))).toBe(false)
  const plan = planUpgradeRules(files)
  expect(plan.issues).toEqual([])
  expect(new Set(plan.changes.flatMap(change => change.rules))).toEqual(new Set(['C1-v1', 'C2-v1', 'C5-v1']))
  for (const change of plan.changes) { put(change.relPath, change.after); files.set(change.relPath, change.after) }
  expect(queryLedger(root).ok).toBe(true)
  expect(queryLedger(root, { Classification: 'Clues' }).entries[0]!.Field['EmbeddingPoint']).toBe('No.0003Chapter')
  expect(queryLedger(root, { Classification: 'Timeline' }).entries[0]!.Field['TimePoint']).toBe('Early next morning')
  expect(queryMemory(root)).toMatchObject({ ok: true, entries: [{ Name_2: 'Preserve the ferry perspective' }] })
  expect(readBookMemoryCatalog(root).Status).toBe('normal')
  expect(planUpgradeRules(files)).toEqual({ changes: [], issues: [] })
})

it('retired raw-percent targets are accepted only by the maintenance parser, never aliased to a current filename', () => {
  expect(parseMemoryIndexLinks('- [old](%41.md)\n')).toMatchObject({ filenames: [], problems: [expect.any(String)] })
  expect(parseLegacyMemoryIndexLinks('- [old](%41.md)\n')).toEqual({ filenames: ['%41.md'], problems: [] })
  expect(parseMemoryIndexLinks('- [current](<./%2541.md>)\n- [Ordinary](A.md)\n')).toEqual({ filenames: ['%41.md', 'A.md'], problems: [] })
})

it('empty category scaffolds do not demand missing index entries or become legacy memories', () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'compat-empty-'))
  fs.mkdirSync(path.join(root, 'BookMemory'))
  fs.writeFileSync(path.join(root, 'book memory/style of writing.md'), '# style of writing\n')
  expect(queryMemory(root)).toMatchObject({ ok: true, entries: [] })
  expect(readBookMemoryCatalog(root)).toMatchObject({ Status: 'no memory', Entry: [] })
  fs.writeFileSync(path.join(root, 'book memory/Index.md'), '# Book memory index\n')
  expect(readBookMemoryCatalog(root)).toMatchObject({ Status: 'normal', Question: [] })
})


it('writing, settlement planning and rebuilding omit scaffolds while preventing category overwrite', () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'compat-write-empty-'))
  fs.mkdirSync(path.join(root, 'BookMemory'))
  const kinds = ['style of writing', 'decision making', 'dialogue', 'inspiration']
  for (const kind of kinds) fs.writeFileSync(path.join(root, `book memory/${kind}.md`), `# ${kind}\r\n`)
  rebuildBookMemoryIndex(root)
  expect(parseMemoryIndexLinks(fs.readFileSync(path.join(root, 'book memory/Index.md'), 'utf8')).filenames).toEqual([])
  const input = { Name_2: 'Ferry selection', Class: 'decision making' as const, Text_2: 'Depart from the ferry', Source_2: 'Author conversation', RecordOfDecision: 'Approve' }
  expect(bookMemoryOps(root, [input]).find(op => op.relPath === 'book memory/Index.md')!.content).not.toContain('old format memory')
  expect(writeBookMemory(root, input).ok).toBe(true)
  rebuildBookMemoryIndex(root)
  expect(parseMemoryIndexLinks(fs.readFileSync(path.join(root, 'book memory/Index.md'), 'utf8')).filenames).toEqual(['Ferry selection.md'])
  for (const name of kinds) {
    expect(writeBookMemory(root, { ...input, Name_2: name }).ok).toBe(false)
    expect(() => bookMemoryOps(root!, [{ ...input, Name_2: name }])).toThrow('Conflict')
    expect(fs.readFileSync(path.join(root, `book memory/${name}.md`), 'utf8')).toBe(`# ${name}\r\n`)
  }
  const catalog = readBookMemoryCatalog(root)
  expect(catalog).toMatchObject({ Status: 'normal', Entry: [{ Name_2: 'Ferry selection' }] })
  expect(renderMemoryCatalog(catalog, 'test')).not.toContain('Empty category')
})

it('author raw links retain their literal identities outside book migration scope', () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'compat-author-'))
  const author = path.join(root, 'study room/author memory'), book = path.join(root, 'BookMemory')
  fs.mkdirSync(author, { recursive: true }); fs.mkdirSync(book)
  const names = ['%41', 'bring space', 'round(brackets)', 'well#No.', 'A']
  const index = '# Index\n' + names.map(name => `- [${name}](${name}.md) - Original description
`).join('')
  for (const dir of [author, book]) {
    for (const name of names) fs.writeFileSync(path.join(dir, `${name}.md`), serializeDocument({ Name_2: name, Class: 'decision making' }, 'OriginalText'))
    fs.writeFileSync(path.join(dir, 'Index.md'), index)
  }
  expect(readAuthorMemoryCatalog(root)).toMatchObject({ Status: 'normal', Question: [] })
  expect(readAuthorMemoryCatalog(root).Entry.map(entry => entry.Name_2).sort()).toEqual([...names].sort())
  expect(readBookMemoryCatalog(root).Status).toBe('read error')
  expect(fs.readFileSync(path.join(author, 'Index.md'), 'utf8')).toBe(index)
})

const clueHeader = 'Name:matters\nType:clues\nStatus:Buried\nPlan source:New to this chapter\nActual landing point:No.1Chapter\nSource:No.1Chapter\nrecord of decision:Author approval\n'
const timelineHeader = 'Chapter number:No.1Chapter\nSource:No.1Chapter\nrecord of decision:Author approval\n'
it.each([
  ['Clues', clueHeader, 'embedding point:No.1Chapter\n', 'Expected redemption range:No.4Chapter\n'],
  ['Clues', clueHeader, 'Expected redemption range:No.4Chapter\n', 'embedding point:No.1Chapter\n'],
  ['Timeline', timelineHeader, 'time point:early morning\n', 'event:Meeting at the ferry\n'],
  ['Timeline', timelineHeader, 'event:Meeting at the ferry\n', 'time point:early morning\n'],
  ['Timeline', timelineHeader, '', 'time point:early morning\n'],
  ['Clues', clueHeader, '', 'embedding point:No.1Chapter\nExpected redemption range:No.4Chapter\nembedding point:No.2Chapter\n'],
  ['Timeline', timelineHeader, '', 'event:Meeting at the ferry\nevent:Anotheronemeetingnoodles\n'],
] as const)('reader, inspector and upgrade consistently reject ambiguous %s (%s%s%s)', (kind, header, fields, prefix) => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'compat-partial-'))
  fs.mkdirSync(path.join(root, 'Ledger'))
  const relative = `ledger/${kind}.md`, source = `# ${kind}
## matters
${header}${fields}### Text
${prefix}Original textReserve.
`
  fs.writeFileSync(path.join(root, relative), source)
  const read = queryLedger(root, { Classification: kind })
  expect(read).toMatchObject({ ok: false, kind: 'parse-error', entries: [] })
  const issues = inspectBookDocuments(root).Question.filter(issue => issue.Path === relative)
  expect(issues.some(issue => issue.Code === 'DOCUMENT_INVALID')).toBe(true)
  expect(issues.some(issue => issue.Code === 'LEGACY_SHAPE')).toBe(false)
  const plan = planUpgradeRules(new Map([[relative, source]]))
  expect(plan.changes).toEqual([])
  expect(plan.issues).toHaveLength(1)
  expect(fs.readFileSync(path.join(root, relative), 'utf8')).toBe(source)
  expect(fs.existsSync(path.join(root, '.webnovel'))).toBe(false)
})

it.each(['Clues', 'Timeline'] as const)('complete current %s metadata leaves same-named prose and duplicates untouched', kind => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'compat-current-'))
  fs.mkdirSync(path.join(root, 'Ledger'))
  const header = kind === 'Clues' ? clueHeader : timelineHeader
  const fields = kind === 'Clues' ? 'embedding point:No.1Chapter\nExpected redemption range:No.4Chapter\n' : 'event:Meeting at the ferry\ntime point:early morning\n'
  const prose = fields + fields + 'The original text remains.'
  const relative = `ledger/${kind}.md`, source = `# ${kind}
## matters
${header}${fields}### Text
${prose}\n`
  fs.writeFileSync(path.join(root, relative), source)
  expect(queryLedger(root, { Classification: kind }).entries[0]?.Text_2).toBe(prose)
  expect(inspectBookDocuments(root).Question.filter(issue => issue.Path === relative)).toEqual([])
  expect(planUpgradeRules(new Map([[relative, source]]))).toEqual({ changes: [], issues: [] })
  expect(fs.readFileSync(path.join(root, relative), 'utf8')).toBe(source)
})


it.each([
  ['[decision making]', '\\[decision making]'],
  ['[[decision making]]', '\\[[decision making]]'],
  ['\\[decision making\\]', '\\[decision making\\]'],
])('C5 retains nested/escaped label %s and author prose across later index writes', (label, retainedLabel) => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'compat-category-label-'))
  fs.mkdirSync(path.join(root, 'BookMemory'))
  const legacy = fs.readFileSync(path.join(__dirname, 'fixtures/maintenance-upgrade/historical-memory.md'), 'utf8')
  const note = `- ${retainedLabel} - Author's original statement [Reference](Others.md) left for explanation  
`
  const introduction = '# Author index\r\n\r\nReservethissegmentDescription.  \r\n'
  const original = introduction + `- [${label}](decision making.md) - Author's original statement [Reference](Others.md) left for explanation  
- [[source material]]
`
  const files = new Map([['book memory/decision making.md', legacy], ['book memory/Index.md', original]])
  const plan = planUpgradeRules(files)
  expect(plan.issues).toEqual([])
  for (const [file, text] of files) fs.writeFileSync(path.join(root, file), text)
  for (const change of plan.changes) fs.writeFileSync(path.join(root, change.relPath), change.after)
  const readIndex = () => fs.readFileSync(path.join(root!, 'book memory/Index.md'), 'utf8')
  expect(readIndex()).toContain(note)
  expect(parseMemoryIndexLinks(readIndex())).toEqual({ filenames: ['Preserve the ferry perspective.md'], problems: [] })
  expect(readBookMemoryCatalog(root).Status).toBe('normal')
  rebuildBookMemoryIndex(root)
  const once = readIndex()
  rebuildBookMemoryIndex(root)
  expect(readIndex()).toBe(once)
  const input = { Name_2: 'new decision', Class: 'decision making' as const, Text_2: 'Still starting from the ferry.', Source_2: 'Author conversation', RecordOfDecision: 'Approve' }
  expect(writeBookMemory(root, input).ok).toBe(true)
  const expectedProse = introduction + note + '- [[source material]]\r\n'
  expect(readIndex().startsWith(expectedProse)).toBe(true)
  expect(parseMemoryIndexLinks(readIndex()).problems).toEqual([])
  const planned = bookMemoryOps(root, [{ ...input, Name_2: 'another decision', Text_2: 'Different memories.' }])
  expect(planned.find(op => op.relPath === 'book memory/Index.md')!.content.startsWith(expectedProse)).toBe(true)
  expect(fs.readFileSync(path.join(root, 'book memory/decision making.md'), 'utf8')).toBe('# decision making\n\n')
})
