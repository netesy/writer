import React, { type ComponentType } from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DocumentPreviewRegistry } from '@deepseek-ai/dsh-client-ui-sidebar-documentpreview/src/client/document/registry.ts'
import { absoluteFileAddress, parseFileAddress, sessionFileAddress } from '@deepseek-ai/dsh-util-workspace-path'
import type { ClientHost } from '../src/client/host'
import { installNativeDocuments } from '../src/client/native-documents'
import { createEditorStore, fileKey } from '../src/client/store'
import { callStudy } from '../src/client/api'

vi.mock('../src/client/api', () => ({ callStudy: vi.fn() }))
// Exercise DSH's actual registration and suffix ordering without starting the shell's Zustand runtime.
vi.mock('@deepseek-ai/dsh-client-store', () => ({ notifySubscribers: vi.fn() }))
vi.mock('../src/client/editor', () => ({
  EditorPanel: ({ plainText }: { plainText: boolean }) => plainText ? 'Plain text editing' : 'Study editor',
}))

const body = 'sidebar.right.tab.document'
const title = 'sidebar.right.pane.tab.title'
const plugin = '@deepseek-ai/dsh-client-ui-sidebar-documentpreview'
const markdown = plugin + '/markdown'
const plain = plugin + '/text'
const editor = '@linfengqaqtat/dsh-writer/editor'
const file = {
  ref: { space: 'book:demo', path: 'Chapter.md' }, owner: 'Demo', name: 'Chapter.md',
  absolutePath: 'D:\\book warehouse\\Chapter.md', body: 'Saved text', hash: 'old', version: 1,
}
const address = sessionFileAddress('s', file.absolutePath)
const content = { kind: 'text', text: '---\nversion: 1\n---\nSaved text\n~~~yaml\nChapter: 1\n~~~', eof: true, pages: [] }
const renderers: ReactTestRenderer[] = []
afterEach(async () => {
  await act(async () => { for (const renderer of renderers.splice(0)) renderer.unmount() })
  vi.resetAllMocks()
})

