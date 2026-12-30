import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import type { ConfigForm, ConfigFormSnapshot } from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import { Button, Checkbox, IconChevronDownOutlineRegular, Input, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import type { SceneSettings, RerankSettings } from './auxiliary-config'
import type { GraphSettings } from './graph-config'
import { DEFAULT_RERANK_TIMEOUT_MS, MAX_RERANK_TIMEOUT_MS, MIN_RERANK_TIMEOUT_MS } from '@webnovel/core/retrieval-policy'
import { SelectMenu } from './select-menu'

export interface PluginConfigViewProps {
  readonly view: 'summary' | 'page'
  readonly form?: {
    readonly state: ConfigFormSnapshot<Record<string, unknown>>
    readonly mutate: ConfigForm<Record<string, unknown>>['mutate']
  } | undefined
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    pluginNavigation?: {
      openBundle(packageName: string): void
    }
  }
}

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    'plugins.bundle.config': {
      kind: 'keyed'
      scope: 'root'
      owner: PluginConfigViewProps
    }
    'plugins.row.config': {
      kind: 'keyed'
      scope: 'root'
      owner: PluginConfigViewProps
    }
  }
}

export const RETRIEVAL_BUNDLES = ['@maximus/dsh-writer-full', '@maximus/dsh-writer-retrieval'] as const

type Draft = SceneSettings & RerankSettings & GraphSettings
type Group = { readonly id: string; readonly name: string; readonly models: readonly { readonly id: string; readonly name: string }[] }
const sceneFields = ['enabled', 'provider', 'model', 'concurrency', 'timeoutMs'] as const
const rankFields = ['enabled', 'endpoint', 'model', 'apiKeyEnv', 'candidates', 'timeoutMs'] as const
const graphFields = ['enabled', 'provider', 'model', 'timeoutMs'] as const

