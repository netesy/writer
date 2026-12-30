import { describe, expect, it } from 'vitest'
import { EditorState, type Transaction, type TransactionSpec } from '@codemirror/state'
import { history, redo, undo } from '@codemirror/commands'
import { actionButton, addItems, escapeAttr, adoptedField, collab, collabField, collapsedPending, dismissItem, acceptItem, expiredGhosts, findItem, noteAdopted, requestBlocked, resolveAsk, type CollabItem, type PendingItem } from '../src/client/editor/collab'
import { readableDiff } from '../src/client/editor/diff'
import { EditorMemory } from '../src/client/editor/memory'
import { createEditorRequests, type EditorAsk, type EditorSurface } from '../src/client/editor/requests'
import { fileKey } from '../src/client/store'
import type { StudyDocument } from '../src/study/types'

function editor(doc: string) {
  let state = EditorState.create({ doc, extensions: [history(), collab] })
  const dispatch = (transaction: Transaction) => { state = transaction.state }
  return {
    get state() { return state },
    update(spec: TransactionSpec) { state = state.update(spec).state },
    run(command: (target: { state: EditorState; dispatch: (transaction: Transaction) => void }) => boolean) { return command({ state, dispatch }) },
    text: () => state.doc.toString(),
  }
}

const suggestion = {
  kind: 'suggestion' as const, id: 'abc123', intent: 'polish' as const,
  from: 0, to: 5, original: 'He comes slowly', text: 'He came gently', touched: false,
}

