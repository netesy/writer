import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { parseWorldbookHistory, planSettlement, writeBatchAtomic, type SettlementMode } from '../src/index'
import { removeSync } from '../src/repo/remove'

const temporary = fs.realpathSync.native(os.tmpdir())
const entry = 'world book/Profile/Lin Zhou.md'
let root: string

beforeEach(() => {
  root = fs.mkdtempSync(path.join(temporary, 'webnovel-worldbook-history-'))
  fs.mkdirSync(path.join(root, 'world book/Profile'), { recursive: true })
})
afterEach(() => {
  if (path.dirname(root) !== temporary || !path.basename(root).startsWith('webnovel-worldbook-history-')) throw new Error('Unexpected fixture path')
  removeSync(root)
})

function settle(Chapter: number, ChapterName: string, body: string, mode: SettlementMode = 'Append'): string {
  const dir = path.join(root, 'Draft area/Final preparation/history')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'change of facts.md'), `# change of facts
## Profile
### Lin Zhou
${body}\n`, 'utf8')
  const key = { Volume: 1, Chapter, ChapterName }
  const planned = planSettlement(root, dir, { Chapter_2: key, Approve: true, RecordOfDecision: 'test approval' }, key, mode)
  expect(planned.ok).toBe(true)
  if (planned.ok) writeBatchAtomic(root, planned.ops)
  return fs.readFileSync(path.join(root, entry), 'utf8')
}

describe('World Book Facts Read-Only History', () => {
  it('Precipitate the new first paragraph and append chapter by chapter to read out by paragraph, the line number points to the original file', () => {
    settle(1, 'first meeting', 'Guard the ferry.')
    const raw = settle(8, 'break', 'Break up with Shen Qing.')
    const history = parseWorldbookHistory(raw)
    expect(history.ok).toBe(true)
    if (!history.ok) return
    expect(history.data.Field).toMatchObject({ Name_2: 'Lin Zhou', Nature: 'Facts', Source_2: 'Finalize/volume01/0001-first meeting.md' })
    expect(history.data.FirstParagraph).toBe('Guard the ferry.')
    expect(history.data.Append).toEqual([{ Chapter: 8, Source_2: 'Finalize/volume01/0008-break.md', Text_2: 'Break up with Shen Qing.', LineNumber: raw.split('\n').indexOf('### facts@No.0008Chapter') + 1 }])
    expect(fs.readFileSync(path.join(root, entry), 'utf8')).toBe(raw)
  })

  it('After Chishu corrected the replacement of the entire article, the replaced additional paragraphs no longer appear.', () => {
    settle(1, 'first meeting', 'Guard the ferry.')
    settle(8, 'break', 'Break up with Shen Qing.')
    const history = parseWorldbookHistory(settle(8, 'break', 'Guarding the ferry, he later reconciled with Shen Qing.', 'Correction'))
    expect(history.ok && history.data.FirstParagraph).toBe('Guarding the ferry, he later reconciled with Shen Qing.')
    expect(history.ok && history.data.Append).toEqual([])
  })

  it('fence,OthersTitlewithMissing sourceofAppendPress originaltextReserve,CRLF Does not affect line number', () => {
    const lines = ['First paragraph.', '~~~', '### facts@No.0009Chapter', '~~~', '## facts@No.0002Chapter', '### facts@No.0003Chapter', 'Chapter 3 Facts.', '### Remarks', 'Still belongs to Chapter 3.']
    expect(parseWorldbookHistory(lines.join('\r\n'))).toEqual({ ok: true, data: {
      Field: {},
      FirstParagraph: lines.slice(0, 5).join('\n'),
      Append: [{ Chapter: 3, Text_2: 'Chapter 3facts.\n### Remarks\nstill belongs toChapter 3segment.', LineNumber: 6 }],
    } })
  })

  it('After the fence is not closed, it will no longer be segmented, and the bad file header will return parsing failure.', () => {
    const unclosed = parseWorldbookHistory('first paragraph.\n```\n### facts@No.0002Chapter\nLater text.')
    expect(unclosed.ok && unclosed.data.Append).toEqual([])
    expect(parseWorldbookHistory('---\nName: [\n---\nText')).toMatchObject({ ok: false, reason: 'parse-error' })
  })
})
