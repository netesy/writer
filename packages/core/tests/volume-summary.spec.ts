import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { computeVolumeSummaryCandidate, parseDocument, paths, prepareVolumeSummary, seedMinDesign, serializeDocument, writeFileAtomic } from '../src/index'
import { removeSync } from '../src/repo/remove'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
function mkBook(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-volsum-'))
  roots.push(dir)
  seedMinDesign(dir)
  return dir
}
afterAll(() => { for (const r of roots) { try { removeFixtureSync(r) } catch { /* Windows Handle delayed release */ } } })

/** Volume 1 N Chapter finalized;Chapter summarypress needSummaries decideYesNowriteQi;AttachedledgerclueswithoutlineCash out at the end of the roll. */
function mkVolumeBook(root: string, chapters: number, opts: { MissingAbstract?: number[] } = {}): void {
  writeFileAtomic(root, paths.Outline(1), [
    '# outline', '', 'volume01|1 case/3 Chapter,Single chapterapprox. 100 word', '',
    '## narrative structure [Confirmed〕', '', 'Three chapters establish rules', '',
    '## arc [Confirmed〕', '', 'x', '',
    '## Clues advance [Confirmed〕', '', 'x', '',
    '## Cash out at the end of the roll [Confirmed〕', '', '- Close the case 1 case,The real murdererpointMing.', '- Protagonistpayoutcost.', '',
  ].join('\n'))
  for (let n = 1; n <= chapters; n += 1) {
    const name = `No.${n}case`
    const fin = path.join(root, `Finalize/volume01/${String(n).padStart(4, '0')}-${name}.md`)
    fs.mkdirSync(path.dirname(fin), { recursive: true })
    fs.writeFileSync(fin, serializeDocument({ Status: 'Finalized' }, `No.${n}Zhang Zhengwen`), 'utf-8')
    if (opts.MissingAbstract?.includes(n)) continue
    const sum = path.join(root, paths.ChapterSummary(1, n, name))
    fs.mkdirSync(path.dirname(sum), { recursive: true })
    fs.writeFileSync(sum, `# Chapter summary

${name}Summary: The reason why the lights went out${n}step.`, 'utf-8')
  }
  for (const name of ['StoryLine', 'CharacterArc', 'Commitment', 'Timeline'] as const) {
    writeFileAtomic(root, paths.Ledger(name), `# ${name}\n`)
  }
  writeFileAtomic(root, paths.Ledger('Clues'), '# clues\n\n## copper bracket\nStatus:Received\nembedding point:No.0001Chapter\n\n### Text\ncopper bracketYesnewknocktrace,withlight poleHomology.\n\n## candy wrapper\nStatus:Buried\nembedding point:No.0002Chapter\n\n### Text\nsweetTastelead toNo.twocase.\n')
}

