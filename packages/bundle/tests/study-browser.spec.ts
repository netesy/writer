import React from 'react'
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FileTypeIcon } from '@deepseek-ai/dsh-client-ui-primitives'
import { WorkspaceStudyTabs } from '../src/client/browser'
import { createEditorStore } from '../src/client/store'
import type { ClientHost } from '../src/client/host'
import type { StudyShelf } from '../src/study/types'

type Frame = { kind: 'ready' } | { kind: 'change'; change: { absolutePath: string } }
const entry = (path: string, directory = false) => ({ ref: { space: 'book:a', path }, name: path.split('/').at(-1)!, directory, draft: false, absolutePath: '/w/A/' + path })
const trees: Record<string, object[]> = {
  '': [entry('volume01', true), entry('settings.md'), entry('memo.txt'), entry('Configuration.json'), entry('cover.png')],
  'volume01': [entry('volume01/0001.md')],
}
const shelf = { workspace: '/w', books: [{ id: 'book:a', name: 'A', progress: 'No.1Chapter', absolutePath: '/w/A' }], shared: false }
const renderers: ReactTestRenderer[] = []
let hold: Set<string>
let held: (() => void)[]
let streams: { sessionId: string; target: unknown; signal: AbortSignal; push(frame: Frame): void }[]
let watchProtocol: StudyShelf['watchProtocol']
let watchFailure: boolean

beforeEach(() => {
  hold = new Set(); held = []; streams = []
  watchProtocol = 'location'; watchFailure = false
  vi.stubGlobal('window', { setTimeout, clearTimeout, addEventListener() {}, removeEventListener() {} })
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    const method = url.split('/').at(-1)!
    const body = JSON.parse(init.body as string) as { ref?: { path: string } }
    const key = method === 'tree' ? 'tree:' + body.ref!.path : method
    if (hold.has(key)) await new Promise<void>(resolve => held.push(resolve))
    const value = method === 'shelf' ? { ...shelf, watchProtocol } : method === 'tree' ? trees[body.ref!.path] : []
    return new Response(JSON.stringify({ ok: true, value }), { status: 200 })
  }))
})
afterEach(async () => {
  await act(async () => { for (const renderer of renderers.splice(0)) renderer.unmount() })
  vi.unstubAllGlobals()
})

function remote() {
  return {
    workspaceFiles: {
      async *changes(sessionId: string, target: unknown, signal: AbortSignal) {
        const queue: Frame[] = []
        let wake: (() => void) | undefined
        streams.push({ sessionId, target, signal, push(frame) { queue.push(frame); wake?.() } })
        if (watchFailure) throw new Error('workspace-file/host-not-authorized')
        signal.addEventListener('abort', () => wake?.(), { once: true })
        while (!signal.aborted) {
          if (queue.length) yield queue.shift()!
          else await new Promise<void>(resolve => { wake = resolve })
        }
      },
    },
    $stream<T>({ open }: { open(signal: AbortSignal): AsyncIterable<T> }) {
      const abort = new AbortController()
      return {
        async *[Symbol.asyncIterator]() {
          for await (const value of open(abort.signal)) yield { value, accept() {} }
        },
        async dispose() { abort.abort() },
      }
    },
  }
}
const wait = (ms = 0) => act(async () => { await new Promise(resolve => setTimeout(resolve, ms)) })
async function mount() {
  const host = { sessions: { list: { getSnapshot: () => ({ byId: { s: { retainedBy: { mainView: 1 } } } }), subscribe: () => () => {} } }, get: (name: string) => name === 'remote' ? remote() : undefined }
  let renderer!: ReactTestRenderer
  await act(async () => {
    renderer = create(React.createElement(WorkspaceStudyTabs, { wide: true, expandSidebar() {}, renderSlot: () => null, useSessions: (() => undefined) as never, useSectionScroller: () => ({ bindScrollerRef() {} }), host: host as unknown as ClientHost, store: createEditorStore() }))
  })
  renderers.push(renderer)
  await wait(); await wait()
  return renderer
}
function text(node: ReactTestInstance): string { return node.children.map(child => typeof child === 'string' ? child : text(child)).join('') }
const row = (renderer: ReactTestRenderer, name: string) => renderer.root.findAllByType('button').find(button => text(button).startsWith(name))
const release = async () => { hold.clear(); for (const resolve of held.splice(0)) resolve(); await wait(); await wait() }

