import { afterEach, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { createHash } from 'node:crypto'
import {
  contractTemplate, countProseText, draftLengthFeedback, draftLengthTarget, findPendingReviewDraft,
  listChapterDrafts, nextDraftFileName, parseChapterLength, parseDocument, scanChapter, serializeDocument,
} from '../src/index'
import { removeSync } from '../src/repo/remove'

const roots: string[] = []
afterEach(() => roots.splice(0).forEach(removeSync))
const relative = 'Draft area/draft/volume01-Night ferry/manuscript1.md'
const stage = 'Draft area/draft/volume01-Night ferry/manuscript1.Under drafting.txt'
const policy = parseChapterLength(contractTemplate({ ReadingExperienceAndEmotionalCommitment: {
  state: 'Confirmed', body: '### Chapter length\n- Target number of English characters: 3\n- Minimum number of English characters: 2\n- Maximum number of English characters: 4',
} }))

describe('Save snapshot length feedback', () => {
  it('Only the specification draft and temporary storage path are recognized, and the material or any text is not regarded as the main text.', () => {
    expect(draftLengthTarget(relative)?.TextStage).toBe('draft document')
    expect(draftLengthTarget(stage.replace(/\//g, '\\'))?.TextStage).toBe('drafting temporary')
    for (const other of ['/Absolutely/' + relative, '../' + relative, relative.replace('manuscript1.md', '../manuscript1.md'),
      'Draft area/Material package/volume01-Night ferry/manuscript1.md', relative.replace('manuscript1.md', 'Notes.md'), stage.replace('.txt', '.md')]) {
      expect(draftLengthTarget(other), other).toBeUndefined()
    }
  })

  it('ReserveTitleandExpandEnglish characters,excludemetadata/candidate facts,Hashbindingcompletesavetext', () => {
    const text = serializeDocument({ Version: 2, Description_2: 'metadata' }, '# Chapter\r\nA𠮷,A1😀.\n\n## draft candidate facts\n- facts:NoYescount.')
    const feedback = draftLengthFeedback(draftLengthTarget(relative)!, text, policy)
    const doc = parseDocument(text)
    if (!doc.ok || feedback.StatisticalStatus !== 'Already counted') throw new Error('fixture did not parse')
    expect(feedback.TextStatistics).toMatchObject({ ...countProseText(doc.data.body), NumberOfEnglishCharacters: 3, Version: 2,
      SaveTextHash: createHash('sha256').update(text).digest('hex') })
    expect(feedback.LengthCheck).toMatchObject({ Result: 'within range', ActualMeasuredNumberOfEnglishCharacters: 3, Difference: 0 })
  })

  it.each([[1, 'Too short', 1], [2, 'within range', 0], [4, 'within range', 0], [5, 'Longer', 1]] as const)('border %i', (count, result, delta) => {
    expect(draftLengthFeedback(draftLengthTarget(relative)!, 'A'.repeat(count), policy)).toMatchObject({
      LengthCheck: { Result: result, Difference: delta }, TheNumberOfRemainingEnglishCharactersFromTheTarget: 3 - count, NumberOfRemainingEnglishCharactersBeforeTheUpperLimit: 4 - count,
    })
  })

  it('stagemanuscriptonlyReturncumulativewithleftmargin,Not configured/Not confirmed/Error not fabricating valid range', () => {
    const partial = draftLengthFeedback(draftLengthTarget(stage)!, 'A', policy)
    expect(partial).toMatchObject({ TextStatistics: { NumberOfEnglishCharacters: 1 }, TheNumberOfRemainingEnglishCharactersFromTheTarget: 2 })
    expect(partial).not.toHaveProperty('LengthCheck')
    expect(partial).not.toHaveProperty('IdentityCheck')
    const policies = [parseChapterLength(null), { ...policy, Status: 'Not confirmed' as const },
      { Status: 'Configuration error' as const, Source_2: 'Contract', Reason: 'illegal scope' }]
    for (const input of policies) {
      const feedback = draftLengthFeedback(draftLengthTarget(relative)!, 'A and B', input)
      expect(feedback).toMatchObject({ LengthCheck: { Result: input.Status } })
      expect(feedback).not.toHaveProperty('TheNumberOfRemainingEnglishCharactersFromTheTarget')
    }
    expect(draftLengthFeedback(draftLengthTarget(relative)!, undefined, policy)).toMatchObject({ StatisticalStatus: 'Not verified' })
    expect(draftLengthFeedback(draftLengthTarget(relative)!, '---\nnot closed', policy)).not.toHaveProperty('TextStatistics')
  })

  it('For complete manuscripts, the identity format and directory will be checked in the same saved snapshot, and the chapter number will not be taken from the manuscript version.', () => {
    const text = serializeDocument({ Identity: { Volume: 1, Chapter: 5, ChapterName: 'Night ferry' }, Version: 2 }, 'A and B𠮷')
    const feedback = draftLengthFeedback(draftLengthTarget(relative)!, text, policy)
    expect(feedback).toMatchObject({
      TextStatistics: { NumberOfEnglishCharacters: 3, Version: 2, SaveTextHash: createHash('sha256').update(text).digest('hex') },
      IdentityCheck: { Range: 'Format and Table of Contents', Status: 'Pass', Question: [] },
    })
  })

  it.each([
    undefined, 'volume01-Night ferry', null, [], { Volume: '1', Chapter: 5, ChapterName: 'Night ferry' },
    { Volume: 1, Chapter: 0, ChapterName: 'Night ferry' }, { Volume: 1, Chapter: 1.5, ChapterName: 'Night ferry' },
    { Volume: 1, Chapter: 5, ChapterName: 'another chapter' }, { Volume: 2, Chapter: 5, ChapterName: 'Night ferry' },
  ])('identityNocompleteorContradictionreservedYesletterword count,andexplicitTipsCheck:%j', identity => {
    const text = serializeDocument(identity === undefined ? { Version: 3 } : { Identity: identity, Version: 3 }, 'A and B𠮷')
    const feedback = draftLengthFeedback(draftLengthTarget(relative)!, text, policy)
    expect(feedback).toMatchObject({ StatisticalStatus: 'Already counted', TextStatistics: { NumberOfEnglishCharacters: 3, Version: 3 }, IdentityCheck: { Range: 'Format and Table of Contents', Status: 'Need to check' } })
    if (feedback.StatisticalStatus !== 'Already counted') throw new Error('count unexpectedly rejected')
    expect(feedback.IdentityCheck?.Question.length).toBeGreaterThan(0)
    expect(JSON.parse(JSON.stringify(feedback))).toStrictEqual(feedback)
  })

  it('onlytemporary storagetimeNoaccount forformalmanuscriptNo.,Noenterdraft/Manuscript to be reviewed,publishformalFileafterTalentchangechangeDerivation', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'draft-length-'))
    roots.push(root)
    fs.mkdirSync(path.dirname(path.join(root, stage)), { recursive: true })
    fs.writeFileSync(path.join(root, stage), 'half text')
    const key = { Volume: 1, Chapter: 1, ChapterName: 'Night ferry' }
    expect(listChapterDrafts(root, key)).toEqual([])
    expect(nextDraftFileName(root, key)).toBe('manuscript1.md')
    expect(findPendingReviewDraft(root, key)).toBeNull()
    expect(scanChapter(root, key).ThereIsADraft).toBe(false)
    fs.writeFileSync(path.join(root, relative), serializeDocument({ Role: 'Draft', Version: 1 }, 'full text'))
    expect(scanChapter(root, key).ThereIsADraft).toBe(true)
    expect(nextDraftFileName(root, key)).toBe('manuscript2.md')
    expect(listChapterDrafts(root, key)).toHaveLength(1)
  })
})
