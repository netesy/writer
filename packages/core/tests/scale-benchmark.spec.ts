import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {
  assembleMaterials, computeMaterials, deriveChapterFacts, listChapters, loadMaterialPackage,
  paths, queryLedger, scanChapter, serializeDocument, syncFinalizedIndex,
  searchFinalized, writeAuthorMemory,
} from '../src/index'
import { makeFixtureBook, writeFixtureOutline } from './helpers/fixture-book'
import type { EmbeddingProvider } from '../src/retrieval/types'
import { removeFixtureSync } from './helpers/remove-fixture'

/** certaintyEmbedpile(Nonenetwork):textcodeBitpseudo vector,supplyCapacitybenchmarkMeasureIndexbuildpath,NoImpersonatetrueEmbedquality. */
const stubVec = (text: string): readonly number[] => {
  const v = [0, 0, 0, 0, 0, 0, 0, 0]
  for (let i = 0; i < text.length; i++) v[i % 8] += text.charCodeAt(i) % 997
  return v.map((x) => x / 1000)
}
const stubProvider: EmbeddingProvider = {
  metadata: { provider: 'stub', model: 'stub-8d', dimensions: 8, revision: 'v1', batchSize: 64 },
  embed: (inputs) => Promise.resolve(inputs.map((input) => stubVec(input.text))),
  embedBatch: (inputs) => Promise.resolve(inputs.map((input) => stubVec(input.text))),
}

/**
 * 10B synthesisCapacitybenchmark(Task 09-06-longform-scale-validation).
 * Fixedspeciesson,NoRequestmodel;200/1000 Chapter,approx. 200 millionwordbook warehouse.
 * DefaultskiptoNo slowdown routinetest;explicitrun:SCALE_BENCH=1 pnpm exec vitest run packages/core/tests/scale-benchmark.spec.ts
 */

const RUN = process.env['SCALE_BENCH'] === '1'
const KEEP = process.env['KEEP_10B'] === '1'
const REPS = 5

const roots: string[] = []
afterAll(() => {
  if (KEEP) return
  for (const root of roots) {
    try { removeFixtureSync(root) } catch { /* %TEMP% harmless residue */ }
  }
})

interface BenchResult { op: string; book: string; median: number; p95: number; detail?: string }
const results: BenchResult[] = []

function timeOp(op: string, book: string, fn: () => unknown, detail?: string): void {
  const times: number[] = []
  for (let i = 0; i < REPS; i++) {
    const t0 = performance.now()
    fn()
    times.push(performance.now() - t0)
  }
  times.sort((a, b) => a - b)
  results.push({ op, book, median: times[Math.floor(times.length / 2)]!, p95: times[Math.min(times.length - 1, Math.ceil(times.length * 0.95) - 1)]!, detail })
}

function makeBook(label: string, chapters: number, opts?: { NumberOfMemories?: number; VolumeSummary?: number }): { root: string; buildMs: number } {
  const t0 = performance.now()
  const root = fs.mkdtempSync(path.join(os.tmpdir(), `webnovel-10b-${label}-`))
  roots.push(root)
  makeFixtureBook(root, chapters, { NumberOfChaptersPerVolume: 50 })
  // fixturesupplementremember:Final chapterMustseeYu Benvolumeoutlinescaffolding(truebookinsideoutlineFollowChapterrolling fillremember)
  const lateVol = Math.ceil(chapters / 50)
  writeFixtureOutline(root, lateVol, chapters + 1)
  fs.appendFileSync(path.join(root, paths.Outline(lateVol)), `
- Tie at the end of the roll:Chapter${chapters + 1} [Confirmed〕
`, 'utf-8')
  const memoryCount = opts?.NumberOfMemories ?? 0
  for (let i = 1; i <= memoryCount; i++) {
    const r = writeAuthorMemory(root, {
      Name_2: `decision sample${String(i).padStart(3, '0')}`, Class: 'decision making',
      Description: `No.${i}A one-sentence description of the article's author's decision`,
      Label: ['capacity fixture'],
      Source_2: 'Dialogue and co-creation', Text_2: `This is the first${i}The text of the article's author's decision-making records the basis for judgment and applicable boundaries at that time.`.repeat(3),
    })
    if (!r.ok) throw new Error(`Memory write failed:${r.reason}`)
  }
  for (let v = 1; v <= (opts?.VolumeSummary ?? 0); v++) {
    const rel = paths.VolumeSummary(v)
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
    fs.writeFileSync(path.join(root, rel), `# Volume summary

volume${v}ofstageSummary:Main lineadvancewithForeshadowingStatus.
`.repeat(20), 'utf-8')
  }
  // Thicken the final chapter to approx. 2500 word/Chapter(1000 Chapter ≈ 250 millionwordtotalFinalize),keepcertaintycontent
  const finalizedDir = path.join(root, 'Finalize')
  const fatten = (dir: string): void => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, e.name)
      if (e.isDirectory()) fatten(abs)
      else if (e.name.endsWith('.md') && !e.name.endsWith('.gitkeep')) {
        fs.appendFileSync(abs, `\n${'The plot advances according to the detailed outline, and clues are laid and recovered chapter by chapter.'.repeat(120)}\n`, 'utf-8')
      }
    }
  }
  fatten(finalizedDir)
  return { root, buildMs: performance.now() - t0 }
}

