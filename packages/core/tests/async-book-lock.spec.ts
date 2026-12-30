import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { withBookLock, withBookLockAsync, withBookWriteAsync, writeBatchAtomic } from '../src'
import { removeSync } from '../src/repo/remove'

let root: string
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-async-lock-')) })
afterEach(() => { removeSync(root) })
const lockPath = () => path.join(root, '.webnovel/book.lock')

describe('Bookstore lock while waiting for native write', () => {
  it('across await keepexclusive,samecallchainYesreentrantsyncSubmitYoharasonaffairs', async () => {
    let release!: () => void
    const paused = new Promise<void>(resolve => { release = resolve })
    const task = withBookWriteAsync(root, async () => {
      await paused
      expect(fs.existsSync(lockPath())).toBe(true)
      await withBookLockAsync(root, async () => {
        withBookLock(root, () => writeBatchAtomic(root, [{ relPath: 'outline/Story skeleton.md', content: 'Text\n' }]))
      })
      expect(fs.existsSync(lockPath())).toBe(true)
    }, { operationId: 'async-native-write', callId: 'call-1' })
    try {
      const owner = fs.readFileSync(lockPath(), 'utf8')
      expect(() => withBookLock(root, () => undefined)).toThrow(/Write locked/)
      await expect(withBookLockAsync(root, async () => undefined)).rejects.toThrow(/Write locked/)
      expect(fs.readFileSync(lockPath(), 'utf8')).toBe(owner)
    } finally { release(); await task }
    expect(fs.existsSync(lockPath())).toBe(false)
    expect(fs.readFileSync(path.join(root, 'outline/Story skeleton.md'), 'utf8')).toBe('Text\n')
    const audit = JSON.parse(fs.readFileSync(path.join(root, '.webnovel/operations/async-native-write.json'), 'utf8'))
    expect(audit).toMatchObject({ status: 'completed', callId: 'call-1', targets: ['outline/Story skeleton.md'] })
  })

  it.each(['throw', 'failure'] as const)('%s timeexplainputlockandReservefailedaudit,FollowafterCan be heavynewwrite', async mode => {
    const task = withBookLockAsync(root, async () => {
      await Promise.resolve()
      if (mode === 'throw') throw new Error('Native version conflict')
      return { ok: false, reason: 'Native version conflict' }
    }, { operationId: `failure-${mode}` })
    if (mode === 'throw') await expect(task).rejects.toThrow('Native version conflict')
    else await expect(task).resolves.toEqual({ ok: false, reason: 'Native version conflict' })
    expect(fs.existsSync(lockPath())).toBe(false)
    const audit = JSON.parse(fs.readFileSync(path.join(root, `.webnovel/operations/failure-${mode}.json`), 'utf8'))
    expect(audit.status).toBe('failed')
    expect(audit.error).toContain('Native version conflict')
    expect(withBookLock(root, () => 'write again')).toBe('write again')
  })

  it('Asynchronous critical sections cannot be started in synchronization locks', async () => {
    let nested!: Promise<void>
    withBookLock(root, () => { nested = withBookLockAsync(root, async () => undefined) })
    await expect(nested).rejects.toThrow(/Asynchronous writing must not be started within the synchronized bookstore lock/)
    expect(fs.existsSync(lockPath())).toBe(false)
  })
})
