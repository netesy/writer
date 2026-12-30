import { afterEach, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { listQuarantined, writeBatchAtomic, writeFileAtomic } from '../src'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
function book(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tx-quarantine-'))
  roots.push(root)
  return root
}
afterEach(() => {
  for (const root of roots.splice(0)) removeFixtureSync(root)
})

describe('affairsquarantinewithdurableization(PR-4)', () => {
  it('Batch with corrupt manifest remains in quarantine, writes are paused when destination is unknown', () => {
    const root = book()
    const tx = path.join(root, '.webnovel/transactions/bad')
    fs.mkdirSync(tx, { recursive: true })
    fs.writeFileSync(path.join(tx, 'manifest.json'), '{oops')
    expect(() => writeFileAtomic(root, 'a.md', 'x')).toThrow('target unknown')
    expect(fs.existsSync(path.join(root, 'a.md'))).toBe(false)
    expect(fs.existsSync(tx)).toBe(false)
    const [record] = listQuarantined(root)
    expect(record).toMatchObject({ id: 'bad', targets: null })
    expect(fs.readFileSync(path.join(root, record!.location, 'transaction/manifest.json'), 'utf8')).toBe('{oops')
  })

  it('.git pointer points to non Git Do not create any files outside the library when cataloging', () => {
    const root = book()
    const outside = path.join(book(), 'not-a-git-dir')
    fs.writeFileSync(path.join(root, '.git'), `gitdir: ${outside}\n`)
    writeFileAtomic(root, 'a.md', 'x')
    expect(fs.existsSync(outside)).toBe(false)
  })
})
