import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import {
  checkConfirmable,
  confirmOutline,
  deriveChapterFacts,
  scanChapter,
  seedMinDesign,
  writeCandidate,
  writeEntry,
  writeRecentWindow,
} from '../src/index'
import { paths } from '../src/repo/paths'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
function mkBook(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-outline-'))
  roots.push(dir)
  seedMinDesign(dir)
  return dir
}
afterAll(() => { for (const r of roots) { try { removeFixtureSync(r) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })

const key = { Volume: 1, Chapter: 1, ChapterName: 'opening mission' } as const

describe('Chapter details(Format specification §3.3)', () => {
  it('write candidate → scan/derive Chapter details(To be confirmed)', () => {
    const root = mkBook()
    const rel = writeCandidate(root, { Volume: 1, ChapterName: 'opening mission' })
    expect(rel).toBe(paths.CandidateOutline(1, 'opening mission'))
    expect(fs.existsSync(path.join(root, rel))).toBe(true)
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Chapter details(To be confirmed)')
  })

  it('confirm without valid Source cited → rejected', () => {
    const root = mkBook()
    writeCandidate(root, { Volume: 1, ChapterName: 'opening mission' })
    const gate = checkConfirmable(root, key)
    expect(gate.ok).toBe(false)
    if (!gate.ok) expect(gate.gaps.some((g) => g.includes('SourceCited'))).toBe(true)
    const confirmed = confirmOutline(root, key)
    expect(confirmed.ok).toBe(false)
    expect(fs.existsSync(path.join(root, paths.ConfirmDetails(1, 1, 'opening mission')))).toBe(false)
    expect(fs.existsSync(path.join(root, paths.CandidateOutline(1, 'opening mission')))).toBe(true)
  })

  it('confirm with valid refs + window item → True source area, candidate gone, derive Writing preparation', () => {
    const root = mkBook()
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
    writeCandidate(root, {
      Volume: 1,
      Chapter: 1,
      ChapterName: 'opening mission',
      SourceCited: ['work contract/contract.md@1', 'outline/Volume planning/volume01/outline.md@1'],
      body,
    })
    const confirmed = confirmOutline(root, key)
    expect(confirmed).toEqual({ ok: true })
    expect(fs.existsSync(path.join(root, paths.ConfirmDetails(1, 1, 'opening mission')))).toBe(true)
    expect(fs.existsSync(path.join(root, paths.CandidateOutline(1, 'opening mission')))).toBe(false)
    const text = fs.readFileSync(path.join(root, paths.ConfirmDetails(1, 1, 'opening mission')), 'utf-8')
    expect(text).toMatch(/Status:\s*Confirmed/)
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Writing preparation')
  })

  it('valid refs cannot bypass incomplete outline sections', () => {
    const root = mkBook()
    writeCandidate(root, {
      Volume: 1,
      Chapter: 1,
      ChapterName: 'opening mission',
      SourceCited: ['work contract/contract.md@1', 'outline/Volume planning/volume01/outline.md@1'],
    })
    const gate = checkConfirmable(root, key)
    expect(gate.ok).toBe(false)
    if (!gate.ok) {
      expect(gate.gaps.some((g) => g.includes('positioning segment'))).toBe(true)
      expect(gate.gaps.some((g) => g.includes('narrative unit'))).toBe(true)
      expect(gate.gaps.some((g) => g.includes('Constraint Hierarchy'))).toBe(true)
    }
  })

  it('Leave blank setting reference → Allow confirmation and broadcast', () => {
    const root = mkBook()
    writeEntry(root, 'Profile', 'passers-by', {
      Type: 'Characters',
      Nature: 'Plan_2',
      Status: 'LeaveBlank',
      Source_2: 'Dialogue and co-creation',
    })
    writeCandidate(root, {
      Volume: 1,
      ChapterName: 'opening mission',
      SourceCited: ['world book/Profile/passers-by.md@1'],
    })
    const gate = checkConfirmable(root, key)
    expect(gate.ok).toBe(false)
    if (!gate.ok) expect(gate.gaps.some((g) => g.includes('LeaveBlank'))).toBe(false)
  })

  it('Chapter name B2 reject', () => {
    const root = mkBook()
    expect(() => writeCandidate(root, { Volume: 1, ChapterName: 'a/b' })).toThrow(/pathField「Chapter name"illegal/)
  })
})

describe('Corrections to finalized chapter outline(candidate→Confirm again, F-001/Task19)', () => {
  const errataKey = { Volume: 1, Chapter: 10, ChapterName: 'Chapter 10 urgent' } as const
  const refs = ['work contract/contract.md@1', 'outline/Volume planning/volume01/outline.md@1']

  function outlineBody(Pronoun: string): string {
    return [
      '# Chapter details', '', '## positioning segment', '',
      '### Source fields and merge relationships', 'Chapter 10 urgent,Single chapterUndertake', '',
      '### Chapter function', 'Promote the first3Case opening', '- [soft〕RhythmSmooth', '',
      '### perspective and focus', 'Protagonist\'s perspective', '',
      '### Space-time anchoring', 'pier, dusk', '',
      '### start and end boundaries', 'From report to emergency', '',
      '### Storyline and Commitment Distribution', 'Promote the first3case', '',
      '### information boundary', `Disclose only${Pronoun}What you see`, '',
      '### Mood and Rhythm Targets', 'urgent', '',
      '### Precondition check results', 'The source and window have been checked, and the preset settings are not blank.', '',
      '## Detailed outline section', '', '### unit 1', '',
      '- target: Errata demo', '- characters: Ahe', '- time and space: pier',
      '- action/conflict: Urgently buried in coffin', '- Information disclosure: None', '- status change: None', '',
    ].join('\n')
  }

  /** buildFinalizedChapter+true sourceConfirm details v1+window entry[Consumed〕」of F-001 On site. */
  function mkErrataBook(): { root: string; finalizedAbs: string; finalizedBytes: string } {
    const root = mkBook()
    writeRecentWindow(root, 1, [
      { Name_2: 'opening mission', Status: 'Consumed' },
      { Name_2: 'Chapter 10 urgent', Status: 'Confirmed' },
    ])
    // first confirmation(window ready)True source v1
    writeCandidate(root, { Volume: 1, Chapter: 10, ChapterName: 'Chapter 10 urgent', SourceCited: refs, body: outlineBody('her') })
    const first = confirmOutline(root, errataKey)
    expect(first).toEqual({ ok: true })
    // After the final draft is archived, the window entry will be converted to consumed.(F-001 On site)
    writeRecentWindow(root, 1, [
      { Name_2: 'opening mission', Status: 'Consumed' },
      { Name_2: 'Chapter 10 urgent', Status: 'Consumed' },
    ])
    const finalizedAbs = path.join(root, 'Finalize/volume01/0010-Chapter 10 urgent.md')
    fs.mkdirSync(path.dirname(finalizedAbs), { recursive: true })
    fs.writeFileSync(finalizedAbs, '---\nStatus: Finalized\nSource detailed version: outline/Volume planning/volume01/Chapter details/0010-Chapter 10 urgent.md@1\n---\n# Chapter 10 urgent\n\nTextuniformlyuse「him".\n', 'utf-8')
    const finalizedBytes = fs.readFileSync(finalizedAbs, 'utf-8')
    return { root, finalizedAbs, finalizedBytes }
  }

  it('Confirm again that no window entries are needed:version+1,parent versionrefer toOld version,candidateDelete,The finalized bytes remain unchanged', () => {
    const { root, finalizedAbs, finalizedBytes } = mkErrataBook()
    // A candidate with the same name appears in the draft area(「Ahe:her→him"CorrectionRightrecord)
    writeCandidate(root, { Volume: 1, Chapter: 10, ChapterName: 'Chapter 10 urgent', SourceCited: refs, body: outlineBody('him') })
    const before = checkConfirmable(root, errataKey)
    expect(before.ok).toBe(true)

    const r = confirmOutline(root, errataKey)
    expect(r).toEqual({ ok: true })
    const confirmedAbs = path.join(root, paths.ConfirmDetails(1, 10, 'Chapter 10 urgent'))
    const text = fs.readFileSync(confirmedAbs, 'utf-8')
    expect(text).toMatch(/Status:\s*Confirmed/)
    expect(text).toMatch(/version:\s*2/)
    expect(text).toMatch(/parent version:\s*1/)
    expect(text).toContain('Reveal only what he sees')
    expect(fs.existsSync(path.join(root, paths.CandidateOutline(1, 'Chapter 10 urgent')))).toBe(false)
    // Finalize frontmatter Source detailed version does not write back,The finalized bytes remain unchanged
    expect(fs.readFileSync(finalizedAbs, 'utf-8')).toBe(finalizedBytes)
    // scanChapter:candidate false,Confirm true,Finalized true
    const facts = scanChapter(root, errataKey)
    expect(facts.CandidateOutline).toBe(false)
    expect(facts.ConfirmDetails).toBe(true)
    expect(facts.Finalized).toBe(true)
  })

  it('Confirm again that the other thresholds of the branch are still the same.:Candidates missing source citations are still rejected(And no longer report the window)', () => {
    const { root } = mkErrataBook()
    writeCandidate(root, { Volume: 1, Chapter: 10, ChapterName: 'Chapter 10 urgent', body: outlineBody('him') })
    const gate = checkConfirmable(root, errataKey)
    expect(gate.ok).toBe(false)
    if (!gate.ok) {
      expect(gate.gaps.some((g) => g.includes('SourceCited'))).toBe(true)
      expect(gate.gaps.some((g) => g.includes('window not ready'))).toBe(false)
    }
    expect(confirmOutline(root, errataKey).ok).toBe(false)
  })

  it('First confirmed counterexample:When the true source has no confirmation details, the window threshold byte level remains unchanged.', () => {
    const root = mkBook()
    writeRecentWindow(root, 1, [
      { Name_2: 'opening mission', Status: 'Consumed' },
      { Name_2: 'Chapter 10 urgent', Status: 'Consumed' },
    ])
    writeCandidate(root, { Volume: 1, Chapter: 10, ChapterName: 'Chapter 10 urgent', SourceCited: refs, body: outlineBody('him') })
    const gate = checkConfirmable(root, errataKey)
    expect(gate.ok).toBe(false)
    if (!gate.ok) expect(gate.gaps.some((g) => g.startsWith('Window is not ready or has no matching confirmed fields') && g.includes('There are no entries in the current window'))).toBe(true)
    expect(confirmOutline(root, errataKey).ok).toBe(false)
    expect(fs.existsSync(path.join(root, paths.ConfirmDetails(1, 10, 'Chapter 10 urgent')))).toBe(false)
  })

  it('When the window threshold is exceeded, the name of the entry that can be entered is displayed.(Consumption items are not listed),The caller can match the chapter name once', () => {
    const root = mkBook()
    writeRecentWindow(root, 1, [
      { Name_2: 'opening mission', Status: 'Confirmed' },
      { Name_2: 'Chapter 10 urgent', Status: 'Consumed' },
    ])
    writeCandidate(root, { Volume: 1, Chapter: 1, ChapterName: 'Chapter 1', SourceCited: refs, body: outlineBody('him') })
    const gate = checkConfirmable(root, { Volume: 1, Chapter: 1, ChapterName: 'Chapter 1' })
    expect(gate.ok).toBe(false)
    if (!gate.ok) {
      const gap = gate.gaps.find((g) => g.startsWith('Window is not ready or has no matching confirmed fields'))
      expect(gap).toContain('Currently accessible: opening mission')
      expect(gap).not.toContain('urgent')
    }
  })
})
