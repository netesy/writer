/**
 * Reliability fix batch 2(F1/F4/F5)Acceptance.
 *
 * F1 Semantic Hard Constraint Contract:appear/Two types of deterministic rules are prohibited+Requires review and downgrade;Constrain the original sentenceNowhenTextevidence.
 * F4 target chapter boundary:Material does not reveal facts after target chapter;UndecidedBelongmarkNoteNocertainty.
 * F5 Review Hash Binding:Same manuscriptvalid,ChangemanuscriptInvalid,restore viewAccurate;NoaddHardgate.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as nodePath from 'node:path'
import * as os from 'node:os'
import {
  computeMaterials,
  classifyHardConstraint,
  confirmOutline,
  draftHashOf,
  seedMinDesign,
  serializeDocument,
  writeCandidate,
  paths,
  writeContract,
  type Finding,
} from '../src/index'
import { ingestFindings, registerDefaultChecks, resetChecks, runReview } from '@webnovel/review'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
function mkBook(withGit = true): string {
  const dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'webnovel-rel2-'))
  roots.push(dir)
  seedMinDesign(dir)
  if (withGit) {
    const git = (args: readonly string[]): void => { spawnSync('git', args, { cwd: dir, windowsHide: true }) }
    git(['init'])
    git(['config', 'user.email', 'test@example.com'])
    git(['config', 'user.name', 'test'])
    git(['config', 'commit.gpgsign', 'false'])
  }
  return dir
}
afterAll(() => { for (const r of roots) { try { removeFixtureSync(r) } catch { /* Windows Handle delayed release */ } } })
beforeEach(() => { resetChecks(); registerDefaultChecks() })

const key = { Volume: 1, Chapter: 1, ChapterName: 'opening mission' } as const

// ── F1 ──

