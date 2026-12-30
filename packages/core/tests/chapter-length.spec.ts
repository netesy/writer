import { afterEach, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { chapterLengthIdentity, checkChapterLength, contractTemplate, parseChapterLength, prepareContract, readChapterLength, writeContract } from '../src/index'
import { removeSync } from '../src/repo/remove'

const roots: string[] = []
afterEach(() => roots.splice(0).forEach(removeSync))
const body = '### Chapter length\n- Target number of English characters: 2000\n- Minimum number of English characters: 1600\n- Maximum number of English characters: 2400'
const contract = (content = body, state: 'Confirmed' | 'Tentative' = 'Confirmed') => contractTemplate({ ReadingExperienceAndEmotionalCommitment: { state, body: content } })

describe('Contract chapter length', () => {
  it.each([[1599, 'Too short', 1], [1600, 'within range', 0], [2000, 'within range', 0], [2400, 'within range', 0], [2401, 'Longer', 1]] as const)('border %i → %s', (count, result, delta) => {
    expect(checkChapterLength(parseChapterLength(contract()), count)).toMatchObject({ Result: result, Difference: delta, ActualMeasuredNumberOfEnglishCharacters: count })
  })

  it.each([
    body.replace('2000', '0'), body.replace('2000', '2.5'), body.replace('2000', '-1'),
    body.replace('2000', '9007199254740992'), body.replace('1600', '2401'),
    body.replace('- Maximum number of English characters: 2400', ''), `${body}
- Target number of English characters: 2000`,
    `${body}\n${body}`, body.replace('TargetNumberOfEnglishCharacters', 'target word count'),
  ])('Wrong values, missing fields and duplicate fields cannot be guessed', (content) => {
    expect(parseChapterLength(contract(content)).Status).toBe('Configuration error')
  })

  it('rangelimitedinCorrectsonFestival,Noteexplain/codeExampleNot effective;Not configuredorNot confirmedNojudged to be up to standard', () => {
    expect(parseChapterLength(contract(`\`\`\`md\n${body}\n\`\`\`\n<!-- ${body} -->`)).Status).toBe('Not configured')
    expect(chapterLengthIdentity(parseChapterLength(contract('Reading experience text')))).toBeUndefined()
    expect(checkChapterLength(parseChapterLength(contract(body, 'Tentative')), 5000).Result).toBe('Not confirmed')
    expect(parseChapterLength(contract().replace('ReadingExperienceAndEmotionalCommitment', 'Other divisions')).Status).toBe('Configuration error')
    expect(parseChapterLength(contract(`${body}
### emotional temperature
warm.`)).Status).toBe('configured')
  })

  it('The original contract tool is prepared to retain other branches; illegal ranges will not be placed; read errors are returned explicitly', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'chapter-length-'))
    roots.push(root)
    writeContract(root, { ReadingExperienceAndEmotionalCommitment: { state: 'Confirmed', body }, ProtagonistPrincipleAndRelationshipBoundaries: { state: 'Confirmed', body: 'Keep the protagonist principle.' } }, { Bookid: 'book' })
    const target = path.join(root, 'work contract/contract.md')
    const before = fs.readFileSync(target, 'utf8')
    expect(prepareContract(root, { CoreAspectsAndDifferentiation: { state: 'Confirmed', body: 'Something new to watch.' } }).content).toContain(body)
    expect(() => prepareContract(root, { ReadingExperienceAndEmotionalCommitment: { state: 'Confirmed', body: body.replace('1600', '2600') } })).toThrow('lower limit')
    expect(fs.readFileSync(target, 'utf8')).toBe(before)
    expect(readChapterLength(root)).toMatchObject({ Status: 'configured', Range: { TargetNumberOfEnglishCharacters: 2000 } })
    fs.unlinkSync(target)
    expect(readChapterLength(root).Status).toBe('Not configured')
    fs.mkdirSync(target)
    expect(readChapterLength(root).Status).toBe('Configuration error')
  })
})
