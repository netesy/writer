import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { planUpgradeRules } from '../src/maintenance/upgrade-rules'
import { parseDocument, serializeDocument } from '../src/repo/frontmatter'
import { parseMemoryIndexLinks } from '../src/repo/memory-index-links'
import { LEDGER_NAMES } from '../src/repo/paths'
import { queryLedger, queryMemory } from '../src/ledger'
import { listBookMemoryEntries } from '../src/memory/book'
import { parseWorldbookHistory } from '../src/design/worldbook-history'
import { removeSync } from '../src/repo/remove'

const fixtures = fileURLToPath(new URL('./fixtures/maintenance-upgrade/', import.meta.url))
const historical = (name: string): string => fs.readFileSync(path.join(fixtures, `historical-${name}.md`), 'utf8')
const fixtureRoots: string[] = []
afterEach(() => { for (const root of fixtureRoots.splice(0)) removeSync(root) })

function overlay(files: ReadonlyMap<string, string>): Map<string, string> {
  const result = planUpgradeRules(files)
  expect(result.issues).toEqual([])
  const target = new Map(files)
  for (const change of result.changes) target.set(change.relPath, change.after)
  return target
}

function saved(files: ReadonlyMap<string, string>): string {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'upgrade-rule-fixture-'))
  fixtureRoots.push(root)
  for (const [relative, text] of files) {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true })
    fs.writeFileSync(path.join(root, relative), text)
  }
  return root
}

const currentMemory = (name: string, body = 'Keep the original text.', kind = 'decision making'): string => serializeDocument({ Name_2: name, Class: kind, Status: 'Confirmed', Source_2: 'original source' }, body)
const memoryFiles = (text = historical('memory')): Map<string, string> => new Map([
  ['book memory/decision making.md', text],
  ['book memory/Index.md', '# Book memory index\r\n\r\nAuthor\'s custom description  \r\n- [decision making](decision making.md) - Original category entrance\r\n'],
])

describe('frozen historical migration input', () => {
  it('checks every saved historical source excerpt and actual serializer output against its evidence hash', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(fixtures, 'history-manifest.json'), 'utf8')) as {
      evidence: string; sourceManifest: { file: string; sha256: string; sourceBlob: string; sourceCommit: string }[]; outputs: { file: string; sha256: string }[]
    }
    expect(manifest.evidence).toContain('not a real book')
    for (const source of manifest.sourceManifest) {
      expect(source.sourceBlob).toMatch(/^[0-9a-f]{40}$/)
      expect(source.sourceCommit).toMatch(/^[0-9a-f]{40}$/)
    }
    for (const record of [...manifest.sourceManifest, ...manifest.outputs]) expect(createHash('sha256').update(fs.readFileSync(path.join(fixtures, record.file))).digest('hex')).toBe(record.sha256)
  })
})

