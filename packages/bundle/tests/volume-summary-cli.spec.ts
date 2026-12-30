import { afterAll, describe, expect, it, vi } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { paths, seedMinDesign, serializeDocument, writeFileAtomic } from '@webnovel/core'
import { volumeSummaryCli } from '../src/scripts/volume-summary-cli'
import { removeFixtureSync } from '../../core/tests/helpers/remove-fixture'

const roots: string[] = []
function mkBook(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-volsum-cli-'))
  roots.push(dir)
  seedMinDesign(dir)
  return dir
}
afterAll(() => { for (const r of roots) { try { removeFixtureSync(r) } catch { /* Windows Handle delayed release */ } } })

function finalize(root: string, chapters: number, opts: { MissingAbstract?: number[] } = {}): void {
  writeFileAtomic(root, paths.Outline(1), '# outline\n\nvolume01|1 case/3 Chapter\n\n## narrative structure [Confirmed〕\n\nx\n\n## Cash out at the end of the roll [Confirmed〕\n\n- Close the case.\n')
  for (const name of ['StoryLine', 'CharacterArc', 'Commitment', 'Timeline'] as const) {
    writeFileAtomic(root, paths.Ledger(name), `# ${name}\n`)
  }
  for (let n = 1; n <= chapters; n += 1) {
    const fin = path.join(root, `Finalize/volume01/${String(n).padStart(4, '0')}-No.${n}case.md`)
    fs.mkdirSync(path.dirname(fin), { recursive: true })
    fs.writeFileSync(fin, serializeDocument({ Status: 'Finalized' }, 'Text_2'), 'utf-8')
    if (opts.MissingAbstract?.includes(n)) continue
    const sum = path.join(root, paths.ChapterSummary(1, n, `No.${n}case`))
    fs.mkdirSync(path.dirname(sum), { recursive: true })
    fs.writeFileSync(sum, `# Chapter summary

No.${n}Case summary.`, 'utf-8')
  }
}

function captureRun(argv: string[]): { code: number; out: string } {
  const lines: string[] = []
  const logSpy = vi.spyOn(console, 'log').mockImplementation((msg?: unknown) => { lines.push(String(msg)) })
  const errSpy = vi.spyOn(console, 'error').mockImplementation((msg?: unknown) => { lines.push(String(msg)) })
  try {
    const code = volumeSummaryCli(argv)
    return { code, out: lines.join('\n') }
  } finally {
    logSpy.mockRestore()
    errSpy.mockRestore()
  }
}

describe('Volume Summary Candidate Thin Entry Exit Code(F21-2)', () => {
  it('Ledger missing/damaged → exit 1(The prerequisite is not satisfied);Normal and truthful reporting of vacancies → exit 0', () => {
    // normal:The ledger has in-volume entries in the thread
    const okBook = mkBook()
    finalize(okBook, 3)
    writeFileAtomic(okBook, paths.Ledger('Clues'), '# clues\n\n## copper lamp hook\nStatus:Received\nembedding point:No.0001Chapter\n\n### Text\nrowtrace.\n')
    const okRun = captureRun(['--book', okBook, '--volume', '1'])
    expect(okRun.code).toBe(0)
    expect(JSON.parse(okRun.out).ok).toBe(true)

    // Report vacancies truthfully:lack of rank2Chapter summary(The ledger is empty) → exit 0,ok:false
    const lackBook = mkBook()
    finalize(lackBook, 3, { MissingAbstract: [2] })
    writeFileAtomic(lackBook, paths.Ledger('Clues'), '# clues\n')
    const lackRun = captureRun(['--book', lackBook, '--volume', '1'])
    expect(lackRun.code).toBe(0)
    expect(JSON.parse(lackRun.out).ok).toBe(false)

    // Ledger missing:No lead ledger created → exit 1
    const missingBook = mkBook()
    finalize(missingBook, 3)
    const missingRun = captureRun(['--book', missingBook, '--volume', '1'])
    expect(missingRun.code).toBe(1)
    expect(JSON.parse(missingRun.out).ok).toBe(false)

    // Ledger damage:Repeating fields → exit 1
    const badBook = mkBook()
    finalize(badBook, 3)
    writeFileAtomic(badBook, paths.Ledger('Clues'), '# clues\n\n## bad\nStatus:Buried\nStatus:Shown\n')
    const badRun = captureRun(['--book', badBook, '--volume', '1'])
    expect(badRun.code).toBe(1)
    expect(JSON.parse(badRun.out).ok).toBe(false)
  })
})
