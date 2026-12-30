import { describe, expect, it } from 'vitest'
import { classifyBookMemoryDocument, isMemoryKind } from '../src/repo/book-memory-contract'
import { MEMORY_KINDS } from '../src/repo/paths'

describe('book memory shape contract', () => {
  it.each(MEMORY_KINDS)('recognizes current %s by the declared class, not the filename', kind => {
    expect(isMemoryKind(kind)).toBe(true)
    expect(classifyBookMemoryDocument({ Class: kind }, 'Normal entry')).toEqual({ ok: true, format: 'current', memoryKind: kind })
    expect(classifyBookMemoryDocument({ Class: kind }, 'style of writing')).toEqual({ ok: true, format: 'current', memoryKind: kind })
  })

  it.each(MEMORY_KINDS)('recognizes legacy %s only when no class is declared', kind => {
    expect(classifyBookMemoryDocument({}, kind)).toEqual({ ok: true, format: 'legacy', memoryKind: kind })
  })

  it.each([undefined, null, '', ' ', 'unknown', 'style of writing ', 42, true, [], ['style of writing'], { Class: 'style of writing' }])('rejects an explicitly invalid class %j even on a legacy filename', value => {
    expect(isMemoryKind(value)).toBe(false)
    for (const basename of ['style of writing', 'Normal entry']) {
      expect(classifyBookMemoryDocument({ Class: value }, basename)).toMatchObject({ ok: false, kind: 'invalid-class' })
    }
  })

  it.each(['Normal entry', 'style of writing.md', 'style of writing ', '', 'unknown'])('does not infer a class for %s', basename => {
    expect(classifyBookMemoryDocument({}, basename)).toMatchObject({ ok: false, kind: 'missing-class' })
  })

  it('does not alter or validate unrelated metadata', () => {
    const fields = Object.freeze({ Class: 'style of writing', Name_2: null, Description: [], Source_2: 42, AuthorExtension: Object.freeze({ OriginalValue: true }) })
    expect(classifyBookMemoryDocument(fields, 'Keep the original text')).toEqual({ ok: true, format: 'current', memoryKind: 'style of writing' })
    expect(fields).toEqual({ Class: 'style of writing', Name_2: null, Description: [], Source_2: 42, AuthorExtension: { OriginalValue: true } })
  })
})
