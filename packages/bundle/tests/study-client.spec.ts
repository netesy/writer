import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createEditorStore, fileKey } from '../src/client/store'
import { callStudy, StudyApiError } from '../src/client/api'
import { documentQuote } from '../src/client/quote'
import { parseStudyLink, studyLink, studyFileLink } from '../src/study/links'
import type { StudyDocument, StudySave } from '../src/study/types'

vi.mock('../src/client/api', async importOriginal => ({ ...await importOriginal<typeof import('../src/client/api')>(), callStudy: vi.fn() }))
const request = vi.mocked(callStudy)
const doc = (name = 'a'): StudyDocument => ({ ref: { space: 'book:one', path: `outline/${name}.md` }, owner: 'works', name: name + '.md', absolutePath: '/workspace/works/outline/' + name + '.md', body: 'Original text\n', hash: 'old-hash', version: 1 })
const result = (document: StudyDocument): StudySave => ({ operationId: 'test-operation-id', document, previousPath: document.ref.path, changed: true, changes: [], commit: 'saved', notification: 'delivered', route: 'Check design' })
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(done => { resolve = done }); return { promise, resolve } }
beforeEach(() => { request.mockReset(); vi.stubGlobal('window', { confirm: vi.fn(() => true) }) })
afterEach(() => vi.unstubAllGlobals())