describe('C1/C2 raw ledger field relocation', () => {
  it('moves historical producer output into strict fields with current ledger queries and no second change', () => {
    const source = new Map(LEDGER_NAMES.map(name => [`ledger/${name}.md`, `# ${name}\n`]))
    source.set('ledger/clues.md', historical('clue')); source.set('ledger/timeline.md', historical('timeline'))
    const original = [...source], target = overlay(source)
    expect([...source]).toEqual(original)
    const clue = target.get('ledger/clues.md')!, timeline = target.get('ledger/timeline.md')!
    expect(clue.indexOf('embedding point:No.0003Chapter')).toBeLessThan(clue.indexOf('### Text'))
    expect(timeline.indexOf('Event: Lin Zhou')).toBeLessThan(timeline.indexOf('### Text'))
    const root = saved(target)
    const queriedClue = queryLedger(root, { Classification: 'Clues' }), queriedTimeline = queryLedger(root, { Classification: 'Timeline' })
    expect(queriedClue.ok).toBe(true)
    expect(queriedClue.entries[0]).toMatchObject({ Name_2: 'ferry mark', Field: { EmbeddingPoint: 'No.0003Chapter', ExpectedRedemptionRange: 'No.4-8Chapter' }, Text_2: 'There is half a mark left on the stone.' })
    expect(queriedTimeline.ok).toBe(true)
    expect(queriedTimeline.entries[0]).toMatchObject({ Name_2: 'Meeting at the ferry', Field: { Event: 'Lin Zhou met the ferryman at the ferry', TimePoint: 'Early next morning' }, Text_2: 'The two met and set off after the third tide.' })
    expect(planUpgradeRules(target)).toEqual({ changes: [], issues: [] })
  })

  it('retains BOM, CRLF, whitespace, source metadata and ordinary/fenced homonymous prose exactly', () => {
    const base = historical('clue').replace('There is half a mark left on the stone.', '  stoneonstayYeshalf sealremember.  \n\nSource:thisOKYesOriginal text\nembedding point:thisOKalsoBelong toOriginal text\n```text\nExpected redemption range:fenceExampleson\n```\n\n')
    const original = '\uFEFF' + base.replace(/\n/g, '\r\n')
    const result = planUpgradeRules(new Map([['ledger/clues.md', original]]))
    expect(result.issues).toEqual([])
    const expected = original.replace('### Text\r\n', 'embedding point:No.0003Chapter\r\nExpected redemption range:No.4-8Chapter\r\n### Text\r\n')
      .replace('### Text\r\nembedding point:No.0003Chapter\r\nExpected redemption range:No.4-8Chapter\r\n', '### Text\r\n')
    expect(result.changes[0]!.before).toBe(original)
    expect(result.changes[0]!.after).toBe(expected)
    expect(result.changes[0]!.evidence.join(' ')).toContain('UTF-8Byte range')
  })

  it.each(['time point:\n', ''])('maps only missing/empty timeline time to explicit unknown (%j)', replacement => {
    const original = historical('timeline').replace('time point:Early next morning\n', replacement)
    const result = planUpgradeRules(new Map([['ledger/timeline.md', original]]))
    expect(result.issues).toEqual([])
    expect(result.changes[0]!.after).toContain('time point:unknown\n### Text')
    expect(result.changes[0]!.evidence.join(' ')).toContain('No date calculation')
  })

  it.each([
    ['duplicate value', (s: string) => s.replace('embedding point:No.0003Chapter', 'embedding point:No.0003Chapter\nembedding point:No.0003Chapter')],
    ['conflicting value', (s: string) => s.replace('embedding point:No.0003Chapter', 'embedding point:No.0003Chapter\nembedding point:No.99Chapter')],
    ['missing source', (s: string) => s.replace('Source:Finalize/volume01/0003-ferry.md\n', '')],
    ['unknown header', (s: string) => s.replace('### Text', 'Author extension:NoCan lose\n### Text')],
    ['wrong title', (s: string) => s.replace('Name: Ferry Mark', 'Name: Other Marks')],
    ['wrong class', (s: string) => s.replace('Type: clue', 'Type: story line')],
    ['abandoned without reason', (s: string) => s.replace('Status: Buried', 'Status: Abandoned')],
    ['prose before fields', (s: string) => s.replace('### Text\n', '### Text\nfirstwriteNarrate.\n')],
    ['quoted prefix', (s: string) => s.replace('Burial point:', '> embedding point:')],
    ['fenced prefix', (s: string) => s.replace('### Text\n', '### Text\n```text\n') + '\n```\n'],
    ['unclosed fence', (s: string) => s + '\n```text\nnot closed\n'],
    ['fenced entry heading', (s: string) => s + '\n```text\n## Items that cannot be mistaken\n```\n'],
    ['file-level afterword', (s: string) => s + '\n# Postscript\nthissegmentNoCan be stuffedononeArticle.\n'],
  ])('refuses %s without preparing any source rewrite', (_label, alter) => {
    const original = alter(historical('clue')), files = new Map([['ledger/clues.md', original]])
    const result = planUpgradeRules(files)
    expect(result.issues.length).toBeGreaterThan(0)
    expect(result.changes).toEqual([])
    expect(files.get('ledger/clues.md')).toBe(original)
  })

  it('does not reinterpret current field-looking prose', () => {
    const migrated = overlay(new Map([['ledger/clues.md', historical('clue')]])).get('ledger/clues.md')!
    const current = migrated.replace('There is half a mark left on the stone.', 'embedding point:deliberatelyappearofSame nameText\nExpected redemption range:textlearnExampleson')
    expect(planUpgradeRules(new Map([['ledger/clues.md', current]]))).toEqual({ changes: [], issues: [] })
  })

  it('does not infer an event from the heading', () => {
    const missing = historical('timeline').replace('event:Lin Zhou met the ferryman at the ferry\n', '')
    expect(planUpgradeRules(new Map([['ledger/timeline.md', missing]])).changes).toEqual([])
    expect(planUpgradeRules(new Map([['ledger/timeline.md', missing]])).issues[0]!.Description_2).toContain('Event')
  })
})

