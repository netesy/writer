import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { LEDGER_NAMES, parseTimelineSections, paths, planSettlement, queryLedger, writeBatchAtomic } from '../src'
import { removeSync } from '../src/repo/remove'

const temporary = fs.realpathSync.native(os.tmpdir())
const key = { Volume: 1, Chapter: 1, ChapterName: 'Entering the city' }
let root: string
function put(relative: string, text: string): void {
  fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true })
  fs.writeFileSync(path.join(root, relative), text, 'utf8')
}
beforeEach(() => {
  root = fs.mkdtempSync(path.join(temporary, 'webnovel-timeline-contract-'))
  for (const name of LEDGER_NAMES) put(paths.Ledger(name), `# ${name}\n`)
})
afterEach(() => {
  if (path.dirname(root) !== temporary || !path.basename(root).startsWith('webnovel-timeline-contract-')) throw new Error('Unexpected fixture path')
  removeSync(root)
})

function prepare(candidate: string, mode: 'Append' | 'Correction' = 'Append', approved = true) {
  const pkg = 'Draft area/Final preparation/timeline'
  put(`${pkg}/Timeline changes.md`, candidate)
  return planSettlement(root, path.join(root, pkg), { Chapter_2: key, Approve: approved, RecordOfDecision: 'Author confirmed' }, key, mode)
}
function settle(candidate: string, mode: 'Append' | 'Correction' = 'Append'): void {
  const plan = prepare(candidate, mode)
  expect(plan.ok, !plan.ok ? plan.reason : '').toBe(true)
  if (!plan.ok) throw new Error(plan.reason)
  writeBatchAtomic(root, plan.ops)
}

describe('RW05 timeline production-to-query contract', () => {
  it.each(['early morning', 'three days later', 'The first day of May in the third year of Jingli', 'unknown'])('writes and reads the original story time: %s', time => {
    settle(`## Arriving at the city gate
event:AEntering the city.
time point:${time}
Chapter number:No.0099Chapter
Source:candidate source
record of decision:candidate ruling
ArriveafteracceptdiskCheck.
`)
    const raw = fs.readFileSync(path.join(root, paths.Ledger('Timeline')), 'utf8')
    expect(raw.indexOf('Event: A enters the city.')).toBeLessThan(raw.indexOf('### Text'))
    expect(raw.indexOf(`Time:${time}`)).toBeLessThan(raw.indexOf('### Text'))
    const read = queryLedger(root, { Classification: 'Timeline' })
    expect(read.ok).toBe(true)
    expect(read.entries[0]).toMatchObject({ Name_2: 'Arriving at the city gate', Text_2: 'Subject to interrogation upon arrival.', Field: {
      Event: 'A enters the city.', TimePoint: time, ChapterNumber: 'No.0001Chapter', Source_2: paths.FinalChapter(1, 1, key.ChapterName), RecordOfDecision: 'Author confirmed',
    } })
  })

  it.each(['', 'time point:\n'])('writes an explicit unknown for absent story time without using chapter or prose: %j', timeLine => {
    const prose = 'BelowfornoteOriginal text:\ntime point:Anotheroneday.\n```text\nevent:notecontent.\ntime point:threeUpdate.\n```'
    settle(`## Arriving at the city gate
event:AEntering the city.
${timeLine}${prose}\n`)
    const entry = queryLedger(root, { Classification: 'Timeline' }).entries[0]!
    expect(entry.Field['TimePoint']).toBe('unknown')
    expect(entry.Text_2).toBe(prose)
  })

  it('allows an event with no additional narrative instead of inventing prose', () => {
    settle('## Arriving at the city gate\nevent:AEntering the city.\n')
    expect(queryLedger(root, { Classification: 'Timeline' }).entries[0]).toMatchObject({ Text_2: '', Field: { TimePoint: 'unknown' } })
  })

  it.each(['## Arriving at the city gate\ntime point:early morning\n', '## Arriving at the city gate\nevent:\n', '## Arriving at the city gate\ncitationSuch asdown.\nevent:AEntering the city.\n'])('rejects missing or non-leading events without writing: %s', text => {
    const original = fs.readFileSync(path.join(root, paths.Ledger('Timeline')), 'utf8')
    expect(prepare(text)).toMatchObject({ ok: false, reason: expect.stringContaining('Event') })
    expect(fs.readFileSync(path.join(root, paths.Ledger('Timeline')), 'utf8')).toBe(original)
  })

  it('preserves a known structured time when a correction omits it, but permits explicit unknown', () => {
    settle('## Arriving at the city gate\nevent:AEntering the city.\ntime point:three days later\nReserveDescription.\n')
    settle('## Arriving at the city gate\nevent:ABeKeep out of the city.\nCorrectionDescription.\n', 'Correction')
    expect(queryLedger(root, { Classification: 'Timeline' }).entries[0]?.Field).toMatchObject({ Event: 'A was turned away from the city.', TimePoint: 'three days later' })
    settle('## Arriving at the city gate\nevent:AfailedEntering the city.\ntime point:unknown\nCorrectionDescription.\n', 'Correction')
    expect(queryLedger(root, { Classification: 'Timeline' }).entries[0]?.Field['TimePoint']).toBe('unknown')
  })

  it('preserves the latest explicit time through sequential corrections of the same target', () => {
    settle('## Arriving at the city gate\nevent:AEntering the city.\ntime point:three days later\n')
    settle('## Arriving at the city gate\nevent:AArriving outside the city.\ntime point:five days later\n## Arriving at the city gate\nevent:Anot yetEntering the city.\n', 'Correction')
    const entries = queryLedger(root, { Classification: 'Timeline' }).entries
    expect(entries).toHaveLength(1)
    expect(entries[0]?.Field).toMatchObject({ Event: 'A has not entered the city yet.', TimePoint: 'five days later' })
  })

  it('does not infer fields from old free prose or silently rewrite the old record', () => {
    const old = '# timeline\n## old events\nChapter number:No.0001Chapter\nSource:Finalize/volume01/0001-Entering the city.md\n### Text\nevent:AEntering the city.\ntime point:early morning\n'
    put(paths.Ledger('Timeline'), old)
    const read = queryLedger(root, { Classification: 'Timeline' })
    expect(read.entries[0]?.Field['TimePoint']).toBeUndefined()
    expect(read.entries[0]?.Text_2).toContain('Time: Early morning')
    expect(fs.readFileSync(path.join(root, paths.Ledger('Timeline')), 'utf8')).toBe(old)
  })

  it('does not turn another domain time-looking prose into a field', () => {
    put(paths.Ledger('Commitment'), '# Commitment\n## Keep your promise\ntime point:Author\'s note\n### Text\nCommitmentText.\n')
    const entry = queryLedger(root, { Classification: 'Commitment' }).entries[0]!
    expect(entry.Field['TimePoint']).toBeUndefined()
    expect(entry.Text_2).toBe('time point:Author\'s note\nCommitmentText.')
  })

  it('retains duplicate-field rejection and the author approval boundary', () => {
    expect(() => parseTimelineSections('## Arriving at the city gate\nevent:AEntering the city.\ntime point:early morning\ntime point:evening\n')).toThrow(/Repeat in time/)
    expect(prepare('## Arriving at the city gate\nevent:AEntering the city.\n', 'Append', false)).toMatchObject({ ok: false })
    expect(fs.readFileSync(path.join(root, paths.Ledger('Timeline')), 'utf8')).toBe('# timeline\n')
  })
})
