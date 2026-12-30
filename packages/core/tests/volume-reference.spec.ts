import { describe, expect, it } from 'vitest'
import { findVolumeReferences } from '../src/assembly/volume-reference'

const name = 'Chapter 2 contract'
describe('Candidates for volume outlines are positioned according to structure, and only the scope of the original text is provided.', () => {
  it('No association is guessed when the macro paragraph does not have an independent chapter name', () => {
    const report = findVolumeReferences('# outline\n## narrative structure [Confirmed〕\n- Chapter 1:Gain momentumpackageincludereceivestay,Sign a contractwithbusiness.\n', 1, name)
    expect(report).toEqual({ AutomaticPositioning: 'miss', Candidate: [], Registered: [] })
    expect(findVolumeReferences(null, 1, name).AutomaticPositioning).toBe('Missing outline')
  })

  it.each(['- **Chapter 2 contract**:Sign a contract.', '### Chapter 2 contract'])('list/Level 3 headings %s ReserveBenArticleOriginal text,Nomix inAdjacent chapter', heading => {
    const next = heading.startsWith('###') ? '### Chapter 3 business' : '- **Chapter 3 business**'
    const text = ['# outline', '## narrative structure [Confirmed〕', heading, '  - whennoodlesCheckArticlemoney.', '', next, 'Adjacent chapters have unique plots.', '## Direction selection', 'Chapter 2 contractofNot yetchoosedirection.', ''].join('\r\n')
    const report = findVolumeReferences(text, 1, name)
    expect(report.AutomaticPositioning).toBe('ThereAreCandidates')
    expect(report.Candidate).toHaveLength(1)
    const candidate = report.Candidate[0]!
    expect(candidate.Source_2).toEqual({ Domain: 'book', Path: 'outline/Volume planning/volume01/outline.md', SetOff: 3, FinalTrip: 4 })
    expect(candidate.OriginalText).toBe(`${heading}
  - whennoodlesCheckArticlemoney.
`)
    expect(candidate.OriginalText).not.toContain('Adjacent chapter')
    expect(report.Registered).toEqual([])
  })

  it('NestedatGain momentumTitleofChapterentryYesPositioning,Textmention/code block/Direction selection is not a candidate', () => {
    const text = ['# outline', '## narrative structure', '### Gain momentum', '- **Chapter 2 contract**', 'Signing.', '- Chapter 3:business',
      '```md', '## Direction selection', '### Chapter 2 contract', '```', 'Chapter 2 mentioned in the text contractNowill becomeforentry.',
      '## arc', '~~~', '### Chapter 2 contract', '~~~', '## Direction selection', '### Chapter 2 contract', 'No route selected.'].join('\n')
    expect(findVolumeReferences(text, 1, name).Candidate.map(c => c.OriginalText)).toEqual(['- **Chapter 2 contract**\nSign a contract.\n'])
  })

  it('Short chapter names cannot be mistakenly matched with longer chapter names, and clear candidates from each branch can be checked.', () => {
    const text = '## narrative structure\n- Chapter51:farperiod.\n- Chapter5:current.\n## arc\n### Chapter5\narcadvance.\n'
    const candidates = findVolumeReferences(text, 2, 'Chapter5').Candidate
    expect(candidates).toHaveLength(2)
    expect(candidates.map(c => c.OriginalText).join('')).not.toContain('Chapter51')
  })

  it('Neither indented code nor nesting direction selections are candidates or are included in chapter entries.', () => {
    const text = ['## narrative structure', '    - Chapter 2 contract', '\t### Chapter 2 contract', '### Direction selection',
      '#### Chapter 2 contract', 'No route selected.', '### Chapter 2 contract', 'The original text of the current chapter.', '#### Direction selection', 'Alternative routes that should not be clipped.', ''].join('\n')
    expect(findVolumeReferences(text, 1, name).Candidate.map(c => c.OriginalText)).toEqual(['### Chapter 2 contract\ncurrentChapterOriginal text.\n'])
  })
})
