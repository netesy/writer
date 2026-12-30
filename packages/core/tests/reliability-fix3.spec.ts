import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {
  classifyHardConstraint, computeMaterials, confirmOutline, draftHashOf,
  loadReviewRecord, paths, scanChapter, seedMinDesign, serializeDocument,
  writeCandidate, writeReviewRecord,
} from '../src/index'
import { ingestFindings, registerDefaultChecks, resetChecks, runCanonCheck, runReview } from '@webnovel/review'
import { checkFidelity } from '@webnovel/polish'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
const key = { Volume: 1, Chapter: 51, ChapterName: 'Audit seal' } as const

function put(root: string, rel: string, text: string): void {
  const file = path.join(root, rel)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text, 'utf8')
}

function makeBook(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-rel3-'))
  roots.push(root)
  seedMinDesign(root)
  const outline = [
    '# Chapter details', '', '## positioning segment', '',
    '### Source fields and merge relationships', 'Audit seal, single chapter acceptance', '',
    '### Chapter function', '', '- [Hard〕this chaptermust appearBronze Talisman', '',
    '### perspective and focus', 'Protagonist\'s perspective', '',
    '### Space-time anchoring', 'city gate', '',
    '### start and end boundaries', 'The whole chapter', '',
    '### Storyline and Commitment Distribution', 'Advance the main line', '',
    '### information boundary', 'Only reveal what the protagonist sees', '',
    '### Mood and Rhythm Targets', 'gentle', '',
    '### Precondition check results', 'Checked', '',
    '## Detailed outline section', '', '### unit 1', '',
    '- target: advance', '- characters: Protagonist', '- time and space: city gate',
    '- action/conflict: observe', '- Information disclosure: None', '- status change: alert', '',
  ].join('\n')
  writeCandidate(root, { Volume: key.Volume, Chapter: key.Chapter, ChapterName: key.ChapterName, SourceCited: ['work contract/contract.md@1'], body: outline })
  put(root, 'outline/Volume planning/volume01/recent window.md', '# recent window\n\n- Audit seal [Confirmed〕\n')
  const confirmed = confirmOutline(root, key)
  if (!confirmed.ok) throw new Error(confirmed.gaps.join(';'))
  put(root, `${paths.DraftDirectory(key.Volume, key.ChapterName)}/manuscript1.md`, serializeDocument({ Role: 'ManuscriptToBeReviewed', Selected: true }, 'The protagonist holds the bronze talisman and walks into the city gate.'))
  return root
}

function finishSemanticModules(root: string): void {
  const result = runReview(root, key)
  if (!result.ok || result.record === null) throw new Error(result.reason ?? 'review failed')
  for (const name of Object.keys(result.record.Module)) {
    if (result.record.Module[name]?.ToBeWrittenBack === true) {
      const written = ingestFindings(root, key, name, [], result.record.ReadingFingerprints)
      if (!written.ok) throw new Error(written.reason ?? 'ingest failed')
    }
  }
}

beforeEach(() => { resetChecks(); registerDefaultChecks() })
afterAll(() => { for (const root of roots.splice(0)) removeFixtureSync(root) })

describe('R1/R6/R7 review applicability', () => {
  it('rejects late findings after the pending draft changes', () => {
    const root = makeBook()
    finishSemanticModules(root)
    const recordPath = path.join(root, paths.AuditRecords(key.Volume, key.ChapterName))
    const draftPath = path.join(root, `${paths.DraftDirectory(key.Volume, key.ChapterName)}/manuscript1.md`)
    fs.writeFileSync(draftPath, serializeDocument({ Role: 'ManuscriptToBeReviewed', Selected: true }, 'Completely different new draft.'), 'utf8')
    expect(scanChapter(root, key).AuditEvidenceExpired).toBe(true)
    const late = ingestFindings(root, key, 'Chapter structure review', [])
    expect(late.ok).toBe(false)
    expect(scanChapter(root, key).AuditEvidenceExpired).toBe(true)
    expect(JSON.parse(fs.readFileSync(recordPath, 'utf8')).ReviewHash).not.toBe(draftHashOf('Completely different new draft.'))
  })

  it('does not wash an unbound legacy record into a completed current review', () => {
    const root = makeBook()
    finishSemanticModules(root)
    const record = loadReviewRecord(root, key)!
    const { ReviewHash: _body, ReadingFingerprints: _input, ...legacy } = record
    writeReviewRecord(root, key, legacy)
    const rerun = runReview(root, key)
    expect(rerun.ok).toBe(true)
    expect(rerun.record?.Complete).toBe(false)
    expect(rerun.record?.Module['Chapter structure review']?.ToBeWrittenBack).toBe(true)
  })

  it('expires evidence when the consumed outline changes without changing prose', () => {
    const root = makeBook()
    finishSemanticModules(root)
    const outlinePath = path.join(root, paths.ConfirmDetails(key.Volume, key.Chapter, key.ChapterName))
    const outline = fs.readFileSync(outlinePath, 'utf8')
    fs.writeFileSync(outlinePath, `${outline}
- [Hard〕this chapterNot allowed to appearmusket
`, 'utf8')
    expect(scanChapter(root, key).AuditEvidenceExpired).toBe(true)
    expect(scanChapter(root, key).ReviewCompleted).toBe(false)
  })
})