describe('collaborative state', () => {
  it('The anchor point moves with the previous insertion', () => {
    const view = editor('one two three four')
    view.update({ effects: addItems.of([{ kind: 'suggestion', id: 'abc123', intent: 'polish', from: 2, to: 4, original: 'Three or four', text: 'Five or six', touched: false }]) })
    view.update({ changes: { from: 0, insert: 'A' } })
    expect(findItem(view.state, 'abc123')).toMatchObject({ from: 3, to: 5 })
  })

  it('After deleting the entire paragraph, the request being processed will have an empty range.', () => {
    let state = EditorState.create({ doc: 'He comes slowly', extensions: [collab] })
    state = state.update({ effects: addItems.of([{ ...suggestion, kind: 'pending', status: 'working' }]) }).state
    const next = state.update({ changes: { from: 0, to: 5, insert: '' } })
    expect(collapsedPending(next)).toEqual(['abc123'])
    expect(findItem(next.state, 'abc123')).toMatchObject({ from: 0, to: 0 })
  })

  it('The original text was changed while waiting and will be marked as touched', () => {
    const view = editor('He comes slowly')
    view.update({ effects: addItems.of([{ ...suggestion, kind: 'pending', status: 'working' } satisfies PendingItem]) })
    view.update({ changes: { from: 1, to: 2, insert: 'Already' } })
    expect(findItem(view.state, 'abc123')).toMatchObject({ kind: 'pending', touched: true })
  })

  it('Acceptance can be undone and redone, and the suggestions will be returned together with the adopted number.', () => {
    const view = editor('He comes slowly')
    view.update({ effects: addItems.of([suggestion]) })
    expect(view.run(acceptItem('abc123'))).toBe(true)
    expect(view.text()).toBe('He came gently')
    expect(view.state.field(collabField)).toEqual([])
    expect(view.state.field(adoptedField)).toEqual(['abc123'])
    expect(view.run(undo)).toBe(true)
    expect(view.text()).toBe('He comes slowly')
    expect(findItem(view.state, 'abc123')).toMatchObject({ kind: 'suggestion', text: 'He came gently' })
    expect(view.state.field(adoptedField)).toEqual([])
    expect(view.run(redo)).toBe(true)
    expect(view.text()).toBe('He came gently')
    expect(findItem(view.state, 'abc123')).toBeUndefined()
    expect(view.state.field(adoptedField)).toEqual(['abc123'])
  })

  it('First acceptance only requires confirmation when the original text has been changed', () => {
    const view = editor('He comes slowly')
    view.update({ effects: addItems.of([{ ...suggestion, touched: true }]) })
    expect(view.run(acceptItem('abc123'))).toBe(false)
    expect(view.text()).toBe('He comes slowly')
    expect(findItem(view.state, 'abc123')).toMatchObject({ confirm: true })
    expect(view.run(acceptItem('abc123'))).toBe(true)
    expect(view.text()).toBe('He came gently')
  })

  it('Deny can be undone and restored', () => {
    const view = editor('He comes slowly')
    view.update({ effects: addItems.of([suggestion]) })
    expect(view.run(dismissItem('abc123'))).toBe(true)
    expect(findItem(view.state, 'abc123')).toBeUndefined()
    expect(view.run(undo)).toBe(true)
    expect(findItem(view.state, 'abc123')).toMatchObject({ kind: 'suggestion' })
  })

  it('If the words near the gray words are changed, they will become invalid.', () => {
    let state = EditorState.create({ doc: 'He comes slowly', extensions: [collab] })
    state = state.update({ effects: addItems.of([{ kind: 'ghost', id: 'ghost1', intent: 'continue', from: 5, to: 5, text: 'Then he stopped.' }]) }).state
    const next = state.update({ changes: { from: 5, to: 5, insert: '.' } })
    expect(findItem(next.state, 'ghost1')).toBeUndefined()
    expect(expiredGhosts(next)).toEqual(['ghost1'])
  })

  it('It will not be initiated again when there are already suggestions in the same scope.', () => {
    const view = editor('He comes slowly')
    view.update({ effects: addItems.of([suggestion]) })
    expect(requestBlocked(view.state, 1, 3)).toBe(true)
    expect(requestBlocked(view.state, 5, 5)).toBe(false)
  })

  it('The same continuation point pending and ghost All are blockedStopRepeat,endafterYesAgainsendfrom', () => {
    const pointItems: CollabItem[] = [
      { kind: 'pending', id: 'point01', intent: 'continue', from: 4, to: 4, original: '', status: 'working', touched: false },
      { kind: 'ghost', id: 'point01', intent: 'continue', from: 4, to: 4, text: 'Continue writing.' },
    ]
    for (const item of pointItems) {
      const view = editor('original sentence')
      view.update({ selection: { anchor: 4 }, effects: addItems.of([item]) })
      expect(resolveAsk(view.state, 'continue')).toMatchObject({ ok: false })
      expect(requestBlocked(view.state, 3, 3)).toBe(false)
      expect(requestBlocked(view.state, 3, 4)).toBe(false)
      view.run(dismissItem(item.id))
      expect(resolveAsk(view.state, 'continue')).toMatchObject({ ok: true })
    }
  })

  it('After the continuation is adopted, the writing can be continued at the new location. After the adoption is revoked, the origin will continue to be occupied.', () => {
    const view = editor('original sentence')
    view.update({ selection: { anchor: 4 }, effects: addItems.of([{ kind: 'ghost', id: 'point01', intent: 'continue', from: 4, to: 4, text: 'Continue writing.' }]) })
    expect(view.run(acceptItem('point01'))).toBe(true)
    expect(resolveAsk(view.state, 'continue')).toMatchObject({ ok: true })
    view.run(undo)
    expect(requestBlocked(view.state, 4, 4)).toBe(true)
  })

  it('The same fragments within two words that are sandwiched between changes are modified concurrently.', () => {
    const parts = readableDiff('A, B, C and D', 'AXCYE')
    const deleted = parts.find(part => part.type === 'del')
    const inserted = parts.find(part => part.type === 'ins')
    expect(deleted?.text).toContain('C')
    expect(inserted?.text).toContain('C')
    expect(parts.filter(part => part.type === 'equal').map(part => part.text).join('')).not.toContain('C')
  })
})

const draft = (path = 'draft/manuscript1.md'): StudyDocument => ({
  ref: { space: 'book:one', path }, owner: 'works', name: 'manuscript1.md', absolutePath: '/works/' + path, body: 'original sentence', hash: 'hash-1', version: 1,
})

function pending(id: string, text = 'original sentence'): PendingItem {
  return { kind: 'pending', id, intent: 'polish', from: 0, to: text.length, original: text, status: 'sending', touched: false }
}