describe('C3 memory link representation', () => {
  it('canonicalizes the actual old index serializer output without changing its label or explanation', () => {
    const before = historical('index')
    const result = planUpgradeRules(new Map([['book memory/Index.md', before], ['book memory/%41.md', currentMemory('%41', 'OriginalText', 'dialogue')]]))
    expect(result.issues).toEqual([])
    expect(result.changes[0]!.after).toBe(before.replace('](%41.md)', '](<./%2541.md>)'))
  })
  it('keeps bare percent identity literal and preserves custom labels/descriptions including a later link', () => {
    const original = '# Index\r\n- [Custom labels](%41.md) - Author\'s note [Quote](Others.md) left for explanation  \r\n'
    const files = new Map([['book memory/Index.md', original], ['book memory/%41.md', currentMemory('%41')], ['book memory/A.md', currentMemory('A')]])
    const result = planUpgradeRules(files)
    expect(result.issues).toEqual([])
    expect(result.changes).toHaveLength(1)
    expect(result.changes[0]!.after).toBe(original.replace('](%41.md)', '](<./%2541.md>)'))
    expect(parseMemoryIndexLinks(result.changes[0]!.after).filenames).toEqual(['%41.md'])
    expect(planUpgradeRules(overlay(files)).changes).toEqual([])
  })

  it.each(['opening (night)', 'A[narration]', 'tail bracket)', 'empty grid', 'Progress#1', 'mark`A', 'snow&rain'])('repairs a proven raw destination %s', name => {
    const original = `# Index
- [label](${name}.md) - Author's Note
`
    const target = overlay(new Map([['book memory/Index.md', original], [`book memory/${name}.md`, currentMemory(name)]]))
    const after = target.get('book memory/Index.md')!
    expect(after.startsWith('# Index\n- [label](<./')).toBe(true)
    expect(after.endsWith(' - Author\'s Note\n')).toBe(true)
    expect(parseMemoryIndexLinks(after).filenames).toEqual([`${name}.md`])
  })

  it.each([
    '- [Ambiguity](foo.md) - other.md) - Remarks\n',
    '- [bad encoding](<./%ZZ.md>)\n',
    '- [escape](../Other books.md)\n',
    '- [Missing](%41.md)\n',
    '```md\n- [code](A empty.md)\n```\n',
  ])('refuses ambiguous, missing or non-index text %j', line => {
    const files = new Map([['book memory/Index.md', '# Index\n' + line], ['book memory/A.md', currentMemory('A')], ['book memory/foo.md', currentMemory('foo')]])
    const result = planUpgradeRules(files)
    expect(result.issues.length).toBeGreaterThan(0)
    expect(result.changes).toEqual([])
  })

  it('keeps wiki-only rows and explicit canonical targets untouched', () => {
    const index = '# Index\n- [[source material]] - Reserve\n- [percent sign](<./%2541.md>) - Reserve\n'
    const result = planUpgradeRules(new Map([['book memory/Index.md', index], ['book memory/%41.md', currentMemory('%41')]]))
    expect(result).toEqual({ changes: [], issues: [] })
  })
})

