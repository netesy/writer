import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { contentHash } from '../src/commit/receipt'
import { serializeDocument } from '../src/repo/frontmatter'
import { serializeMachineJson } from '../src/repo/schema'
import { TenSectionsOfMaterialPackage, sectionFileName, type SupplementRecord } from '../src/assembly/sections'
import { scaffoldBookFiles } from '../src/book/scaffold'
import { removeSync } from '../src/repo/remove'
import { inspectBookDocumentSnapshot } from '../src/maintenance/inspection'
import { UpgradeReader, readUpgradeInventory } from '../src/maintenance/upgrade-reader'
import { upgradeEffects, expectedUpgradeStaleness } from '../src/maintenance/upgrade-effects'
import type { UpgradeChange } from '../src/maintenance/upgrade-types'
import type { BookInspection, MaintenanceIssue } from '../src/maintenance/types'

const source = 'world book/Profile/Lin Zhou.md'
const original = serializeDocument({ Type: 'Characters', Nature: 'Plan_2', Status: 'Confirmed', Source_2: 'Dialogue and co-creation' }, '# Lin Zhou\nferryVisitors.')
const change: UpgradeChange = { relPath: source, before: original, after: original + '\n', rules: ['fixture-format'], evidence: ['Only change the format'] }
const chapter = 'volume01-ferry'
const directory = `Draft area/Material package/${chapter}`
const manifest = `${directory}/Material list.json`
const attachment = `${directory}/supplement/portrait.md`
const review = `Draft area/review/${chapter}.json`
const prepared = `Draft area/Final preparation/${chapter}/Checklist.json`
const excerpt = 'ferryVisitors.\r\n'
const roots: string[] = []
afterEach(() => { for (const root of roots.splice(0)) removeSync(root) })

function fixture(options: { domain?: 'book' | 'study room'; registered?: boolean; baseSource?: boolean; extended?: boolean } = {}): Map<string, string> {
  const supplement: SupplementRecord = {
    Type: 'Supplement', Segment: 'Character original text', No: 'portrait', File: 'supplement/portrait.md', ContentHash: contentHash(excerpt),
    Nature: 'OriginalText', ApplicableChapterUpperLimit: 1, SourceSnapshot: { Domain: options.domain ?? 'book', Path: source, SetOff: 2, FinalTrip: 4, ReadHash: contentHash(original) },
    Source_2: [source], Version: contentHash(original), ReasonForSelection: 'Author\'s selected character original text', Integrity: 'complete', WordCount: Array.from(excerpt).length,
  }
  const base = TenSectionsOfMaterialPackage.map((name, index) => ({ Segment: name, Source_2: options.baseSource && index === 3 ? [source] : [], Version: '1', ReasonForSelection: 'fixture', Integrity: 'complete', WordCount: 3 }))
  return new Map([
    [source, original],
    ...TenSectionsOfMaterialPackage.map((name, index) => [`${directory}/${sectionFileName(index, name)}`, '# segment\nOriginal text.'] as [string, string]),
    [manifest, serializeMachineJson({ ...(options.extended === false ? {} : { SupplementaryAgreement: 1 }), Status: 'Duan Qibei', TotalWordCount: 30 + supplement.WordCount,
      Segment: [...base, ...(options.registered === false || options.extended === false ? [] : [supplement])] }, 1)],
    [attachment, excerpt],
    [review, serializeMachineJson({ Complete: true, Question: [], Module: {}, ReadingFingerprints: 'b'.repeat(64) }, 1)],
    [prepared, serializeMachineJson({ File: [], Artifact: [], Ruling: 'Approved' }, 1)],
    [`Draft area/Final preparation/${chapter}/Text.md`, '# Reserved prepared text\n'],
  ])
}

