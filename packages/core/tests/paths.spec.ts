import { describe, expect, it } from 'vitest'
import { validateSegment, assertSegment, paths, pad, chapterNo } from '../src/repo/paths'

describe('Path whitelist(mechanism B2)', () => {
  it('Legal English name passed', () => {
    expect(validateSegment('first meeting')).toEqual([])
    expect(validateSegment('Volume 1-The wind blows')).toEqual([])
  })
  it('Illegal characters rejected', () => {
    expect(validateSegment('a/b').length).toBeGreaterThan(0)
    expect(validateSegment('a\\b').length).toBeGreaterThan(0)
    expect(validateSegment('a:b').length).toBeGreaterThan(0)
    expect(validateSegment('a<b').length).toBeGreaterThan(0)
  })
  it('Reserved names and boundary rejections', () => {
    expect(validateSegment('CON').length).toBeGreaterThan(0)
    expect(validateSegment('..').length).toBeGreaterThan(0)
    expect(validateSegment('name ').length).toBeGreaterThan(0) // trailing space(Windows)
    expect(validateSegment('name.').length).toBeGreaterThan(0) // tail point
    expect(validateSegment('').length).toBeGreaterThan(0)
  })
  it('assertSegment Throwing error with field name', () => {
    expect(() => assertSegment('a/b', 'ChapterName')).toThrow(/pathField「Chapter name"illegal/)
  })
})

describe('path construction(Format specification §2)', () => {
  it('Two digits for volume number and four digits for chapter number', () => {
    expect(pad(1)).toBe('01')
    expect(chapterNo(12)).toBe('0012')
    expect(paths.FinalChapter(2, 13, 'The wind blows')).toBe('Finalize/volume02/0013-The wind blows.md')
    expect(paths.ConfirmDetails(1, 3, 'first meeting')).toBe('outline/Volume planning/volume01/Chapter details/0003-first meeting.md')
    expect(paths.Ledger('Timeline')).toBe('ledger/timeline.md')
    expect(paths.Memory('style of writing')).toBe('book memory/style of writing.md')
    expect(paths.AuditRecords(1, 'first meeting')).toBe('Draft area/review/volume01-first meeting.json')
  })
})