describe('R2/R3 bounded material views', () => {
  it('keeps the earlier state when a later same-name ledger entry is out of range', () => {
    const root = makeBook()
    for (const category of ['Timeline', 'StoryLine', 'CharacterArc', 'Commitment', 'Clues'] as const) put(root, paths.Ledger(category), `# ${category}\n`)
    put(root, paths.Ledger('Clues'), [
      '# clues', '', '## Bronze Talisman Clues', 'Status: Buried', 'embedding point:No.50Chapter', 'Expected redemption range:No.51-60Chapter',
      '### Text', 'The copper talisman has not yet been unlocked.', '', '## Bronze Talisman Clues', 'Status: Received', 'Source:Finalize/volume01/0199-Solve puzzles.md',
      '### Text', 'The answer to the copper talisman is199Chapter revealed.', '',
    ].join('\n'))
    const result = computeMaterials(root, key)
    expect(result.File).toBeDefined()
    const section = result.File!.find((file) => file.relPath.includes('StoryLinePromiseClues'))!.content
    expect(section).toContain('The copper talisman has not yet been unlocked')
    expect(section).not.toContain('199Chapter revealed')
  })

  it('filters future facts from worldbook, volume summary, and clue planting point', () => {
    const root = makeBook()
    for (const category of ['Timeline', 'StoryLine', 'CharacterArc', 'Commitment', 'Clues'] as const) put(root, paths.Ledger(category), `# ${category}\n`)
    put(root, 'world book/Profile/Protagonist.md', serializeDocument({ Status: 'Confirmed' }, 'currentsettings.\n\n### facts@No.0199Chapter\nfuture facts.'))
    put(root, paths.ConfirmDetails(key.Volume, key.Chapter, key.ChapterName), serializeDocument({ Status: 'Confirmed', Version: 1, SourceCited: ['world book/Profile/Protagonist.md@1'] }, fs.readFileSync(path.join(root, paths.ConfirmDetails(key.Volume, key.Chapter, key.ChapterName)), 'utf8').split('---\n').slice(-1)[0] ?? ''))
    put(root, paths.Ledger('Clues'), '# clues\n\n## future clues\nStatus:Buried\nembedding point:No.199Chapter\nExpected redemption range:No.200Chapter\n### Text\nfuture cluesText.\n')
    put(root, paths.VolumeSummary(key.Volume), '# Volume summary\n\nNo.199ChapterProtagonistascend the throne,No.200Chapterdaydownreturnone.')
    const result = computeMaterials(root, key)
    expect(result.File).toBeDefined()
    const files = result.File!
    expect(files.find((file) => file.relPath.includes('characters, relationships'))!.content).not.toContain('future facts')
    expect(files.find((file) => file.relPath.includes('StoryLinePromiseClues'))!.content).not.toContain('future clues')
    expect(files.find((file) => file.relPath.includes('RecentTextConnection'))!.content).not.toContain('No.199Chapter')
  })
})

describe('R4/R5/R8 constraint contract', () => {
  it('does not parse semantic predicates or compound rules as a single literal rule', () => {
    expect(classifyHardConstraint('- [Hard〕this chapterDo not describe protagonists killing people').kind).toBe('RequiresReview')
    expect(classifyHardConstraint('- [Hard〕this chaptermust appearBronze Talisman,Not allowed to appearmusket').kind).toBe('RequiresReview')
    const findings = runCanonCheck({
      bookRoot: '', key, ManuscriptToBeReviewed: 'He raised his knife and stabbed the enemy.',
      DetailedOutline: '# Chapter details\n\n### Chapter function\n- [Hard〕this chapterDo not describe protagonists killing people\n',
      ReviewNumber: 'audit', MaterialVersion: 'v1',
    })
    expect(findings).toHaveLength(1)
    expect(findings[0]!.EvidenceLocation).toContain('No deterministic text position')
  })

  it('uses the same explicit rule contract for polish fidelity', () => {
    const semantic = checkFidelity({ draft: 'He helped the injured man.', polished: 'He helped the injured man.', outlineText: '# Chapter details\n\n- [Hard〕The protagonist is not allowed to kill anyone in this chapter\n' })
    expect(semantic.some((risk) => risk.kind === 'Missing hard constraints')).toBe(false)
    const explicit = checkFidelity({ draft: 'He walked through the city gate.', polished: 'He walked through the city gate.', outlineText: '# Chapter details\n\n- [Hard〕this chaptermust appearBronze Talisman\n' })
    expect(explicit.some((risk) => risk.kind === 'Missing hard constraints')).toBe(true)
  })
})
