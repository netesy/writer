import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {
  LEDGER_NAMES,
  paths,
  queryLedger,
  reconcileBookLedger,
  reconcileLedger,
  seedMinDesign,
  writeFileAtomic,
} from '../src/index'
import { removeSync } from '../src/repo/remove'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []

function mkBook(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-ledger-recon-'))
  roots.push(root)
  seedMinDesign(root)
  for (const name of LEDGER_NAMES) {
    writeFileAtomic(root, paths.Ledger(name), `# ${name}\n`)
  }
  return root
}

afterAll(() => { for (const root of roots) { try { removeFixtureSync(root) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })

describe('The current status and reconciliation of the story ledger', () => {
  it('Ledger entries with the same name are merged into the current state in file order', () => {
    const root = mkBook()
    writeFileAtomic(root, paths.Ledger('Clues'), '# clues\n\n## paper crane\nStatus:Buried\n\n## paper crane\nStatus:Shown\n')
    const current = queryLedger(root, { Classification: 'Clues', Status: 'Buried' })
    expect(current.ok).toBe(true)
    if (current.ok) expect(current.entries).toHaveLength(0)
    const all = queryLedger(root, { Classification: 'Clues' })
    expect(all.ok).toBe(true)
    if (all.ok) expect(all.entries).toMatchObject([{ Name_2: 'PaperCrane', Field: { Status: 'Shown' } }])
  })

  it('Reconciliation distinguishes between matched, planned unfulfilled and fact unplanned', () => {
    const root = mkBook()
    writeFileAtomic(root, paths.PlanningTimeline(1), '# planning timeline\n\n## window overlay\n- Unusual noise at the city gate(successively:First)[Confirmed〕\n- Tasks that haven\'t happened yet[Tentative〕\n- withEntering the cityParallel,intervalapprox.twoday\n\n## Remarks\n- To be confirmed by the author of the specific date\n')
    writeFileAtomic(root, paths.Ledger('Timeline'), '# timeline\n\n## Unusual noise at the city gate\nevent:Anomaly found\nChapter number:No.0001Chapter\n\n## temporary discovery\nevent:accidentclues\nChapter number:No.0001Chapter\n')
    const result = reconcileLedger(root, 1)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.report.Status).toBe('There is a deviation')
    expect(result.report.Matched.map((item) => item.Name_2)).toEqual(['Unusual noise at the city gate'])
    expect(result.report.ThePlanDidNotMaterialize.map((item) => item.Name_2)).toEqual(['Tasks that haven\'t happened yet'])
    expect(result.report.TheFactIsNotPlanned.map((item) => item.Name_2)).toEqual(['temporary discovery'])
  })

  it('Plan item with/Wait/Saying the beginning will no longer be discarded as noise', () => {
    const root = mkBook()
    writeFileAtomic(root, paths.PlanningTimeline(1), [
      '# planning timeline',
      '',
      '## window overlay',
      '- Break with Master',
      '- The lamb to be slaughtered appears',
      '- Convince the city lord to open the door',
      '- withEntering the cityParallel,intervalapprox.twoday',
      '',
    ].join('\n'))
    const result = reconcileLedger(root, 1)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.report.Plan_2.map((item) => item.Name_2))
      .toEqual(['Break with Master', 'The lamb to be slaughtered appears', 'Convince the city lord to open the door'])
    expect(result.report.ThePlanDidNotMaterialize.map((item) => item.Name_2))
      .toEqual(['Break with Master', 'The lamb to be slaughtered appears', 'Convince the city lord to open the door'])
  })

  it('Plan lines that cannot be categorized enter the uncategorized list instead of disappearing silently.', () => {
    const root = mkBook()
    writeFileAtomic(root, paths.PlanningTimeline(1), [
      '# planning timeline',
      '',
      '## window overlay',
      '- Unusual noise at the city gate',
      '- withEntering the cityParallel,intervalapprox.twoday',
      '',
    ].join('\n'))
    const result = reconcileLedger(root, 1)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.report.Plan_2.map((item) => item.Name_2)).toEqual(['Unusual noise at the city gate'])
    expect(result.report.UncategorizedScheduleLine.map((item) => item.Name_2)).toEqual(['Parallel to entering the city, about two days apart'])
    expect(result.report.UncategorizedScheduleLine[0]?.Source_2).toMatch(/planning timeline\.md#5$/)
  })

  it('The error text for a missing planning timeline points to the planning timeline instead of the ledger.', () => {
    const root = mkBook()
    removeSync(path.join(root, paths.PlanningTimeline(1)))
    const result = reconcileLedger(root, 1)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.kind).toBe('missing')
    expect(result.reason).not.toContain('The ledger file does not exist')
    expect(result.reason).toContain('planning timeline.md')
  })
})