describe('F1:hard constraint judgment contract', () => {
  it('classifier:prohibitedclass,must appearclass,Semantic classRequires review', () => {
    expect(classifyHardConstraint('- [Hard〕this chapterNot allowed to appear「indigo flag"')).toEqual({ kind: 'prohibited', term: 'indigo flag', Source: 'no rules(Not allowed to appear):this chapterNot allowed to appear「indigo flag"' })
    expect(classifyHardConstraint('- [Hard〕this chaptermust appearFlag officer surnamed Zheng').kind).toBe('appear')
    const Semantics = classifyHardConstraint('- [Hard〕The protagonist is not allowed to kill anyone in this chapter')
    expect(Semantics.kind).toBe('RequiresReview')
    expect(Semantics.Source).toContain('The protagonist is not allowed to kill anyone in this chapter')
  })

  it('False positive elimination:save peoplenarrativeNoAgainBe「No killing"ForbiddenorderFalse positive(Requires review,non-violation, non-pass)', () => {
    const root = mkBook(false)
    const body = [
      '# Chapter details', '', '## positioning segment', '',
      '### Source fields and merge relationships', 'The opening task is undertaken in a single chapter', '',
      '### Chapter function', '', '- [Hard〕The protagonist is not allowed to kill anyone in this chapter', '',
      '### perspective and focus', 'Protagonist\'s perspective', '',
      '### Space-time anchoring', 'City gate, early morning', '',
      '### start and end boundaries', 'From arriving at the city gate to discovering something strange', '',
      '### Storyline and Commitment Distribution', 'Advance mainline commitments', '',
      '### information boundary', 'Only reveal what the protagonist sees', '',
      '### Mood and Rhythm Targets', 'Leave a hook after tension', '',
      '### Precondition check results', 'The source and window have been checked, and the preset settings are not blank.', '',
      '## Detailed outline section', '', '### unit 1', '',
      '- target: Save a child in distress', '- characters: Protagonist', '- time and space: city gate',
      '- action/conflict: Rush into the crowd to protect the children', '- Information disclosure: None', '- status change: alert', '',
    ].join('\n')
    writeCandidate(root, { Volume: 1, Chapter: 1, ChapterName: key.ChapterName, SourceCited: ['work contract/contract.md@1', 'world book/Profile/Protagonist.md@1'], body })
    expect(confirmOutline(root, key).ok).toBe(true)
    const draftDir = nodePath.join(root, 'Draft area/draft/volume01-opening mission')
    fs.mkdirSync(draftDir, { recursive: true })
    fs.writeFileSync(nodePath.join(draftDir, 'manuscript1.md'), serializeDocument({ Role: 'ManuscriptToBeReviewed', Selected: true }, 'Shen Qingwu rushed into the crowd to protect the child and brought him to the city wall.'), 'utf-8')
    const r = runReview(root, key)
    // No killing thisArticleNoproduceviolate"Discovery(Compliance narrative),Rather Requires review
    const Violate = (r.record?.Question ?? []).filter((f) => f.ProblemStatement.includes('no rules'))
    expect(Violate).toEqual([])
    const RequiresReview = (r.record?.Question ?? []).filter((f) => f.ProblemStatement.startsWith('RequiresReview') && f.ProblemStatement.includes('No killing'))
    expect(RequiresReview.length).toBe(1)
  })

  it('Blocked by false negatives:The original sentence containing constraints in the text is no longer equal to satisfying(Requires review,pass without disguise)', () => {
    const root = mkBook(false)
    const body = [
      '# Chapter details', '', '## positioning segment', '',
      '### Source fields and merge relationships', 'The opening task is undertaken in a single chapter', '',
      '### Chapter function', '', '- [Hard〕The protagonist is not allowed to kill anyone in this chapter', '',
      '### perspective and focus', 'Protagonist\'s perspective', '',
      '### Space-time anchoring', 'City gate, early morning', '',
      '### start and end boundaries', 'From arriving at the city gate to discovering something strange', '',
      '### Storyline and Commitment Distribution', 'Advance mainline commitments', '',
      '### information boundary', 'Only reveal what the protagonist sees', '',
      '### Mood and Rhythm Targets', 'Leave a hook after tension', '',
      '### Precondition check results', 'The source and window have been checked, and the preset settings are not blank.', '',
      '## Detailed outline section', '', '### unit 1', '',
      '- target: Escort death row prisoners', '- characters: Protagonist', '- time and space: city gate',
      '- action/conflict: The prisoner on death row chants "The protagonist is not allowed to kill anyone in this chapter"This sentence', '- Information disclosure: None', '- status change: disgust', '',
    ].join('\n')
    writeCandidate(root, { Volume: 1, Chapter: 1, ChapterName: key.ChapterName, SourceCited: ['work contract/contract.md@1', 'world book/Profile/Protagonist.md@1'], body })
    expect(confirmOutline(root, key).ok).toBe(true)
    const draftDir = nodePath.join(root, 'Draft area/draft/volume01-opening mission')
    fs.mkdirSync(draftDir, { recursive: true })
    fs.writeFileSync(nodePath.join(draftDir, 'manuscript1.md'), serializeDocument({ Role: 'ManuscriptToBeReviewed', Selected: true }, 'Death row inmate in prison carRepeatedly chanting "The protagonist is not allowed to kill anyone in this chapter"This sentence,likeinprovocation.'), 'utf-8')
    const r = runReview(root, key)
    // old implementation:The text contains the original sentence of the constraint→Zero findings(false pass).F1:Semantic class→Requires review,pass without disguise
    const RequiresReview = (r.record?.Question ?? []).filter((f) => f.ProblemStatement.startsWith('RequiresReview'))
    expect(RequiresReview.length).toBe(1)
    // The evidence location must not be the original text of the constraint(it is the source of the rules,Not textual evidence)
    expect(RequiresReview[0]!.EvidenceLocation).not.toContain('Death row inmate in prison car')
  })

  it('Prohibited quasi-deterministic rules:Forbidden words in the text → Violation findings,Provenance with rules;Not here → Zero findings', () => {
    const root = mkBook(false)
    const body = [
      '# Chapter details', '', '## positioning segment', '',
      '### Source fields and merge relationships', 'The opening task is undertaken in a single chapter', '',
      '### Chapter function', '', '- [Hard〕this chapterNot allowed to appear「indigo flag"', '',
      '### perspective and focus', 'Protagonist\'s perspective', '',
      '### Space-time anchoring', 'City gate, early morning', '',
      '### start and end boundaries', 'From arriving at the city gate to discovering something strange', '',
      '### Storyline and Commitment Distribution', 'Advance mainline commitments', '',
      '### information boundary', 'Only reveal what the protagonist sees', '',
      '### Mood and Rhythm Targets', 'Leave a hook after tension', '',
      '### Precondition check results', 'The source and window have been checked, and the preset settings are not blank.', '',
      '## Detailed outline section', '', '### unit 1', '',
      '- target: patrol flag', '- characters: Protagonist', '- time and space: city gate',
      '- action/conflict: Found that the flag color is wrong', '- Information disclosure: None', '- status change: suspicious', '',
    ].join('\n')
    writeCandidate(root, { Volume: 1, Chapter: 1, ChapterName: key.ChapterName, SourceCited: ['work contract/contract.md@1', 'world book/Profile/Protagonist.md@1'], body })
    expect(confirmOutline(root, key).ok).toBe(true)
    const draftDir = nodePath.join(root, 'Draft area/draft/volume01-opening mission')
    fs.mkdirSync(draftDir, { recursive: true })
    // Compliance text(No forbidden words)→ Zero findings
    fs.writeFileSync(nodePath.join(draftDir, 'manuscript1.md'), serializeDocument({ Role: 'ManuscriptToBeReviewed', Selected: true }, 'Shen Qingwu inspects flags,fullYesblack.'), 'utf-8')
    expect(runReview(root, key).record?.Question.filter((f) => f.ModuleName === 'SetupAndTimingCheck')).toEqual([])
    // Violation text(Forbidden words appear)→ Violation findings,Source with rule name
    fs.writeFileSync(nodePath.join(draftDir, 'manuscript1.md'), serializeDocument({ Role: 'ManuscriptToBeReviewed', Selected: true }, 'A pink and indigo flag at the top of the city is particularly eye-catching.'), 'utf-8')
    const r2 = runReview(root, key)
    const Violate = (r2.record?.Question ?? []).filter((f) => f.ProblemStatement.includes('no rules'))
    expect(Violate.length).toBe(1)
    expect(Violate[0]!.ProblemStatement).toContain('"Indigo Flag" is not allowed in this chapter')
  })
})

