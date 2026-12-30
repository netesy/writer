import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {
  LEDGER_NAMES,
  paths,
  queryDueLedger,
  queryLedger,
  reconcileBookLedger,
  reconcileLedger,
  seedMinDesign,
  writeFileAtomic,
} from '../src/index'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []

function mkBook(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-ledger-due-'))
  roots.push(root)
  seedMinDesign(root)
  for (const name of LEDGER_NAMES) {
    writeFileAtomic(root, paths.Ledger(name), `# ${name}\n`)
  }
  return root
}

afterAll(() => { for (const root of roots) { try { removeFixtureSync(root) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })

function listRel(root: string): string[] {
  const out: string[] = []
  const walk = (dir: string, prefix: string): void => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = prefix === '' ? ent.name : `${prefix}/${ent.name}`
      if (ent.isDirectory()) walk(path.join(dir, ent.name), rel)
      else out.push(rel.replaceAll('\\', '/'))
    }
  }
  walk(root, '')
  return out.sort()
}

describe('Ledger expiration and cross-book reconciliation', () => {
  it('Expiration query only returns buried/clues shown,ChapterOnly when the range entersExpiration,Weird formatenterUnknown interval', () => {
    const root = mkBook()
    writeFileAtomic(root, paths.Ledger('Clues'), [
      '# clues',
      '',
      '## paper crane',
      'Status: Buried',
      'Plan source:outline#4',
      'embedding point:No.1Chapter',
      'Expected redemption range:No.8-12Chapter',
      '',
      '## The line has been closed',
      'Status: Received',
      'Plan source:outline#5',
      'embedding point:No.1Chapter',
      'Expected redemption range:No.8-12Chapter',
      '',
      '## Abandoned',
      'Status: Abandoned',
      'Plan source:outline#6',
      'embedding point:No.1Chapter',
      'Expected redemption range:No.8-12Chapter',
      'Reason for abandonment: cut off',
      '',
      '## Weird format',
      'Status: Shown',
      'Plan source:outline#7',
      'embedding point:No.1Chapter',
      'Expected redemption range: around the end of the year',
      '',
      '## volume clue',
      'Status: Buried',
      'Plan source:outline#8',
      'embedding point:No.1Chapter',
      'Expected redemption interval: Volume 1',
      '',
      '## token',
      'Status: Shown',
      'Plan source:outline#9',
      'embedding point:No.1Chapter',
      'Expected redemption range:No.8-12Chapter',
      '',
    ].join('\n'))
    writeFileAtomic(root, paths.Ledger('Commitment'), [
      '# Commitment',
      '',
      '## Expired commitment',
      'Status: In Progress',
      'Plan source:outline#1',
      'Expected redemption range:No.8-12Chapter',
      '',
    ].join('\n'))
    const before = queryDueLedger(root, { Volume: 1, Chapter: 7 })
    expect(before.ok).toBe(true)
    if (!before.ok) return
    expect(before.Expiration.map((item) => item.Name_2)).toEqual(['volume clue'])
    expect(before.Expiration.map((item) => item.Name_2)).not.toContain('PaperCrane')
    expect(before.Expiration.map((item) => item.Name_2)).not.toContain('token')
    expect(before.Expiration.map((item) => item.Name_2)).not.toContain('The line has been closed')
    expect(before.Expiration.map((item) => item.Name_2)).not.toContain('Abandoned')
    expect(before.UnknownInterval.map((item) => item.Name_2)).toEqual(['Weird format'])
    const due = queryDueLedger(root, { Volume: 1, Chapter: 8 })
    expect(due.ok).toBe(true)
    if (!due.ok) return
    expect(due.Expiration.map((item) => item.Name_2)).toEqual(['PaperCrane', 'volume clue', 'token'])
    expect(due.Expiration.some((item) => item.Name_2 === 'The line has been closed' || item.Name_2 === 'Abandoned')).toBe(false)
    expect(due.Expiration.map((item) => item.Name_2)).not.toContain('Expired commitment')
    expect(due.UnknownInterval.map((item) => item.Name_2)).toEqual(['Weird format'])
    expect(due.Expiration[0]).toMatchObject({
      Name_2: 'PaperCrane',
      Status: 'Buried',
      ExpectedRedemptionRange: 'No.8-12Chapter',
      PlanSource: 'outline#4',
      SourceFile: paths.Ledger('Clues'),
    })
  })

  it('Expiration query returns when the ledger is missing kind,andReserveAlreadyreadcluesderiveditem', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-ledger-due-'))
    roots.push(root)
    seedMinDesign(root)
    for (const name of LEDGER_NAMES) {
      if (name === 'Timeline') continue
      writeFileAtomic(root, paths.Ledger(name), `# ${name}\n`)
    }
    writeFileAtomic(root, paths.Ledger('Clues'), '# clues\n\n## paper crane\nStatus:Buried\nPlan source:outline#4\nembedding point:No.1Chapter\nExpected redemption range:No.8-12Chapter\n')
    const result = queryDueLedger(root, { Volume: 1, Chapter: 8 })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.kind).toBe('missing')
    expect(result.file).toBe(paths.Ledger('Timeline'))
    expect(result.Expiration.map((item) => item.Name_2)).toEqual(['PaperCrane'])
  })

  it('When story line parsing fails, the expiration query still contains kind,andReserveAlreadyreadcluesderiveditem', () => {
    const root = mkBook()
    writeFileAtomic(root, paths.Ledger('StoryLine'), '# story line\n\n## Repeat\nStatus:In progress\nStatus:Cashed\n')
    writeFileAtomic(root, paths.Ledger('Clues'), '# clues\n\n## paper crane\nStatus:Buried\nPlan source:outline#4\nembedding point:No.1Chapter\nExpected redemption range:No.8-12Chapter\n')
    const result = queryDueLedger(root, { Volume: 1, Chapter: 8 })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.kind).toBe('parse-error')
    expect(result.Expiration.map((item) => item.Name_2)).toEqual(['PaperCrane'])
  })

  it('two volumes2Facts do not enter the roll1The fact is not planned,whole bookReconciliationDivide into volumesSummary', () => {
    const root = mkBook()
    writeFileAtomic(root, paths.PlanningTimeline(1), '# planning timeline\n\n## window overlay\n- Unusual noise at the city gate[Confirmed〕\n')
    writeFileAtomic(root, paths.PlanningTimeline(2), '# planning timeline\n\n## window overlay\n- Volume 2 Postmortem[Confirmed〕\n')
    writeFileAtomic(root, paths.Ledger('Timeline'), [
      '# timeline',
      '',
      '## Unusual noise at the city gate',
      'Event: Exception found',
      'Actual landing point:Finalize/volume01/0001-opening mission.md',
      '',
      '## Volume 2 Postmortem',
      'event: aftermath',
      'Source:Finalize/volume02/0002-funeral affairs.md',
      '',
      '## no path event',
      'Event: Unable to attribute',
      'Chapter number:No.0003Chapter',
      '',
    ].join('\n'))
    const volume1 = reconcileLedger(root, 1)
    expect(volume1.ok).toBe(true)
    if (!volume1.ok) return
    expect(volume1.report.Matched.map((item) => item.Name_2)).toEqual(['Unusual noise at the city gate'])
    expect(volume1.report.TheFactIsNotPlanned.map((item) => item.Name_2)).not.toContain('Volume 2 Postmortem')
    expect(volume1.report.TheFactIsNotPlanned.map((item) => item.Name_2)).not.toContain('no path event')
    const volume2 = reconcileLedger(root, 2)
    expect(volume2.ok).toBe(true)
    if (!volume2.ok) return
    expect(volume2.report.Matched.map((item) => item.Name_2)).toEqual(['Volume 2 Postmortem'])
    expect(volume2.report.TheFactIsNotPlanned.map((item) => item.Name_2)).not.toContain('no path event')
    const book = reconcileBookLedger(root)
    expect(book.ok).toBe(true)
    if (!book.ok) return
    expect(book.report.Volumes_2.map((report) => report.Volume)).toEqual([1, 2])
    expect(book.report.UnattributedFact.map((item) => item.Name_2)).toEqual(['no path event'])
    expect(book.report.Status).toBe('There is a deviation')
  })

  it('When there are only more planning directories and no planning timeline, neither the path nor the paths to other volumes will be entered into this volume and will not be planned.', () => {
    const root = mkBook()
    writeFileAtomic(root, paths.PlanningTimeline(1), '# planning timeline\n\n## window overlay\n- Unusual noise at the city gate[Confirmed〕\n')
    writeFileAtomic(root, paths.Outline(2), '# outline\n')
    writeFileAtomic(root, paths.Ledger('Timeline'), [
      '# timeline',
      '',
      '## Unusual noise at the city gate',
      'Event: Exception found',
      'Actual landing point:Finalize/volume01/0001-opening mission.md',
      '',
      '## Volume 2 is down',
      'event: aftermath',
      'Source:Finalize/volume02/0002-funeral affairs.md',
      '',
      '## no path event',
      'Event: Unable to attribute',
      'Chapter number:No.0003Chapter',
      '',
    ].join('\n'))
    const volume1 = reconcileLedger(root, 1)
    expect(volume1.ok).toBe(true)
    if (!volume1.ok) return
    expect(volume1.report.Matched.map((item) => item.Name_2)).toEqual(['Unusual noise at the city gate'])
    expect(volume1.report.TheFactIsNotPlanned.map((item) => item.Name_2)).not.toContain('Volume 2 is down')
    expect(volume1.report.TheFactIsNotPlanned.map((item) => item.Name_2)).not.toContain('no path event')
    const book = reconcileBookLedger(root)
    expect(book.ok).toBe(true)
    if (!book.ok) return
    expect(book.report.Volumes_2.map((report) => report.Volume)).toEqual([1])
    expect(book.report.UnattributedFact.map((item) => item.Name_2)).toEqual(['Volume 2 is down', 'no path event'])
    expect(book.report.Status).toBe('There is a deviation')
  })

  it('Expired items are distinguished between those that have just expired and those that have been overdue, and overdue items have an excess range.', () => {
    const root = mkBook()
    writeFileAtomic(root, paths.Ledger('Clues'), [
      '# clues',
      '',
      '## paper crane',
      'Status: Buried',
      'Plan source:outline#4',
      'embedding point:No.1Chapter',
      'Expected redemption range:No.8-12Chapter',
      '',
      '## Single chapter line',
      'Status: Shown',
      'Plan source:outline#5',
      'embedding point:No.1Chapter',
      'Expected redemption range:No.20Chapter',
      '',
      '## volume clue',
      'Status: Buried',
      'Plan source:outline#6',
      'embedding point:No.1Chapter',
      'Expected redemption interval: Volume 1',
      '',
    ].join('\n'))

    // No. 10 Chapter:fall on 8-12 within the range → Expired but not overdue
    const WithinTheRange = queryDueLedger(root, { Volume: 1, Chapter: 10 })
    expect(WithinTheRange.ok).toBe(true)
    if (!WithinTheRange.ok) return
    expect(WithinTheRange.Expiration.find((i) => i.Name_2 === 'PaperCrane')?.Overdue_2).toBe(false)
    expect(WithinTheRange.Overdue_2.map((i) => i.Name_2)).toEqual([])

    // No. 30 Chapter:exceed upper limit 12 total 18 Chapter → Overdue
    const Overdue = queryDueLedger(root, { Volume: 1, Chapter: 30 })
    expect(Overdue.ok).toBe(true)
    if (!Overdue.ok) return
    const PaperCrane = Overdue.Expiration.find((i) => i.Name_2 === 'PaperCrane')
    expect(PaperCrane?.Overdue_2).toBe(true)
    expect(PaperCrane?.ExceedRange).toBe(18)
    // The upper bound of a single chapter interval is equal to the lower bound
    const SingleChapter = Overdue.Expiration.find((i) => i.Name_2 === 'Single chapter line')
    expect(SingleChapter?.Overdue_2).toBe(true)
    expect(SingleChapter?.ExceedRange).toBe(10)
    // The volume level interval has only a lower bound,Not considered overdue
    expect(Overdue.Expiration.find((i) => i.Name_2 === 'volume clue')?.Overdue_2).toBe(false)
    expect(Overdue.Overdue_2.map((i) => i.Name_2)).toEqual(['PaperCrane', 'Single chapter line'])
    // Overdue is a subset of due
    for (const item of Overdue.Overdue_2) expect(Overdue.Expiration).toContain(item)
  })

  it('When due, the reconciliation with the whole book will not reflect the original source, and the outline of the volume will remain unchanged.', () => {
    const root = mkBook()
    writeFileAtomic(root, paths.Ledger('Clues'), '# clues\n\n## paper crane\nStatus:Buried\nPlan source:outline#4\nembedding point:No.1Chapter\nExpected redemption range:No.8-12Chapter\n')
    const outline = fs.readFileSync(path.join(root, paths.Outline(1)), 'utf-8')
    const files = listRel(root)
    queryDueLedger(root, { Volume: 1, Chapter: 8 })
    reconcileBookLedger(root)
    expect(fs.readFileSync(path.join(root, paths.Outline(1)), 'utf-8')).toBe(outline)
    expect(listRel(root)).toEqual(files)
  })

  it('Duplicate system fields returned parse-error And the line number points to the actual line', () => {
    const malformed = mkBook()
    writeFileAtomic(malformed, paths.Ledger('StoryLine'), '# story line\n\n## Repeat\nStatus:In progress\nStatus:Cashed\n')
    const malformedResult = queryLedger(malformed, { Classification: 'StoryLine' })
    expect(malformedResult.ok).toBe(false)
    if (!malformedResult.ok) {
      expect(malformedResult.kind).toBe('parse-error')
      expect(malformedResult.reason).toMatch(/:5:Duplicate fields/)
    }
  })
})
