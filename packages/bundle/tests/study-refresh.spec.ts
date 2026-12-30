import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEditorStore, fileKey } from '../src/client/store'
import { callStudy } from '../src/client/api'
import type { StudyDocument } from '../src/study/types'

vi.mock('../src/client/api', async original => ({ ...await original<typeof import('../src/client/api')>(), callStudy: vi.fn() }))
const request = vi.mocked(callStudy)
const doc = (hash = 'one'): StudyDocument => ({ ref: { space: 'book:a', path: 'outline/Story skeleton.md' }, absolutePath: '/a/outline/Story skeleton.md', name: 'Story skeleton.md', owner: 'a', version: 1, body: hash, hash })
afterEach(() => { request.mockReset(); vi.useRealTimers() })

describe('Study exterior refresh', () => {
  it('Clean body update but does not generate save notification or new business status', () => {
    const store = createEditorStore(); store.receive('a', doc()); store.receive('a', doc('two'))
    expect(store.get('a').buffers[fileKey(doc().ref)]).toMatchObject({ text: 'two', document: { hash: 'two' } })
    expect(request).not.toHaveBeenCalled()
  })
  it('Unsaved text is retained, external changes only go into comparable disk versions', () => {
    const store = createEditorStore(), key = fileKey(doc().ref)
    store.receive('a', doc()); store.updateBuffer('a', key, { text: 'my editor' }); store.receive('a', doc('two'))
    expect(store.get('a').buffers[key]).toMatchObject({ text: 'my editor', document: { hash: 'one' }, disk: { hash: 'two' } })
    store.useDisk('a', key, true)
    expect(store.get('a').buffers[key]).toMatchObject({ text: 'my editor', document: { hash: 'two' } })
  })
  it('The buffer is not replaced when the result of saving and unconfirmed', () => {
    const store = createEditorStore(), key = fileKey(doc().ref)
    store.receive('a', doc()); store.updateBuffer('a', key, { saving: true }); store.receive('a', doc('two'))
    expect(store.get('a').buffers[key]?.document.hash).toBe('one')
    store.updateBuffer('a', key, { saving: false, attempt: { operationId: 'pending', body: 'one', hash: 'one', ref: doc().ref } })
    store.receive('a', doc('three')); expect(store.get('a').buffers[key]?.document.hash).toBe('one')
  })
  it('Late refresh cannot overwrite updated saved baseline', async () => {
    const store = createEditorStore(), key = fileKey(doc().ref)
    store.receive('a', doc())
    let deliver!: (value: StudyDocument) => void
    request.mockImplementationOnce(() => new Promise(resolve => { deliver = resolve }))
    const pending = store.reload('a', key)
    store.receive('a', doc('saved')); deliver(doc('old-read')); await pending
    expect(store.get('a').buffers[key]?.text).toBe('saved')
  })
  it('Manual refresh reads existing text at the same time; different sessions do not affect each other', async () => {
    const store = createEditorStore(), key = fileKey(doc().ref)
    store.receive('a', doc()); store.receive('b', doc())
    request.mockResolvedValue(doc('new')); await store.refresh('a')
    expect(store.get('a').buffers[key]?.text).toBe('new'); expect(store.get('b').buffers[key]?.text).toBe('one')
  })
  it('Sudden directory changes are merged into one refresh and will no longer be read after uninstallation.', async () => {
    vi.useFakeTimers()
    const store = createEditorStore(); store.receive('a', doc()); request.mockResolvedValue(doc())
    store.invalidate('a'); store.invalidate('a'); await vi.advanceTimersByTimeAsync(250)
    expect(request).toHaveBeenCalledTimes(1)
    store.invalidate('a'); store.dispose(); await vi.advanceTimersByTimeAsync(250)
    expect(request).toHaveBeenCalledTimes(1)
  })
  it('Save the new document to notify tag replacement and retain the document\'s editing mode.', async () => {
    const store = createEditorStore(), key = fileKey(doc().ref), moved = vi.fn()
    store.receive('a', doc()); store.updateBuffer('a', key, { text: 'NewText', mode: 'edit' }); store.onMove(moved)
    const next = { ...doc('saved'), ref: { space: 'book:a', path: 'Draft area/manuscript2.md' }, absolutePath: '/a/Draft area/manuscript2.md', body: 'NewText' }
    request.mockResolvedValue({ document: next, changed: true, operationId: 'saved', previousPath: doc().ref.path, changes: [], commit: 'not-required', notification: 'delivered', route: 'Check' })
    await store.save('a', key)
    expect(moved).toHaveBeenCalledWith('a', doc(), next)
    expect(store.get('a').buffers[key]).toBeUndefined()
    expect(store.get('a').buffers[fileKey(next.ref)]).toMatchObject({ mode: 'edit', text: 'NewText' })
  })
})
