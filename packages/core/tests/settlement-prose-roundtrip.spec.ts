import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { LEDGER_KINDS, LEDGER_NAMES, paths, planSettlement, queryLedger, writeBatchAtomic } from '../src/index'
import { removeSync } from '../src/repo/remove'

const temporary = fs.realpathSync.native(os.tmpdir())
const chapter = { Volume: 1, Chapter: 1, ChapterName: 'Text fidelity' }
const packageRelative = 'Draft area/Final preparation/Text fidelity'
let root: string

function put(relative: string, text: string): void {
  const filename = path.join(root, relative)
  fs.mkdirSync(path.dirname(filename), { recursive: true })
  fs.writeFileSync(filename, text, 'utf8')
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(temporary, 'webnovel-settlement-prose-'))
  for (const name of LEDGER_NAMES) put(paths.Ledger(name), `# ${name}\n`)
})
afterEach(() => {
  if (path.dirname(root) !== temporary || !path.basename(root).startsWith('webnovel-settlement-prose-')) throw new Error('Unexpected fixture path')
  removeSync(root)
})

function prepare(candidate: string, timeline = false, mode: 'Append' | 'Correction' = 'Append') {
  put(`${packageRelative}/Ledger changes.md`, timeline ? '' : candidate)
  put(`${packageRelative}/Timeline changes.md`, timeline ? candidate : '')
  return planSettlement(root, path.join(root, packageRelative), { Chapter_2: chapter, Approve: true, RecordOfDecision: 'Test author approved' }, chapter, mode)
}

function settle(candidate: string, timeline = false, mode: 'Append' | 'Correction' = 'Append'): void {
  const plan = prepare(candidate, timeline, mode)
  expect(plan.ok, !plan.ok ? plan.reason : '').toBe(true)
  if (!plan.ok) throw new Error(plan.reason)
  writeBatchAtomic(root, plan.ops)
}

