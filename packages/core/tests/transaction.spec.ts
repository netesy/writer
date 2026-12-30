import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { createHash } from 'node:crypto'
import { listQuarantined, recoverTransactions, runTransaction, withBookLock, writeBatchAtomic } from '../src'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
function mkRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-txn-'))
  roots.push(root)
  return root
}
afterAll(() => { for (const root of roots) { try { removeFixtureSync(root) } catch { /* temp cleanup */ } } })

describe('Book storage write lock', () => {
  it('The same process can be nested and reentrant,Lock cleaning after exit', () => {
    const root = mkRoot()
    const seen: string[] = []
    withBookLock(root, () => {
      seen.push('outer')
      withBookLock(root, () => { seen.push('inner') })
    })
    expect(seen).toEqual(['outer', 'inner'])
    expect(fs.existsSync(path.join(root, '.webnovel', 'book.lock'))).toBe(false)
  })

  it('Active lock denies second writer,No blind deletion of locks', () => {
    const root = mkRoot()
    fs.mkdirSync(path.join(root, '.webnovel'), { recursive: true })
    fs.writeFileSync(path.join(root, '.webnovel', 'book.lock'), JSON.stringify({ pid: process.pid }) + '\n', 'utf-8')
    expect(() => withBookLock(root, () => undefined)).toThrow(/Write locked/)
    expect(fs.existsSync(path.join(root, '.webnovel', 'book.lock'))).toBe(true)
  })
})

