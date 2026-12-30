/**
 * F6 Acceptance:Atomic write across disks.
 *
 * Recurrence:The old implementation created temporary files in os.tmpdir()(environment=C disk),The book warehouse is in the main warehouse D disk--
 * renameSync Sell across the board EXDEV.RepairaftertemporaryFiles andtargetSameDirectory,Same plate rename Atomic takes effect.
 * The book warehouse was deliberately built in process.cwd() down(with C Disk temporary directory)tokeepRecurrenceArticlepieces.
 */
import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as nodePath from 'node:path'
import { writeBatchAtomic, writeFileAtomic } from '../src/index'
import { removeFixtureSync } from './helpers/remove-fixture'

const bookRoot = fs.mkdtempSync(nodePath.join(process.cwd(), '.tmp_f6_'))

afterAll(() => {
  removeFixtureSync(bookRoot)
})

describe('F6:Atomic write across disks', () => {

  it('Single file and batch writing successful(The same goes for spreads),Complete content', () => {
    const rel = 'Finalize/volume01/0001-opening mission.md'
    writeBatchAtomic(bookRoot, [
      { relPath: 'outline/Volume planning/volume01/Chapter details/0001-opening mission.md', content: '# Chapter details\n' },
      { relPath: 'Draft area/draft/volume01-opening mission/manuscript1.md', content: 'Draft text' },
    ])
    expect(fs.existsSync(nodePath.join(bookRoot, 'Draft area/draft/volume01-opening mission/manuscript1.md'))).toBe(true)
    writeFileAtomic(bookRoot, rel, 'Atomic writing of text across disks.\n\nSecond paragraph.')
    expect(fs.readFileSync(nodePath.join(bookRoot, rel), 'utf-8')).toContain('Atomic writing of text across disks')
  })

  it('Directory has zero temporary residue after writing', () => {
    const dir = nodePath.join(bookRoot, 'Finalize/volume01')
    const residue = fs.readdirSync(dir).filter((f) => f.includes('.tmp') || f.startsWith('.webnovel-b1'))
    expect(residue).toEqual([])
  })

  it('Batch failed midway → full rollback,Zero residue,The original target is not overwritten by half-write', () => {
    const target = nodePath.join(bookRoot, 'Finalize/volume01/0001-opening mission.md')
    const before = fs.readFileSync(target, 'utf-8')
    // second op The parent directory has the same name as an existing file → staging halfway mkdir failed → trigger rollback
    expect(() => writeBatchAtomic(bookRoot, [
      { relPath: 'Finalize/volume01/0002-Chapter 2.md', content: 'Chapter 2' },
      { relPath: 'Finalize/volume01/0001-opening mission.md/son.md', content: 'x' },
    ])).toThrow(/Atomic write failed/)
    // first one op written 0002 Must be rolled back cleanly;The original target is not affected
    expect(fs.existsSync(nodePath.join(bookRoot, 'Finalize/volume01/0002-Chapter 2.md'))).toBe(false)
    expect(fs.readFileSync(target, 'utf-8')).toBe(before)
    const residue = fs.readdirSync(nodePath.join(bookRoot, 'Finalize/volume01')).filter((f) => f.startsWith('.webnovel-b1') || f.endsWith('.tmp'))
    expect(residue).toEqual([])
  })
})
