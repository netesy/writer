import { describe, expect, it, vi } from 'vitest'
import * as os from 'node:os'
import * as path from 'node:path'

const probes = vi.hoisted(() => [] as string[])
vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs')>()
  const native = (p: import('node:fs').PathLike, ...rest: unknown[]) => {
    probes.push(String(p))
    return (real.realpathSync.native as (...args: unknown[]) => string)(p, ...rest)
  }
  const realpathSync = Object.assign((...args: Parameters<typeof real.realpathSync>) => real.realpathSync(...args), { native })
  const wrapped = { ...real, realpathSync }
  return { ...wrapped, default: wrapped }
})

describe('In-transaction caching of bookstore roots canonical path(PR-15)', () => {
  it('10 The batch of files no longer recalculates the bookstore root file by file.', async () => {
    const fs = await import('node:fs')
    const { writeBatchAtomic } = await import('../src')
    const { removeFixtureSync } = await import('./helpers/remove-fixture')
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tx-canon-')))
    try {
      fs.mkdirSync(path.join(root, 'Text_2'), { recursive: true })
      writeBatchAtomic(root, [{ relPath: 'Text/warmup.md', content: 'warmup' }])
      probes.length = 0
      writeBatchAtomic(root, [{ relPath: 'Text/one.md', content: 'one' }])
      const singleProbes = probes.filter(p => p === root).length
      probes.length = 0
      writeBatchAtomic(root, Array.from({ length: 10 }, (_, i) => ({ relPath: `Text/${i}.md`, content: String(i) })))
      const rootProbes = probes.filter((p) => p === root).length
      // Extra entry-point checks are constant: root probes must not grow with batch size.
      expect(rootProbes).toBeLessThanOrEqual(singleProbes)
      for (let i = 0; i < 10; i++) expect(fs.readFileSync(path.join(root, `Text/${i}.md`), 'utf8')).toBe(String(i))
    } finally {
      removeFixtureSync(root)
    }
  })
})
