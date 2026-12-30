import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { nextProposalNumber, parseDocument, retconEventOps } from '../src/index'
import { removeSync } from '../src/repo/remove'

const temporary = fs.realpathSync.native(os.tmpdir())
let root: string
beforeEach(() => { root = fs.mkdtempSync(path.join(temporary, 'webnovel-retcon-event-')) })
afterEach(() => {
  if (path.dirname(root) !== temporary || !path.basename(root).startsWith('webnovel-retcon-event-')) throw new Error('Unexpected fixture path')
  removeSync(root)
})

const input = { Volume: 2, Summary: 'Correct identity.', LedgerTraces: 'The original error has been corrected and other facts retained.' }

describe('RW06: production retcon event metadata roundtrip', () => {
  it('serializes the proposal, affected paths and ISO date while preserving the body', () => {
    const affected = ['Finalize/volume02/0017-identity.md', 'world book/Profile/A.md@3']
    const before = Date.now()
    const event = retconEventOps(root, { ...input, ProposalNumber: '0007', AffectedArtifacts: affected })
    const after = Date.now()
    const doc = parseDocument(event.content)
    expect(doc.ok).toBe(true)
    if (!doc.ok) throw new Error(doc.detail)
    expect(doc.data.fields).toMatchObject({ RelatedProposals: '0007', AffectedArtifacts: affected, Date: expect.any(String) })
    const date = doc.data.fields['Date'] as string
    expect(new Date(date).toISOString()).toBe(date)
    expect(Date.parse(date)).toBeGreaterThanOrEqual(before)
    expect(Date.parse(date)).toBeLessThanOrEqual(after)
    expect(doc.data.body).toBe('# Compensation event record\n\nCorrectionidentity.\n\n## Ledger traces\n\noriginalErrorAlreadyCorrection,OthersfactsReserve.\n')
    expect(event.relPath).toBe('Finalize/volume02/compensation/compensation-0001.md')
  })

  it('makes the missing-proposal state explicit and preserves an empty affected list', () => {
    const event = retconEventOps(root, { ...input, AffectedArtifacts: [] })
    const doc = parseDocument(event.content)
    expect(doc.ok && doc.data.fields['RelatedProposals']).toBe('(Unregistered proposal)')
    expect(doc.ok && doc.data.fields['AffectedArtifacts']).toEqual([])
  })

  it('prepares without creating directories, files or consuming a number', () => {
    const first = retconEventOps(root, { ...input, AffectedArtifacts: ['Finalize/volume02/0017-identity.md'] })
    expect(fs.readdirSync(root)).toEqual([])
    expect(nextProposalNumber(root)).toBe(1)
    expect(retconEventOps(root, { ...input, AffectedArtifacts: [] }).relPath).toBe(first.relPath)
    expect(fs.readdirSync(root)).toEqual([])
  })

  it('keeps the shared number pool and never overwrites an existing event', () => {
    const existing = path.join(root, 'Finalize/volume02/compensation/compensation-0008.md')
    fs.mkdirSync(path.dirname(existing), { recursive: true })
    fs.writeFileSync(existing, 'originalcompensationrecord,must not be overwritten.\n', 'utf8')
    const event = retconEventOps(root, { ...input, ProposalNumber: '0007', AffectedArtifacts: ['Finalize/volume02/0017-identity.md'] })
    expect(event.relPath).toBe('Finalize/volume02/compensation/compensation-0009.md')
    expect(fs.readFileSync(existing, 'utf8')).toBe('originalcompensationrecord,must not be overwritten.\n')
    expect(fs.existsSync(path.join(root, event.relPath))).toBe(false)
    const doc = parseDocument(event.content)
    expect(doc.ok && doc.data.fields['RelatedProposals']).toBe('0007')
  })
})
