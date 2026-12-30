import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import {
  assembleMaterials,
  computeMaterials,
  confirmOutline,
  deriveChapterFacts,
  LEDGER_NAMES,
  planSettlement,
  readManifest,
  scanChapter,
  seedMinDesign,
  serializeDocument,
  writeCandidate,
  writeBatchAtomic,
  writeRecentWindow,
  TenSectionsOfMaterialPackage,
} from '../src/index'
import { sectionFileName } from '../src/assembly/sections'
import { paths } from '../src/repo/paths'
import { MACHINE_SCHEMA_VERSION, parseMachineJson } from '../src/repo/schema'
import { removeSync } from '../src/repo/remove'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
function mkBook(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-assembly-'))
  roots.push(dir)
  seedMinDesign(dir)
  return dir
}
afterAll(() => { for (const r of roots) { try { removeFixtureSync(r) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })

const key = { Volume: 1, Chapter: 1, ChapterName: 'opening mission' } as const
const refs = ['work contract/contract.md@1', 'world book/Profile/Protagonist.md@1'] as const

function confirmReady(root: string): void {
  const body = [
    '# Chapter details', '', '## positioning segment', '',
    '### Source fields and merge relationships', 'The opening task is undertaken in a single chapter', '',
    '### Chapter function', 'Set up the opening conflict', '- [soft〕RhythmSmooth', '',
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
  writeCandidate(root, { Volume: 1, Chapter: 1, ChapterName: 'opening mission', SourceCited: refs, body })
  const r = confirmOutline(root, key)
  if (!r.ok) throw new Error(`confirm failed:${r.gaps.join(';')}`)
}

describe('Writing preparation(Format specification §9.2)', () => {
  it('Hit structured timeline events other than the most recent number, and no material will be lost due to field relocation.', () => {
    const root = mkBook()
    confirmReady(root)
    fs.mkdirSync(path.join(root, 'Ledger'), { recursive: true })
    for (const name of LEDGER_NAMES) fs.writeFileSync(path.join(root, paths.Ledger(name)), `# ${name}\n`, 'utf8')
    const pkg = path.join(root, 'DraftArea', 'Final preparation', 'timeline-material')
    fs.mkdirSync(pkg, { recursive: true })
    const candidate = Array.from({ length: 25 }, (_, i) => `## record${i}
event:${i === 0 ? 'The sound of copper bells came from the city gate.' : `another event${i}.`}
time point:unknown
OrdinaryDescription.
`).join('\n')
    fs.writeFileSync(path.join(pkg, 'Timeline changes.md'), candidate, 'utf8')
    const plan = planSettlement(root, pkg, { Chapter_2: key, Approve: true, RecordOfDecision: 'Author confirmed' }, key)
    expect(plan.ok, !plan.ok ? plan.reason : '').toBe(true)
    if (!plan.ok) throw new Error(plan.reason)
    writeBatchAtomic(root, plan.ops)
    const original = fs.readFileSync(path.join(root, paths.Ledger('Timeline')), 'utf8')
    const material = computeMaterials(root, key)
    expect(material.ok).toBe(true)
    const content = material.File?.find(file => file.relPath.includes('CurrentFactsAndContinuity'))?.content ?? ''
    expect(content).toContain('## record0\n')
    expect(content).toContain('Event: The sound of copper bells came from the city gate.')
    expect(content).toContain('Time: unknown')
    expect(fs.readFileSync(path.join(root, paths.Ledger('Timeline')), 'utf8')).toBe(original)
  })

  it('no confirmed outline → assemble fails / Duan Youque', () => {
    const root = mkBook()
    const r = assembleMaterials(root, key)
    expect(r.ok).toBe(false)
    expect(r.Status).toBe('Duan Youque')
    expect(r.gaps.some((g) => g.includes('ConfirmDetails'))).toBe(true)
    expect(fs.existsSync(path.join(root, paths.MaterialPackageCatalog(1, 'opening mission'), 'Material list.json'))).toBe(false)
  })

  it('Confirm detailed syllabus and explicitly select syllabus candidates → Duan Qibei,compute/write Homology', () => {
    const root = mkBook()
    confirmReady(root)
    const base = computeMaterials(root, key)
    expect(base).toMatchObject({ ok: true, Status: 'Duan Youque' })
    const candidate = base.OutlineReference!.Candidate[0]!
    const preview = computeMaterials(root, { ...key, PreviewOnly: true, SupplementaryOperations: [{
      Operation: 'settings', No: 'volume', Title: 'The basis for the outline of this chapter', Reason_2: 'The starting and ending range of this chapter has been checked',
      Nature: 'OriginalText', Purpose: 'References to this chapter\'s outline', Source_2: candidate.Source_2,
    }] })
    const r = assembleMaterials(root, { ...key, BillOfMaterialsHash: preview.AlreadyHasAManifestHash, SupplementaryOperations: preview.SupplementaryPreview!.map(p => p.Operation) })
    expect(r.ok).toBe(true)
    expect(r.Status).toBe('Duan Qibei')

    const ChecklistAbs = path.join(root, paths.MaterialPackageCatalog(1, 'opening mission'), 'Material list.json')
    const parsed = parseMachineJson(fs.readFileSync(ChecklistAbs, 'utf-8'), MACHINE_SCHEMA_VERSION)
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expect(parsed.data['Status']).toBe('Duan Qibei')

    // compute/write Homology(R21 Cutting anti-drift):The internal recalculation of the writer is consistent with the pure calculation result.
    expect(computeMaterials(root, key).Status).toBe('Duan Qibei')
    expect(readManifest(root, key)?.Status).toBe('Duan Qibei')
    const facts = scanChapter(root, key)
    expect(deriveChapterFacts(facts).Suggestions).toEqual({ row: 4, Link: 'writing' })
  })

  it('missing referenced Inside the warehouse file → Duan Youque, not Duan Qibei', () => {
    const root = mkBook()
    confirmReady(root)
    removeSync(path.join(root, 'world book/Profile/Protagonist.md'))
    const r = assembleMaterials(root, key)
    expect(r.ok).toBe(true)
    expect(r.Status).toBe('Duan Youque')
    expect(r.gaps.some((g) => g.includes('world book/Profile/Protagonist.md'))).toBe(true)

    const ChecklistAbs = path.join(root, paths.MaterialPackageCatalog(1, 'opening mission'), 'Material list.json')
    const parsed = parseMachineJson(fs.readFileSync(ChecklistAbs, 'utf-8'), MACHINE_SCHEMA_VERSION)
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expect(parsed.data['Status']).toBe('Duan Youque')
    expect(readManifest(root, key)?.Status).toBe('Duan Youque')
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions).toEqual({ row: 3, Link: 'Writing preparation' })
  })

  it('10 section files exist', () => {
    const root = mkBook()
    confirmReady(root)
    assembleMaterials(root, key)
    const dir = path.join(root, paths.MaterialPackageCatalog(1, 'opening mission'))
    for (const [i, name] of TenSectionsOfMaterialPackage.entries()) {
      expect(fs.existsSync(path.join(dir, sectionFileName(i, name)))).toBe(true)
    }
    expect(fs.existsSync(path.join(dir, 'Material list.json'))).toBe(true)
  })
})

describe('Material across rolls(Task21, Item 2):volumeNFirst chapter with volumeN−1Volume summary and end of previous chapter', () => {
  /** Building paper one3Chapter finalized(Chapter abstracts complete)+Volume 24ChapterConfirm detailsofacross volumesbook. */
  function mkCrossVolumeBook(withSummary: boolean): string {
    const root = mkBook()
    const ChapterName = ['Chapter 1 night patrol', 'Chapter 2 lamp shadow', 'Chapter 3 ferry']
    for (const [i, name] of ChapterName.entries()) {
      const Chapter = i + 1
      const fin = path.join(root, `Finalize/volume01/${String(Chapter).padStart(4, '0')}-${name}.md`)
      fs.mkdirSync(path.dirname(fin), { recursive: true })
      fs.writeFileSync(fin, serializeDocument({ Status: 'Finalized' }, `No.${Chapter}End of chapter text: The lights at the ferry went out.`), 'utf-8')
      const sum = path.join(root, `outline/Volume planning/volume01/Chapter summary/${String(Chapter).padStart(4, '0')}-${name}.md`)
      fs.mkdirSync(path.dirname(sum), { recursive: true })
      fs.writeFileSync(sum, `# Chapter summary

${name}Summary: The reason why the lights went out.`, 'utf-8')
    }
    if (withSummary) {
      fs.writeFileSync(path.join(root, 'outline/Volume planning/volume01/Volume summary.md'), '# Volume summary\n\nVolume 1Summary:Three lamps and an empty ferry.', 'utf-8')
    }
    // Volume 24Chapter:window ready+Confirm details
    fs.mkdirSync(path.join(root, 'outline/Volume planning/volume02'), { recursive: true })
    writeRecentWindow(root, 2, [{ Name_2: 'Chapter 4 new town', Status: 'Confirmed' }])
    writeCandidate(root, {
      Volume: 2,
      Chapter: 4,
      ChapterName: 'Chapter 4 new town',
      SourceCited: ['work contract/contract.md@1'],
      body: [
        '# Chapter details', '', '## positioning segment', '',
        '### Source fields and merge relationships', 'Chapter 4 new town', '',
        '### Chapter function', 'Open book two', '- [soft〕Stable', '',
        '### perspective and focus', 'Protagonist', '',
        '### Space-time anchoring', 'new town', '',
        '### start and end boundaries', 'the whole process', '',
        '### Storyline and Commitment Distribution', 'Main line', '',
        '### information boundary', 'Limited to this chapter', '',
        '### Mood and Rhythm Targets', 'from', '',
        '### Precondition check results', 'Checked', '',
        '## Detailed outline section', '', '### unit 1', '',
        '- target: x', '- characters: x', '- time and space: x', '- action/conflict: x', '- Information disclosure: x', '- status change: x', '',
      ].join('\n'),
    })
    const r = confirmOutline(root, { Volume: 2, Chapter: 4, ChapterName: 'Chapter 4 new town' })
    if (!r.ok) throw new Error('confirm Volume 24Chapter failed')
    return root
  }

  it('The first chapter of volume two contains the summary of volume one.(whole file)and No.3end of chapter,Source label number', () => {
    const root = mkCrossVolumeBook(true)
    const c = computeMaterials(root, { Volume: 2, Chapter: 4, ChapterName: 'Chapter 4 new town' })
    expect(c.ok).toBe(true)
    const sec = c.File?.find((f) => f.relPath.includes('RecentTextConnection'))
    expect(sec).toBeDefined()
    expect(sec!.content).toContain('volume01 Volume summary')
    expect(sec!.content).toContain('Three lamps and an empty ferry')
    expect(sec!.content).toContain('The lights at the ferry went out')
    expect(sec!.content).toContain('Chapter 3 ferry summary')
    const rec = c.Segment?.find((s) => s.Segment === 'RecentTextConnection')
    expect(rec?.Source_2).toContain('outline/Volume planning/volume01/Volume summary.md')
    expect(rec?.Source_2).toContain('Finalize/volume01/0003-Chapter 3 ferry.md')
  })

  it('The summary of the previous volume without volume is truthfully marked as missing.,Not silently omitted', () => {
    const root = mkCrossVolumeBook(false)
    const c = computeMaterials(root, { Volume: 2, Chapter: 4, ChapterName: 'Chapter 4 new town' })
    const sec = c.File?.find((f) => f.relPath.includes('RecentTextConnection'))
    expect(sec!.content).toContain('(volume01 NoneVolume summary)')
    expect(sec!.content).toContain('The lights at the ferry went out')
  })
})