describe('Editor session and save race', () => {
  it('The native sidebar will be notified only after the opening is successful. It can be redisplayed every time it is opened and the unsaved buffer will be retained.', async () => {
    const reveal = vi.fn(), store = createEditorStore(reveal)
    request.mockResolvedValueOnce(doc()).mockResolvedValueOnce(doc())
    await store.open('one', doc().ref)
    const key = fileKey(doc().ref)
    store.updateBuffer('one', key, { text: 'Content not saved' })
    store.cancelOpen('one')
    await store.open('one', doc().ref)
    expect(reveal.mock.calls).toEqual([['one'], ['one']])
    expect(request).toHaveBeenCalledTimes(2)
    expect(request).toHaveBeenNthCalledWith(2, 'one', 'read', { ref: doc().ref })
    expect(store.get('one').buffers[key]?.text).toBe('Content not saved')
  })
  it('Cancel unfinished opens during closing and prevent late results from re-expanding the sidebar', async () => {
    const reveal = vi.fn(), store = createEditorStore(reveal), pending = deferred<StudyDocument>()
    request.mockReturnValueOnce(pending.promise)
    const opening = store.open('one', doc().ref)
    store.cancelOpen('one'); pending.resolve(doc()); await opening
    expect(reveal).not.toHaveBeenCalled()
    expect(store.get('one').buffers).toEqual({})
  })
  it('The document clicked later takes priority, and the late open response cannot grab the focus.', async () => {
    const store = createEditorStore(), old = deferred<StudyDocument>(), latest = deferred<StudyDocument>()
    request.mockReturnValueOnce(old.promise).mockReturnValueOnce(latest.promise)
    const first = store.open('one', doc('a').ref), second = store.open('one', doc('b').ref)
    latest.resolve(doc('b')); await second
    old.resolve(doc('a')); await first
    expect(store.get('one').current).toBe(fileKey(doc('b').ref))
  })
  it('Old session return only updates the old buffer and does not pollute another session', async () => {
    const store = createEditorStore(), pending = deferred<StudyDocument>()
    request.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(doc('b'))
    const first = store.open('one', doc().ref)
    await store.open('two', doc('b').ref)
    pending.resolve(doc()); await first
    expect(store.get('two').current).toBe(fileKey(doc('b').ref))
    expect(Object.keys(store.get('two').buffers)).toHaveLength(1)
  })
  it('Edits added during save will not be overwritten by the save response', async () => {
    const store = createEditorStore(), saved = deferred<StudySave>()
    request.mockResolvedValueOnce(doc()).mockReturnValueOnce(saved.promise)
    await store.open('one', doc().ref)
    const key = fileKey(doc().ref)
    store.updateBuffer('one', key, { text: 'Submitted changes' })
    const saving = store.save('one', key)
    store.updateBuffer('one', key, { text: 'Continue entering changes' })
    saved.resolve(result({ ...doc(), body: 'Submitted changes\n', hash: 'new-hash' })); await saving
    expect(store.get('one').buffers[key]?.text).toBe('Continue entering changes')
    expect(store.get('one').buffers[key]?.document.body).toBe('Submitted changes\n')
  })
  it.each([false, true])('NoOKoffailedReserveoriginalNo.andsendtrialintentionTry again,AgainReserveitsafterofEdit(sendtrial=%s)', async submitForReview => {
    const store = createEditorStore()
    request.mockResolvedValueOnce(doc()).mockRejectedValueOnce(new Error('connection lost')).mockResolvedValueOnce(result({ ...doc(), body: 'first modification\n', hash: 'new' }))
    await store.open('one', doc().ref)
    const key = fileKey(doc().ref)
    store.updateBuffer('one', key, { text: 'first modification' })
    await store.save('one', key, [], submitForReview)
    const attempt = store.get('one').buffers[key]?.attempt
    expect(attempt).toBeDefined()
    expect(attempt?.submitForReview).toBe(submitForReview || undefined)
    store.updateBuffer('one', key, { text: 'subsequently modified' })
    await store.save('one', key)
    expect(request.mock.calls[2]?.[2]).toEqual(attempt)
    expect(store.get('one').buffers[key]?.text).toBe('subsequently modified')
  })
  it('Version conflicts remain edited and disk comparison will not automatically overwrite them.', async () => {
    const store = createEditorStore()
    request.mockResolvedValueOnce(doc()).mockRejectedValueOnce(new StudyApiError('conflict', 'Version changes')).mockResolvedValueOnce({ ...doc(), body: 'Disk new version', hash: 'new' })
    await store.open('one', doc().ref)
    const key = fileKey(doc().ref)
    store.updateBuffer('one', key, { text: 'my editor' })
    await store.save('one', key); await store.compare('one', key)
    expect(store.get('one').buffers[key]?.text).toBe('my editor')
    expect(store.get('one').buffers[key]?.document.hash).toBe('old-hash')
    store.useDisk('one', key, true)
    expect(store.get('one').buffers[key]?.document.hash).toBe('new')
    expect(store.get('one').buffers[key]?.text).toBe('my editor')
  })
  it('Loading the disk version no longer pops up for confirmation, and unsaved text is directly replaced.', async () => {
    const store = createEditorStore()
    request.mockResolvedValueOnce(doc())
    await store.open('one', doc().ref)
    const key = fileKey(doc().ref)
    store.updateBuffer('one', key, { text: 'my editor' })
    store.receive('one', { ...doc(), body: 'Disk new version', hash: 'new' })
    const confirm = vi.mocked(window.confirm)
    confirm.mockClear()
    store.useDisk('one', key, false)
    expect(confirm).not.toHaveBeenCalled()
    expect(store.get('one').buffers[key]?.text).toBe('Disk new version')
    expect(store.get('one').buffers[key]?.document.hash).toBe('new')
    expect(store.get('one').buffers[key]?.disk).toBeUndefined()
  })
  it('Closing dirty documents can be canceled, and requests after unloading do not write back the status.', async () => {
    const store = createEditorStore()
    request.mockResolvedValueOnce(doc())
    await store.open('one', doc().ref)
    const key = fileKey(doc().ref)
    store.updateBuffer('one', key, { text: 'not saved' })
    vi.mocked(window.confirm).mockReturnValue(false)
    expect(store.close('one', key)).toBe(false)
    expect(store.hasUnsaved()).toBe(true)
    store.dispose()
    expect(store.hasUnsaved()).toBe(false)
  })
  it('Save and note down the adopted number. If you try again if it fails, use the same one. Notify you to try again and then bring it with you.', async () => {
    const store = createEditorStore()
    const saved = { ...result({ ...doc(), body: 'Text after adoption\n', hash: 'new' }), notification: 'failed' as const }
    request.mockResolvedValueOnce(doc())
      .mockRejectedValueOnce(new Error('connection lost'))
      .mockResolvedValueOnce(saved)
      .mockResolvedValueOnce({ notification: 'delivered' })
    await store.open('one', doc().ref)
    const key = fileKey(doc().ref)
    store.updateBuffer('one', key, { text: 'Text after adoption' })
    await store.save('one', key, ['abc123'])
    const attempt = store.get('one').buffers[key]?.attempt
    expect(attempt?.accepted).toEqual(['abc123'])
    await store.save('one', key, ['other'])
    expect(request.mock.calls[2]?.[2]).toEqual(attempt)
    expect(store.get('one').buffers[key]?.accepted).toEqual(['abc123'])
    await store.retry('one', key, 'notify')
    expect(request.mock.calls[3]?.[1]).toBe('notify')
    expect(request.mock.calls[3]?.[2]).toMatchObject({ accepted: ['abc123'], operationId: 'test-operation-id' })
  })
})