function harness(options?: { visible?: () => boolean; alive?: (sessionId: string, key: string) => boolean; ask?: () => Promise<unknown>; cancel?: () => Promise<unknown> }) {
  const memory = new EditorMemory()
  const calls: { sessionId: string; method: string; body: object }[] = []
  const queued: { run: () => Promise<void> | void; delay: number; dead: boolean }[] = []
  let replies: Record<string, { state: string; reply?: object }> = {}
  const visible = options?.visible ?? (() => true)
  const client = createEditorRequests({
    call: async (sessionId, method, body = {}) => {
      calls.push({ sessionId, method, body })
      if (method === 'ask') return options?.ask ? options.ask() : { requestId: (body as { requestId?: string }).requestId, busy: false }
      if (method === 'ask-cancel' && options?.cancel) return options.cancel()
      if (method === 'suggestions') {
        const ids = (body as { requestIds?: string[] }).requestIds ?? []
        return { busy: false, items: ids.map(requestId => ({ requestId, ...(replies[requestId] ?? { state: 'queued' }) })) }
      }
      return { items: [] }
    },
    memory,
    hasBuffer: options?.alive ?? (() => true),
    visible,
    schedule: (run, delay) => {
      const entry = { run, delay, dead: false }
      queued.push(entry)
      return { cancel() { entry.dead = true } }
    },
  })
  return {
    client, memory, calls, queued,
    setReplies(next: typeof replies) { replies = next },
    async fire() {
      const entry = queued.shift()
      if (!entry || entry.dead) return
      await entry.run()
    },
  }
}

function askOf(id: string, identity: string, key: string, sessionId = 'one'): EditorAsk {
  return {
    sessionId, key, identity, requestId: id, intent: 'polish',
    ref: draft().ref, hash: draft().hash, dirty: false,
    selection: { text: 'original sentence', line: 1, before: '', after: '' },
  }
}

function surfaceOf(initial: EditorState): EditorSurface & { readonly current: () => EditorState } {
  let state = initial
  return {
    get state() { return state },
    current: () => state,
    dispatch(spec) { state = state.update(spec).state },
  }
}

