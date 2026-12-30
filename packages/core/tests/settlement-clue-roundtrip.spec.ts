import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { LEDGER_NAMES, planSettlement, queryDueLedger, queryLedger, writeBatchAtomic } from '../src/index'
import { removeSync } from '../src/repo/remove'

const temporary = fs.realpathSync.native(os.tmpdir())
const chapter = { Volume: 1, Chapter: 1, ChapterName: 'clues round trip' }
let root: string
const put = (relative: string, text: string) => {
  const filename = path.join(root, relative)
  fs.mkdirSync(path.dirname(filename), { recursive: true })
  fs.writeFileSync(filename, text, 'utf8')
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(temporary, 'webnovel-clue-roundtrip-'))
  for (const name of LEDGER_NAMES) put(`ledger/${name}.md`, `# ${name}\n`)
})
afterEach(() => {
  if (path.dirname(root) !== temporary || !path.basename(root).startsWith('webnovel-clue-roundtrip-')) throw new Error('Unexpected fixture path')
  removeSync(root)
})

function prepare(body: string, key = chapter, mode: 'Append' | 'Correction' = 'Append') {
  put('Draft area/Final preparation/audit/Ledger changes.md', `# Ledger changes
## clues
### secret message
${body}\n`)
  return planSettlement(root, path.join(root, 'Draft area/Final preparation/audit'), { Chapter_2: key, Approve: true, RecordOfDecision: 'test approval' }, key, mode)
}

function legacy(body: string, extra = ''): string {
  return ['# clues', '## secret message', 'Name: MeXin', 'Type: clue', 'Status: Buried', 'Plan source: New to this chapter',
    'Actual landing point:Finalize/volume01/0001-clues round trip.md', 'Source:Finalize/volume01/0001-clues round trip.md', 'Decision Record: Approved', extra,
    '### Text', body, ''].filter(line => line !== '').join('\n')
}