describe('C4 explicit historical retcon nature', () => {
  const source = '﻿---\r\nName: Lin Zhou\r\nType: characters\r\nnature: "plan" # Original remarks\r\nStatus: Confirmed\r\nSource: Dialogue and co-creation\r\nversion: 4\r\nparent version: 3\r\nGenerate module: Compensation for eating books\r\nAuthor extension: [A, B]\r\n---\r\n  AlreadybyCorrectionthe fact.  \r\n\r\n### facts@No.0008Chapter\r\nSource:Finalize/volume01/0008-Return.md\r\nAppendofOriginal text.  \r\n'
  it('corrects the actual historical factOps output while keeping its original content version', () => {
    const before = historical('worldbook'), result = planUpgradeRules(new Map([['world book/Profile/Lin Zhou.md', before]]))
    expect(result.issues).toEqual([])
    expect(result.changes[0]!.after).toBe(before.replace('nature: plan', 'nature: facts'))
    const parsed = parseDocument(result.changes[0]!.after)
    expect(parsed.ok && parsed.data.fields).toMatchObject({ Version: 4, ParentVersion: 3, Nature: 'Facts', GenerateModule: 'CompensationForEatingBooks' })
  })
  it('changes only the located scalar with source, version, comments, extension and exact history bytes intact', () => {
    const result = planUpgradeRules(new Map([['world book/Profile/Lin Zhou.md', source]]))
    expect(result.issues).toEqual([])
    expect(result.changes[0]!.after).toBe(source.replace('nature: "plan"', 'nature: "facts"'))
    const before = parseWorldbookHistory(source), after = parseWorldbookHistory(result.changes[0]!.after)
    expect(before.ok && after.ok && before.data.Append).toEqual(after.ok && after.data.Append)
    expect(planUpgradeRules(overlay(new Map([['world book/Profile/Lin Zhou.md', source]]))).changes).toEqual([])
  })
  it('does not infer a lost retcon marker from later facts', () => {
    const result = planUpgradeRules(new Map([['world book/Profile/Lin Zhou.md', source.replace('Generate module: Compensation for eating books', 'Generate module: Facts settled')]]))
    expect(result.changes).toEqual([])
  })
  it.each([
    (s: string) => s.replace('Name: Lin Zhou', 'Name: Zhang San'),
    (s: string) => s.replace('version: 4', 'version: "4"'),
    (s: string) => s.replace('Source: Dialogue and co-creation\r\n', ''),
    (s: string) => s.replace('nature: "plan" # Original remarks', 'nature: plan\r\nnature: plan'),
    (s: string) => s + '```\r\nnot closed',
  ])('refuses invalid or unprovable historical fields', alter => {
    const text = alter(source), result = planUpgradeRules(new Map([['world book/Profile/Lin Zhou.md', text]]))
    expect(result.issues.length).toBeGreaterThan(0)
    expect(result.changes).toEqual([])
  })
})

