import React from 'react'
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context, Service } from '@deepseek-ai/cordis'
import type { ConfigForm, ConfigFormSnapshot } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { PluginConfigViewProps } from '../src/auxiliary-client'
import { apply } from '../src/client'

type RegisteredRow = (props: PluginConfigViewProps) => React.ReactNode
type RegisteredFooter = () => React.ReactNode

function text(node: ReactTestInstance): string {
  return node.children.map(child => typeof child === 'string' ? child : text(child)).join('')
}

function createScope<T extends Record<string, unknown>>(initial: T, writable = true) {
  let snapshot: ConfigFormSnapshot<T> = {
    status: 'ready',
    value: initial,
    revision: 1,
    writable,
  }
  const listeners = new Set<() => void>()
  let mutateResult = true
  let mutateError: Error | undefined
  const mutations: Array<{ ops: readonly unknown[]; revision: number | undefined }> = []
  const scope = {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    mutate: vi.fn(async (ops: readonly unknown[], revision?: number) => {
      mutations.push({ ops, revision })
      if (mutateError) throw mutateError
      if (!mutateResult) return false
      const next: Record<string, unknown> = { ...(snapshot.value ?? {}) }
      for (const op of ops as Array<{ op: 'set' | 'unset'; path: readonly string[]; value?: unknown }>) {
        const key = op.path[0]!
        if (op.op === 'unset') delete next[key]
        else next[key] = op.value
      }
      snapshot = { ...snapshot, value: next as T, revision: (snapshot.revision ?? 0) + 1 }
      for (const listener of listeners) listener()
      return true
    }),
    setExternal(value: T, revision: number) {
      snapshot = { ...snapshot, value, revision }
      for (const listener of listeners) listener()
    },
    setMutateOutcome(options: { ok?: boolean; error?: Error }) {
      mutateResult = options.ok ?? true
      mutateError = options.error
    },
    mutations,
  }
  return scope as unknown as ConfigForm<T> & typeof scope
}

const renderers: ReactTestRenderer[] = []
afterEach(async () => {
  await act(async () => {
    for (const renderer of renderers.splice(0)) renderer.unmount()
  })
})

function setupHost(options?: {
  packages?: readonly { name: string; rows?: readonly { rowId: string }[] }[]
}) {
  const rowConfigs = new Map<string, RegisteredRow>()
  const footers = new Map<string, RegisteredFooter>()
  const scopes = {
    'webnovel-embeddings': createScope({ enabled: false, protocol: 'openai-compatible', baseURL: 'https://api.example.com/v1', model: 'bge-m3', dimensions: 1024 }),
    'webnovel-scenes': createScope({ enabled: false, provider: 'deepseek', model: 'deepseek-chat', concurrency: 2 }),
    'webnovel-reranking': createScope({ enabled: false, endpoint: 'https://api.example.com/v1/rerank', model: 'bge-reranker-v2-m3', candidates: 40, timeoutMs: 30_000 }),
    'webnovel-graph': createScope({ enabled: false, provider: 'deepseek', model: 'deepseek-chat' }),
  }
  const openBundle = vi.fn()
  const setView = vi.fn()
  const setCredential = vi.fn(async () => ({ ok: true as const }))
  const describeCredential = vi.fn(async (refs: readonly string[]) => ({
    ok: true as const,
    value: Object.fromEntries(refs.map(ref => [ref, { configured: true, writable: true }])),
  }))
  const modelsCatalog = vi.fn(async () => ({
    ok: true as const,
    value: { groups: [{ id: 'deepseek', name: 'DeepSeek', models: [{ id: 'deepseek-chat', name: 'DeepSeek Chat' }] }], failures: [] },
  }))
  const host = {
    effect(fn: () => unknown) {
      fn()
      return () => {}
    },
    get(name: string) {
      if (name === 'pluginNavigation') return { openBundle }
      if (name === 'remote:models') return { catalog: modelsCatalog }
      return undefined
    },
    configForms: {
      get: (ns: keyof typeof scopes) => scopes[ns],
    },
    pluginNavigation: { openBundle },
    remote: {
      $on: () => () => {},
      credentials: {
        describe: describeCredential,
        set: setCredential,
      },
    },
    slots: {
      entries(slotName: string) {
        if (slotName !== 'main') return []
        return [{
          options: { key: 'plugins' },
          inject: () => ({
            ensure: vi.fn(async () => {}),
            hooks: {
              pluginManager: {
                getSnapshot: () => ({ status: 'ready', packages: options?.packages ?? [{ name: '@linfengqaqtat/dsh-writer-full', installed: true, rows: [{ rowId: 'webnovel-embeddings' }, { rowId: 'webnovel-scenes' }, { rowId: 'webnovel-reranking' }] }] }),
              },
            },
          }),
          store: { create: () => ({ actions: { setView } }) },
        }]
      },
      inject(_name: string, fn: () => unknown) {
        fn()
        return () => {}
      },
      register(reg: { name: string; key?: string; id?: string }, component: unknown) {
        if (reg.name === 'plugins.row.config' && reg.key) rowConfigs.set(reg.key, component as RegisteredRow)
        if (reg.name === 'settings.models.footer' && reg.id) footers.set(reg.id, component as RegisteredFooter)
        return () => {}
      },
    },
  }
  apply(host as unknown as Context)
  return { host, rowConfigs, footers, scopes, openBundle, setView, setCredential, modelsCatalog }
}

