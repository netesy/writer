import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {
  LEDGER_NAMES,
  MEMORY_KINDS,
  paths,
  queryLedger,
  queryMemory,
  seedMinDesign,
  writeFileAtomic,
} from '../src/index'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []

function mkBook(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-ledger-query-'))
  roots.push(root)
  seedMinDesign(root)
  for (const name of LEDGER_NAMES) {
    writeFileAtomic(root, paths.Ledger(name), `# ${name}\n`)
  }
  return root
}

afterAll(() => { for (const root of roots) { try { removeFixtureSync(root) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })

describe('Story ledger query', () => {
  it('Query five types of ledgers and support classification/status filter', () => {
    const root = mkBook()
    writeFileAtomic(root, paths.Ledger('StoryLine'), '# story line\n\n## Mainline start\nStatus:In progress\nPlan source:outline#1\n')
    writeFileAtomic(root, paths.Ledger('CharacterArc'), '# character arc\n\n## The protagonist is alert\nStatus:Cashed\nPlan source:outline#2\n')
    writeFileAtomic(root, paths.Ledger('Commitment'), '# Commitment\n\n## Find out the abnormal noise\nStatus:In progress\nPlan source:outline#3\n')
    writeFileAtomic(root, paths.Ledger('Clues'), '# clues\n\n## paper crane\nStatus:Buried\nPlan source:outline#4\nembedding point:No.1Chapter\nExpected redemption range:No.8-12Chapter\n')
    writeFileAtomic(root, paths.Ledger('Timeline'), '# timeline\n\n## Unusual noise at the city gate\nevent:Anomaly found\nChapter number:No.0001Chapter\n')

    const all = queryLedger(root)
    expect(all.ok).toBe(true)
    if (!all.ok) return
    expect(all.files).toEqual(LEDGER_NAMES.map((name) => paths.Ledger(name)))
    expect(all.entries.map((entry) => entry.Name_2)).toEqual(['Mainline start', 'The protagonist is alert', 'Find out the abnormal noise', 'PaperCrane', 'Unusual noise at the city gate'])
    const active = queryLedger(root, { Status: 'In progress' })
    expect(active.ok).toBe(true)
    if (active.ok) expect(active.entries.map((entry) => entry.Name_2)).toEqual(['Mainline start', 'Find out the abnormal noise'])
    const timeline = queryLedger(root, { Classification: 'Timeline' })
    expect(timeline.ok).toBe(true)
    if (timeline.ok) expect(timeline.entries[0]?.Field['Event']).toBe('Anomaly found')
  })

  it('Old format memory is explicitly rejected, keeping current entries when mixing', () => {
    const root = mkBook()
    for (const Class of MEMORY_KINDS) {
      if (Class === 'inspiration') continue
      writeFileAtomic(root, paths.Memory(Class), `# ${Class}

## entry-${Class}
class:${Class}
Status:Confirmed
`)
    }
    const partial = queryMemory(root, { Class: 'style of writing' })
    expect(partial).toMatchObject({ ok: false, kind: 'parse-error', entries: [] })
    // New format one thing one file:entry file tape class Field,Not old-fashioned
    writeFileAtomic(root, paths.BookMemoryEntries('RestrainNarrative'), '---\nName: restrain narrative\nclass: style of writing\nStatus: Confirmed\nSource: x\n---\nshort sentences.\n')
    const mixed = queryMemory(root, { Class: 'style of writing' })
    expect(mixed).toMatchObject({ ok: false, kind: 'parse-error' })
    expect(mixed.entries.map(entry => entry.Name_2)).toEqual(['RestrainNarrative'])
  })
})