// ── F4 ──

describe('F4:target chapter boundary(The world has happened)', () => {
  function writeLedgers(root: string): void {
    fs.mkdirSync(nodePath.join(root, 'Ledger'), { recursive: true })
    fs.writeFileSync(nodePath.join(root, 'ledger/timeline.md'), [
      '# timeline', '',
      '## No.51chapter event', 'Chapter number:No.0051Chapter', '### Text', 'No.51A change of defense occurs', '',
      '## No.199chapter event', 'Chapter number:No.0199Chapter', '### Text', 'No.199A coup occurred in Zhang', '',
      '## No.200chapter event', 'Chapter number:No.0200Chapter', '### Text', 'No.200Chapter siege', '',
      '## Unexplained events', '### Text', 'Someone flashed past', '',
    ].join('\n'), 'utf-8')
    fs.writeFileSync(nodePath.join(root, 'ledger/character arc.md'), [
      '# character arc', '',
      '## supporting character line', 'Type: Character Arc', 'Status: Cashed', 'Plan source:outline/Story skeleton.md@1',
      'Actual landing point:Finalize/volume01/0199-turning point.md', 'Source:Finalize/volume01/0199-turning point.md',
      '### Text', 'Supporting role199Chapter cashing', '',
    ].join('\n'), 'utf-8')
  }

  function confirmFor(root: string, Volume: number, Chapter: number, ChapterName: string): void {
    const nn = String(Volume).padStart(2, '0')
    const refs = ['work contract/contract.md@1']
    const body = [
      '# Chapter details', '', '## positioning segment', '',
      '### Source fields and merge relationships', `${ChapterName}, single chapter undertakes`, '',
      '### Chapter function', '', '- [soft〕Advance the main line', '',
      '### perspective and focus', 'Protagonist\'s perspective', '',
      '### Space-time anchoring', 'city gate', '',
      '### start and end boundaries', `${ChapterName}the whole process`, '',
      '### Storyline and Commitment Distribution', 'Advance the main line', '',
      '### information boundary', 'Only reveal what the protagonist sees', '',
      '### Mood and Rhythm Targets', 'gentle', '',
      '### Precondition check results', 'Checked', '',
      '## Detailed outline section', '', '### unit 1', '',
      '- target: advance', '- characters: Protagonist', '- time and space: city gate',
      '- action/conflict: advance', '- Information disclosure: None', '- status change: advance', '',
    ].join('\n')
    writeCandidate(root, { Volume, Chapter, ChapterName, SourceCited: refs, body })
    // There must be a matching entry in the recent window,Confirm that the threshold has been passed
    fs.mkdirSync(nodePath.join(root, 'outline/Volume planning', `Volume${nn}`), { recursive: true })
    if (!fs.existsSync(nodePath.join(root, 'outline/Volume planning', `Volume${nn}`, 'recent window.md'))) {
      fs.writeFileSync(nodePath.join(root, 'outline/Volume planning', `Volume${nn}`, 'recent window.md'), `# recent window

- ${ChapterName} [Confirmed〕
`, 'utf-8')
    }
    const c = confirmOutline(root, { Volume, Chapter, ChapterName })
    if (!c.ok) throw new Error(`confirm failed:${c.gaps.join(';')}`)
  }

  function segOf(root: string, Volume: number, Chapter: number, ChapterName: string): string {
    const r = computeMaterials(root, { Volume, Chapter, ChapterName })
    expect(r.ok).toBe(true)
    if (!r.ok) return ''
    return r.File?.find((f) => f.relPath.includes('03-Current facts and continuity'))?.content ?? ''
  }
  function seg51(root: string): string {
    return segOf(root, 51, 51, 'Switch defense')
  }
  function seg200(root: string): string {
    return segOf(root, 200, 200, 'siege')
  }

  it('No. 51 chapter material:Excluding the first 199/200 Chapter Facts', () => {
    const root = mkBook(false)
    writeLedgers(root)
    confirmFor(root, 51, 51, 'Switch defense')
    const seg = seg51(root)
    expect(seg).toContain('No.51A change of defense occurs')
    expect(seg).not.toContain('No.199A coup occurred in Zhang')
    expect(seg).not.toContain('No.200Chapter siege')
    expect(seg).not.toContain('supporting character line')
  })

  it('No. 200 chapter material:historical facts(No.51Chapter)still visible', () => {
    const root = mkBook(false)
    writeLedgers(root)
    confirmFor(root, 200, 200, 'siege')
    const seg = seg200(root)
    expect(seg).toContain('No.51A change of defense occurs')
  })

  it('Unscheduled items → Text with source and uncertainty annotations;List number of reason records', () => {
    const root = mkBook(false)
    writeLedgers(root)
    confirmFor(root, 51, 51, 'Switch defense')
    const seg = seg51(root)
    expect(seg).toContain('Timing undecided;Source:ledger/timeline.md')
    const r = computeMaterials(root, { Volume: 51, Chapter: 51, ChapterName: 'Switch defense' })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const record = r.Segment.find((x) => x.Segment === 'CurrentFactsAndContinuity')
    expect(record?.ReasonForSelection).toContain('Unscheduled items')
  })
})