export function ModelCard({ scope, host, kind, defaultOpen = false }: { scope: ConfigForm<Draft>; host: Context; kind: 'scenes' | 'reranking' | 'graph'; defaultOpen?: boolean }) {
  const state = useSyncExternalStore(listener => scope.subscribe(listener), () => scope.getSnapshot())
  const [draft, setDraft] = useState<Draft>({})
  const [revision, setRevision] = useState<number>()
  const [dirty, setDirty] = useState(false)
  const [open, setOpen] = useState(defaultOpen)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [key, setKey] = useState('')
  const [credential, setCredential] = useState({ configured: false, writable: true })
  const [credentialRevision, setCredentialRevision] = useState(0)
  const [groups, setGroups] = useState<readonly Group[]>([])
  const [loading, setLoading] = useState(false)
  const alive = useRef(true)
  const catalogRequest = useRef(0)
  const graph = kind === 'graph', scene = kind !== 'reranking'
  const title = graph ? 'Character relationship · Sediment extraction' : scene ? 'Hybrid search · scene recognition' : 'Hybrid search · Reorder API'
  const modelLabel = graph ? 'Map extraction model' : 'scene recognition model'
  const explanation = graph ? 'Only the archived precipitation and the entity name and alias of this book will be sent. After saving the configuration, it must still be previewed and manually enabled on each book\'s relationship page; no reliance on vectors or scene models.'
    : scene ? 'Sends the final text to the selected model with bookbin enabled, saving only the boundaries. Ordinary vector reconstruction, renaming, and model replacement reuse existing results; new chapters will no longer be recognized after closing.' : 'When querying, send questions and candidate texts to this interface; do not participate in index reconstruction. When the service fails, the original ordering is used and the reason for the downgrade is returned.'
  const ref = draft.apiKeyEnv || 'WEBNOVEL_RERANK_API_KEY'
  useEffect(() => { alive.current = true; return () => { alive.current = false; catalogRequest.current++ } }, [])
  useEffect(() => { if (!dirty && state.value) { setDraft({ ...state.value }); setRevision(state.revision) } }, [state, dirty])
  useEffect(() => {
    if (scene) return
    let valid = true
    setCredential({ configured: false, writable: true })
    void host.remote.credentials.describe([ref]).then((result: { ok: true; value: Record<string, { configured: boolean; writable: boolean }> } | { ok: false }) => {
      if (valid && result.ok) setCredential({ configured: result.value[ref]?.configured ?? false, writable: result.value[ref]?.writable ?? true })
    }).catch(() => { if (valid) setMessage('Unable to read reorder credential status') })
    const off = host.remote.$on('credentials/reference-updated', (changed: string) => { if (changed === ref) setCredentialRevision(value => value + 1) })
    return () => { valid = false; off() }
  }, [host, ref, scene, credentialRevision])
  const change = <K extends keyof Draft>(field: K, value: Draft[K]) => { setDraft(previous => ({ ...previous, [field]: value })); setDirty(true); setMessage('') }
  const catalog = async () => {
    const request = ++catalogRequest.current
    setLoading(true); setMessage('')
    try {
      type CatalogResult = { readonly ok: true; readonly value: { readonly groups: readonly Group[]; readonly failures: readonly unknown[] } } | { readonly ok: false; readonly error: { readonly message: string } }
      const models = host.get('remote:models') as { catalog?: () => Promise<CatalogResult> } | undefined
      if (typeof models?.catalog !== 'function') throw new Error('The host model directory is not available, the configured providers and models can be filled in manually')
      const response = await models.catalog()
      if (!alive.current || request !== catalogRequest.current) return
      if (!response.ok) throw new Error(response.error.message)
      const result = response.value
      setGroups(result.groups)
      if (result.failures.length) setMessage('The model list of some providers could not be obtained. You can try again or fill it in manually.')
    } catch (error) { if (alive.current && request === catalogRequest.current) setMessage(error instanceof Error ? error.message : 'Failed to read model list') }
    finally { if (alive.current && request === catalogRequest.current) setLoading(false) }
  }
  useEffect(() => {
    if (defaultOpen && scene && !groups.length && !loading) void catalog()
  }, [])
  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true); setMessage('')
    let keySaved = false
    try {
      if (!scene && key) {
        const result = await host.remote.credentials.set(ref, key)
        if (!result.ok) throw new Error('rearrange API Key Save failed')
        keySaved = true
        if (alive.current) { setKey(''); setCredentialRevision(value => value + 1) }
      }
      const accepted = await scope.mutate((graph ? graphFields : scene ? sceneFields : rankFields).map(field => draft[field] === undefined
        ? { op: 'unset' as const, path: [field] }
        : { op: 'set' as const, path: [field], value: draft[field] }), revision)
      if (!accepted) throw new Error('The configuration is not saved; please load the latest configuration and try again')
      if (alive.current) { setDirty(false); if (!defaultOpen) setOpen(false) }
    } catch (error) { if (alive.current) setMessage((keySaved ? 'API Key saved;' : '') + (error instanceof Error ? error.message : 'Failed to save settings')) }
    finally { if (alive.current) setBusy(false) }
  }
  const text = (field: 'provider' | 'model' | 'endpoint' | 'apiKeyEnv', label: string, placeholder?: string) => <label className="we-field">
    <span className="we-label">{label}</span><Input aria-label={label} value={draft[field] ?? ''} placeholder={placeholder} onChange={event => change(field, event.target.value)} />
  </label>
  const number = (field: 'concurrency' | 'timeoutMs' | 'candidates', label: string, min: number, max: number, fallback: number) => <label className="we-field">
    <span className="we-label">{label}</span><Input aria-label={label} type="number" step={1} min={min} max={max} value={draft[field] ?? fallback}
      onChange={event => change(field, event.target.value === '' ? undefined : Number(event.target.value))} />
  </label>
  const selected = draft.provider && draft.model ? JSON.stringify([draft.provider, draft.model]) : ''
  const inCatalog = groups.some(group => group.id === draft.provider && group.models.some(model => model.id === draft.model))
  if (state.status === 'unavailable') return null
  return <li className={'webnovel-embedding-card' + (open ? ' we-open' : '') + (defaultOpen ? ' we-page' : '')}>
    {!defaultOpen ? <button type="button" className="we-header" aria-expanded={open} aria-label={(open ? 'close' : 'Expand') + 'settings: ' + title}
      onClick={() => { setOpen(value => !value); if (!open && scene && !groups.length && !loading) void catalog() }}>
      <span className="we-head-text"><span className="we-title">{title}</span><span className="we-description">{graph ? 'Extract auxiliary relationships with original text basis from archived precipitation.' : scene ? 'Reuse the configured chat model, identify and cache scene boundaries once per chapter.' : 'Reorder a small number of text candidates to improve the visibility of relevant segments.'}</span></span>
      {dirty ? <Tag tone="warning" className="we-tag">not saved</Tag> : null}<IconChevronDownOutlineRegular className="we-chevron" />
    </button> : null}
    {open ? <form className="we-body" onSubmit={event => void save(event)}><fieldset className="we-fieldset" disabled={busy || state.status !== 'ready' || !state.writable}>
      <Checkbox className="we-check" checked={draft.enabled ?? false} onChange={checked => change('enabled', checked)} label={graph ? 'Provide map extraction model' : scene ? 'Enable background scene recognition' : 'Enable query reordering'} />
      <p className="we-hint">{explanation}</p>
      <div className="we-fields">{scene ? <>
        <div className="we-field"><span className="we-label">{modelLabel}</span><SelectMenu label={modelLabel} value={selected} disabled={busy || !state.writable} onChange={value => {
          if (!value) return
          const [provider, model] = JSON.parse(value) as [string, string]
          setDraft(previous => ({ ...previous, provider, model })); setDirty(true); setMessage('')
        }} options={[{ value: '', label: 'Please select a host model' }, ...(selected && !inCatalog ? [{ value: selected, label: `${draft.provider} / ${draft.model}` }] : []),
          ...groups.flatMap(group => group.models.map(model => ({ value: JSON.stringify([group.id, model.id]), label: `${group.name} / ${model.name}` })))]} /></div>
        <Button variant="outline" size="sm" className="we-discard we-inline-btn" disabled={loading} onClick={() => { void catalog() }}>{loading ? 'Reading...' : 'Refresh host model list'}</Button>
        {!graph ? number('concurrency', 'Number of concurrent scenarios', 1, 8, 2) : null}
        <p className="we-hint">The output length inherits the host model settings; completed results are retained after request failure or timeout.</p>
      </> : <>
        {text('endpoint', 'Full rearrangement of interface addresses', 'https://api.example.com/v1/rerank')}
        {text('model', 'reordering model')}
        {number('candidates', 'Number of rearrangement candidates', 1, 200, 40)}
        <label className="we-field"><span className="we-label">Rescheduling wait time (seconds)</span>
          <Input aria-label="Rescheduling wait time (seconds)" type="number" min={MIN_RERANK_TIMEOUT_MS / 1000} max={MAX_RERANK_TIMEOUT_MS / 1000} step={0.001}
            value={(draft.timeoutMs ?? DEFAULT_RERANK_TIMEOUT_MS) / 1000}
            onChange={event => change('timeoutMs', event.target.value === '' ? undefined : Math.round(Number(event.target.value) * 1000))} />
          <span className="we-hint">Default {DEFAULT_RERANK_TIMEOUT_MS / 1000}  seconds,mostlong {MAX_RERANK_TIMEOUT_MS / 1000}  seconds;SupertimeafterUseoriginalsort.</span>
        </label>
        <label className="we-field"><span className="we-label">rearrange API Key {credential.configured ? '(configured)' : '(not configured)'}</span>
          <Input aria-label="rearrange API Key" type="password" autoComplete="off" value={key} disabled={!credential.writable} placeholder={credential.configured ? 'Leave blank to keep the existing key' : ''}
            onChange={event => { setKey(event.target.value); setDirty(true) }} /><span className="we-hint">by DSH Credentialsservicesave,OrdinaryConfigurationonlyReserveQuote.</span></label>
      </>}</div>
      <details className="we-advanced"><summary className="we-summary">Advanced settings</summary><div className="we-fields">
        {scene ? <>{text('provider', 'Hosting provider routing')}{text('model', graph ? 'Graph model identification' : 'Scene model identification')}</> : text('apiKeyEnv', 'Rearrange credential reference names', 'WEBNOVEL_RERANK_API_KEY')}
        {scene ? number('timeoutMs', graph ? 'Map request timeout (milliseconds)' : 'Scene request timeout (milliseconds)', 100, 180_000, 60_000) : null}
      </div></details>
      <div className="we-actions">{message ? <p className="we-error" role="status">{message}</p> : null}
        <Button variant="outline" size="sm" className="we-discard" disabled={!dirty} onClick={() => { setDirty(false); setDraft({ ...state.value }); setRevision(state.revision); setKey(''); setMessage('') }}>Discard changes</Button>
        <Button variant="primary" size="sm" type="submit" className="we-save" disabled={!dirty}>{busy ? 'Saving...' : 'save'}</Button>
      </div>
      {dirty && revision !== state.revision ? <p className="we-hint" role="status">The configuration has been updated elsewhere; discard the current changes and load the latest configuration.</p> : null}
    </fieldset></form> : null}
  </li>
}