describe('Volume abstract candidates and placement(Task21, Piece one/AC2)', () => {
  it('Complete chapter summary → Compilation of abstracts for candidate chapters/Clue ends/Cash out at the end of the roll;Just count but don\'t write', () => {
    const root = mkBook()
    mkVolumeBook(root, 3)
    const before = fs.existsSync(path.join(root, paths.VolumeSummary(1)))
    const r = computeVolumeSummaryCandidate(root, 1)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.Candidate).toContain('No.1case summary')
    expect(r.Candidate).toContain('No.3case summary')
    expect(r.Candidate).toContain('Copper bracket [received]')
    expect(r.Candidate).toContain('Candy wrapper (buried)')
    expect(r.Candidate).toContain('Close the case 1 case,The real murdererpointMing')
    expect(r.ChapterSummarySource).toHaveLength(3)
    // Just count but don't write:No summary file
    expect(fs.existsSync(path.join(root, paths.VolumeSummary(1)))).toBe(before)
  })

  it('Summary of missing chapters → Truthful vacancy list,If there are no candidates, there will be no placement.', () => {
    const root = mkBook()
    mkVolumeBook(root, 3, { MissingAbstract: [2] })
    const r = computeVolumeSummaryCandidate(root, 1)
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.SummaryOfMissingChapters).toEqual([2])
    expect(r.reason).toContain('Report vacancy')
    expect(fs.existsSync(path.join(root, paths.VolumeSummary(1)))).toBe(false)
  })

  it('No final chapter → Report vacancies truthfully', () => {
    const root = mkBook()
    const r = computeVolumeSummaryCandidate(root, 1)
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.SummaryOfMissingChapters).toEqual([])
    expect(r.reason).toContain('No final chapter')
  })

  it('Place the order:first time v1,Rerun the reused version as is,Textchange v2 parent version 1', () => {
    const root = mkBook()
    mkVolumeBook(root, 3)
    const c = computeVolumeSummaryCandidate(root, 1)
    if (!c.ok) throw new Error('Candidate generation failed')
    const op1 = prepareVolumeSummary(root, 1, c.Candidate)
    fs.mkdirSync(path.join(root, path.dirname(paths.VolumeSummary(1))), { recursive: true })
    fs.writeFileSync(path.join(root, op1.relPath), op1.content, 'utf-8')
    expect(op1.result.Version).toBe(1)
    expect(op1.result.FirstWrite).toBe(true)
    const doc1 = parseDocument(fs.readFileSync(path.join(root, paths.VolumeSummary(1)), 'utf-8'))
    expect(doc1.ok && doc1.data.fields['Status']).toBe('Confirmed')
    expect(doc1.ok && doc1.data.fields['GenerateModule']).toBe('Volume summary confirmation')

    const op2 = prepareVolumeSummary(root, 1, c.Candidate)
    expect(op2.result.Version).toBe(1)
    expect(op2.result.FirstWrite).toBe(false)
    expect(op2.content).toBe(fs.readFileSync(path.join(root, paths.VolumeSummary(1)), 'utf-8'))

    const op3 = prepareVolumeSummary(root, 1, `${c.Candidate}
supplementoneOKrevision.
`)
    expect(op3.result.Version).toBe(2)
    const doc3 = parseDocument(op3.content)
    expect(doc3.ok && doc3.data.fields['ParentVersion']).toBe(1)
  })
})