describe('RW04: settlement preserves prose after the leading field region', () => {
  it.each(LEDGER_KINDS)('roundtrips ordinary and fenced field-looking prose in %s', kind => {
    const prose = [
      'The original text of the note is as follows:', '',
      'Name: The signature of the note, not the identity of the entry.',
      `Type: ${kind}`,
      'Status: This is a quote.',
      'Plan source: noteinwritedownofGuess.',
      'Actual landing point: corner of the note.',
      'Source: Anonymous tipster, not yet confirmed.',
      'record of decision: noteonandNoneAuthor\'s verdict.', '',
      '```text',
      '- Source: Original textinsideofSourceOKNocanDelete.',
      '* Status:in the textStatuscannot overwriteformalStatus.',
      'Expected Delivery Range: This is a quote and not a formal range.',
      '```', '', 'The original text of this paragraph remains to be verified.',
    ].join('\n')
    const fields = ['- Name:Keep records', `Type: ${kind}`, '', `Status:${kind === 'Clues' ? 'Buried' : 'In progress'}`, '* Plan source: New to this chapter',
      'Source: The candidate source is not trusted', 'Actual landing point: Candidate location is not trusted', 'Adjudication Record: Candidate Adjudication Not Trusted',
      ...(kind === 'Clues' ? ['embedding point:No.1Chapter', 'Expected redemption range:No.2-3Chapter'] : [])].join('\n')
    settle(`## ${kind}
### Keep records
${fields}\n${prose}\n`)
    const read = queryLedger(root, { Classification: kind })
    expect(read.ok).toBe(true)
    expect(read.entries).toHaveLength(1)
    expect(read.entries[0]?.Text_2).toBe(prose)
    expect(read.entries[0]?.Field).toMatchObject({
      Name_2: 'Keep records', Type: kind, Status: kind === 'Clues' ? 'Buried' : 'In progress', PlanSource: 'New to this chapter',
      Source_2: paths.FinalChapter(chapter.Volume, chapter.Chapter, chapter.ChapterName), RecordOfDecision: 'Test author approved',
    })
    if (kind === 'Clues') expect(read.entries[0]?.Field['ExpectedRedemptionRange']).toBe('No.2-3Chapter')
  })

  it('does not treat optional type or name lines in prose as metadata', () => {
    const prose = 'This iscitation,NosystemField:\nType:free text\nName: another name\nSource:mouthdescribe.'
    settle(`## Commitment
### Keep records
Status:In progress
Plan source:New to this chapter
${prose}\n`)
    const entry = queryLedger(root, { Classification: 'Commitment' }).entries[0]!
    expect(entry.Field).toMatchObject({ Name_2: 'Keep records', Type: 'Commitment' })
    expect(entry.Text_2).toBe(prose)
  })

  it.each(['Status', 'PlanSource', 'Name_2', 'Type'])('rejects duplicate leading %s without writing', field => {
    const value = { Status: 'In progress', PlanSource: 'New to this chapter', Name_2: 'Keep records', Type: 'Commitment' }[field]!
    const candidate = `## Commitment
### Keep records
Status:In progress
Plan source:New to this chapter
${field}: ${value}\n${field}:${value}
DescriptionOriginal text.
`
    const before = fs.readFileSync(path.join(root, paths.Ledger('Commitment')), 'utf8')
    expect(prepare(candidate)).toMatchObject({ ok: false, reason: expect.stringMatching(new RegExp(`${field}.*Repeat`)) })
    expect(fs.readFileSync(path.join(root, paths.Ledger('Commitment')), 'utf8')).toBe(before)
  })

  it.each([
    ['Status', 'Plan source:New to this chapter\nDescriptionAlreadybystart.\nStatus:In progress'],
    ['PlanSource', 'Status:In progress\nDescriptionAlreadybystart.\nPlan source:New to this chapter'],
    ['Status', 'Plan source:New to this chapter\n```text\nStatus:In progress\n```'],
  ])('rejects a required %s found only after prose begins', (field, body) => {
    const before = fs.readFileSync(path.join(root, paths.Ledger('Commitment')), 'utf8')
    expect(prepare(`## Commitment
### Keep records
${body}\n`)).toMatchObject({ ok: false, reason: expect.stringMatching(new RegExp(`${field}.*Not here.*Beginning`)) })
    expect(fs.readFileSync(path.join(root, paths.Ledger('Commitment')), 'utf8')).toBe(before)
  })

  it.each([false, true])('roundtrips structured timeline fields while preserving prose (source first=%s)', sourceFirst => {
    const event = 'event:AEntering the city.\ntime point: early morning'
    const generated = 'Chapter number:No.0099Chapter\nSource: Candidate sources are not trusted\nrecord of decision:candidate rulingNoBetrust'
    const prose = 'noteOriginal textSuch asdown:\nSource:hidenamelinepeople,Not confirmed yet.\n```text\nChapter number: The note says another chapter\nrecord of decision:This iscitation\n```'
    settle(`## Entering the city
${sourceFirst ? `${generated}\n${event}` : `${event}\n${generated}`}\n${prose}\n`, true)
    const read = queryLedger(root, { Classification: 'Timeline' })
    expect(read.ok).toBe(true)
    expect(read.entries[0]?.Text_2).toBe(prose)
    expect(read.entries[0]?.Field).toMatchObject({ Event: 'A enters the city.', TimePoint: 'early morning', ChapterNumber: 'No.0001Chapter', Source_2: paths.FinalChapter(1, 1, chapter.ChapterName), RecordOfDecision: 'Test author approved' })
  })

  it.each(['Event', 'TimePoint', 'ChapterNumber', 'Source_2', 'RecordOfDecision'])('rejects duplicate leading timeline %s', field => {
    expect(prepare(`## Entering the city
event:AEntering the city.
${field}: Duplicate values
${field}:Duplicate values
Description.
`, true))
      .toMatchObject({ ok: false, reason: expect.stringMatching(new RegExp(`${field}.*Repeat`)) })
    expect(fs.readFileSync(path.join(root, paths.Ledger('Timeline')), 'utf8')).toBe('# timeline\n')
  })

  it('rejects a timeline event field that appears only inside a prose example', () => {
    expect(prepare('## Entering the city\ntime point:early morning\nnoteOriginal textSuch asdown:\n```text\nevent:AEntering the city.\n```\n', true))
      .toMatchObject({ ok: false, reason: expect.stringMatching(/event field.*Not here.*Beginning/) })
  })

  it('keeps field-looking names in correction prose and does not alter another entry', () => {
    settle('## Commitment\n### Keep records\nStatus:In progress\nPlan source:New to this chapter\nold error.\n### Other records\nStatus:In progress\nPlan source:New to this chapter\nOthersOriginal text.\n')
    const prose = 'This isAfter correctionofComplete original text:\nName:TextDepartmentname,NoItem name.\nType: free text\n```text\nSource:AuthorQuoteofnote.\n```'
    settle(`## Commitment
### Keep records
Name:Keep records
Status:ended
Plan source:New to this chapter
${prose}\n`, false, 'Correction')
    const read = queryLedger(root, { Classification: 'Commitment' })
    expect(read.ok).toBe(true)
    expect(read.entries.find(entry => entry.Name_2 === 'Keep records')?.Text_2).toBe(prose)
    expect(read.entries.find(entry => entry.Name_2 === 'Other records')?.Text_2).toBe('Other original texts.')
    expect(read.entries.find(entry => entry.Name_2 === 'Keep records')?.Field['Status']).toBe('ended')
    expect(fs.readFileSync(path.join(root, paths.Ledger('Commitment')), 'utf8')).not.toContain('old error')
  })
})