function inspection(issues: readonly MaintenanceIssue[] = []): BookInspection {
  return {
    Status: 'checked', Conclusion: issues.length ? 'Need processing' : 'No known issues found', BookstoreFormat: { ok: true, version: 1 }, RuleVersion: 1,
    InspectionScope: [manifest, attachment].map(file => ({ Path: file, DocumentType: ['I24'], Check: ['Material protocols and sources'], Result: 'checked' })),
    UncheckedRange: [], TypeCoverage: [], Question: issues,
    Snapshot: { StartTime: '', EndTime: '', Fingerprint: '0'.repeat(64), Stable: true, NumberOfFiles: 2, NumberOfDirectories: 1, Change: [] },
  }
}
const stale: MaintenanceIssue = { Code: 'EVIDENCE_STALE', Path: attachment, Description_2: 'Supplementary material source has changed or is unreadable, keep old evidence' }

describe('precise upgrade dependency effects', () => {
  it('maps a registered source snapshot to its attachment, manifest and same-chapter review/preparation without writes', () => {
    const files = fixture(), before = [...files]
    files.set('Draft area/review/volume02-ferry.json', '{}')
    const effects = upgradeEffects(files, [change])
    expect(effects.map(effect => effect.path)).toEqual(expect.arrayContaining([attachment, manifest, review, prepared, `Draft area/Final preparation/${chapter}/Text.md`]))
    expect(effects.some(effect => effect.path === 'Draft area/review/volume02-ferry.json')).toBe(false)
    expect(effects.find(effect => effect.path === attachment)).toMatchObject({ sources: [source], reason: expect.stringContaining(`${source}:2-4`) })
    expect([...files].slice(0, before.length)).toEqual(before)
    expect(files.get(review)).toContain('"Complete":true')
    expect(files.get(prepared)).toContain('Approved')
  })

  it.each([{ domain: 'study room' as const }, { registered: false }])('does not infer local dependency from external or unregistered attachment %j', options => {
    const files = fixture(options)
    files.set(attachment, serializeDocument({ SourceCited: `${source}@1` }, `Path example:${source}`))
    expect(upgradeEffects(files, [change])).toEqual([])
  })

  it('uses registered base material sources on the legacy protocol and leaves unrelated sections alone', () => {
    const files = fixture({ baseSource: true, extended: false })
    const effects = upgradeEffects(files, [change])
    expect(effects.some(effect => effect.path === `${directory}/${sectionFileName(3, TenSectionsOfMaterialPackage[3])}`)).toBe(true)
    expect(effects.some(effect => effect.path === `${directory}/${sectionFileName(0, TenSectionsOfMaterialPackage[0])}`)).toBe(false)
    expect(effects.some(effect => effect.path === attachment)).toBe(false)
    expect(effects.some(effect => effect.path === review)).toBe(true)
  })

  it('uses declared source references and producer snapshot keys, not prose or arbitrary JSON values', () => {
    const files = new Map<string, string>([
      [source, original],
      ['outline/Story skeleton.md', serializeDocument({ SourceCited: [`Source:${source}@3`] }, 'Original text.')],
      ['outline/Volume layout.md', serializeDocument({ SourceSnapshot: { SourceDetails: `${source}@3`, Remarks: 'AuthorSNote_2' } }, 'Original text.')],
      ['outline/Volume planning/volume01/outline.md', serializeDocument({ SourceSnapshot: { Remarks: `${source}@3` } }, `Source:${source}@3`)],
      ['outline/Volume planning/volume01/planning timeline.md', serializeDocument({ SourceCited: source }, 'Source references with missing versions are not inferred as legal dependencies.')],
      ['Draft area/review/volume01-Others.json', serializeMachineJson({ Question: [{ ProblemStatement: source }] }, 1)],
      [`Draft area/.archive-receipts/${'a'.repeat(64)}.json`, JSON.stringify({ outputs: [{ relPath: source }] })],
      ['.webnovel/finalized-scenes.json', JSON.stringify({ source })],
    ])
    expect(upgradeEffects(files, [change]).map(effect => effect.path)).toEqual(['outline/Volume layout.md', 'outline/Story skeleton.md'])
  })

  it('maps prepared memory update baselines by valid entry name, not finding prose', () => {
    const memory = 'book memory/habit.md'
    const files = new Map([[memory, 'old memory'], [prepared, serializeMachineJson({ MemoryUpdateBaseline: { Habit: 'c'.repeat(64), '../escape': 'c'.repeat(64) } }, 1)]])
    const effects = upgradeEffects(files, [{ ...change, relPath: memory, before: 'old memory', after: 'Format old memory' }])
    expect(effects).toEqual([expect.objectContaining({ path: prepared, sources: [memory] })])
  })

  it('ignores no-op changes and invalid manifest protocols without inventing dependencies', () => {
    const files = fixture()
    expect(upgradeEffects(files, [{ ...change, after: original }])).toEqual([])
    files.set(manifest, files.get(manifest)!.replace('"Supplementary Agreement":1', '"Supplementary Agreement":99'))
    expect(upgradeEffects(files, [change])).toEqual([])
  })
})

