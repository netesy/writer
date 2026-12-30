import { describe, expect, it } from 'vitest'
import { countProseText, parseDocument, serializeDocument } from '../src/index'

describe('Text Deterministic Statistics', () => {
  it('presscode pointplancharacter,distinguishEnglish characters,markpoint,emptywhite,Englishtext,numbersand emoji,excludecandidate factsandmetadata', () => {
    const document = parseDocument(serializeDocument({ Description_2: 'Metadata does not count' }, '# Chapter\r\n\r\nA𠮷,A1😀.\r\n\r\n## draft candidate facts\r\n- facts:NoCount thesetext.'))
    expect(document.ok).toBe(true)
    if (!document.ok) throw new Error('fixture parse failed')
    expect(countProseText(document.data.body)).toEqual({ NumberOfCharacters: 12, NumberOfNonWhitespaceCharacters: 9, NumberOfEnglishCharacters: 3 })
  })

  it('Line breaks and leading and trailing blanks do not affect the results; candidate titles must match the entire line, and empty text is not filled by candidates.', () => {
    expect(countProseText(' \r\nA and B\r\n ')).toEqual(countProseText('A and B'))
    expect(countProseText('## draft candidate facts\n- facts:onlycandidate')).toEqual({ NumberOfCharacters: 0, NumberOfNonWhitespaceCharacters: 0, NumberOfEnglishCharacters: 0 })
    expect(countProseText('## Draft Candidate Facts Supplement\nA')).toEqual({ NumberOfCharacters: 13, NumberOfNonWhitespaceCharacters: 11, NumberOfEnglishCharacters: 9 })
  })
})