describe('Three states of chapter-level plan association and reconciliation(Task21, B1)', () => {
  it('①Chapter plan has no facts → To be verified(No reporting, no deviation,The plan has not been fulfilled)', () => {
    const root = mkBook()
    writeFileAtomic(root, paths.PlanningTimeline(1), '# planning timeline\n\n## window overlay\n- Chapter 12 One of the three draws is missing(successively:First)[Confirmed〕\n')
    writeFileAtomic(root, paths.Ledger('Timeline'), '# timeline\n')
    const result = reconcileLedger(root, 1)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.report.Status).toBe('ToBeVerified')
    expect(result.report.ThePlanDidNotMaterialize).toEqual([])
    expect(result.report.TheFactIsNotPlanned).toEqual([])
    expect(result.report.ChapterLevelToBeVerified).toHaveLength(1)
    expect(result.report.ChapterLevelToBeVerified[0]).toMatchObject({ ChapterNumber: 12, ChapterFacts: [] })
  })

  it('②Pending verification and true deviation coexist → There is a deviation,Two lists on the same screen', () => {
    const root = mkBook()
    writeFileAtomic(root, paths.PlanningTimeline(1), '# planning timeline\n\n## window overlay\n- Chapter 12 One of the three draws is missing\n- Tasks that haven\'t happened yet\n')
    writeFileAtomic(root, paths.Ledger('Timeline'), '# timeline\n\n## temporary discovery\nevent:accidentclues\nChapter number:No.0003Chapter\n')
    const result = reconcileLedger(root, 1)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.report.Status).toBe('There is a deviation')
    expect(result.report.ThePlanDidNotMaterialize.map((i) => i.Name_2)).toEqual(['Tasks that haven\'t happened yet'])
    expect(result.report.TheFactIsNotPlanned.map((i) => i.Name_2)).toEqual(['temporary discovery'])
    expect(result.report.ChapterLevelToBeVerified).toHaveLength(1)
  })

  it('⑤Events in the same chapter and plan items have the exact same name → Matched,Not pending for verification', () => {
    const root = mkBook()
    writeFileAtomic(root, paths.PlanningTimeline(1), '# planning timeline\n\n## window overlay\n- Chapter 12 One of the three draws is missing\n')
    writeFileAtomic(root, paths.Ledger('Timeline'), '# timeline\n\n## Chapter 12 One of the three draws is missing\nevent:Draw fingersonebaremptywhite\nChapter number:No.0012Chapter\n')
    const result = reconcileLedger(root, 1)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.report.Status).toBe('No deviation')
    expect(result.report.Matched.map((i) => i.Name_2)).toEqual(['Chapter 12 One of the three draws is missing'])
    expect(result.report.ChapterLevelToBeVerified).toEqual([])
  })

  it('⑥Facts with different chapter numbers are not related:This chapter is empty,The incident is still a fact and has not been planned', () => {
    const root = mkBook()
    writeFileAtomic(root, paths.PlanningTimeline(1), '# planning timeline\n\n## window overlay\n- Chapter 12 One of the three draws is missing\n')
    writeFileAtomic(root, paths.Ledger('Timeline'), '# timeline\n\n## Boat gang night load\nevent:deepnightChangeload\nChapter number:No.0013Chapter\n')
    const result = reconcileLedger(root, 1)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.report.ChapterLevelToBeVerified[0]?.ChapterFacts).toEqual([])
    expect(result.report.TheFactIsNotPlanned.map((i) => i.Name_2)).toEqual(['Boat gang night load'])
    expect(result.report.Status).toBe('There is a deviation')
  })

  it('⑦Chapterlevelplan+SameChapterirrelevantevent → There is a deviation(The fact is not planned)and reserved for verification', () => {
    const root = mkBook()
    writeFileAtomic(root, paths.PlanningTimeline(1), '# planning timeline\n\n## window overlay\n- Chapter 12 One of the three draws is missing\n')
    writeFileAtomic(root, paths.Ledger('Timeline'), '# timeline\n\n## Boat gang night load\nevent:deepnightChangeload\nChapter number:No.0012Chapter\n')
    const result = reconcileLedger(root, 1)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.report.Status).toBe('There is a deviation')
    expect(result.report.TheFactIsNotPlanned.map((i) => i.Name_2)).toEqual(['Boat gang night load'])
    expect(result.report.ChapterLevelToBeVerified).toHaveLength(1)
    expect(result.report.ChapterLevelToBeVerified[0]?.ChapterFacts.map((i) => i.Name_2)).toEqual(['Boat gang night load'])
  })

  it('④Summary of the whole book:Any volume is pending verification → Book level is not without deviation', () => {
    const root = mkBook()
    writeFileAtomic(root, paths.PlanningTimeline(1), '# planning timeline\n\n## window overlay\n- Chapter 12 One of the three draws is missing\n')
    const book = reconcileBookLedger(root)
    expect(book.ok).toBe(true)
    if (!book.ok) return
    expect(book.report.Status).toBe('ToBeVerified')
    expect(book.report.Status).not.toBe('No deviation')
  })
})