describe('Study file tree', () => {
  it.each(['location', 'path'] as const)('Declared by host %s agreementmonitorbookrackandExpandDirectory,foldafterexplainput', async protocol => {
    watchProtocol = protocol
    const renderer = await mount()
    const target = (path: string) => protocol === 'location' ? { path } : path
    expect(streams.map(stream => stream.target)).toEqual(expect.arrayContaining([target('/w'), target('/w/A')]))
    await act(async () => { row(renderer, 'volume01')!.props.onClick() })
    const sub = streams.at(-1)!
    expect(sub.sessionId).toBe('s')
    expect(sub.target).toStrictEqual(target('/w/A/volume01'))
    expect(sub.signal.aborted).toBe(false)
    await act(async () => { row(renderer, 'volume01')!.props.onClick() })
    expect(sub.signal.aborted).toBe(true)
  })

  it('Keep the bookshelf and manual refresh when the monitoring capability is unknown, and do not guess the protocol', async () => {
    watchProtocol = 'unavailable'
    const renderer = await mount()
    expect(text(renderer.root)).toContain('Automatic catalog refresh is temporarily unavailable, please refresh manually.')
    expect(row(renderer, 'settings.md')).toBeDefined()
    expect(streams).toHaveLength(0)
  })

  it('If the listener is rejected, do not downgrade to the old version path and try again.', async () => {
    watchFailure = true
    const renderer = await mount()
    expect(text(renderer.root)).toContain('Automatic catalog refresh is temporarily unavailable, please refresh manually.')
    expect(streams).toHaveLength(2)
    expect(streams.map(stream => stream.target)).toEqual(expect.arrayContaining([{ path: '/w' }, { path: '/w/A' }]))
  })

  it('The top prompt is only displayed when the study is read for the first time.', async () => {
    hold.add('shelf')
    const renderer = await mount()
    expect(text(renderer.root)).toContain('Reading the study...')
    await release()
    expect(text(renderer.root)).not.toContain('Reading the study...')
    expect(row(renderer, 'volume01')).toBeDefined()
  })

  it('The listening refresh triggered by expanding the directory does not insert placeholders at the top and does not lose the expanded state.', async () => {
    const renderer = await mount()
    hold.add('tree:volume01')
    await act(async () => { row(renderer, 'volume01')!.props.onClick() })
    expect(renderer.root.findAllByProps({ role: 'status', 'aria-label': 'Reading...' })).toHaveLength(1)
    await release()
    expect(row(renderer, '0001.md')).toBeDefined()

    hold.add('shelf'); hold.add('tree:'); hold.add('tree:volume01')
    await act(async () => { streams.at(-1)!.push({ kind: 'ready' }) })
    await wait(300)
    expect(held.length).toBeGreaterThan(0)
    expect(text(renderer.root)).not.toContain('Reading the study...')
    expect(renderer.root.findAllByProps({ role: 'status', 'aria-label': 'Reading...' })).toHaveLength(0)
    expect(row(renderer, '0001.md')).toBeDefined()
    await release()
    expect(row(renderer, 'volume01')!.props['aria-expanded']).toBe(true)
    expect(row(renderer, '0001.md')).toBeDefined()
  })

  // The real classification is DSH's (checked in the browser by study-tree-probe); here the row hands its own name to it.
  it('Submit by file name DSH File type icon', async () => {
    const renderer = await mount()
    const kind = (name: string) => row(renderer, name)!.findByType(FileTypeIcon).props.kind
    expect(kind('settings.md')).toBe('markdown')
    expect(kind('memo.txt')).toBe('other')
    expect(kind('Configuration.json')).toBe('json')
    expect(kind('cover.png')).toBe('image')
    expect(row(renderer, 'volume01')!.findAllByType(FileTypeIcon)).toHaveLength(0)
  })
})
