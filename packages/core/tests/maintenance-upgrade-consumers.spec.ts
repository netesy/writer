import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { previewBookUpgrade } from '../src/maintenance/upgrade-plan'
import { applyBookUpgrade } from '../src/maintenance/upgrade'
import { queryDueLedger, queryLedger, queryMemory, renderTimelineContent } from '../src/ledger'
import { computeMaterials, assembleMaterials, loadMaterialPackage } from '../src/assembly'
import { MaterialBudget } from '../src/assembly/budget'
import { rebuildResume } from '../src/recovery'
import { parseDocument } from '../src/repo/frontmatter'
import { paths } from '../src/repo/paths'
import { removeSync } from '../src/repo/remove'
import {
  consumerBookId, consumerKey, laterConsumerKey, createConsumerBook,
  consumerGit, consumerSnapshot, readConsumerFile,
} from './fixtures/maintenance-upgrade/consumer-book'

const temp = fs.realpathSync.native(os.tmpdir())
let workspace: string, root: string
beforeEach(() => { workspace = fs.mkdtempSync(path.join(temp, 'upgrade-consumers-')); root = createConsumerBook(workspace) })
afterEach(() => {
  if (path.dirname(workspace) !== temp || !path.basename(workspace).startsWith('upgrade-consumers-')) throw new Error('Unsafe fixture cleanup')
  removeSync(workspace)
})

function upgrade() {
  const before = consumerSnapshot(root), plan = previewBookUpgrade(root)
  expect(plan.state, JSON.stringify(plan.issues)).toBe('ready')
  expect(consumerSnapshot(root)).toEqual(before)
  const result = applyBookUpgrade(root, { bookId: consumerBookId, fingerprint: plan.fingerprint! })
  expect(result, JSON.stringify(result)).toMatchObject({ ok: true, state: 'committed' })
  for (const change of plan.changes) expect(readConsumerFile(root, change.relPath)).toBe(change.after)
  return plan
}

