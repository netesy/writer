import { afterEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { syncBuiltinESMExports } from 'node:module'
import { writeFileAtomic } from '../src/repo/atomic'
import { removeSync } from '../src/repo/remove'

const roots: string[] = []
afterEach(() => {
  vi.restoreAllMocks()
  syncBuiltinESMExports()
  for (const root of roots.splice(0)) removeSync(root)
})

function fixture(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-rename-'))
  roots.push(root)
  return root
}

describe('affairs rename failure boundary', () => {
  it.runIf(process.platform === 'win32')('short-lived EPERM afterCompletewholebatch,NostaySemi-finished products', () => {
    const root = fixture()
    const original = fs.renameSync
    let attempts = 0
    vi.spyOn(fs, 'renameSync').mockImplementation((source, target) => {
      if (String(source).endsWith('.preparing') && ++attempts < 3) {
        throw Object.assign(new Error('transient reader'), { code: 'EPERM' })
      }
      original(source, target)
    })
    syncBuiltinESMExports()
    writeFileAtomic(root, 'Finalize/volume01/0001-Beginning.md', 'full text')
    expect(attempts).toBe(3)
    expect(fs.readFileSync(path.join(root, 'Finalize/volume01/0001-Beginning.md'), 'utf8')).toBe('full text')
    expect(fs.readdirSync(path.join(root, '.webnovel', 'transactions'))).toEqual([])
  })

  it('EXDEV NoTry again,ReserveNot yetpublishbatchandNo photo source', () => {
    const root = fixture()
    const original = fs.renameSync
    let attempts = 0
    vi.spyOn(fs, 'renameSync').mockImplementation((source, target) => {
      if (String(source).endsWith('.preparing')) {
        attempts++
        throw Object.assign(new Error('EXDEV'), { code: 'EXDEV' })
      }
      original(source, target)
    })
    syncBuiltinESMExports()
    expect(() => writeFileAtomic(root, 'Text.md', 'Should not place the order')).toThrow('EXDEV')
    expect(attempts).toBe(1)
    expect(fs.existsSync(path.join(root, 'Text.md'))).toBe(false)
    expect(fs.readdirSync(path.join(root, '.webnovel', 'transactions'))).toHaveLength(1)
  })
})