describe('Volume summary fact boundaries fail with ledger(F21-1/F21-2)', () => {
  function mkLedgerBook(root: string, chapters: number, ledgerText: string | null): void {
    mkVolumeBook(root, chapters)
    // Five pieces of ledgers(story line/character arc/Commitment/timeline empty shell,Threads are overwritten or deleted by use case)
    for (const name of ['StoryLine', 'CharacterArc', 'Commitment', 'Timeline'] as const) {
      writeFileAtomic(root, paths.Ledger(name), `# ${name}\n`)
    }
    if (ledgerText === null) {
      removeSync(path.join(root, paths.Ledger('Clues')))
    } else {
      writeFileAtomic(root, paths.Ledger('Clues'), ledgerText)
    }
  }

  it('①New secrets in the later volume are not included in the summary of the old volume(embedding point9Chapter beyond the end of the volume)', () => {
    const root = mkBook()
    mkLedgerBook(root, 1, '# clues\n\n## secret\nStatus:Buried\nembedding point:No.0009Chapter\n\n### Text\nFUTURE_ONLY_SECRET.\n')
    const r = computeVolumeSummaryCandidate(root, 1)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.Candidate).not.toContain('FUTURE_ONLY_SECRET')
    expect(r.Candidate).not.toContain('secret')
  })

  it('②The following volume of the same clue has been collected/Update text,The abstract of the old volume retains its current status and text.(Does not reflow or disappear)', () => {
    const root = mkBook()
    mkLedgerBook(root, 3, [
      '# clues', '',
      '## lamp oil account', 'Status: Buried', 'embedding point:No.0002Chapter', '',
      '### Text', 'If oil is mixed with water, an extra 30% will be recorded in the account.', '',
      '## lamp oil account', 'Status: Received', 'embedding point:No.0002Chapter', 'Actual landing point:Finalize/volume02/0009-Chapter 9.md', '',
      '### Text', 'FUTURE_STATE_aftervolumeReceivedText.', '',
    ].join('\n'))
    const r = computeVolumeSummaryCandidate(root, 1)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.Candidate).toContain('Lamp oil account [buried]')
    expect(r.Candidate).toContain('Oil mixed with water')
    expect(r.Candidate).not.toContain('FUTURE_STATE')
    expect(r.Candidate).not.toContain('Lamp oil account [received]')
  })

  it('③Normal clues and reasonable continuation clues in the volume(Received/Shown)All reserved', () => {
    const root = mkBook()
    mkLedgerBook(root, 3, [
      '# clues', '',
      '## copper lamp hook', 'Status: Received', 'embedding point:No.0001Chapter', '',
      '### Text', 'Hook new scratches.', '',
      '## lamp oil account', 'Status: Shown', 'embedding point:No.0002Chapter', 'Expected redemption range:No.4-6Chapter', '',
      '### Text', 'If there is any doubt about the accounts, please pick up Volume 2 again.', '',
    ].join('\n'))
    const r = computeVolumeSummaryCandidate(root, 1)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.Candidate).toContain('Bronze lamp hook [received]')
    expect(r.Candidate).toContain('Lamp oil account [shown]')
    expect(r.Candidate).toContain('Accounts in doubt')
  })

  it('④Entries that cannot determine the time of occurrence are reported with unclear boundaries.,Don\'t be silent as a fact inside the volume', () => {
    const root = mkBook()
    mkLedgerBook(root, 1, '# clues\n\n## No root clue\nStatus:Buried\nPlan source:outline/Volume layout.md@1\n\n### Text\nNonetime point.\n')
    const r = computeVolumeSummaryCandidate(root, 1)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.ClueBoundariesUnclear).toEqual(['No root clue'])
    expect(r.Candidate).not.toContain('Rootless clues (buried)')
    expect(r.Candidate).toContain('UnclearBoundaries')
  })

  it('⑤Delete ledger(missing) → If there are no candidates, there will be no placement.,Report actionable missing information', () => {
    const root = mkBook()
    mkLedgerBook(root, 1, null)
    const r = computeVolumeSummaryCandidate(root, 1)
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.reason).toContain('Ledger')
    expect(fs.existsSync(path.join(root, paths.VolumeSummary(1)))).toBe(false)
  })

  it('⑥Ledger damage(parse-error) → No candidates produced,Report analysis information', () => {
    const root = mkBook()
    mkLedgerBook(root, 1, '# clues\n\n## bad entry\nStatus:Buried\nStatus:Shown\n\n### Text\nRepeating fields.\n')
    const r = computeVolumeSummaryCandidate(root, 1)
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.reason).toContain('parse')
    expect(fs.existsSync(path.join(root, paths.VolumeSummary(1)))).toBe(false)
  })

  it('⑦Parts of the ledger are readable but the whole ok:false(His account book was damaged) → Still no candidates', () => {
    const root = mkBook()
    mkLedgerBook(root, 1, '# clues\n\n## copper lamp hook\nStatus:Received\nembedding point:No.0001Chapter\n\n### Text\nhookonnewrowtrace.\n')
    writeFileAtomic(root, paths.Ledger('StoryLine'), '# story line\n\n## bad\nStatus:In progress\nStatus:ended\n')
    const r = computeVolumeSummaryCandidate(root, 1)
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.reason).toContain('parse')
  })

  it('⑧successful empty lead → Candidates write truthfully without clues(ok:true)', () => {
    const root = mkBook()
    mkLedgerBook(root, 1, '# clues\n')
    const r = computeVolumeSummaryCandidate(root, 1)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.Candidate).toContain('No leads received or in progress')
    expect(r.ClueBoundariesUnclear).toEqual([])
  })
})