describe('full upgrade into current material and recovery consumers', () => {
  it('preserves ledger time filtering, source expressions, clue history and original versioned design bytes', () => {
    const contractBefore = parseDocument(readConsumerFile(root, paths.Contract())), outlineBefore = readConsumerFile(root, paths.ConfirmDetails(1, consumerKey.Chapter, consumerKey.ChapterName))
    const earlyBefore = queryLedger(root, { Classification: 'Timeline', ChapterCap: consumerKey.Chapter })
    expect(earlyBefore).toMatchObject({ ok: false, kind: 'parse-error' })
    expect(earlyBefore.entries).toEqual([])
    const plan = upgrade()
    expect(new Set(plan.changes.flatMap(change => change.rules))).toEqual(new Set(['C1-v1', 'C2-v1', 'C3-v1', 'C4-v1', 'C5-v1', 'C6-v1']))
    expect(plan.effects).toEqual(expect.arrayContaining([expect.objectContaining({ path: paths.ConfirmDetails(1, consumerKey.Chapter, consumerKey.ChapterName), sources: expect.arrayContaining([paths.Contract(), 'world book/Profile/Lin Zhou.md']) })]))
    const early = queryLedger(root, { Classification: 'Timeline', ChapterCap: consumerKey.Chapter })
    expect(early.ok).toBe(true)
    expect(early.entries.some(entry => entry.Name_2 === 'Meeting at the ferry' && renderTimelineContent(entry).includes('Time: Early next morning'))).toBe(true)
    expect(early.entries.some(entry => entry.Name_2 === 'meet again')).toBe(false)
    expect(queryLedger(root, { Classification: 'Timeline', ChapterCap: laterConsumerKey.Chapter }).entries.some(entry => entry.Name_2 === 'meet again')).toBe(true)
    expect(queryLedger(root, { Classification: 'Clues', ChapterCap: consumerKey.Chapter }).entries[0]?.Field['Status']).toBe('Buried')
    expect(queryLedger(root, { Classification: 'Clues', ChapterCap: laterConsumerKey.Chapter }).entries[0]?.Field['Status']).toBe('Received')
    const due = queryDueLedger(root, consumerKey)
    expect(due.ok).toBe(true)
    expect(JSON.stringify(due)).toContain('ferry mark')
    const contractAfter = parseDocument(readConsumerFile(root, paths.Contract()))
    expect(contractBefore.ok && contractBefore.data.fields).toMatchObject({ Version: 7, ParentVersion: 6 })
    expect(contractAfter.ok && contractAfter.data.fields).toMatchObject({ Version: 7, ParentVersion: 6, BookstoreFormatVersion: 1 })
    expect(readConsumerFile(root, paths.ConfirmDetails(1, consumerKey.Chapter, consumerKey.ChapterName))).toBe(outlineBefore)
    expect(parseDocument(readConsumerFile(root, 'world book/Profile/Lin Zhou.md'))).toMatchObject({ ok: true, data: { fields: { Version: 4, ParentVersion: 3, Nature: 'Facts' } } })
    expect(consumerGit(root, 'status', '--porcelain')).toBe('')
  }, 120_000)

  it('finds an older structured event beyond the recent-item budget and keeps future facts out of early materials', () => {
    upgrade()
    const before = consumerSnapshot(root), computed = computeMaterials(root, { ...consumerKey, PreviewOnly: true })
    expect(computed.ok).toBe(true)
    const continuity = computed.File!.find(file => file.relPath.includes('CurrentFactsAndContinuity'))!.content
    const entryCount = queryLedger(root, { Classification: 'Timeline', ChapterCap: consumerKey.Chapter }).entries.length
    expect(entryCount).toBeGreaterThan(MaterialBudget.TheMostRecentNumberOfTimelineItems)
    expect(continuity).toContain('## Meeting at the ferry\n')
    expect(continuity).toContain('event:[[Lin Zhou]] Meet the ferryman at the ferry')
    expect(continuity).toContain('Time: Early next morning')
    expect(continuity).not.toContain('Future ferry received the second letter')
    expect(continuity).not.toContain('## Archives0\n')
    const late = computeMaterials(root, { ...laterConsumerKey, PreviewOnly: true })
    expect(late.ok).toBe(true)
    expect(late.File!.find(file => file.relPath.includes('CurrentFactsAndContinuity'))!.content).toContain('Future ferry received the second letter')
    expect(computed.File!.find(file => file.relPath.includes('style of writing'))!.content).toContain('Preserve the sound of the tide with restrained narration')
    expect(consumerSnapshot(root)).toEqual(before)
  }, 120_000)

  it('rebuilds status from current entries and reuses actual saved material snapshots without rewriting migrated sources', () => {
    upgrade()
    const memory = queryMemory(root)
    expect(memory.ok).toBe(true)
    expect(memory.entries).toHaveLength(3)
    expect(memory.entries.every(entry => entry.Format !== 'old')).toBe(true)
    const before = consumerSnapshot(root), fresh = rebuildResume(root, consumerKey)
    expect(fresh.memory.entries.map(entry => entry.Name_2).sort()).toEqual(['%41', 'Preserve the ferry perspective', 'ferry narrative'].sort())
    expect(fresh.statusCard).toContain('book memory:3 Article')
    expect(fresh.reconciliation.ok).toBe(true)
    expect(fresh.injection.DetailedOutline).toContain('### Space-time anchoring\nferry,early morning')
    expect(consumerSnapshot(root)).toEqual(before)
    const sources = new Map([paths.Ledger('Timeline'), paths.Ledger('Clues'), paths.Contract(), 'book memory/ferry narrative.md'].map(relative => [relative, readConsumerFile(root, relative)]))
    const stored = assembleMaterials(root, consumerKey)
    expect(stored.ok).toBe(true)
    const saved = loadMaterialPackage(root, consumerKey), snapshotAfterMaterial = consumerSnapshot(root), resumed = rebuildResume(root, consumerKey)
    expect(resumed.injection.MaterialSection).toEqual(saved.Segment)
    expect(resumed.injection.MaterialSection['CurrentFactsAndContinuity']).toContain('event:[[Lin Zhou]] Meet the ferryman at the ferry')
    expect(resumed.injection.MaterialSection['CurrentFactsAndContinuity']).not.toContain('Future ferry received the second letter')
    expect(resumed.injection.MaterialSection['Writing style [entry slicing]']).toContain('Preserve the sound of the tide with restrained narration')
    for (const [relative, text] of sources) expect(readConsumerFile(root, relative)).toBe(text)
    expect(consumerSnapshot(root)).toEqual(snapshotAfterMaterial)
  }, 120_000)
})