describe('Retrieve enhanced plug-in management page configuration and model settings page light prompts', () => {
  it('directly from remote:models.catalog Read the host model directory', async () => {
    const modern = setupHost()
    const ModernPage = modern.rowConfigs.get('@linfengqaqtat/dsh-writer-full#webnovel-scenes')!
    let r1!: ReactTestRenderer
    await act(async () => { r1 = create(React.createElement(ModernPage, { view: 'page' })) })
    renderers.push(r1)
    expect(modern.modelsCatalog).toHaveBeenCalledTimes(1)
  })
  it('The graph and scene settings only display the model and timeout, but do not display the amount field.', async () => {
    const { rowConfigs } = setupHost()
    for (const kind of ['graph', 'scenes']) {
      const Page = rowConfigs.get('@linfengqaqtat/dsh-writer-full#webnovel-' + kind)!
      let renderer!: ReactTestRenderer
      await act(async () => { renderer = create(React.createElement(Page, { view: 'page' })) })
      renderers.push(renderer)
      const labels = renderer.root.findAllByType('input').map(node => node.props['aria-label'])
      expect(labels).not.toContain('Single output token upper limit')
      expect(labels).not.toContain('Maximum number of complete characters entered at a time')
      expect(labels).not.toContain('Single chapter input character budget')
      expect(labels).toContain(kind === 'graph' ? 'Map request timeout (milliseconds)' : 'Scene request timeout (milliseconds)')
      expect(text(renderer.root)).toContain('The output length inherits the host model settings')
    }
  })
  it('Double package key registration four items plugins.row.config,support summary with page view,andin settings.models.footer Provide light tips and jump buttons', async () => {
    const { rowConfigs, footers, openBundle } = setupHost({
      packages: [{ name: '@linfengqaqtat/dsh-writer-retrieval', rows: [{ rowId: 'webnovel-embeddings' }, { rowId: 'webnovel-scenes' }, { rowId: 'webnovel-reranking' }] }],
    })
    const expectedKeys = [
      '@linfengqaqtat/dsh-writer-full#webnovel-embeddings',
      '@linfengqaqtat/dsh-writer-retrieval#webnovel-embeddings',
      '@linfengqaqtat/dsh-writer-full#webnovel-scenes',
      '@linfengqaqtat/dsh-writer-retrieval#webnovel-scenes',
      '@linfengqaqtat/dsh-writer-full#webnovel-reranking',
      '@linfengqaqtat/dsh-writer-retrieval#webnovel-reranking',
      '@linfengqaqtat/dsh-writer-full#webnovel-graph',
      '@linfengqaqtat/dsh-writer-retrieval#webnovel-graph',
    ]
    expect([...rowConfigs.keys()].sort()).toEqual([...expectedKeys].sort())
    expect(rowConfigs.get('@linfengqaqtat/dsh-writer-full#webnovel-embeddings')!({ view: 'summary' })).toBe('Configure the interface, vector model, and dimensions used by hybrid retrieval.')
    expect(rowConfigs.get('@linfengqaqtat/dsh-writer-full#webnovel-scenes')!({ view: 'summary' })).toBe('Reuse the configured chat model, identify and cache scene boundaries once per chapter.')
    expect(rowConfigs.get('@linfengqaqtat/dsh-writer-full#webnovel-reranking')!({ view: 'summary' })).toBe('Reorder a small number of text candidates to improve the visibility of relevant segments.')
    expect(rowConfigs.get('@linfengqaqtat/dsh-writer-full#webnovel-graph')!({ view: 'summary' })).toContain('Each book\'s relationship page is enabled individually')

    expect([...footers.keys()]).toEqual(['webnovel-embeddings'])
    const Footer = footers.get('webnovel-embeddings')!
    let footerRenderer!: ReactTestRenderer
    await act(async () => {
      footerRenderer = create(React.createElement(Footer))
    })
    renderers.push(footerRenderer)
    expect(text(footerRenderer.root)).toContain('Migrated to plugin management page')
    expect(footerRenderer.root.findAllByType('form')).toHaveLength(0)
    const jumpBtn = footerRenderer.root.findAllByType('button').find(btn => text(btn) === 'Go to the plugin page settings')!
    await act(async () => {
      jumpBtn.props.onClick()
    })
    expect(openBundle).toHaveBeenCalledWith('@linfengqaqtat/dsh-writer-retrieval')
  })

  it('When the plug-in page list is not loaded, first optimistically open the full version. After loading, change to the actually installed retrieval package and open the row configuration page.', async () => {
    const { openPluginTarget } = await import('../src/plugin-nav')
    let snapshot: { status: string; packages: { name: string; installed: boolean; rows: { rowId: string }[] }[] } = { status: 'idle', packages: [] }
    const listeners = new Set<() => void>()
    const openBundle = vi.fn(), setView = vi.fn(), ensure = vi.fn()
    const host = {
      get: (name: string) => name === 'pluginNavigation' ? { openBundle } : undefined,
      pluginNavigation: { openBundle },
      slots: { entries: () => [{
        options: { key: 'plugins' },
        inject: () => ({ ensure, hooks: { pluginManager: { getSnapshot: () => snapshot, subscribe: (fn: () => void) => { listeners.add(fn); return () => listeners.delete(fn) } } } }),
        store: { create: () => ({ actions: { setView } }) },
      }] },
    }
    const opened = openPluginTarget(host as unknown as Context, ['@linfengqaqtat/dsh-writer-full', '@linfengqaqtat/dsh-writer-retrieval'], 'webnovel-embeddings')
    expect(opened).toBe('@linfengqaqtat/dsh-writer-full')
    expect(ensure).toHaveBeenCalled()
    snapshot = { status: 'ready', packages: [{ name: '@linfengqaqtat/dsh-writer-retrieval', installed: true, rows: [{ rowId: 'webnovel-embeddings' }] }] }
    for (const listener of [...listeners]) listener()
    expect(openBundle).toHaveBeenLastCalledWith('@linfengqaqtat/dsh-writer-retrieval')
    expect(setView).toHaveBeenLastCalledWith({ kind: 'row', name: '@linfengqaqtat/dsh-writer-retrieval', rowId: 'webnovel-embeddings' })
    expect(listeners.size).toBe(0)
  })

  it('plugins.row.config PageviewDefaultExpandform,supportsaveConfigurationwithCredentials,conflictTipsandfailedReservedraft', async () => {
    const { rowConfigs, scopes, setCredential } = setupHost()
    const RowPage = rowConfigs.get('@linfengqaqtat/dsh-writer-full#webnovel-embeddings')!
    let renderer!: ReactTestRenderer
    await act(async () => {
      renderer = create(React.createElement(RowPage, { view: 'page' }))
    })
    renderers.push(renderer)

    // Default open in page view
    expect(renderer.root.findAllByType('form')).toHaveLength(1)
    const protocolTab = renderer.root.findAllByType('button').find(btn => btn.props.role === 'tab' && text(btn) === 'Gemini Native')!
    await act(async () => {
      protocolTab.props.onClick()
    })
    const keyInput = renderer.root.findAllByType('input').find(input => input.props['aria-label'] === 'API Key')!
    await act(async () => {
      keyInput.props.onChange({ target: { value: 'sk-test-secret' } })
    })

    // External revision update while dirty shows conflict warning
    await act(async () => {
      scopes['webnovel-embeddings'].setExternal(
        { enabled: false, protocol: 'openai-compatible', baseURL: 'https://api.example.com/v1', model: 'bge-m3', dimensions: 1024 },
        2,
      )
    })
    expect(text(renderer.root)).toContain('Configuration has been updated elsewhere')

    // Rejected mutation keeps dirty draft and reports notice
    scopes['webnovel-embeddings'].setMutateOutcome({ ok: false })
    const form = renderer.root.findByType('form')
    await act(async () => {
      await form.props.onSubmit({ preventDefault() {} })
    })
    expect(setCredential).toHaveBeenCalledWith('WEBNOVEL_EMBEDDING_API_KEY', 'sk-test-secret')
    expect(text(renderer.root)).toContain('API Key saved;Configurationnot saved;pleaseLoadLatestConfigurationafterTry again')

    // Discard reloads latest revision, then save succeeds
    const discardBtn = renderer.root.findAllByType('button').find(btn => text(btn) === 'Discard changes')!
    await act(async () => {
      discardBtn.props.onClick()
    })
    expect(text(renderer.root)).not.toContain('Configuration has been updated elsewhere')

    scopes['webnovel-embeddings'].setMutateOutcome({ ok: true })
    await act(async () => {
      protocolTab.props.onClick()
    })
    await act(async () => {
      await renderer.root.findByType('form').props.onSubmit({ preventDefault() {} })
    })
    expect(scopes['webnovel-embeddings'].getSnapshot().value?.protocol).toBe('gemini-native')
    const saveBtn = renderer.root.findAllByType('button').find(btn => text(btn) === 'save')!
    expect(saveBtn.props.disabled).toBe(true)
  })

  it('true Cordis Context unbundle remote:models afterRefresh host model listGraceful downgrade,Don\'t throw without inject', async () => {
    const { ModelCard } = await import('../src/auxiliary-client')
    const ctx = new Context()
    class RemoteService extends Service {
      constructor(c: Context) { super(c, 'remote') }
      $on() { return () => {} }
    }
    class ModelsService extends Service {
      constructor(c: Context) { super(c, 'remote:models') }
      async catalog() { return { ok: true as const, value: { groups: [], failures: [] } } }
    }
    await ctx.plugin(RemoteService).await()
    const modelsFiber = ctx.plugin(ModelsService)
    await modelsFiber.await()
    await modelsFiber.dispose()
    const scope = createScope({ enabled: false, provider: '', model: '', concurrency: 2 })
    let renderer!: ReactTestRenderer
    try {
      await act(async () => {
        renderer = create(React.createElement(ModelCard, { scope, host: ctx, kind: 'scenes', defaultOpen: true }))
      })
      renderers.push(renderer)
      const refreshBtn = renderer.root.findAllByType('button').find(btn => text(btn) === 'Refresh host model list')!
      await act(async () => {
        await refreshBtn.props.onClick()
      })
      expect(text(renderer.root)).toContain('Host model directory is unavailable')
      expect(text(renderer.root)).not.toContain('without inject')
    } finally {
      await ctx.fiber.dispose()
    }
  })
})
