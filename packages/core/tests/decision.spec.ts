/**
 * 3c writer unity:decision write backIf the verification fails, the disk will not be released..
 *
 * writeSettlementDecision(original novel-tools Naked tool layer writing,incorporated into core):
 * List missing/machine stateParsing failedThat isfailed,Zero write disk;legal listTalentwriterulingField.
 */
import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as nodePath from 'node:path'
import * as os from 'node:os'
import { serializeMachineJson, MACHINE_SCHEMA_VERSION, writeSettlementDecision } from '../src/index'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
function mkBook(): string {
  const dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'webnovel-decision-'))
  roots.push(dir)
  return dir
}
afterAll(() => { for (const r of roots) { try { removeFixtureSync(r) } catch { /* Windows Handle delayed release */ } } })

const dir = nodePath.join('DraftArea', 'Final preparation', 'volume01-opening mission')
const Checklistabs = (root: string): string => nodePath.join(root, dir, 'Checklist.json')

describe('decision write back(writer unity,If the verification fails, the disk will not be released.)', () => {
  it('missing list.json → Fails without writing any files', () => {
    const root = mkBook()
    const r = writeSettlementDecision(root, { Volume: 1, ChapterName: 'opening mission' }, 'Approved')
    expect(r.ok).toBe(false)
    expect(fs.existsSync(nodePath.join(root, dir))).toBe(false)
  })

  it('List non-machine state → Parsing fails and the original text is not rewritten', () => {
    const root = mkBook()
    fs.mkdirSync(nodePath.join(root, dir), { recursive: true })
    fs.writeFileSync(Checklistabs(root), 'No json', 'utf-8')
    const r = writeSettlementDecision(root, { Volume: 1, ChapterName: 'opening mission' }, 'Approved')
    expect(r.ok).toBe(false)
    expect(fs.readFileSync(Checklistabs(root), 'utf-8')).toBe('No json')
  })

  it('legal list → ruling written,Machine state can be parsed', () => {
    const root = mkBook()
    fs.mkdirSync(nodePath.join(root, dir), { recursive: true })
    fs.writeFileSync(Checklistabs(root), serializeMachineJson({ File: [], Verify: 'Pass' }, MACHINE_SCHEMA_VERSION), 'utf-8')
    const r = writeSettlementDecision(root, { Volume: 1, ChapterName: 'opening mission' }, 'Returned')
    expect(r.ok).toBe(true)
    const text = fs.readFileSync(Checklistabs(root), 'utf-8')
    const parsed = JSON.parse(text)
    expect(parsed['Ruling']).toBe('Returned')
    expect(parsed['schemaVersion']).toBe(MACHINE_SCHEMA_VERSION)
  })
})
