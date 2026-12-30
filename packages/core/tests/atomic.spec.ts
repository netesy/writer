import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { writeBatchAtomic } from '../src/repo/atomic'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
function mkRoot(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-b1-'))
  roots.push(dir)
  return dir
}
afterAll(() => { for (const r of roots) { try { removeFixtureSync(r) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })

describe('batch atomic writes(mechanism B1)', () => {
  it('All successful:Directory automatically created,The content is correct', () => {
    const root = mkRoot()
    writeBatchAtomic(root, [
      { relPath: 'Finalize/volume01/0001-first meeting.md', content: 'Text_2' },
      { relPath: 'ledger/clues.md', content: 'account' },
    ])
    expect(fs.readFileSync(path.join(root, 'Finalize/volume01/0001-first meeting.md'), 'utf-8')).toBe('Text_2')
    expect(fs.readFileSync(path.join(root, 'ledger/clues.md'), 'utf-8')).toBe('account')
  })

  it('Path verification:Reject absolute paths with .. time travel(B1/B2 connect)', () => {
    const root = mkRoot()
    expect(() => writeBatchAtomic(root, [{ relPath: '../Cross the line.md', content: 'x' }])).toThrow(/path crossing/)
    expect(() => writeBatchAtomic(root, [{ relPath: 'D:/Absolutely.md', content: 'x' }])).toThrow(/Absolutely/)
    expect(fs.readdirSync(root)).toEqual([])
  })

  it('Failed midway:New file rollback deletion,Book warehouse semi-finished products', () => {
    const root = mkRoot()
    // Preset a directory,Make the second goal target rename stage failed(Directory cannot be overwritten with files)
    fs.mkdirSync(path.join(root, 'Placeholder directory'))
    expect(() => writeBatchAtomic(root, [
      { relPath: 'a/new file.md', content: 'New' },
      { relPath: 'Placeholder directory', content: 'x' },
    ])).toThrow(/Atomic write failed/)
    expect(fs.existsSync(path.join(root, 'a/new file.md'))).toBe(false)
    expect(fs.statSync(path.join(root, 'Placeholder directory')).isDirectory()).toBe(true) // Existing directories are not damaged
  })

  it('Failed midway:Recover original text from existing files,Zero loss', () => {
    const root = mkRoot()
    fs.mkdirSync(path.join(root, 'a'), { recursive: true })
    fs.writeFileSync(path.join(root, 'a/old.md'), 'old content', 'utf-8')
    fs.mkdirSync(path.join(root, 'Placeholder directory'))
    expect(() => writeBatchAtomic(root, [
      { relPath: 'a/old.md', content: 'new content' },
      { relPath: 'Placeholder directory', content: 'x' },
    ])).toThrow(/Atomic write failed/)
    expect(fs.readFileSync(path.join(root, 'a/old.md'), 'utf-8')).toBe('old content')
  })

  it('Failed midway:New files with English paths are also rolled back and deleted.', () => {
    const root = mkRoot()
    fs.mkdirSync(path.join(root, 'Placeholder directory'))
    expect(() => writeBatchAtomic(root, [
      { relPath: 'ledger/clues.md', content: 'account' },
      { relPath: 'Placeholder directory', content: 'x' },
    ])).toThrow(/Atomic write failed/)
    expect(fs.existsSync(path.join(root, 'ledger/clues.md'))).toBe(false)
  })
})