describe('expected new supplement staleness classification', () => {
  it('returns only a newly stale known supplement and keeps the truthful inspection intact', () => {
    const before = inspection(), after = inspection([stale]), effects = upgradeEffects(fixture(), [change])
    const selected = expectedUpgradeStaleness(before, after, effects)
    expect(selected).toEqual([stale])
    expect(selected[0]).toBe(stale)
    expect(after.Conclusion).toBe('Need processing')
    expect(after.Question).toEqual([stale])
  })

  it.each(['preexisting', 'unrelated', 'attachment-error', 'base-section', 'unknown-before', 'unstable'])('does not excuse %s findings', kind => {
    let before = inspection(), after = inspection([stale])
    let effects = upgradeEffects(fixture(), [change])
    if (kind === 'preexisting') before = inspection([stale])
    if (kind === 'unrelated') effects = []
    if (kind === 'attachment-error') after = inspection([{ ...stale, Code: 'DOCUMENT_INVALID' }])
    if (kind === 'base-section') after = inspection([{ ...stale, Path: `${directory}/${sectionFileName(0, TenSectionsOfMaterialPackage[0])}` }])
    if (kind === 'unknown-before') before = { ...before, UncheckedRange: [{ Path: manifest, DocumentType: ['I24'], Reason: 'Unable to verify' }] }
    if (kind === 'unstable') after = { ...after, Snapshot: { ...after.Snapshot, Stable: false } }
    expect(expectedUpgradeStaleness(before, after, effects)).toEqual([])
  })

  it('uses real before/overlay inspections while leaving source, excerpts and hashes unchanged', () => {
    const root = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'upgrade-effects-')); roots.push(root)
    scaffoldBookFiles(root, { Status: 'Confirmed', CoreIdeas: 'Passengers at the ferry.', SubjectMatterAndTargetReaders: 'Fantasy for adults.' }, { bookId: 'effects-book' })
    const files = fixture()
    files.delete(prepared); files.delete(`Draft area/Final preparation/${chapter}/Text.md`)
    for (const [relative, text] of files) {
      fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true })
      fs.writeFileSync(path.join(root, relative), text)
    }
    const baselineFiles = readUpgradeInventory(new UpgradeReader(root)).files
    const before = inspectBookDocumentSnapshot(new UpgradeReader(root))
    expect(before.Question, JSON.stringify(before.Question)).toEqual([])
    const after = inspectBookDocumentSnapshot(new UpgradeReader(root, new Map([[source, change.after]])))
    expect(after.Question).toEqual([expect.objectContaining({ Code: 'EVIDENCE_STALE', Path: attachment })])
    expect(expectedUpgradeStaleness(before, after, upgradeEffects(baselineFiles, [change]))).toEqual(after.Question)
    expect([...readUpgradeInventory(new UpgradeReader(root)).files]).toEqual([...baselineFiles])
  })
})
