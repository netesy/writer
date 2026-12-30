import React from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { afterEach, expect, it, vi } from 'vitest'
import { callStudy } from '../src/client/api'
import { DraftReviewMenu } from '../src/client/editor/DraftReviewMenu'
import type { DraftReviewStatus } from '../src/study/types'

vi.mock('../src/client/api', () => ({ callStudy: vi.fn() }))
const request = vi.mocked(callStudy)
const candidate = { ref: { space: 'book:a', path: 'Draft area/draft/volume01-Beginning/manuscript2.md' }, hash: 'manuscript hash' }
const confirm = vi.fn()
const props = { sessionId: 'session', candidate, refresh: 0, busy: false, confirm, sections: [{ id: 'edit', items: [] }],
  x: 0, y: 0, bounds: { width: 300, height: 400 }, header: 'current paragraph', onClose: vi.fn() }
let renderer: ReactTestRenderer
const button = () => renderer.root.findByProps({ role: 'menuitem', 'aria-label': 'Save and submit for review...' })
const note = () => renderer.root.findByProps({ id: button().props['aria-describedby'] }).children.join('')
afterEach(() => { act(() => renderer.unmount()); vi.clearAllMocks() })

it('When opening and refreshing the alternative draft menu, it is disabled first; the reason is displayed when it has expired, and it can only be opened for confirmation after the new verification is passed.', async () => {
  let answer!: (status: DraftReviewStatus) => void
  const hold = () => request.mockReturnValueOnce(new Promise<DraftReviewStatus>(resolve => { answer = resolve }))
  hold()
  await act(async () => { renderer = create(React.createElement(DraftReviewMenu, props)) })
  expect(button().props.disabled).toBe(true)
  expect(note()).toContain('Check')
  expect(request).toHaveBeenCalledWith('session', 'draft-review-status', candidate, expect.any(AbortSignal))
  await act(async () => answer({ eligible: false, reason: 'There is an updated version of this chapter, please open the latest version and continue to modify it.' }))
  expect(button().props.disabled).toBe(true)
  expect(note()).toContain('There is an updated version')
  act(() => button().props.onClick())
  expect(confirm).not.toHaveBeenCalled()

  hold()
  await act(async () => renderer.update(React.createElement(DraftReviewMenu, { ...props, refresh: 1 })))
  await act(async () => answer({ eligible: true }))
  expect(button().props.disabled).toBe(false)
  act(() => button().props.onClick())
  expect(confirm).toHaveBeenCalledTimes(1)
  request.mockRejectedValueOnce(new Error('Disconnect'))
  await act(async () => renderer.update(React.createElement(DraftReviewMenu, { ...props, refresh: 2 })))
  expect(button().props.disabled).toBe(true)
  expect(note()).toContain('Reopen menu')
})

it('Ordinary documents are not queried; after switching to alternative drafts, the late last draft will be ignored and can be submitted for review and reply.', async () => {
  await act(async () => { renderer = create(React.createElement(DraftReviewMenu, { ...props, candidate: undefined })) })
  expect(request).not.toHaveBeenCalled()
  expect(renderer.root.findAllByProps({ 'aria-label': 'Save and submit for review...' })).toHaveLength(0)
  let late!: (status: DraftReviewStatus) => void
  request.mockReturnValueOnce(new Promise<DraftReviewStatus>(resolve => { late = resolve }))
  await act(async () => renderer.update(React.createElement(DraftReviewMenu, props)))
  request.mockResolvedValueOnce({ eligible: false, reason: 'Another draft version is too low' })
  await act(async () => renderer.update(React.createElement(DraftReviewMenu, { ...props, candidate: { ...candidate, hash: 'another version' } })))
  await act(async () => late({ eligible: true }))
  expect(button().props.disabled).toBe(true)
  expect(note()).toBe('Another draft version is too low')
})
