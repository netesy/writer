import { afterEach, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { diagnoseBookRuntime, writeBatchAtomic, writeFileAtomic } from '../src'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
function book(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'runtime-messages-'))
  roots.push(root)
  fs.mkdirSync(path.join(root, '.webnovel'))
  return root
}
afterEach(() => { for (const root of roots.splice(0)) removeFixtureSync(root) })
function message(fn: () => unknown): string {
  try { fn() } catch (error) { return error instanceof Error ? error.message : String(error) }
  return ''
}

describe('book warehouselayerReport an errortextcase(PR-5)', () => {
  it('Path and lock errors do not contain internal numbers or nesting Error prefix,andgivenNext step', () => {
    const root = book()
    const texts = [
      message(() => writeFileAtomic(root, '/abs.md', 'x')),
      message(() => writeFileAtomic(root, '../up.md', 'x')),
    ]
    fs.writeFileSync(path.join(root, '.webnovel/book.lock'), JSON.stringify({ pid: process.pid }))
    texts.push(message(() => writeBatchAtomic(root, [{ relPath: 'a.md', content: 'x' }])))
    for (const text of texts) {
      expect(text).not.toBe('')
      expect(text).not.toMatch(/\(B\d|Error:/)
      expect(text).toMatch(/please/)
    }
  })

  it('Diagnostic lists residual locks and quarantined transactions that do not modify files', () => {
    const root = book()
    expect(diagnoseBookRuntime(root)).toEqual([])
    fs.writeFileSync(path.join(root, '.webnovel/acquire.lock'), JSON.stringify({ pid: 999_999, hostname: os.hostname() }))
    const tx = path.join(root, '.webnovel/transactions/bad')
    fs.mkdirSync(tx, { recursive: true })
    fs.writeFileSync(path.join(tx, 'manifest.json'), '{oops')
    expect(() => writeFileAtomic(root, 'a.md', 'x')).toThrow('target unknown')
    fs.writeFileSync(path.join(root, '.webnovel/acquire.lock'), JSON.stringify({ pid: 999_999, hostname: os.hostname() }))
    const notes = diagnoseBookRuntime(root)
    expect(notes.some((note) => note.includes('acquire.lock'))).toBe(true)
    expect(notes.some((note) => note.includes('.webnovel/quarantine/'))).toBe(true)
    expect(fs.existsSync(path.join(root, '.webnovel/acquire.lock'))).toBe(true)
  })
})