describe('F5:Review Hash Binding', () => {
  function setup(root: string, Text_2: string): void {
    const refs = ['work contract/contract.md@1']
    const body = [
      '# Chapter details', '', '## positioning segment', '',
      '### Source fields and merge relationships', 'The opening task is undertaken in a single chapter', '',
      '### Chapter function', '', '- [soft〕advanceopening', '',
      '### perspective and focus', 'Protagonist\'s perspective', '',
      '### Space-time anchoring', 'City gate, early morning', '',
      '### start and end boundaries', 'From arriving at the city gate to discovering something strange', '',
      '### Storyline and Commitment Distribution', 'Advance mainline commitments', '',
      '### information boundary', 'Only reveal what the protagonist sees', '',
      '### Mood and Rhythm Targets', 'Leave a hook after tension', '',
      '### Precondition check results', 'The source and window have been checked, and the preset settings are not blank.', '',
      '## Detailed outline section', '', '### unit 1', '',
      '- target: Take office', '- characters: Protagonist', '- time and space: city gate',
      '- action/conflict: receive seal', '- Information disclosure: None', '- status change: Arrival', '',
    ].join('\n')
    writeCandidate(root, { Volume: 1, Chapter: 1, ChapterName: key.ChapterName, SourceCited: refs, body })
    expect(confirmOutline(root, key).ok).toBe(true)
    const draftDir = nodePath.join(root, 'Draft area/draft/volume01-opening mission')
    fs.mkdirSync(draftDir, { recursive: true })
    fs.writeFileSync(nodePath.join(draftDir, 'manuscript1.md'), serializeDocument({ Role: 'ManuscriptToBeReviewed', Selected: true }, Text_2), 'utf-8')
    const r = runReview(root, key)
    if (!r.ok) throw new Error(`runReview failed:${r.reason ?? ''}`)
    // Write back all isolates Agent module(empty trial fail-closed:It's not complete until you write it back)
    for (const [name, st] of Object.entries(r.record?.Module ?? {})) {
      if (st.ToBeWrittenBack === true) {
        expect(ingestFindings(root, key, name, [], r.record!.ReadingFingerprints).ok).toBe(true)
      }
    }
  }

  it('Same manuscript:Audit completion fact maintained,Record binding the draft hash', () => {
    const root = mkBook()
    setup(root, 'Shen Qingwu received the seal,Viewcityguard against.')
    const rec = JSON.parse(fs.readFileSync(nodePath.join(root, 'Draft area/review/volume01-opening mission.json'), 'utf-8'))
    expect(typeof rec.ReviewHash).toBe('string')
    expect(rec.Complete).toBe(true)
  })

  it('Text changes(Authors import different new manuscripts) → Complete fact flip false,Overlay expiration mark;The author can still advance', () => {
    const root = mkBook()
    setup(root, 'Shen Qingwu received the seal,Viewcityguard against.')
    const before = JSON.parse(fs.readFileSync(nodePath.join(root, 'Draft area/review/volume01-opening mission.json'), 'utf-8'))
    expect(before.Complete).toBe(true)
    // The author imports a completely different new manuscript
    const draftDir = nodePath.join(root, 'Draft area/draft/volume01-opening mission')
    fs.writeFileSync(nodePath.join(draftDir, 'manuscript2.md'), serializeDocument({ Role: 'ManuscriptToBeReviewed', Selected: true, GenerateModule: 'AuthorSHandModification' }, 'Completely rewritten version of the text,contentworlds apart.'), 'utf-8')
    fs.unlinkSync(nodePath.join(draftDir, 'manuscript1.md'))
    expect(fs.existsSync(nodePath.join(draftDir, 'manuscript1.md'))).toBe(false)
    const scan = scanChapter(root, key)
    // The fact that the audit was completed is no longer true due to hash mismatch.;Overlay mark prompt expires
    expect(scan.ReviewCompleted).toBe(false)
    expect(scan.AuditEvidenceExpired).toBe(true)
    expect(scan.RequiresReviewMark.some((m) => m.includes('Expired'))).toBe(true)
  })

  it('restore view:Import the new manuscript after the old record is completed,derive Stop at review(Need to be retried),Don\'t pretend to be finalized and ready', () => {
    const root = mkBook()
    setup(root, 'Shen Qingwu received the seal,Viewcityguard against.')
    const draftDir = nodePath.join(root, 'Draft area/draft/volume01-opening mission')
    fs.writeFileSync(nodePath.join(draftDir, 'manuscript2.md'), serializeDocument({ Role: 'ManuscriptToBeReviewed', Selected: true }, 'Rewrite.'), 'utf-8')
    fs.unlinkSync(nodePath.join(draftDir, 'manuscript1.md'))
    expect(fs.existsSync(nodePath.join(draftDir, 'manuscript1.md'))).toBe(false)
    const facts = deriveFacts(root)
    expect(facts.Suggestions.Link).toBe('Review')
  })
})

// Auxiliary:without experience derive lightweight fact call(from core Export scanChapter/deriveChapterFacts)
import { scanChapter, deriveChapterFacts } from '../src/index'
function deriveFacts(root: string): ReturnType<typeof deriveChapterFacts> {
  return deriveChapterFacts(scanChapter(root, key))
}
