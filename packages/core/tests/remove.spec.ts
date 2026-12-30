import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { removeSync } from '../src/repo/remove'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
function mkRoot(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-remove-'))
  roots.push(dir)
  return dir
}
afterAll(() => { for (const r of roots) { try { removeFixtureSync(r) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })

describe('removeSync', () => {
  it('DeleteContainsEnglishpathfileswithDirectory,ENOENT Don\'t throw', () => {
    const root = mkRoot()
    const dir = path.join(root, 'Memory', 'inspiration')
    fs.mkdirSync(dir, { recursive: true })
    const file = path.join(dir, 'note.md')
    fs.writeFileSync(file, 'The golden finger that suddenly came to mind at night', 'utf-8')

    removeSync(file)
    expect(fs.existsSync(file)).toBe(false)

    removeSync(path.join(root, 'Memory'))
    expect(fs.existsSync(path.join(root, 'Memory'))).toBe(false)

    expect(() => removeSync(file)).not.toThrow()
  })
})

describe('removeFixtureSync', () => {
  it('short-lived EPERM/EBUSY English fixture directory can still be deleted after locking and retrying', () => {
    const root = mkRoot()
    const nested = path.join(root, 'Memory', 'note.md')
    fs.mkdirSync(path.dirname(nested), { recursive: true })
    fs.writeFileSync(nested, 'Short lock recurrence', 'utf-8')

    const delays: number[] = []
    let calls = 0
    removeFixtureSync(root, {
      maxRetries: 3,
      retryDelayMs: 15,
      sleep: (ms) => { delays.push(ms) },
      remove: (target) => {
        calls += 1
        if (calls === 1) throw Object.assign(new Error('locked'), { code: 'EPERM' })
        if (calls === 2) throw Object.assign(new Error('busy'), { code: 'EBUSY' })
        removeSync(target)
      },
    })

    expect(calls).toBe(3)
    expect(delays).toEqual([15, 15])
    expect(fs.existsSync(root)).toBe(false)
  })

  it('Non-transient errors are thrown immediately; they are thrown unchanged after the number of retries is exceeded.', () => {
    const sleepCalls: number[] = []
    expect(() => removeFixtureSync('unused', {
      maxRetries: 3,
      sleep: (ms) => { sleepCalls.push(ms) },
      remove: () => { throw Object.assign(new Error('invalid'), { code: 'EINVAL' }) },
    })).toThrow('invalid')
    expect(sleepCalls).toEqual([])

    let attempts = 0
    expect(() => removeFixtureSync('unused', {
      maxRetries: 2,
      retryDelayMs: 5,
      sleep: (ms) => { sleepCalls.push(ms) },
      remove: () => {
        attempts += 1
        throw Object.assign(new Error('still locked'), { code: 'EPERM' })
      },
    })).toThrow('still locked')
    expect(attempts).toBe(3)
    expect(sleepCalls).toEqual([5, 5])
  })
})