export function installAuxiliaryCards(host: Context): void {
  const scenes = host.configForms.get<Draft>('webnovel-scenes')
  const reranking = host.configForms.get<Draft>('webnovel-reranking')
  const graph = host.configForms.get<Draft>('webnovel-graph')
  host.slots.inject('plugins.row.config', () => RETRIEVAL_BUNDLES.flatMap(bundle => [
    host.slots.register({ name: 'plugins.row.config', key: `${bundle}#webnovel-graph` }, ({ view }: PluginConfigViewProps) =>
      view === 'summary' ? 'Extract auxiliary relationships with original text basis from archived precipitation; enable them individually on the relationship page of each book.'
        : <div className="webnovel-embedding-section"><ul className="we-list"><ModelCard host={host} scope={graph} kind="graph" defaultOpen /></ul></div>),
    host.slots.register({ name: 'plugins.row.config', key: `${bundle}#webnovel-scenes` }, ({ view }: PluginConfigViewProps) =>
      view === 'summary'
        ? 'Reuse the configured chat model, identify and cache scene boundaries once per chapter.'
        : <div className="webnovel-embedding-section"><ul className="we-list"><ModelCard host={host} scope={scenes} kind="scenes" defaultOpen /></ul></div>),
    host.slots.register({ name: 'plugins.row.config', key: `${bundle}#webnovel-reranking` }, ({ view }: PluginConfigViewProps) =>
      view === 'summary'
        ? 'Reorder a small number of text candidates to improve the visibility of relevant segments.'
        : <div className="webnovel-embedding-section"><ul className="we-list"><ModelCard host={host} scope={reranking} kind="reranking" defaultOpen /></ul></div>),
  ]))
}