describe('C5 narrow full-header memory split', () => {
  it('maps historical producer source into one current entry, preserves author index prose and has no duplicated current memory', () => {
    const source = memoryFiles(), target = overlay(source)
    expect(target.get('book memory/decision making.md')).toBe('# decision making\n\n')
    const text = target.get('book memory/Preserve the ferry perspective.md')!, parsed = parseDocument(text)
    expect(parsed.ok && parsed.data.fields).toEqual({ Name_2: 'Preserve the ferry perspective', Class: 'decision making', Status: 'Confirmed', Source_2: 'Finalize/volume01/0003-ferry.md', RecordOfDecision: 'Author Approval: Historical Fixtures' })
    expect(text.slice(text.indexOf('\n---\n') + 5)).toBe(historical('memory').split('### Text\n')[1])
    expect(target.get('book memory/Index.md')!.startsWith(source.get('book memory/Index.md')!.replace('[decision making](decision making.md)', 'decision making'))).toBe(true)
    const root = saved(target)
    const query = queryMemory(root)
    expect(query.ok).toBe(true)
    expect(query.entries).toHaveLength(1)
    expect(query.entries[0]).toMatchObject({ Name_2: 'Preserve the ferry perspective', Class: 'decision making', Field: { Source_2: 'Finalize/volume01/0003-ferry.md' } })
    expect(query.entries[0]).not.toHaveProperty('Format', 'old')
    expect(listBookMemoryEntries(root)).toHaveLength(1)
    expect(planUpgradeRules(target)).toEqual({ changes: [], issues: [] })
  })

  it('retains CRLF prose including blank lines, fenced metadata, trailing spaces and existing version fields', () => {
    const source = '\uFEFF' + historical('memory').replace('### Text\n', 'version:5\nparent version:4\nDescription:ferry reservation constraint\n### Text\n\n').replace('Preserve the ferryman\'s observations and do not state his origins in advance.', '  Keep the original text.  \n```\nSource:textlearnExamplesentence\n```\n\n').replace(/\n/g, '\r\n')
    const result = planUpgradeRules(memoryFiles(source))
    expect(result.issues).toEqual([])
    const entry = result.changes.find(change => change.before === null)!.after
    expect(entry.slice(entry.indexOf('\r\n---\r\n') + 7)).toBe(source.split('### Text\r\n')[1])
    const parsed = parseDocument(entry)
    expect(parsed.ok && parsed.data.fields).toMatchObject({ Version: 5, ParentVersion: 4, Description: 'ferry reservation constraint' })
    expect(result.changes.find(change => change.relPath === 'book memory/decision making.md')!.after).toBe('﻿# decision making\r\n\r\n')
  })

  it.each([
    ['missing source', (s: string) => s.replace('Source:Finalize/volume01/0003-ferry.md\n', '')],
    ['missing decision', (s: string) => s.replace('record of decision:Author approval:historyfixture\n', '')],
    ['duplicate state', (s: string) => s.replace('Status: Confirmed', 'Status:Confirmed\nStatus:Confirmed')],
    ['unknown extension', (s: string) => s.replace('### Text', 'Author extension:NoCan lose\n### Text')],
    ['unknown preface', (s: string) => s.replace('# decision making\n', '# decision making\nThese words belong to the wholeaClassification.\n')],
    ['unknown afterword', (s: string) => s + '\n# Classification postscript\nCannot be classified as the previous item\n'],
    ['file metadata', (s: string) => '---\nAuthor extension: Reserve\n---\n' + s],
    ['name history', (s: string) => s + s.slice(s.indexOf('## '))],
    ['normalized identity', (s: string) => s + s.slice(s.indexOf('## ')).replace('## Preserve the ferry perspective', '## (Preserve the ferry perspective)')],
    ['invalid filename', (s: string) => s.replace('## Preserve the ferry perspective', '## ../escape')],
    ['wrong class', (s: string) => s.replace('Category: Decision', 'Category: Inspiration')],
    ['empty content', (s: string) => s.replace('Preserve the ferryman\'s observations and do not state his origins in advance.', '   ')],
  ])('refuses %s with no partial category changes', (_label, alter) => {
    const files = memoryFiles(alter(historical('memory'))), result = planUpgradeRules(files)
    expect(result.issues.length).toBeGreaterThan(0)
    expect(result.changes).toEqual([])
  })

  it('rejects existing targets even if text matches and rejects cross-class/case-insensitive target collisions', () => {
    const existing = memoryFiles(); existing.set('book memory/Preserve the ferry perspective.md', currentMemory('Preserve the ferry perspective'))
    expect(planUpgradeRules(existing).changes).toEqual([])
    expect(planUpgradeRules(existing).issues.length).toBeGreaterThan(0)
    const crossing = memoryFiles(); crossing.set('book memory/inspiration.md', historical('memory').replace('# decision making', '# inspiration').replace('Category: Decision', 'Category: Inspiration'))
    expect(planUpgradeRules(crossing).changes).toEqual([])
    expect(planUpgradeRules(crossing).issues.length).toBeGreaterThan(0)
    const casing = memoryFiles(historical('memory').replace('Preserve the ferry perspective', 'Draft')); casing.set('book memory/draft.md', currentMemory('draft', 'old article', 'inspiration'))
    expect(planUpgradeRules(casing).changes).toEqual([])
    expect(planUpgradeRules(casing).issues.length).toBeGreaterThan(0)
  })

  it('requires a valid existing index and does not discard or rebuild it', () => {
    const missing = memoryFiles(); missing.delete('book memory/Index.md')
    expect(planUpgradeRules(missing).changes).toEqual([])
    expect(planUpgradeRules(missing).issues[0]!.Path).toBe('book memory/Index.md')
    const broken = memoryFiles(); broken.set('book memory/Index.md', '# Customize\n- [bad target](../Error.md)\n')
    expect(planUpgradeRules(broken).changes).toEqual([])
    expect(broken.get('book memory/Index.md')).toBe('# Customize\n- [bad target](../Error.md)\n')
  })

  it('composes exact index repair and a category split in one original-before change', () => {
    const files = memoryFiles(); files.set('book memory/%41.md', currentMemory('%41', 'Another record.', 'dialogue'))
    const before = files.get('book memory/Index.md')! + '- [original label](%41.md) - Original description\r\n'; files.set('book memory/Index.md', before)
    const result = planUpgradeRules(files), index = result.changes.filter(change => change.relPath === 'book memory/Index.md')
    expect(result.issues).toEqual([])
    expect(index).toHaveLength(1)
    expect(index[0]!.before).toBe(before)
    expect(index[0]!.rules).toEqual(['C3-v1', 'C5-v1'])
    expect(index[0]!.after).toContain('- [original label](<./%2541.md>) - Original description\r\n')
    expect(parseMemoryIndexLinks(index[0]!.after).filenames).toEqual(['%41.md', 'Preserve the ferry perspective.md'])
  })
})