function fixture() {
  const store = createEditorStore()
  const native = vi.fn(({ content }) => content.text)
  const registry = new DocumentPreviewRegistry()
  registry.register({ id: markdown, extensions: ['md', 'markdown'], priority: 'builtin', title: () => 'Markdown', loading: 'text-pages', wrap: false })
  const components = new Map<string, ComponentType<object>>()
  const textStore = {}
  const dispose: (() => void)[] = []
  const get = (name: string) => name === 'documentPreviews' ? registry : undefined
  const host = {
    get,
    inject(names: string[], install: (scope: object) => void) {
      expect(names).toEqual(['documentPreviews'])
      install({ slots: this.slots, get, documentPreviews: registry, effect: (run: () => () => void) => { dispose.push(run()) } })
    },
    slots: {
      entries: (name: string) => name === title ? [{ options: { key: plugin }, component: () => null }]
        : name === 'sidebar.right.pane.tab' ? [{ options: { key: plugin }, store: textStore }]
        : [markdown, plain].map(key => ({ options: { key }, component: native, locale: 'documentMarkdown' })),
      register: ({ name, key, store }: { name: string; key: string; store?: object }, component: ComponentType<object>) => {
        if (name === title) expect(store).toBe(textStore)
        components.set(name + key, component)
        return () => components.delete(name + key)
      },
      inject: (_: string, install: () => () => void) => { dispose.push(install()) },
    },
    effect() {},
  } as unknown as ClientHost
  installNativeDocuments(host, store, {} as never, {} as never, {} as never)
  const openResource = vi.fn()
  let sequence = 0
  async function mount(resourceAddress = address, { visible = true, started = true } = {}) {
    const id = 'tab-' + ++sequence
    const signal = new AbortController().signal
    const actions = { openResource }
    const useTabInfo = () => ({ tab: { id, contentId: resourceAddress, visible, signal, actions } })
    const path = parseFileAddress(resourceAddress)!.path
    const useResource = () => ({ value: { absolutePath: path.replace(/\//g, '\\'), version: '1' } })
    const props = { useTabInfo, content, resourceAddress, useResource }
    const defaultViewer = registry.candidates(path)[0]?.id ?? plain
    let setViewer!: (key: string) => void
    const selected = vi.fn((tabId: string, key: string) => {
      expect(tabId).toBe(id)
      setViewer(key)
    })
    function Tab() {
      const [rendererId, select] = React.useState<string>()
      setViewer = select
      const byTab = started ? { [id]: { mode: 'text-pages', rendererId } } : {}
      const useStore = (get: (state: object) => unknown) => get({ byTab })
      const Body = components.get(body + (rendererId ?? defaultViewer)) ?? native
      return React.createElement(React.Fragment, null,
        React.createElement(components.get(title + plugin)!, { ...props, useStore, actions: { selected } }),
        started && React.createElement(Body, props))
    }
    let renderer!: ReactTestRenderer
    await act(async () => {
      renderer = create(React.createElement(Tab))
    })
    renderers.push(renderer)
    return {
      selected,
      text: () => JSON.stringify(renderer.toJSON()),
      select: (key: string) => act(async () => { selected(id, key) }),
      start: () => act(async () => { started = true; renderer.update(React.createElement(Tab)) }),
      show: () => act(async () => { visible = true; renderer.update(React.createElement(Tab)) }),
    }
  }
  return { store, native, mount, openResource, components, registry, dispose: () => dispose.reverse().forEach(off => off()) }
}

describe('The original version of the study document Markdown Preview', () => {
  it('Keep built-in Markdown,Open methodAppendedit mode,UninstallCancelmenuandrenderingdevice', () => {
    const f = fixture()
    for (const path of ['Chapter.md', 'Chapter.markdown', 'README.MD']) {
      const viewers = f.registry.candidates(path)
      expect(viewers.map(viewer => viewer.id)).toEqual([markdown, editor])
      expect(viewers.map(viewer => viewer.title())).toEqual(['Markdown', 'edit mode'])
      expect(viewers[1]).toMatchObject({ priority: 'builtin', loading: 'text-pages' })
    }
    expect(f.registry.candidates('Notes.txt')).toHaveLength(0)
    expect(f.components.has(body + '.action' + markdown)).toBe(false)
    expect(f.components.has(body + markdown)).toBe(false)
    expect(f.components.has(body + editor)).toBe(true)
    f.dispose()
    expect(f.registry.candidates('Chapter.md').map(viewer => viewer.id)).toEqual([markdown])
    expect(f.components.size).toBe(0)
  })

  it('Edit mode is automatically selected only when native reading is started and the label is visible, and the user\'s manual selection is retained.', async () => {
    const f = fixture()
    f.store.receive('s', file)
    vi.mocked(callStudy).mockResolvedValue(file)
    const tab = await f.mount(address, { visible: false, started: false })
    await tab.show()
    expect(tab.selected).not.toHaveBeenCalled()
    await tab.start()
    expect(tab.selected).toHaveBeenCalledExactlyOnceWith('tab-1', editor)
    const hidden = await f.mount(address, { visible: false })
    expect(hidden.selected).not.toHaveBeenCalled()
    await hidden.select(markdown)
    await hidden.show()
    expect(hidden.selected).toHaveBeenCalledExactlyOnceWith('tab-2', markdown)
    expect(hidden.text()).toContain('Saved text')
  })

  it('When the study room recognition is late, the user\'s selected items cannot be retrieved. Markdown', async () => {
    const f = fixture()
    const pending = Promise.withResolvers<unknown>()
    vi.mocked(callStudy).mockReturnValueOnce(pending.promise)
    const tab = await f.mount()
    expect(callStudy).toHaveBeenCalledTimes(1)
    await tab.select(markdown)
    await act(async () => { pending.resolve(file); await pending.promise })
    expect(tab.selected).toHaveBeenCalledExactlyOnceWith('tab-1', markdown)
    expect(tab.text()).toContain('Saved text')
  })

  it('onlyswitchcurrentlabel,originalsealed and forwarded DSH ofsavedcontent,round tripNot coveredModifyortriggersave', async () => {
    const f = fixture()
    vi.mocked(callStudy).mockResolvedValue(file)
    const first = await f.mount(), second = await f.mount()
    const key = fileKey(file.ref)
    await act(async () => { f.store.updateBuffer('s', key, { text: 'Not written to disk' }) })
    expect(first.text()).toContain('Study editor')
    expect(first.text()).toContain('Changes not saved')
    f.native.mockClear()
    await first.select(markdown)
    expect(first.text()).toContain('Changes not saved')
    expect(first.text()).toContain('Saved text')
    expect(first.text()).not.toContain('Not written to disk')
    expect(f.native.mock.calls.at(-1)?.[0].content).toBe(content)
    expect(second.text()).toContain('Study editor')
    await first.select(plain)
    expect(first.text()).toContain('version: 1')
    expect(first.text()).toContain('~~~yaml')
    expect(first.text()).not.toContain('Plain text editing')
    await first.select(editor)
    expect(first.text()).toContain('Study editor')
    expect(f.store.get('s').buffers[key]?.text).toBe('Not written to disk')
    expect(vi.mocked(callStudy).mock.calls.every(([, method]) => method === 'resolve')).toBe(true)
    expect(f.openResource).not.toHaveBeenCalled()
  })

  it('When saving the numbered draft, switch to the native preview, and the tags will still follow the newly generated draft.', async () => {
    const f = fixture()
    vi.mocked(callStudy).mockResolvedValue(file)
    const tab = await f.mount()
    const key = fileKey(file.ref)
    const next = { ...file, ref: { ...file.ref, path: 'manuscript2.md' }, absolutePath: 'D:\\book warehouse\\manuscript2.md', body: 'NewManuscript' }
    const pending = Promise.withResolvers<unknown>()
    vi.mocked(callStudy).mockReturnValueOnce(pending.promise)
    let saving!: Promise<void>
    await act(async () => {
      f.store.updateBuffer('s', key, { text: next.body })
      saving = f.store.save('s', key)
    })
    await tab.select(markdown)
    expect(tab.text()).toContain('Saved text')
    await act(async () => {
      pending.resolve({ changed: true, document: next })
      await saving
    })
    expect(f.openResource).toHaveBeenCalledExactlyOnceWith(sessionFileAddress('s', next.absolutePath), { replaceTab: true })
    expect(f.store.get('s').buffers[fileKey(next.ref)]?.text).toBe(next.body)
  })

  it('Documents not claimed by another session will use native components by default.', async () => {
    const f = fixture()
    f.store.receive('s', file)
    vi.mocked(callStudy).mockResolvedValue(null)
    const ordinary = await f.mount(sessionFileAddress('other', file.absolutePath))
    expect(ordinary.selected).not.toHaveBeenCalled()
    expect(ordinary.text()).toContain('Saved text')
    await ordinary.select(editor)
    expect(ordinary.text()).toContain('Saved text')
    expect(ordinary.text()).not.toContain('Study editor')
    expect(f.native.mock.calls.at(-1)?.[0].content).toBe(content)
    expect(f.openResource).not.toHaveBeenCalled()
  })

  it('study room .txt StillbyOriginal textBenEditorProcess,Nochooseuse Markdown edit mode', async () => {
    const f = fixture()
    const note = { ...file, name: 'memo.txt', ref: { ...file.ref, path: 'memo.txt' }, absolutePath: 'D:\\book warehouse\\memo.txt' }
    vi.mocked(callStudy).mockResolvedValue(note)
    const tab = await f.mount(sessionFileAddress('s', note.absolutePath))
    expect(tab.selected).not.toHaveBeenCalled()
    expect(tab.text()).toContain('Plain text editing')
  })

  it('Remote hosts and non-session addresses with the same path do not check the local study room, do not mark dirty status, and do not replace labels.', async () => {
    const f = fixture()
    f.store.receive('s', file)
    f.store.updateBuffer('s', fileKey(file.ref), { text: 'local modification' })
    for (const target of [sessionFileAddress('s', file.absolutePath, 'remote'), absoluteFileAddress(file.absolutePath)]) {
      const remote = await f.mount(target)
      expect(remote.selected).not.toHaveBeenCalled()
      expect(remote.text()).not.toContain('Changes not saved')
      expect(remote.text()).toContain('Saved text')
      await remote.select(editor)
      expect(remote.text()).not.toContain('Changes not saved')
      expect(remote.text()).toContain('Saved text')
    }
    expect(callStudy).not.toHaveBeenCalled()
    expect(f.openResource).not.toHaveBeenCalled()
  })
})