describe('Full original citation', () => {
  it('Native file links retain English, spaces, and special characters in file names', () => {
    const source = 'C:\\study room A\\Manuscript#1?(revision)%.md'
    const link = studyFileLink(source)
    expect(decodeURIComponent(link)).toBe(source.replace(/\\/g, '/'))
    expect(link).not.toMatch(/[?#<>()[\]]/)
  })
  it('tablenoodlesoldlinkVerifyagreementandcompleteLordmachine,NoNoTransparent origin Treat as homologous', () => {
    const ref = { space: 'book:one', path: 'Draft area/manuscript1.md' }
    const link = studyLink('dsh-app://app/', 'one', ref)
    expect(parseStudyLink(link, 'dsh-app://app/')).toEqual({ sessionId: 'one', ref })
    expect(parseStudyLink(link.replace('://app/', '://other/'), 'dsh-app://app/')).toBeUndefined()
    expect(parseStudyLink('file:///?webnovel={}', 'dsh-app://app/')).toBeUndefined()
  })
  it('Document links have structured round-trip English paths, rejecting external sites and illegal loads', () => {
    const ref = { space: 'book:one', path: 'Draft area/manuscript1.md' }
    const link = studyLink('http://127.0.0.1:6094', 'one', ref)
    expect(parseStudyLink(link, 'http://127.0.0.1:6094')).toEqual({ sessionId: 'one', ref })
    expect(parseStudyLink(link, 'http://evil.example')).toBeUndefined()
    expect(parseStudyLink('http://127.0.0.1:6094/?webnovel=bad', 'http://127.0.0.1:6094')).toBeUndefined()
  })
  it('longEnglishQuoteReserveFull textandSource,Not because ofexceed 500 Characters degenerate into paths', () => {
    const text = 'English paragraph.'.repeat(200)
    const quote = documentQuote({ ...doc(), body: text }, text, text)
    expect(quote).toContain(text)
    expect(quote).toContain('book:one')
    expect(quote).toContain('old-hash')
    expect(quote).toContain('Text No. 1 OK')
  })
  it('Do not guess the position of repeated paragraphs, unsaved references clearly mark the baseline', () => {
    const quote = documentQuote(doc(), 'Repeat.\nRepeat.', 'Repeat.')
    expect(quote).toContain('Unguessed location')
    expect(quote).toContain('Unsaved edits')
    expect(quote).not.toContain('Text No.')
  })
  it('Use the known line number directly, and the guess will not change if the paragraph is repeated.', () => {
    const quote = documentQuote(doc(), 'Repeat.\nRepeat.', 'Repeat.', 2)
    expect(quote).toContain('Text No. 2 start')
    expect(quote).not.toContain('Unguessed location')
    expect(quote).toContain('Unsaved edits')
  })
})