function charCount(root: string): number {
  let total = 0
  const walk = (dir: string): void => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, e.name)
      if (e.isDirectory()) walk(abs)
      else if (e.name.endsWith('.md')) total += fs.readFileSync(abs, 'utf-8').length
    }
  }
  walk(path.join(root, 'Finalize'))
  return total
}

async function benchBook(label: string, root: string, chapters: number): Promise<void> {
  const late = { Volume: Math.ceil(chapters / 50), Chapter: chapters + 1, ChapterName: `Chapter${chapters + 1}` }
  const early = { Volume: 1, Chapter: 1, ChapterName: 'Chapter1' }

  timeOp('listChapters', label, () => {
    const keys = listChapters(root)
    expect(keys.filter((k) => k.Chapter > 0).length).toBeGreaterThanOrEqual(chapters)
  })
  timeOp('scanChapter+derive(Final chapter)', label, () => {
    const sc = scanChapter(root, late)
    expect(sc.key.Chapter).toBe(late.Chapter)
    expect(deriveChapterFacts(sc).FactualItem.length).toBeGreaterThan(0)
  })
  timeOp('assembleMaterials(Final chapter)', label, () => {
    const r = assembleMaterials(root, late)
    expect(r.ok, r.gaps.join(';')).toBe(true)
  }, 'ten sections+window slice')
  timeOp('loadMaterialPackage(Final chapter)', label, () => {
    const pkg = loadMaterialPackage(root, late)
    expect(pkg.Question, pkg.Question.join(';')).toEqual([])
    expect(Object.keys(pkg.Segment).length).toBeGreaterThan(0)
  })
  timeOp('queryLedger(All clues)', label, () => {
    const r = queryLedger(root, { Name_2: 'Clues' })
    expect(r.ok).toBe(true)
  })
  timeOp('queryLedger(chapter cap=50)', label, () => {
    const r = queryLedger(root, { Name_2: 'Clues', ChapterCap: 50 })
    expect(r.ok).toBe(true)
  })
  const syncTimes: number[] = []
  let syncDetail = ''
  for (let i = 0; i < REPS; i++) {
    const t0 = performance.now()
    const syncResult = await syncFinalizedIndex(root, { getProvider: () => stubProvider })
    if (!syncResult.ok) throw new Error(`Index synchronization failed:${syncResult.failure.message}`)
    syncTimes.push(performance.now() - t0)
    syncDetail = `Index${syncResult.state.chapters}Chapter/scene generation${syncResult.state.generated}`
  }
  syncTimes.sort((a, b) => a - b)
  results.push({ op: 'syncFinalizedIndex(Full reconstruction)', book: label, median: syncTimes[Math.floor(syncTimes.length / 2)]!, p95: syncTimes[syncTimes.length - 1]!, detail: syncDetail })
  const searchTimes: number[] = []
  for (let i = 0; i < REPS; i++) {
    const t0 = performance.now()
    const r = await searchFinalized(root, { query: 'city gate', mode: 'keyword' })
    expect(r.ok).toBe(true)
    searchTimes.push(performance.now() - t0)
  }
  searchTimes.sort((a, b) => a - b)
  results.push({ op: 'searchFinalized(keywords)', book: label, median: searchTimes[Math.floor(searchTimes.length / 2)]!, p95: searchTimes[searchTimes.length - 1]!, detail: syncDetail })
  // historical chaptersinvariant:firstChapterwithFinal chapterMaterialaverageNot allowedString infutureChapter Facts
  expect(computeMaterials(root, early).ok).toBe(true)
  const latePkg = loadMaterialPackage(root, late)
  expect(latePkg.Question).toEqual([])
  const lateText = JSON.stringify(latePkg.Segment)
  expect(/No\.9\d{3}Chapter|facts@No\.9\d{3}Chapter/.test(lateText)).toBe(false)
  results.push({ op: 'invariant:historical chapters', book: label, median: 0, p95: 0, detail: 'Pass' })
}

describe.skipIf(!RUN)('10B synthesisCapacitybenchmark(200/1000 Chapter)', () => {
  it('200 chapter book', async () => {
    const small = makeBook('200', 200, { NumberOfMemories: 30, VolumeSummary: 4 })
    await benchBook('200Chapter', small.root, 200)
    writeReport({ SmallBook: { chapters: 200, FinalWordCount: charCount(small.root), buildMs: Math.round(small.buildMs), Memory: 30, VolumeSummary: 4 } }, '200')
  }, 300_000)

  it('1000 chapter book', async () => {
    const big = makeBook('1000', 1000, { NumberOfMemories: 200, VolumeSummary: 20 })
    await benchBook('1000Chapter', big.root, 1000)
    writeReport({ BigBook: { chapters: 1000, FinalWordCount: charCount(big.root), buildMs: Math.round(big.buildMs), Memory: 200, VolumeSummary: 20 } }, '1000')
  }, 600_000)
})

function writeReport(fixture: Record<string, unknown>, tag: string): void {
  const report = {
    date: '2026-09-19',
    node: process.version,
    platform: process.platform,
    reps: REPS,
    fixture,
    results: [...results],
    roots: KEEP ? roots : undefined,
  }
  fs.mkdirSync('.tmp/scale-benchmark', { recursive: true })
  fs.writeFileSync(`.tmp/scale-benchmark/10b-benchmark-results-${tag}-2026-09-19.json`, JSON.stringify(report, null, 2) + '\n')
  for (const r of results) console.log(`${r.book} ${r.op}: median ${r.median.toFixed(1)}ms p95 ${r.p95.toFixed(1)}ms ${r.detail ?? ''}`)
}
