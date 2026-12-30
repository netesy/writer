/**
 * R21「The script is just calculated but not written"lockdietest(2026-09-05 Real machineafterSplit:runReview onceinscriptwithinstraightfallAudit records).
 *
 * computeReview Pure calculation zero write disk;Deterministic moduleofDiscoveryby ingestFindings Write back to disk module by module--
 * modulestateSetup completed,DiscoveryWhole batch replacement,Empty findingsalsowantwrite back(Setup completed),net effectwith runReview writediskconsistent.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import * as path from 'node:path'
import * as os from 'node:os'
import { seedMinDesign, serializeDocument, writeCandidate, confirmOutline, draftHashOf, reviewInputFingerprintOf, loadMaterialPackage, countProseText } from '@webnovel/core'
import { computeReview, ingestFindings, listChecks, registerCheck, registerDefaultChecks, resetChecks, runReview, type CheckInput } from '../src/index'
import { removeSync } from '../../core/src/repo/remove'

const roots: string[] = []
function mkBook(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-script-nowrite-'))
  roots.push(dir)
  seedMinDesign(dir)
  return dir
}
afterAll(() => roots.forEach(root => removeSync(root)))
beforeEach(() => { resetChecks(); registerDefaultChecks() })
afterEach(() => { vi.restoreAllMocks(); syncBuiltinESMExports() })

const key = { Volume: 1, Chapter: 1, ChapterName: 'opening mission' } as const

function readyBookWithPendingDraft(root: string): void {
  const refs = ['work contract/contract.md@1', 'world book/Profile/Protagonist.md@1']
  const body = [
    '# Chapter details', '',
    '## positioning segment', '',
    '### Source fields and merge relationships', 'The opening task is undertaken in a single chapter', '',
    '### Chapter function', '',
    '- [Hard〕The protagonist must be named and appear at the opening', '',
    '### perspective and focus', 'Protagonist\'s perspective', '',
    '### Space-time anchoring', 'City gate, early morning', '',
    '### start and end boundaries', 'From arriving at the city gate to discovering something strange', '',
    '### Storyline and Commitment Distribution', 'Advance mainline commitments', '',
    '### information boundary', 'Only reveal what the protagonist sees', '',
    '### Mood and Rhythm Targets', 'Leave a hook after tension', '',
    '### Precondition check results', 'The source and window have been checked, and the preset settings are not blank.', '',
    '## Detailed outline section', '', '### unit 1', '',
    '- target: Exception found', '- characters: Protagonist', '- time and space: city gate',
    '- action/conflict: Cross-examination and discovery', '- Information disclosure: Abnormal clues', '- status change: from calm to alert', '',
  ].join('\n')
  writeCandidate(root, { Volume: 1, Chapter: 1, ChapterName: key.ChapterName, SourceCited: refs, body })
  const r = confirmOutline(root, key)
  if (!r.ok) throw new Error(`confirm failed:${r.gaps.join(';')}`)
  fs.mkdirSync(path.join(root, 'Draft area/draft/volume01-opening mission'), { recursive: true })
  fs.writeFileSync(path.join(root, 'Draft area/draft/volume01-opening mission/manuscript1.md'), serializeDocument({ Role: 'ManuscriptToBeReviewed' }, 'He walked into the rain and counted the flags and flags on the street corner.'), 'utf-8')
}

describe('R21 The script is just calculated but not written(computeReview with ingestFindings Division of labor)', () => {
  it.each(['Draft', 'DetailedOutline'])('F05 %sinreadroomchange,CheckwithfingerprintStill in usesameportioninput,lateArriveloadNocanwrite back', (changed) => {
    const root = mkBook()
    readyBookWithPendingDraft(root)
    const target = path.join(root, changed === 'Draft'
      ? 'Draft area/draft/volume01-opening mission/manuscript1.md'
      : 'outline/Volume planning/volume01/Chapter details/0001-opening mission.md')
    const original = fs.readFileSync
    let reads = 0
    vi.spyOn(fs, 'readFileSync').mockImplementation((...args: Parameters<typeof fs.readFileSync>) => {
      const text = original(...args)
      if (path.normalize(String(args[0])) === path.normalize(target) && ++reads === (changed === 'Draft' ? 2 : 1)) {
        fs.writeFileSync(target, `${String(text)}
AuthorinDuring inspectionsupplementwriteGot itnew content.
`)
      }
      return text
    })
    syncBuiltinESMExports()
    let checked: CheckInput | undefined
    registerCheck({ Name_2: 'Enter identity check', WhatToInterrogate: 'Enter identity', DependOnMaterial: [], ExecutionForm: 'deterministic code', ScopeOfApplication: 'Chapter',
      run(input) { checked = input; return [] } })
    const result = computeReview(root, key)
    expect(result.ok).toBe(true)
    expect(checked).toBeDefined()
    expect(result.record!.ReviewHash).toBe(draftHashOf(checked!.ManuscriptToBeReviewed))
    expect(result.TextStatistics).toMatchObject({
      ...countProseText(checked!.ManuscriptToBeReviewed),
      ReviewHash: result.record!.ReviewHash,
      ReadingFingerprints: result.record!.ReadingFingerprints,
    })
    expect(result.record!.ReadingFingerprints).toBe(reviewInputFingerprintOf({
      Text_2: checked!.ManuscriptToBeReviewed, DetailedOutline: checked!.DetailedOutline,
      MaterialList: loadMaterialPackage(root, key).ReviewMaterialIdentification, Plan: result.record!.Plan,
    }))
    expect(ingestFindings(root, key, 'Enter identity check', [], result.record!.ReadingFingerprints).ok).toBe(false)
  })

  it('computeReview Not placing the order:Run and check,Draft area/review Directory does not exist', () => {
    const root = mkBook()
    readyBookWithPendingDraft(root)
    const r = computeReview(root, key)
    expect(r.ok).toBe(true)
    expect(r.record?.Module['TextSpecificationCheck']?.Complete).toBe(true)
    expect(r.record?.Module['Chapter structure review']?.ToBeWrittenBack).toBe(true)
    expect(fs.existsSync(path.join(root, 'Draft area/review'))).toBe(false)
  })

  it('After module-by-module writeback, records are placed on disk:Deterministic module setup completed,The semantic module is still to be written back(fail-closed)', () => {
    const root = mkBook()
    readyBookWithPendingDraft(root)
    const computed = computeReview(root, key)
    expect(computed.ok).toBe(true)
    const deterministic = listChecks().filter((c) => c.run !== undefined).map((c) => c.Name_2)
    for (const ModuleName of deterministic) {
      const Discovery = (computed.record?.Question ?? []).filter((f) => f.ModuleName === ModuleName)
      const w = ingestFindings(root, key, ModuleName, Discovery, computed.record!.ReadingFingerprints)
      expect(w.ok).toBe(true)
    }
    const loaded = JSON.parse(fs.readFileSync(path.join(root, 'Draft area/review/volume01-opening mission.json'), 'utf-8'))
    expect(loaded.Module['TextSpecificationCheck'].Complete).toBe(true)
    // The semantic module has not been ingest passed,Nothing in the record;Complete judgment button names.every still false(fail-closed unchanged)
    expect(loaded.Module['Chapter structure review']?.Complete ?? false).toBe(false)
    expect(loaded.Complete).toBe(false)
  })

  it('runReview(In-process write path)Behavior unchanged:Write to disk and the module state is consistent', () => {
    const root = mkBook()
    readyBookWithPendingDraft(root)
    const r = runReview(root, key)
    expect(r.ok).toBe(true)
    expect(fs.existsSync(path.join(root, 'Draft area/review/volume01-opening mission.json'))).toBe(true)
  })
})
