import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { assembleMaterials, paths, readManifest, serializeDocument, writeFileAtomic } from '../src/index'
import { makeFixtureBook } from './helpers/fixture-book'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
function mkDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  roots.push(dir)
  return dir
}
afterAll(() => { for (const root of roots) { try { removeFixtureSync(root) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })

const KEY51 = { Volume: 2, Chapter: 51, ChapterName: 'Chapter51' } as const

function sectionText(root: string, ChapterName: string, name: string): string {
  const dir = paths.MaterialPackageCatalog(KEY51.Volume, ChapterName)
  const files = fs.readdirSync(path.join(root, dir))
  const file = files.find((f) => f.includes(name))
  expect(file, `Material package segment file exists:${name}`).toBeTruthy()
  return fs.readFileSync(path.join(root, dir, file!), 'utf-8')
}

describe('Material package slicing and scale invariants', () => {
  it('200 chapter book:Timeline segments only include the most recent 20 Article+hititem;One line system for active ledger items;Each paragraph of the list has a word count(A5)', () => {
    const root = mkDir('webnovel-scale200-')
    makeFixtureBook(root, 200, { WritingAChapter: [51] })
    const r = assembleMaterials(root, KEY51)
    expect(r.ok).toBe(true)

    const tl = sectionText(root, KEY51.ChapterName, 'CurrentFactsAndContinuity')
    const tlEntries = tl.match(/^## /gm) ?? []
    expect(tlEntries.length).toBeLessThanOrEqual(21) // 20 Recently + The strange sound of the hit city gate(If not recently 20 within)

    const ledger = sectionText(root, KEY51.ChapterName, 'StoryLinePromiseClues')
    const roster = ledger.split('### remaining active entries')[1] ?? ''
    const rosterLines = roster.split('\n').filter((l) => /^- .+[.+〕$/.test(l.trim()))
    expect(rosterLines.length).toBeGreaterThan(0)
    expect(rosterLines.length).toBeLessThanOrEqual(100) // 1200 One line system for active items in the ledger,Don't fall with the scale of the book. The full text

    const manifest = readManifest(root, { Volume: KEY51.Volume, ChapterName: KEY51.ChapterName })
    expect(manifest).toBeTruthy()
    expect(manifest!.Segment).toHaveLength(10)
    for (const s of manifest!.Segment) {
      expect(typeof s.WordCount, `Section "${s.Segment}"There is a word count`).toBe('number')
    }
    expect(manifest!.TotalWordCount).toBe(manifest!.Segment.reduce((sum, s) => sum + s.WordCount, 0))
  })

  it('No. 51 Chapter linking paragraphs include paragraphs 50 End of chapter with 48-50 Chapter summary;No. 1 Chapter mark No previous chapter finalized(A6)', () => {
    const root = mkDir('webnovel-scale-link-')
    makeFixtureBook(root, 200, { WritingAChapter: [1, 51] })
    const r = assembleMaterials(root, KEY51)
    expect(r.ok).toBe(true)
    const link = sectionText(root, KEY51.ChapterName, 'RecentTextConnection')
    expect(link).toContain('This chapter ends at the city gate, the protagonist is about to enter the city')
    expect(link).toContain('### No.0048Chapter Chapter48')
    expect(link).toContain('### No.0049Chapter Chapter49')
    expect(link).toContain('### No.0050Chapter Chapter50')
    expect(link).not.toContain('### No.0047Chapter')

    const first = assembleMaterials(root, { Volume: 1, Chapter: 1, ChapterName: 'Chapter1' })
    expect(first.ok).toBe(true)
    const dir1 = paths.MaterialPackageCatalog(1, 'Chapter1')
    const linkFile = fs.readdirSync(path.join(root, dir1)).find((f) => f.includes('RecentTextConnection'))!
    const link1 = fs.readFileSync(path.join(root, dir1, linkFile), 'utf-8')
    expect(link1).toContain('(No finalized version of the previous chapter)')
    const manifest1 = readManifest(root, { Volume: 1, ChapterName: 'Chapter1' })
    expect(manifest1!.Segment.find((s) => s.Segment === 'RecentTextConnection')!.Integrity).toBe('Empty')
  })

  it('2 Zhang Shu and 200 Ratio of the total number of words in the chapter book material package ≤ 1.5(A7)', () => {
    const small = mkDir('webnovel-scale2-')
    makeFixtureBook(small, 2, { WritingAChapter: [2] })
    expect(assembleMaterials(small, { Volume: 1, Chapter: 2, ChapterName: 'Chapter2' }).ok).toBe(true)
    const smallTotal = readManifest(small, { Volume: 1, ChapterName: 'Chapter2' })!.TotalWordCount

    const big = mkDir('webnovel-scale200b-')
    makeFixtureBook(big, 200, { WritingAChapter: [51] })
    expect(assembleMaterials(big, KEY51).ok).toBe(true)
    const bigTotal = readManifest(big, { Volume: KEY51.Volume, ChapterName: KEY51.ChapterName })!.TotalWordCount

    expect(bigTotal / smallTotal).toBeLessThanOrEqual(1.5)
  })

  it('Segments exceeding the upper limit of the original segment will no longer be truncated.:Keep text verbatim,integrityNotTruncate,ChecklistNoneOriginal word count', () => {
    const root = mkDir('webnovel-scale-cap-')
    makeFixtureBook(root, 1, { WritingAChapter: [1] })
    const KeynoteText = 'Tone requirements: short sentences, pictures first, no explanation of emotions.'.repeat(200)
    const GiantContract = serializeDocument({ Status: 'Confirmed' }, [
      '# contract', '', '## Narrative style and writing style', '', KeynoteText, '',
      '## Creative forbidden areas and non-negotiable items', '', '- [Hard〕ProtagonistNot alloweddeath', '',
    ].join('\n'))
    writeFileAtomic(root, paths.Contract(), GiantContract)
    expect(assembleMaterials(root, { Volume: 1, Chapter: 1, ChapterName: 'Chapter1' }).ok).toBe(true)

    const manifest = readManifest(root, { Volume: 1, ChapterName: 'Chapter1' })!
    const Tentative = manifest.Segment.find((s) => s.Segment === 'TentativeAndWarning')!
    expect(Tentative.WordCount).toBeGreaterThan(2500) // Chaoyuan 2500 upper limit,Proving that we are indeed on the path to lifting the cap
    expect(Tentative.Integrity).not.toBe('Truncate')
    expect(Tentative).not.toHaveProperty('Original word count')

    const dir = paths.MaterialPackageCatalog(1, 'Chapter1')
    const files = fs.readdirSync(path.join(root, dir))
    const file = files.find((f) => f.includes('TentativeAndWarning'))!
    const body = fs.readFileSync(path.join(root, dir, file), 'utf-8')
    expect(body).toContain(KeynoteText) // Keep verbatim,Not cut to the upper limit
  })
})
