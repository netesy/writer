import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {
  analyzeImpact,
  paths,
  rebuildResume,
  seedMinDesign,
  serializeDocument,
  writeFileAtomic,
} from '../src/index'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
afterAll(() => { for (const root of roots) { try { removeFixtureSync(root) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })

function mkBook(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-recovery-'))
  roots.push(root)
  seedMinDesign(root)
  return root
}

describe('Impact analysis and update recovery', () => {
  it('Only mark citations from authentic sources, and keep the finalization area read-only.', () => {
    const root = mkBook()
    const downstream = 'outline/Story skeleton.md'
    writeFileAtomic(root, downstream, serializeDocument({ Status: 'Confirmed', SourceCited: ['work contract/contract.md@1'] }, '# Story skeleton\n'))
    writeFileAtomic(root, 'Finalize/volume01/0001-Completed.md', serializeDocument({ Status: 'Finalized', SourceCited: ['work contract/contract.md@1'] }, 'Text\n'))
    const report = analyzeImpact(root, paths.Contract())
    expect(report.references.map((ref) => ref.relPath)).toContain(downstream)
    // Final decision 7:Current impact reporting,Not placing the order--The downstream state is retained as is(See the annotation of closures and eating books impact-closure.spec.ts)
    const text = fs.readFileSync(path.join(root, downstream), 'utf8')
    expect(text).toMatch(/Status:\s*Confirmed/)
  })

  it('New conversations can be restored based on the bookstore derivation and materials, without relying on conversation memory.', () => {
    const root = mkBook()
    const key = { Volume: 1, Chapter: 1, ChapterName: 'opening mission' } as const
    const outline = paths.ConfirmDetails(1, 1, key.ChapterName)
    writeFileAtomic(root, outline, serializeDocument({ Status: 'Confirmed', Version: 3 }, '# Chapter details\n\nConfirmed content\n'))
    const section = 'Draft area/Material package/volume01-opening mission/01-Tasks and confirmation details of this chapter.md'
    writeFileAtomic(root, section, 'Material source\n')
    const snapshot = rebuildResume(root, key)
    expect(snapshot.derived.Suggestions.Link).toBe('Writing preparation')
    expect(snapshot.statusCard).toMatch(/Current situation/)
    expect(snapshot.statusCard).toMatch(/Writing preparation/)
    expect(snapshot.injection.DetailedOutline).toContain('Chapter details')
    expect(snapshot.injection.MaterialSection['TasksAndConfirmationDetailsOfThisChapter']).toContain('Material source')
  })

  it('Recovery status includes ledger/Memory Count and Plan Reconciliation Status', () => {
    const root = mkBook()
    for (const [name, body] of [
      ['StoryLine', '## Main line\nStatus:In progress\nPlan source:outline#1\n'],
      ['CharacterArc', '## Protagonist\nStatus:In progress\nPlan source:outline#2\n'],
      ['Commitment', '## Find out\nStatus:In progress\nPlan source:outline#3\n'],
      ['Clues', '## paper crane\nStatus:Buried\nPlan source:outline#4\nembedding point:No.1Chapter\nExpected redemption range:No.8Chapter\n'],
      ['Timeline', '## Unusual noise at the city gate\nevent:Anomaly found\nChapter number:No.0001Chapter\n'],
    ] as const) writeFileAtomic(root, `ledger/${name}.md`, `# ${name}\n\n${body}`)
    for (const name of ['style of writing', 'decision making', 'dialogue', 'inspiration']) {
      writeFileAtomic(root, `book memory/${name}entry.md`, serializeDocument({ Name_2: `${name}Entry`, Class: name, Status: 'Confirmed' }, 'has precipitated.'))
    }
    writeFileAtomic(root, paths.PlanningTimeline(1), '# planning timeline\n\n## window overlay\n- Unusual noise at the city gate[Confirmed〕\n- hasn\'t happened yet[Tentative〕\n')
    const snapshot = rebuildResume(root, { Volume: 1, Chapter: 1, ChapterName: 'opening mission' })
    expect(snapshot.ledger.ok).toBe(true)
    expect(snapshot.memory.ok).toBe(true)
    expect(snapshot.reconciliation.ok).toBe(true)
    if (snapshot.ledger.ok) expect(snapshot.ledger.entries).toHaveLength(5)
    if (snapshot.memory.ok) expect(snapshot.memory.entries).toHaveLength(4)
    if (snapshot.reconciliation.ok) expect(snapshot.reconciliation.report.Status).toBe('There is a deviation')
    expect(snapshot.statusCard).toMatch(/ledger:5 Article/)
    expect(snapshot.statusCard).toMatch(/book memory:4 Article/)
    expect(snapshot.statusCard).toMatch(/planReconciliation:There is a deviation/)
    expect(snapshot.statusCard).not.toMatch(/Expiration:/)
    expect(snapshot.statusCard).not.toMatch(/due list/)
  })

  it('When the ledger parsing fails, the status card says that the parsing failed, but does not say that some parts are missing.', () => {
    const root = mkBook()
    for (const name of ['StoryLine', 'CharacterArc', 'Commitment', 'Clues', 'Timeline'] as const) {
      writeFileAtomic(root, paths.Ledger(name), `# ${name}

## entry-${name}
Status:In progress
Plan source:outline#1
`)
    }
    // Duplicate system fields → parse-error,ButThe restFouraFileStillYesAvailableentry
    writeFileAtomic(root, paths.Ledger('Clues'), '# clues\n\n## paper crane\nStatus:Buried\nStatus:Shown\n')
    const snapshot = rebuildResume(root, { Volume: 1, Chapter: 1, ChapterName: 'opening mission' })
    expect(snapshot.ledger.ok).toBe(false)
    if (snapshot.ledger.ok) return
    expect(snapshot.ledger.kind).toBe('parse-error')
    expect(snapshot.ledger.entries.length).toBeGreaterThan(0)
    expect(snapshot.statusCard).toContain('ParsingFailed')
    expect(snapshot.statusCard).not.toContain('Partially missing')
  })
  it('The old classification memory does not enter the recovery material, the status card clearly shows the failure and the maintenance guide is retained.', () => {
    const root = mkBook(), original = '# decision making\n## old entry\nStatus:Confirmed\n### Text\nolddecide.\n'
    writeFileAtomic(root, 'book memory/decision making.md', original)
    const snapshot = rebuildResume(root, { Volume: 1, Chapter: 1, ChapterName: 'opening mission' })
    expect(snapshot.memory).toMatchObject({ ok: false, kind: 'parse-error', entries: [] })
    expect(!snapshot.memory.ok && snapshot.memory.reason).toContain('Preview upgrade')
    expect(snapshot.statusCard).toContain('ParsingFailed')
    expect(fs.readFileSync(path.join(root, 'book memory/decision making.md'), 'utf8')).toBe(original)
  })
})
