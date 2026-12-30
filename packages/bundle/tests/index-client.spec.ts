import { describe, expect, it } from 'vitest'
import { createIndexSelection, isNewerIndexView } from '../src/client/index-state'

describe('Session and request isolation for indexing interface', () => {
  it('Select different books in different sessions without establishing global current book status.', () => {
    const selection = createIndexSelection()
    selection.choose('session-a', 'book:a')
    selection.choose('session-b', 'book:b')
    expect(selection.get('session-a')).toBe('book:a')
    expect(selection.get('session-b')).toBe('book:b')
    selection.dispose()
    expect(selection.get('session-a')).toBeUndefined()
  })
  it('The new generation after the control operation cannot be rolled back by late polling', () => {
    const newest = { generation: 5, updatedAt: 2000 }
    expect(isNewerIndexView(newest, { generation: 4, updatedAt: 3000 })).toBe(false)
    expect(isNewerIndexView(newest, { generation: 5, updatedAt: 1999 })).toBe(false)
    expect(isNewerIndexView(newest, { generation: 6, updatedAt: 2000 })).toBe(true)
  })
})
