import { afterEach, describe, expect, it, vi } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { createHash } from 'node:crypto'
import { contractTemplate, draftLengthFeedback, draftLengthTarget, readChapterLength, serializeDocument } from '@webnovel/core'
import { removeSync } from '../../core/src/repo/remove'
import { draftLengthCli } from '../src/scripts/draft-length-cli'

const roots: string[] = []
const relative = 'Draft area/draft/volume01-test/manuscript1.md'
const range = '### Chapter length\n- Target number of English characters: 4\n- Minimum number of English characters: 3\n- Maximum number of English characters: 6'
afterEach(() => { vi.restoreAllMocks(); roots.splice(0).forEach(root => removeSync(root)) })

function fixture() {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'draft-length-cli-')); roots.push(ws)
  const book = path.join(ws, 'book')
  const file = path.join(book, relative)
  const contract = path.join(book, 'work contract/contract.md')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.mkdirSync(path.dirname(contract))
  fs.writeFileSync(contract, contractTemplate({ ReadingExperienceAndEmotionalCommitment: { state: 'Confirmed', body: range } }))
  const text = serializeDocument({ Role: 'Draft', Version: 2, Selected: true }, '# Night ferry\n\nA𠮷A1.\n\n## draft candidate facts\n- facts:NocreditedText.')
  fs.writeFileSync(file, text)
  return { ws, book, file, contract, text }
}

function invoke(args: string[]) {
  const output = vi.spyOn(console, 'log').mockImplementation(() => {})
  const code = draftLengthCli(args)
  expect(output).toHaveBeenCalledTimes(1)
  const data = JSON.parse(String(output.mock.calls[0]![0]))
  output.mockRestore()
  return { code, data }
}

function snapshot(directory: string): Record<string, string> {
  const result: Record<string, string> = {}
  const walk = (current: string) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const file = path.join(current, entry.name)
      if (entry.isDirectory()) walk(file)
      else result[path.relative(directory, file)] = createHash('sha256').update(fs.readFileSync(file)).digest('hex')
    }
  }
  walk(directory)
  return result
}

describe('Mainly controls the word count verification of the current complete manuscript', () => {
  it('Do not rely on manuscripts or materials to be reviewed, only read the specified manuscript and keep all files unchanged', () => {
    const { book, file, text } = fixture()
    fs.writeFileSync(path.join(path.dirname(file), 'manuscript9.md'), serializeDocument({ Role: 'Draft', Version: 9 }, 'This draft should not be selected'))
    const before = snapshot(book)
    const { code, data } = invoke(['--book', book, '--Manuscript', relative])
    expect(code).toBe(0)
    expect(data).toMatchObject({ VerifySource: 'current file', StatisticalStatus: 'Already counted', Manuscript: relative,
      TextStatistics: { NumberOfEnglishCharacters: 4, Version: 2, SaveTextHash: createHash('sha256').update(text).digest('hex') },
      LengthCheck: { Result: 'within range', ActualMeasuredNumberOfEnglishCharacters: 4 } })
    expect(data.TextStatistics.StatisticalCaliber).toContain('Does not contain frontmatter and draft candidate facts')
    expect(snapshot(book)).toEqual(before)
  })

  it('When externally modified after saving, independent verification obtains the current text instead of the old snapshot of the subagent', () => {
    const { book, file, text } = fixture()
    const saved = draftLengthFeedback(draftLengthTarget(relative)!, text, readChapterLength(book))
    fs.writeFileSync(file, serializeDocument({ Role: 'Draft', Version: 3 }, 'A, B, C, D, Wu, Jigeng'))
    const { code, data } = invoke(['--book', book, '--Manuscript', relative])
    expect(code).toBe(0)
    expect(saved.StatisticalStatus === 'Already counted' && saved.TextStatistics.NumberOfEnglishCharacters).toBe(4)
    expect(data.TextStatistics).toMatchObject({ NumberOfEnglishCharacters: 7, Version: 3 })
    expect(data.TextStatistics.SaveTextHash).not.toBe(saved.StatisticalStatus === 'Already counted' && saved.TextStatistics.SaveTextHash)
    expect(data.LengthCheck).toMatchObject({ Result: 'Longer', Difference: 1 })
  })

  it.each(['Not configured', 'Not confirmed', 'Configuration error'])('%s ReservetruecontractStatus,Nocompilemaketarget', state => {
    const { book, contract } = fixture()
    const text = state === 'Not configured' ? '# contract\n' : contractTemplate({ ReadingExperienceAndEmotionalCommitment: {
      state: state === 'Not confirmed' ? 'Tentative' : 'Confirmed', body: state === 'Configuration error' ? range.replace('Target number of English characters: 4', 'Target number of English characters: Error') : range,
    } })
    fs.writeFileSync(contract, text)
    const { code, data } = invoke(['--book', book, '--Manuscript', relative])
    expect(code).toBe(0)
    expect(data.SpaceAgreement.Status).toBe(state)
    expect(data.LengthCheck.Result).not.toBe('within range')
    expect(data.TheNumberOfRemainingEnglishCharactersFromTheTarget).toBeUndefined()
  })

  it('Pseudo statistics are not provided for missing parameters, time-travel, temporary storage, missing files and bad files.', () => {
    const { book, file } = fixture()
    for (const args of [[], ['--book', book], ['--book', book, '--Manuscript'],
      ['--book', book, '--book', book, '--Manuscript', relative],
      ...['../manuscript1.md', file, relative.replace('.md', '.Under drafting.txt'), relative.replace('manuscript1', 'manuscript99')].map(target => ['--book', book, '--Manuscript', target])]) {
      const { code, data } = invoke(args)
      expect(code).toBe(1)
      expect(data.StatisticalStatus).toBe('Not verified')
      expect(data.TextStatistics).toBeUndefined()
    }
    fs.writeFileSync(file, '---\nversion: [\n---\nText')
    const result = invoke(['--book', book, '--Manuscript', relative])
    expect(result.code).toBe(1)
    expect(result.data.StatisticalStatus).toBe('Not verified')
  })

  it('Manuscripts linked to outside the library are refused to be read, and the isolation mark does not prevent read-only verification.', () => {
    const { ws, book, file } = fixture()
    const outside = path.join(ws, 'outside')
    fs.mkdirSync(outside)
    fs.writeFileSync(path.join(outside, 'manuscript1.md'), 'Text outside the warehouse')
    const link = path.join(book, 'Draft area/draft/volume02-external')
    fs.symlinkSync(outside, link, process.platform === 'win32' ? 'junction' : 'dir')
    const rejected = invoke(['--book', book, '--Manuscript', 'Draft area/draft/volume02-external/manuscript1.md'])
    expect(rejected.code).toBe(1)
    expect(rejected.data.TextStatistics).toBeUndefined()
    const q = path.join(book, '.webnovel/quarantine/test')
    fs.mkdirSync(q, { recursive: true })
    fs.writeFileSync(path.join(q, 'quarantine.json'), '{')
    const before = fs.readFileSync(file, 'utf8')
    expect(invoke(['--book', book, '--Manuscript', relative]).code).toBe(0)
    expect(fs.readFileSync(file, 'utf8')).toBe(before)
    expect(fs.readFileSync(path.join(q, 'quarantine.json'), 'utf8')).toBe('{')
  })
})