describe('Collaborative request delivery', () => {
  function delayedAsk() {
    let resolve!: (value: unknown) => void
    let reject!: (reason: Error) => void
    const promise = new Promise((yes, no) => { resolve = yes; reject = no })
    return { promise, resolve, reject }
  }
  function waiting(id: string) {
    return EditorState.create({ doc: 'original sentence', extensions: collab }).update({ effects: addItems.of([pending(id)]) }).state
  }

  it('Cancel during sending and remove immediately pending,successresponseafterOnly make upsendonceCancelandNopolling', async () => {
    const response = delayedAsk()
    const h = harness({ ask: () => response.promise })
    const key = fileKey(draft().ref), identity = 'one:' + key
    const surface = surfaceOf(waiting('sending1'))
    h.client.mount('one', key, identity, surface)
    const submitting = h.client.submit(askOf('sending1', identity, key))
    await h.client.cancel('one', ['sending1'])
    await h.client.cancel('one', ['sending1'])
    const pendingAfterCancel = findItem(surface.state, 'sending1')
    const callsBeforeAck = h.calls.map(call => call.method)
    response.resolve({ busy: true })
    await submitting
    expect(pendingAfterCancel).toBeUndefined()
    expect(callsBeforeAck).toEqual(['ask'])
    expect(h.client.overlay('sending1')?.decision).toBe('cancelled')
    expect(h.calls.filter(call => call.method === 'ask-cancel')).toEqual([{ sessionId: 'one', method: 'ask-cancel', body: { requestIds: ['sending1'] } }])
    expect(h.queued).toHaveLength(0)
    await h.client.cancel('one', ['sending1'])
    expect(h.calls.filter(call => call.method === 'ask-cancel')).toHaveLength(1)
  })

  it('CancelNocanacrosssession,sendinentryNoWillBeAlreadypollingAs unknown', async () => {
    const response = delayedAsk()
    let delayed = false
    const h = harness({ ask: () => delayed ? response.promise : Promise.resolve({ busy: false }) })
    const key = fileKey(draft().ref), identity = 'one:' + key
    const surface = surfaceOf(waiting('sending1'))
    h.client.mount('one', key, identity, surface)
    await h.client.submit(askOf('opened1', identity, key))
    delayed = true
    const submitting = h.client.submit(askOf('sending1', identity, key))
    await h.client.cancel('two', ['sending1'])
    await h.fire()
    response.resolve({ busy: false })
    await submitting
    expect(h.calls.find(call => call.method === 'suggestions')?.body).toEqual({ requestIds: ['opened1'] })
    expect(h.calls.some(call => call.method === 'ask-cancel')).toBe(false)
    expect(findItem(surface.state, 'sending1')).toMatchObject({ kind: 'pending', status: 'working' })
  })

  it.each(['cancel', 'discard', 'dispose'] as const)('During sending %s Will not be revived by late response', async action => {
    const response = delayedAsk()
    const h = harness({ ask: () => response.promise })
    const key = fileKey(draft().ref), identity = 'one:' + key
    const surface = surfaceOf(waiting('sending1'))
    h.client.mount('one', key, identity, surface)
    const submitting = h.client.submit(askOf('sending1', identity, key))
    if (action === 'cancel') await h.client.cancel('one', ['sending1'])
    else if (action === 'discard') h.client.discard('one', key)
    else h.client.dispose()
    response.resolve({ busy: false })
    await submitting
    expect(h.queued).toHaveLength(0)
    expect(h.calls.filter(call => call.method === 'ask-cancel')).toHaveLength(1)
    expect(registry(h.client).watches.get('sending1')?.phase).toBe('settled')
  })

  it('If the sending fails, the waiting status will be cleared and the error prompt will be retained. Failure after cancellation will no longer prompt.', async () => {
    for (const cancelled of [false, true]) {
      const response = delayedAsk()
      const h = harness({ ask: () => response.promise })
      const key = fileKey(draft().ref), identity = 'one:' + key
      const surface = surfaceOf(waiting('sending1'))
      h.client.mount('one', key, identity, surface)
      const submitting = h.client.submit(askOf('sending1', identity, key))
      if (cancelled) await h.client.cancel('one', ['sending1'])
      response.reject(new Error('Sending failed'))
      expect(await submitting).toMatchObject({ ok: false })
      expect(findItem(surface.state, 'sending1')).toBeUndefined()
      expect(h.queued).toHaveLength(0)
      expect(h.client.pull(identity)).toEqual(cancelled ? [] : ['Sending failed'])
      expect(registry(h.client).watches.get('sending1')?.phase).toBe('settled')
    }
  })

  it('A new manuscript will be generated when the sending has not yet been confirmed, and the status and reply will still be handed over to the new manuscript.', async () => {
    const response = delayedAsk()
    const from = draft(), to = draft('draft/manuscript2.md')
    const fromKey = fileKey(from.ref), toKey = fileKey(to.ref)
    const fromId = 'one:' + fromKey, toId = 'one:' + toKey
    let activeKey = fromKey
    const h = harness({ ask: () => response.promise, alive: (_session, key) => key === activeKey })
    const old = surfaceOf(waiting('sending1'))
    h.client.mount('one', fromKey, fromId, old)
    const submitting = h.client.submit(askOf('sending1', fromId, fromKey))
    h.memory.move('one', from, to)
    h.client.retarget('one', fromKey, toKey)
    h.client.unmount(fromId)
    h.memory.set(fromId, old.state)
    activeKey = toKey
    const fresh = surfaceOf(h.memory.get(toId)!)
    h.client.mount('one', toKey, toId, fresh)
    response.resolve({ busy: true })
    await submitting
    expect(findItem(fresh.state, 'sending1')).toMatchObject({ kind: 'pending', status: 'queued' })
    h.setReplies({ sending1: { state: 'replied', reply: { kind: 'replace', text: 'Submit new manuscript' } } })
    await h.fire()
    expect(findItem(fresh.state, 'sending1')).toMatchObject({ kind: 'suggestion', text: 'Submit new manuscript' })
    expect(h.memory.get(fromId)).toBeUndefined()
  })

  it('The cache will still be updated when sending the intermediate label, and the prompt will be retained if the transmission fails and the request will not be resurrected.', async () => {
    const response = delayedAsk()
    const h = harness({ ask: () => response.promise, cancel: async () => { throw new Error('Cancel transfer failed') } })
    const key = fileKey(draft().ref), identity = 'one:' + key
    const surface = surfaceOf(waiting('sending1'))
    h.client.mount('one', key, identity, surface)
    const submitting = h.client.submit(askOf('sending1', identity, key))
    h.client.unmount(identity)
    h.memory.set(identity, surface.state)
    await h.client.cancel('one', ['sending1'])
    expect(findItem(h.memory.get(identity)!, 'sending1')).toBeUndefined()
    response.resolve({ busy: false })
    await submitting
    expect(h.client.pull(identity)).toEqual(['Cancel transfer failed'])
    expect(h.client.overlay('sending1')?.decision).toBe('cancelled')
    expect(h.queued).toHaveLength(0)
  })

  it('Registrations that have been canceled but are still being sent will not be recycled early by the final limit', async () => {
    const response = delayedAsk()
    let delayed = true
    const h = harness({ ask: () => delayed ? response.promise : Promise.resolve({ busy: false }) })
    const key = fileKey(draft().ref), identity = 'one:' + key
    const submitting = h.client.submit(askOf('sending1', identity, key))
    await h.client.cancel('one', ['sending1'])
    delayed = false
    for (let index = 0; index < 130; index++) {
      const id = `ended${index}`
      await h.client.submit(askOf(id, identity, key))
      await h.client.cancel('one', [id])
    }
    expect(registry(h.client).watches.get('sending1')?.phase).toBe('sending')
    expect(h.client.overlay('sending1')?.decision).toBe('cancelled')
    response.resolve({ busy: false })
    await submitting
    expect(h.calls.filter(call => call.method === 'ask-cancel' && (call.body as { requestIds: string[] }).requestIds.includes('sending1'))).toHaveLength(1)
  })

  it('NopendingRequesttimeNopolling,Yessee 1 seconds,hide 3 seconds,After completionstop', async () => {
    const idle = harness()
    expect(idle.queued).toHaveLength(0)
    const shown = harness()
    const key = fileKey(draft().ref)
    const identity = 'one:' + key
    await shown.client.submit(askOf('pending1', identity, key))
    expect(shown.queued.map(entry => entry.delay)).toEqual([1000])
    expect(shown.calls.filter(call => call.method === 'suggestions')).toHaveLength(0)
    shown.setReplies({ pending1: { state: 'replied', reply: { kind: 'none', note: 'No need to change' } } })
    const state = EditorState.create({ doc: 'original sentence', extensions: [collab] }).update({ effects: addItems.of([pending('pending1')]) }).state
    shown.memory.set(identity, state)
    await shown.fire()
    expect(shown.calls.filter(call => call.method === 'suggestions')).toHaveLength(1)
    expect(shown.queued).toHaveLength(0)

    let hidden = false
    const concealed = harness({ visible: () => hidden })
    hidden = false
    await concealed.client.submit(askOf('pending2', identity, key))
    expect(concealed.queued[0]?.delay).toBe(3000)
  })

  it('Replies are cast to mounted views, only cached, or expire when cache is discarded', async () => {
    const key = fileKey(draft().ref)
    const identity = 'one:' + key
    const otherKey = fileKey(draft('draft/manuscript2.md').ref)
    const other = 'two:' + otherKey
    const mounted = harness()
    const initial = EditorState.create({ doc: 'original sentence', extensions: [collab] }).update({ effects: addItems.of([pending('mounted1')]) }).state
    const surface = surfaceOf(initial)
    mounted.client.mount('one', key, identity, surface)
    await mounted.client.submit(askOf('mounted1', identity, key))
    mounted.setReplies({ mounted1: { state: 'replied', reply: { kind: 'replace', text: 'Rewrite the sentence', note: 'smoother' } } })
    await mounted.fire()
    expect(findItem(surface.current(), 'mounted1')).toMatchObject({ kind: 'suggestion', text: 'Rewrite the sentence' })

    const cached = harness()
    const cachedState = EditorState.create({ doc: 'original sentence', extensions: [collab] }).update({ effects: addItems.of([pending('cached1')]) }).state
    cached.memory.set(identity, cachedState)
    await cached.client.submit(askOf('cached1', identity, key))
    cached.setReplies({ cached1: { state: 'replied', reply: { kind: 'insert', text: 'Continue the previous sentence.' } } })
    await cached.fire()
    expect(findItem(cached.memory.get(identity)!, 'cached1')).toMatchObject({ kind: 'ghost', text: 'Continue the previous sentence.' })

    const dropped = harness({ alive: () => false })
    const droppedState = EditorState.create({ doc: 'original sentence', extensions: [collab] }).update({ effects: addItems.of([pending('dropped1')]) }).state
    dropped.memory.set(identity, droppedState)
    await dropped.client.submit(askOf('dropped1', identity, key))
    dropped.setReplies({ dropped1: { state: 'replied', reply: { kind: 'replace', text: 'should not write' } } })
    await dropped.fire()
    expect(findItem(dropped.memory.get(identity)!, 'dropped1')).toMatchObject({ kind: 'pending' })
    expect(dropped.client.overlay('dropped1')?.decision).toBe('expired')

    const split = harness()
    const left = surfaceOf(EditorState.create({ doc: 'A session', extensions: [collab] }).update({ effects: addItems.of([pending('left1', 'A session')]) }).state)
    const right = surfaceOf(EditorState.create({ doc: 'B conversation', extensions: [collab] }).update({ effects: addItems.of([pending('right1', 'B conversation')]) }).state)
    split.client.mount('one', key, identity, left)
    split.client.mount('two', otherKey, other, right)
    await split.client.submit(askOf('left1', identity, key, 'one'))
    await split.client.submit(askOf('right1', other, otherKey, 'two'))
    split.setReplies({ left1: { state: 'replied', reply: { kind: 'replace', text: 'Only change armor' } }, right1: { state: 'queued' } })
    await split.fire()
    expect(findItem(left.current(), 'left1')).toMatchObject({ kind: 'suggestion', text: 'Only change armor' })
    expect(findItem(right.current(), 'right1')).toMatchObject({ kind: 'pending' })
    expect(split.calls.filter(call => call.method === 'suggestions').map(call => call.sessionId).sort()).toEqual(['one', 'two'])
  })

  it('After revoking acceptance, the next snapshot saved will no longer contain this number.', () => {
    const view = editor('He comes slowly')
    view.update({ effects: addItems.of([suggestion]) })
    view.run(acceptItem('abc123'))
    const key = fileKey(draft().ref)
    const identity = 'one:' + key
    const { client } = harness()
    expect(client.unsent(identity, view.state)).toEqual(['abc123'])
    view.run(undo)
    expect(client.unsent(identity, view.state)).toEqual([])
    view.run(redo)
    expect(client.unsent(identity, view.state)).toEqual(['abc123'])
    client.commit(identity, 'op-1', ['abc123'])
    expect(client.unsent(identity, view.state)).toEqual([])
    client.reopen(identity, 'abc123')
    view.run(undo)
    view.run(redo)
    expect(client.unsent(identity, view.state)).toEqual(['abc123'])
  })

  it('The requests in polling will not be recycled if they exceed the upper limit.', async () => {
    const { client } = harness()
    const key = fileKey(draft().ref)
    const identity = 'one:' + key
    for (let index = 0; index < 130; index++) await client.submit(askOf(`open${String(index).padStart(3, '0')}`, identity, key))
    const rows = registry(client)
    expect(rows.watches.size).toBe(130)
    expect(client.overlay('open000')?.intent).toBe('polish')
    expect(rows.watches.get('open000')?.phase).toBe('open')
  })

  it('The registration has been terminated and only the latest will be retained. 128 Article,WaitdecideandAlreadyhangloadDocumentationstaydownCome', async () => {
    const mounted = harness()
    const key = fileKey(draft().ref)
    const identity = 'one:' + key
    const cachedKey = fileKey(draft('draft/manuscript9.md').ref)
    const cachedIdentity = 'one:' + cachedKey
    const surface = surfaceOf(EditorState.create({ doc: 'original sentence', extensions: [collab] }).update({ effects: addItems.of([
      pending('keepwait'),
      { kind: 'suggestion', id: 'undone1', intent: 'polish', from: 0, to: 4, original: 'original sentence', text: 'Rewrite the sentence', touched: false },
    ]) }).state)
    mounted.client.mount('one', key, identity, surface)
    const cachedState = EditorState.create({ doc: 'original sentence', extensions: [collab] }).update({ effects: addItems.of([pending('cached1')]) }).state
    mounted.memory.set(cachedIdentity, cachedState)
    await mounted.client.submit(askOf('keepwait', identity, key))
    await mounted.client.submit(askOf('cached1', cachedIdentity, cachedKey))
    mounted.setReplies({
      keepwait: { state: 'replied', reply: { kind: 'replace', text: 'Rewrite the sentence' } },
      cached1: { state: 'replied', reply: { kind: 'replace', text: 'Suggestions in the cache' } },
    })
    await mounted.fire()
    expect(findItem(surface.current(), 'keepwait')).toMatchObject({ kind: 'suggestion' })
    expect(findItem(mounted.memory.get(cachedIdentity)!, 'cached1')).toMatchObject({ kind: 'suggestion' })
    mounted.client.record('undone1', 'accepted')
    mounted.client.reopen(identity, 'undone1')
    await mounted.client.submit(askOf('keepopen', identity, key))
    for (let index = 0; index < 160; index++) {
      const id = `done${String(index).padStart(3, '0')}`
      await mounted.client.submit(askOf(id, identity, key))
      await mounted.client.cancel('one', [id])
    }
    const rows = registry(mounted.client)
    expect(rows.watches.size).toBeLessThanOrEqual(128)
    expect(rows.base.size).toBeLessThanOrEqual(128)
    expect(rows.shown.size).toBeLessThanOrEqual(128)
    expect(rows.watches.get('keepopen')?.phase).toBe('open')
    expect(rows.watches.has('keepwait')).toBe(true)
    expect(rows.watches.has('cached1')).toBe(true)
    expect(rows.watches.has('done000')).toBe(false)
    expect(mounted.client.overlay('keepopen')?.intent).toBe('polish')
    expect(mounted.client.overlay('keepwait')?.intent).toBe('polish')
    expect(mounted.client.overlay('cached1')?.intent).toBe('polish')
    expect(mounted.client.overlay('undone1')).toMatchObject({ decision: 'reopened' })
    expect(mounted.client.overlay('done000')).toBeUndefined()
    expect(mounted.client.overlay('done159')).toMatchObject({ decision: 'cancelled' })
    expect(findItem(surface.current(), 'keepwait')).toMatchObject({ kind: 'suggestion' })
    expect(findItem(surface.current(), 'undone1')).toMatchObject({ kind: 'suggestion' })

    const docs = harness()
    const keep = surfaceOf(EditorState.create({ doc: 'keep', extensions: [collab] }))
    docs.client.mount('one', 'keep', 'one:keep', keep)
    for (let index = 0; index < 200; index++) {
      const id = `one:doc${index}`
      docs.client.mount('one', `doc${index}`, id, surfaceOf(EditorState.create({ doc: String(index) })))
      docs.client.unmount(id)
    }
    const docRows = registry(docs.client)
    expect(docRows.docs.size).toBeLessThanOrEqual(128)
    expect(docRows.docs.has('one:keep')).toBe(true)
    expect(docRows.docs.has('one:doc0')).toBe(false)
    expect(docRows.docs.has('one:doc199')).toBe(true)
    docs.client.paint('one', 'keep', 'one:keep', { effects: addItems.of([pending('still')]) })
    expect(findItem(keep.current(), 'still')).toMatchObject({ kind: 'pending' })

    const saved = harness()
    const savedIdentity = 'one:' + fileKey(draft().ref)
    const view = editor('He comes slowly')
    view.update({ effects: [noteAdopted.of('oldid'), noteAdopted.of('newid')] })
    saved.client.commit(savedIdentity, 'op-old', ['oldid'])
    for (let index = 0; index < 140; index++) saved.client.commit(savedIdentity, `op-${index}`, [])
    saved.client.commit(savedIdentity, 'op-new', ['newid'])
    saved.client.reopen(savedIdentity, 'oldid')
    saved.client.reopen(savedIdentity, 'newid')
    expect(saved.client.unsent(savedIdentity, view.state)).toEqual(['oldid', 'newid'])
    expect(registry(saved.client).committedOps.size).toBeLessThanOrEqual(128)
    expect(registry(saved.client).committedOps.has('op-old')).toBe(false)
    expect(registry(saved.client).committedOps.has('op-new')).toBe(true)
    saved.client.commit(savedIdentity, 'op-old', ['oldid'])
    saved.client.commit(savedIdentity, 'op-new', ['newid'])
    expect(saved.client.unsent(savedIdentity, view.state)).toEqual(['newid'])
  })
})

function registry(client: ReturnType<typeof createEditorRequests>) {
  return client as unknown as {
    watches: Map<string, { phase: string }>
    docs: Map<string, unknown>
    committedOps: Set<string>
    base: Map<string, string>
    shown: Map<string, string>
  }
}

describe('collab button HTML escape(PR-15)', () => {
  it('id withTipstextinspecialcharacterBeescape,NoWillgeneratenewlabelorProperties', () => {
    const html = actionButton('a"><img src=x onerror=alert(1)>', 'accept', 'check', `accept 'quotation marks' & <b>`)
    expect(html).not.toContain('<img')
    expect(html).not.toContain('<b>')
    expect(html).toContain('data-collab-id="a&quot;&gt;&lt;img src=x onerror=alert(1)&gt;"')
    expect(html).toContain('data-tip="accept &#39;quotation marks&#39; &amp; &lt;b&gt;"')
    expect(escapeAttr('Normal text')).toBe('Normal text')
  })
})