describe('Lead precipitation and expiry query round trip', () => {
  it('The newly written clue field is located in the system area and can directly query expiration and overdue', () => {
    const planned = prepare('Status:Buried\nPlan source:New to this chapter\nembedding point:No.1Chapter\nExpected redemption range:No.2-3Chapter\nNot found yetArrivereceiveletterpeople.')
    expect(planned.ok).toBe(true)
    if (!planned.ok) return
    writeBatchAtomic(root, planned.ops)
    const raw = fs.readFileSync(path.join(root, 'ledger/clues.md'), 'utf8')
    expect(raw.indexOf('Expected redemption range:No.2-3Chapter')).toBeLessThan(raw.indexOf('### Text'))
    const read = queryLedger(root, { Classification: 'Clues' })
    expect(read.ok).toBe(true)
    expect(read.entries[0]?.Field).toMatchObject({ EmbeddingPoint: 'No.1Chapter', ExpectedRedemptionRange: 'No.2-3Chapter' })
    expect(read.entries[0]?.Text_2).toBe('The recipient has not been found.')
    expect(queryDueLedger(root, { Volume: 1, Chapter: 1 }).Expiration).toHaveLength(0)
    expect(queryDueLedger(root, { Volume: 1, Chapter: 2 }).Expiration).toHaveLength(1)
    expect(queryDueLedger(root, { Volume: 1, Chapter: 4 }).Overdue_2[0]).toMatchObject({ Name_2: 'secret message', ExceedRange: 1 })
  })

  it('Keep the reason for abandonment and the subsequent fields with the same names in the text, and do not extract the text into metadata again.', () => {
    const planned = prepare('Status:abandoned\nPlan source:New to this chapter\nembedding point:No.1Chapter\nExpected redemption range:No.2-3Chapter\nReason for giving up:AuthorCancelthis line.\noriginallabelrecord:\n```text\nExpected redemption range:must not be overwrittenformalField\n```')
    expect(planned.ok).toBe(true)
    if (!planned.ok) return
    writeBatchAtomic(root, planned.ops)
    const entry = queryLedger(root, { Classification: 'Clues' }).entries[0]!
    expect(entry.Field).toMatchObject({ ReasonForGivingUp: 'The author cancels this line.', ExpectedRedemptionRange: 'No.2-3Chapter' })
    expect(entry.Text_2).toContain('Expected redemption interval: Formal fields must not be covered')
    expect(queryDueLedger(root, { Volume: 1, Chapter: 4 }).Expiration).toHaveLength(0)
  })

  it('The word "Cause of abandonment" appears in the description of an unabashed clue and remains as in the text.', () => {
    const planned = prepare('Status:Buried\nPlan source:New to this chapter\nembedding point:No.1Chapter\nExpected redemption range:No.2-3Chapter\n- Reason for giving up:\nnext toNoteSuch asdown.\nReason for giving up:AuthorHave consideredputabandon,nowReserve.')
    expect(planned.ok).toBe(true)
    if (!planned.ok) return
    writeBatchAtomic(root, planned.ops)
    const entry = queryLedger(root, { Classification: 'Clues' }).entries[0]!
    expect(entry.Field['ReasonForGivingUp']).toBeUndefined()
    expect(entry.Text_2).toBe('- Reason for giving up:\nnext toNoteSuch asdown.\nReason for giving up:AuthorHave consideredputabandon,nowReserve.')
  })

  it('The old precipitation text prefix report is upgraded, no fields are added and the original file remains unchanged.', () => {
    const body = 'embedding point:No.1Chapter\nExpected redemption range:No.2-3Chapter\nStillWaitFind out.'
    const raw = legacy(body)
    put('ledger/clues.md', raw)
    const read = queryLedger(root, { Classification: 'Clues' })
    expect(read).toMatchObject({ ok: false, kind: 'parse-error', entries: [] })
    expect(!read.ok && read.reason).toContain('Preview upgrade')
    expect(queryDueLedger(root, { Volume: 1, Chapter: 4 }).ok).toBe(false)
    expect(fs.readFileSync(path.join(root, 'ledger/clues.md'), 'utf8')).toBe(raw)
  })

  it.each([
    'downnoodlesYesTranscribe:\nembedding point:No.1Chapter\nExpected redemption range:No.2-3Chapter',
    '```text\nembedding point:No.1Chapter\nExpected redemption range:No.2-3Chapter\n```',
    'embedding point:No.1Chapter\nExpected redemption range:No.2-3Chapter\nExpected redemption range:No.4-5Chapter',
    'Expected redemption range:No.2-3Chapter\nNocompleteField.',
  ])('Nofromblurryold textGuessField:%s', body => {
    put('ledger/clues.md', legacy(body))
    const read = queryLedger(root, { Classification: 'Clues' })
    if (body.startsWith('EmbeddingPoint') || body.startsWith('Expected fulfillment')) {
      expect(read).toMatchObject({ ok: false, kind: 'parse-error', entries: [] })
    } else {
      expect(read.ok).toBe(true)
      expect(read.entries[0]?.Field['ExpectedRedemptionRange']).toBeUndefined()
      expect(queryDueLedger(root, { Volume: 1, Chapter: 4 }).UnknownInterval).toHaveLength(1)
    }
  })

  it('Ordinary text without precipitated system headers is not compatible, and existing system fields take precedence.', () => {
    put('ledger/clues.md', '# clues\n## secret message\nStatus:Buried\n### Text\nembedding point:No.1Chapter\nExpected redemption range:No.2-3Chapter')
    expect(queryLedger(root, { Classification: 'Clues' }).entries[0]?.Field['ExpectedRedemptionRange']).toBeUndefined()
    put('ledger/clues.md', legacy('embedding point:No.1Chapter\nExpected redemption range:No.2-3Chapter', 'embedding point:No.1Chapter\nExpected redemption range:No.8-9Chapter'))
    expect(queryLedger(root, { Classification: 'Clues' }).entries[0]?.Field['ExpectedRedemptionRange']).toBe('No.8-9Chapter')
  })

  it.each([
    ['Status:Buried\nPlan source:New to this chapter\nNarratestart.\nembedding point:No.1Chapter\nExpected redemption range:No.2-3Chapter', /The embedding point is not at the beginning of the entry/],
    ['Status:Buried\nPlan source:New to this chapter\nembedding point:No.1Chapter\nExpected redemption range:No.2-3Chapter\nExpected redemption range:No.4-5Chapter', /Expected redemption range repeats/],
  ])('rejectNotprefixorRepeatofcluescandidate fields:%s', (body, reason) => {
    expect(prepare(body)).toMatchObject({ ok: false, reason: expect.stringMatching(reason) })
    expect(fs.readFileSync(path.join(root, 'ledger/clues.md'), 'utf8')).toBe('# clues\n')
  })

  it('After adding the corrections of "shown" and "chishu", the current status field is still readable, and the withdrawal has expired.', () => {
    const settle = (body: string, key: typeof chapter, mode?: 'Correction') => {
      const planned = prepare(body, key, mode)
      expect(planned.ok).toBe(true)
      if (planned.ok) writeBatchAtomic(root, planned.ops)
    }
    const second = { Volume: 1, Chapter: 2, ChapterName: 'seal' }
    settle('Status:Buried\nPlan source:New to this chapter\nembedding point:No.1Chapter\nExpected redemption range:No.3-4Chapter\nsecret messageHidden in the mezzanine.', chapter)
    settle('- Status:Shown\n- Plan source:New to this chapter\n- embedding point:No.1Chapter\n- Expected redemption range:No.3-4Chapter\nreadThose who seeArriveGot itseal.', second)
    expect(queryDueLedger(root, { Volume: 1, Chapter: 3 }).Expiration.map(item => item.Status)).toEqual(['Shown'])
    settle('Status:Received\nPlan source:New to this chapter\nembedding point:No.1Chapter\nExpected redemption range:No.3-4Chapter\nreceiveletterpeopleOpened in public.', second, 'Correction')
    const current = queryLedger(root, { Classification: 'Clues' }).entries
    expect(current).toHaveLength(1)
    expect(current[0]?.Field).toMatchObject({ Status: 'Received', ExpectedRedemptionRange: 'No.3-4Chapter' })
    expect(current[0]?.Text_2).toBe('The recipient opened the letter in public.')
    expect(queryDueLedger(root, { Volume: 1, Chapter: 5 })).toMatchObject({ ok: true, Expiration: [], UnknownInterval: [] })
  })
})