describe('Multi-file transaction recovery', () => {
  it('Interrupt batch recovery of existing targets and delete new targets and temporary files in the same directory', () => {
    const root = mkRoot()
    const id = 'crashed'
    const tx = path.join(root, '.webnovel', 'transactions', id)
    fs.mkdirSync(path.join(tx, 'backups'), { recursive: true })
    fs.mkdirSync(path.join(root, 'Text_2'), { recursive: true })
    fs.writeFileSync(path.join(root, 'Text_2', 'old.md'), 'new content\n', 'utf-8')
    fs.writeFileSync(path.join(tx, 'backups', '0.bak'), 'old content\n', 'utf-8')
    fs.writeFileSync(path.join(root, 'Text_2', '.webnovel-txn-crashed-1.tmp'), 'temporary\n', 'utf-8')
    fs.writeFileSync(path.join(root, 'Text_2', 'new.md'), 'new goals\n', 'utf-8')
    const hash = createHash('sha256').update('new content\n').digest('hex')
    fs.writeFileSync(path.join(tx, 'manifest.json'), JSON.stringify({
      schemaVersion: 1,
      id,
      createdAt: new Date().toISOString(),
      phase: 'applying',
      entries: [
        { relPath: 'Text/old.md', tmpRel: `Text/.webnovel-txn-${id}-0.tmp`, backupRel: `.webnovel/transactions/${id}/backups/0.bak`, originalHash: createHash('sha256').update('old content\n').digest('hex'), hadOriginal: true, backupRecorded: true, applied: true, contentHash: hash },
        { relPath: 'Text/new.md', tmpRel: `Text/.webnovel-txn-${id}-1.tmp`, backupRel: `.webnovel/transactions/${id}/backups/1.bak`, originalHash: null, hadOriginal: false, backupRecorded: true, applied: true, contentHash: createHash('sha256').update('new goals\n').digest('hex') },
      ],
    }), 'utf-8')
    recoverTransactions(root)
    expect(fs.readFileSync(path.join(root, 'Text_2', 'old.md'), 'utf-8')).toBe('old content\n')
    expect(fs.existsSync(path.join(root, 'Text_2', 'new.md'))).toBe(false)
    expect(fs.existsSync(path.join(root, 'Text_2', '.webnovel-txn-crashed-1.tmp'))).toBe(false)
    expect(fs.existsSync(tx)).toBe(false)
  })

  it('manifest in rename Not yet tagged after applied Time-pressed content fingerprint recovery', () => {
    const root = mkRoot()
    const id = 'crashed-after-rename'
    const tx = path.join(root, '.webnovel', 'transactions', id)
    fs.mkdirSync(path.join(tx, 'backups'), { recursive: true })
    fs.mkdirSync(path.join(root, 'Text_2'), { recursive: true })
    fs.writeFileSync(path.join(root, 'Text_2', 'Chapter.md'), 'new\n', 'utf-8')
    fs.writeFileSync(path.join(tx, 'backups', '0.bak'), 'old\n', 'utf-8')
    fs.writeFileSync(path.join(tx, 'manifest.json'), JSON.stringify({
      schemaVersion: 1, id, createdAt: new Date().toISOString(), phase: 'applying',
      entries: [{ relPath: 'Text/Chapter.md', tmpRel: `Text/.webnovel-txn-${id}-0.tmp`, backupRel: `.webnovel/transactions/${id}/backups/0.bak`, originalHash: createHash('sha256').update('old\n').digest('hex'), hadOriginal: true, backupRecorded: true, applied: false, contentHash: createHash('sha256').update('new\n').digest('hex') }],
    }), 'utf-8')
    recoverTransactions(root)
    expect(fs.readFileSync(path.join(root, 'Text_2', 'Chapter.md'), 'utf-8')).toBe('old\n')
    expect(fs.existsSync(tx)).toBe(false)
  })

  it('Authors who change targets after an interruption are not overwritten by the recovery batch', () => {
    const root = mkRoot()
    const id = 'author-edited-after-crash'
    const tx = path.join(root, '.webnovel', 'transactions', id)
    fs.mkdirSync(path.join(tx, 'backups'), { recursive: true })
    fs.mkdirSync(path.join(root, 'Text_2'), { recursive: true })
    fs.writeFileSync(path.join(root, 'Text_2', 'Chapter.md'), 'The author later modified\n', 'utf-8')
    fs.writeFileSync(path.join(tx, 'backups', '0.bak'), 'old\n', 'utf-8')
    fs.writeFileSync(path.join(tx, 'manifest.json'), JSON.stringify({
      schemaVersion: 1, id, createdAt: new Date().toISOString(), phase: 'applying',
      entries: [{ relPath: 'Text/Chapter.md', tmpRel: `Text/.webnovel-txn-${id}-0.tmp`, backupRel: `.webnovel/transactions/${id}/backups/0.bak`, originalHash: createHash('sha256').update('old\n').digest('hex'), hadOriginal: true, backupRecorded: true, applied: true, contentHash: createHash('sha256').update('new\n').digest('hex') }],
    }), 'utf-8')
    expect(() => recoverTransactions(root)).toThrow(/Restore conflict/)
    expect(fs.readFileSync(path.join(root, 'Text_2', 'Chapter.md'), 'utf-8')).toBe('The author later modified\n')
    expect(fs.existsSync(tx)).toBe(false)
    const quarantined = listQuarantined(root)
    expect(quarantined).toHaveLength(1)
    expect(quarantined[0]!.targets).toEqual(['Text/Chapter.md'])
    expect(fs.readFileSync(path.join(root, quarantined[0]!.location, 'transaction/backups', '0.bak'), 'utf-8')).toBe('old\n')
  })

  it('No transaction directory remains after normal batch completion', () => {
    const root = mkRoot()
    runTransaction(root, [{ relPath: 'Text/Chapter.md', content: 'Text\n' }])
    expect(fs.readFileSync(path.join(root, 'Text_2', 'Chapter.md'), 'utf-8')).toBe('Text\n')
    expect(fs.readdirSync(path.join(root, '.webnovel', 'transactions'))).toEqual([])
  })

  it('incoming provenance Keep readable operation audits', () => {
    const root = mkRoot()
    writeBatchAtomic(root, [{ relPath: 'Text/Chapter.md', content: 'Text\n' }], {
      provenance: {
        operationId: 'op-test-001',
        sessionId: 'session-test',
        agentId: 'agent-test',
        toolName: 'novel_import_draft',
        callId: 'call-test',
      },
    })
    const audit = JSON.parse(fs.readFileSync(path.join(root, '.webnovel', 'operations', 'op-test-001.json'), 'utf-8')) as Record<string, unknown>
    expect(audit.status).toBe('completed')
    expect(audit.operationId).toBe('op-test-001')
    expect(audit.sessionId).toBe('session-test')
    expect(audit.agentId).toBe('agent-test')
    expect(audit.toolName).toBe('novel_import_draft')
    expect(audit.callId).toBe('call-test')
    expect(audit.targets).toEqual(['Text/Chapter.md'])
  })

  it('Transaction failures are also recorded failed stage instead of faking success', () => {
    const root = mkRoot()
    fs.mkdirSync(path.join(root, 'Placeholder directory'), { recursive: true })
    expect(() => writeBatchAtomic(root, [{ relPath: 'Placeholder directory', content: 'Cannot overwrite directory' }], {
      provenance: { operationId: 'op-test-failed', toolName: 'test' },
    })).toThrow(/Atomic write failed/)
    const audit = JSON.parse(fs.readFileSync(path.join(root, '.webnovel', 'operations', 'op-test-failed.json'), 'utf-8')) as Record<string, unknown>
    expect(audit.status).toBe('failed')
    expect(String(audit.error)).toMatch(/affairs|EPERM|Directory/)
  })
})
