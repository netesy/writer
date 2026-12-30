import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import type { ConfigForm } from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings-models/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import { Button, Checkbox, IconChevronDownOutlineRegular, Input, SegmentedControl, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import type { EmbeddingSettings } from './config'
import css from './client.css'
import { dimensionGuidance, shouldSendDimensions, type EmbeddingModelOption } from './models'
import { MODEL_DIMENSIONS } from './model-dimensions'
import { installAuxiliaryCards, RETRIEVAL_BUNDLES, type PluginConfigViewProps } from './auxiliary-client'
import { openPluginTarget } from './plugin-nav'
import { SelectMenu } from './select-menu'

const NS = 'webnovel-embeddings'
const DEFAULT_REF = 'WEBNOVEL_EMBEDDING_API_KEY'
const FIELDS = ['enabled', 'protocol', 'baseURL', 'model', 'dimensions', 'apiKeyEnv', 'batchSize', 'timeoutMs', 'maxRetries', 'sendDimensions', 'documentPrefix', 'queryPrefix', 'geminiTaskMode'] as const
export const inject = ['slots', 'configForms', 'remote', 'remote:credentials']

/** Open the retrieval bundle (meta or standalone) on the Plugins page, optionally on one row's configuration. */
export function openRetrievalPluginSettings(host: Context, rowId?: string): string {
  const name = openPluginTarget(host, RETRIEVAL_BUNDLES, rowId)
  if (rowId || typeof document === 'undefined') return name
  let stopped = false
  let timeout: ReturnType<typeof setTimeout> | undefined
  const observer = new MutationObserver(() => locate())
  const stop = () => { stopped = true; observer.disconnect(); if (timeout) clearTimeout(timeout) }
  const locate = () => {
    if (stopped) return
    const rows = RETRIEVAL_BUNDLES.map(bundle => document.querySelector<HTMLElement>(`[data-plugin-detail="${bundle}"] [data-plugin-rows]`)).find(Boolean)
    if (!rows) return
    rows.scrollIntoView({ block: 'start', behavior: 'auto' })
    stop()
  }
  observer.observe(document.body, { childList: true, subtree: true })
  timeout = setTimeout(stop, 10_000)
  host.effect(() => stop, 'webnovel: retrieval settings location')
  locate()
  return name
}

export function EmbeddingCard({ scope, host, defaultOpen = false }: { scope: ConfigForm<EmbeddingSettings>; host: Context; defaultOpen?: boolean }) {
  const state = useSyncExternalStore(listener => scope.subscribe(listener), () => scope.getSnapshot())
  const [draft, setDraft] = useState<EmbeddingSettings>({})
  const [revision, setRevision] = useState<number>()
  const [dirty, setDirty] = useState(false)
  const [key, setKey] = useState('')
  const [credential, setCredential] = useState({ configured: false, writable: true })
  const [credentialRefresh, setCredentialRefresh] = useState(0)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [open, setOpen] = useState(defaultOpen)
  const alive = useRef(true)
  const [models, setModels] = useState<EmbeddingModelOption[]>([])
  const [discovering, setDiscovering] = useState(false)
  const discovery = useRef<AbortController | undefined>(undefined)
  const dimensionEdited = useRef(false)
  const selected = models.find(model => model.id === draft.model)
  const guidance = dimensionGuidance(draft.model ?? '', selected)
  const preset = guidance.preset
  const dimensionOptions = guidance.options
  const invalidateDiscovery = () => { discovery.current?.abort(); discovery.current = undefined; setDiscovering(false) }
  useEffect(() => () => discovery.current?.abort(), [])
  const discover = async (action: 'models' | 'dimensions') => {
    invalidateDiscovery()
    const controller = new AbortController(); discovery.current = controller
    setDiscovering(true); setNotice('')
    try {
      const response = await fetch('/api/webnovel/embeddings', {
        method: 'POST', credentials: 'same-origin', signal: controller.signal,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, protocol: draft.protocol ?? 'openai-compatible', baseURL: draft.baseURL, model: draft.model, apiKeyEnv: ref, apiKey: key }),
      })
      if (!response.ok) {
        const result = await response.json().catch(() => undefined)
        throw new Error(result?.error ?? `Interface query failed(HTTP ${response.status})`)
      }
      const result = await response.json()
      if (controller.signal.aborted || !alive.current) return
      if (!result.ok) throw new Error(result.error ?? 'Interface query failed')
      if (action === 'models') {
        const options = result.value.models as EmbeddingModelOption[]
        setModels(options)
        const option = options.find(item => item.id === draft.model)
        if (!dimensionEdited.current && option) {
          const next = dimensionGuidance(draft.model ?? '', option)
          setDraft(previous => ({ ...previous, dimensions: next.defaultDimension, sendDimensions: shouldSendDimensions(previous.model ?? '', next.defaultDimension) })); setDirty(true)
        }
        setNotice(`Obtained ${options.length} models${result.value.limited ? '(The list is not all returned)' : ''}; Please select a vector model or enter it manually.`)
      } else {
        setDraft(previous => ({ ...previous, dimensions: result.value.dimensions, sendDimensions: false }))
        dimensionEdited.current = true; setDirty(true)
        setNotice(`The default dimensions are ${result.value.dimensions}, has been filled in; no dimension parameters are passed when calling.`)
      }
    } catch (error) {
      if (!controller.signal.aborted && alive.current) setNotice(error instanceof Error ? error.message : 'Interface query failed')
    } finally { if (discovery.current === controller && alive.current) setDiscovering(false) }
  }
  const ref = draft.apiKeyEnv || DEFAULT_REF
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => {
    if (!dirty && state.value) { setDraft({ ...state.value }); setRevision(state.revision); dimensionEdited.current = state.value.dimensions !== undefined }
  }, [state, dirty])
  useEffect(() => host.remote.$on('credentials/reference-updated', (changed: string) => {
    if (changed === ref) setCredentialRefresh(value => value + 1)
  }), [host, ref])
  useEffect(() => {
    let valid = true
    setCredential({ configured: false, writable: true })
    void host.remote.credentials.describe([ref]).then((result: { ok: true; value: Record<string, { configured: boolean; writable: boolean }> } | { ok: false }) => {
      if (valid && result.ok) setCredential({ configured: result.value[ref]?.configured ?? false, writable: result.value[ref]?.writable ?? true })
    }).catch(() => { if (valid) setNotice('Unable to readCredentialsStatus,pleaseCheck DSH connect') })
    return () => { valid = false }
  }, [host, ref, state.status, credentialRefresh])
  const change = <K extends keyof EmbeddingSettings>(field: K, value: EmbeddingSettings[K]) => {
    invalidateDiscovery()
    if (field === 'dimensions') {
      dimensionEdited.current = true
      const dimensions = value as number | undefined
      setDraft(previous => ({ ...previous, dimensions, sendDimensions: shouldSendDimensions(previous.model ?? '', dimensions) }))
      setDirty(true); setNotice(''); return
    }
    if (field === 'baseURL' || field === 'protocol' || field === 'apiKeyEnv') setModels([])
    if (field === 'model') {
      dimensionEdited.current = false
      const option = models.find(model => model.id === value)
      const model = String(value ?? '')
      const next = dimensionGuidance(model, option)
      setDraft(previous => ({ ...previous, model, dimensions: next.defaultDimension, sendDimensions: shouldSendDimensions(model, next.defaultDimension) }))
      setDirty(true); setNotice(''); return
    }
    setDraft(previous => ({ ...previous, [field]: value })); setDirty(true); setNotice('')
  }
  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    invalidateDiscovery()
    if (draft.enabled && (!draft.baseURL?.trim() || !draft.model?.trim() || !Number.isInteger(draft.dimensions) || (draft.dimensions ?? 0) < 1)) {
      setNotice('Please fill in the interface address, model and positive integer vector dimension before enabling it.'); return
    }
    setBusy(true); setNotice('')
    let keySaved = false
    try {
      if (key) {
        const result = await host.remote.credentials.set(ref, key)
        if (!result.ok) throw new Error('API Key Save failed,pleaseCheckhostCredentialsPermissions')
        keySaved = true
        if (alive.current) { setKey(''); setCredentialRefresh(value => value + 1) }
      }
      const accepted = await scope.mutate(FIELDS.map(field => draft[field] === undefined
        ? { op: 'unset' as const, path: [field] }
        : { op: 'set' as const, path: [field], value: draft[field] }), revision)
      if (!accepted) throw new Error('The configuration is not saved; please load the latest configuration and try again')
      if (alive.current) { setDirty(false); setNotice(''); if (!defaultOpen) setOpen(false) }
    } catch (error) {
      if (alive.current) setNotice(`${keySaved ? 'API Key saved;' : ''}${error instanceof Error ? error.message : 'Failed to save settings, please try again'}`)
    } finally { if (alive.current) setBusy(false) }
  }
  const numeric = (field: 'dimensions' | 'batchSize' | 'timeoutMs' | 'maxRetries', label: string, minimum: number, maximum: number, placeholder?: string, hint?: string) => <label className="we-field">
    <span className="we-label">{label}</span><Input aria-label={label} type="number" min={minimum} max={maximum} step="1" value={draft[field] ?? ''} placeholder={placeholder}
      onChange={event => change(field, event.target.value === '' ? undefined : Number(event.target.value))} />
    {hint ? <span className="we-hint">{hint}</span> : null}
  </label>
  if (state.status === 'unavailable') return null
  // The form's state stays above the disclosure, so collapsing keeps every draft.
  return <li className={`webnovel-embedding-card${open ? ' we-open' : ''}${defaultOpen ? ' we-page' : ''}`}>
    {!defaultOpen ? <button type="button" className="we-header" aria-expanded={open} aria-label={`${open ? 'close' : 'Expand'}settings: Hybrid search · Embed API`} onClick={() => setOpen(value => !value)}>
      <span className="we-head-text"><span className="we-title">Hybrid search · Embed API</span><span className="we-description">Configure the interface, vector model, and dimensions used by hybrid retrieval.</span></span>
      {dirty ? <Tag tone="warning" className="we-tag">not saved</Tag> : null}
      <IconChevronDownOutlineRegular className="we-chevron" />
    </button> : null}
    {open ? <form className="we-body" onSubmit={event => void save(event)}>
      <fieldset className="we-fieldset" disabled={busy || state.status !== 'ready' || !state.writable}>
        <div className="we-field">
          <Checkbox className="we-check" checked={draft.enabled ?? false} onChange={checked => change('enabled', checked)} label="Enable semantic retrieval" />
          <p className="we-hint">Sends the final fragment of the current book and the query to the configured service only when hybrid retrieval is called.</p>
        </div>
        <div className="we-fields">
          <div className="we-field">
            <span className="we-label">interface protocol</span>
            <SegmentedControl
              id="we-protocol"
              label="interface protocol"
              value={draft.protocol ?? 'openai-compatible'}
              options={[
                { value: 'openai-compatible', label: 'OpenAI Compatible' },
                { value: 'gemini-native', label: 'Gemini Native' },
              ]}
              onChange={next => change('protocol', next)}
            />
          </div>
          <label className="we-field"><span className="we-label">API base address</span><Input aria-label="API base address" type="url" value={draft.baseURL ?? ''} placeholder={draft.protocol === 'gemini-native' ? 'https://generativelanguage.googleapis.com/v1beta' : 'https://your service address/v1'} onChange={event => change('baseURL', event.target.value)} /></label>
          <label className="we-field"><span className="we-label">vector model</span><Input aria-label="vector model" list="we-embedding-models" value={draft.model ?? ''} placeholder="Select a commonly used model, get a list or enter it manually" onChange={event => change('model', event.target.value)} /><datalist id="we-embedding-models">{models.length ? models.map(model => <option key={model.id} value={model.id}>{model.name ?? model.id}</option>) : MODEL_DIMENSIONS.map(model => <option key={model.id} value={model.id}>{model.id}</option>)}</datalist><span className="we-hint">{models.length ? 'The list comes from the current interface.' : `Built-in ${MODEL_DIMENSIONS.length} aoftenusemodelsupplyReference,Yesgettakecurrentpick upmouthactualprovidedmodel.`}</span></label>
          <Button variant="outline" size="sm" className="we-inline-btn" disabled={discovering || !draft.baseURL} onClick={() => void discover('models')}>{discovering ? 'Querying...' : 'Get model list'}</Button>
          {dimensionOptions.length ? <div className="we-field"><span className="we-label">{guidance.source === 'api' ? 'Dimensions provided by the interface' : 'Commonly used dimensions'}</span><SelectMenu label="Select vector dimensions" value={dimensionOptions.includes(draft.dimensions ?? 0) ? String(draft.dimensions) : ''} disabled={busy || !state.writable}
            options={[{ value: '', label: 'Fill in manually' }, ...dimensionOptions.map(value => ({ value: String(value), label: String(value) + (value === guidance.defaultDimension ? '(default)' : '') }))]}
            onChange={value => change('dimensions', value ? Number(value) : undefined)} />
            {guidance.source === 'catalog' && preset ? <span className="we-hint">{preset.kind === 'fixed' ? `The model standard output is ${preset.defaultDimension} dimension.` : preset.range ? `Model support ${preset.range[0]}–${preset.range[1]} dimension,onsquare columnoutoftenusevalue.` : 'The model supports shortened output, with reference dimensions listed above.'} <a href={preset.source.url} target="_blank" rel="noreferrer">{preset.source.label}</a>  · check against {preset.source.checkedOn}</span> : null}
            {preset?.requestDimensions === 'service-dependent' && guidance.source === 'catalog' ? <span className="we-hint">Shortening dimensions requires support from the selected service. Selecting a smaller dimension will send dimension parameters; standard dimensions will not be sent by default.</span> : null}
          </div> : null}
          {numeric('dimensions', 'vector dimensions', 1, 65_536, 'pressmodelfill in,ExampleSuch as 1024', 'Required before activation. After the model or dimensions are changed, the old vector will be reconstructed for the next retrieval.')}
          <div className="we-field"><Button variant="outline" size="sm" className="we-inline-btn" disabled={discovering || !draft.baseURL || !draft.model} onClick={() => void discover('dimensions')}>Detect default dimensions</Button><span className="we-hint">Sending a fixed test text to the filled-in interface may incur a small fee. The detection only obtains the default dimensions, which does not represent all optional dimensions.</span></div>
          <div className="we-field"><div className="we-field-head"><label className="we-label" htmlFor="webnovel-embedding-key">API Key</label><Tag tone={credential.configured ? 'success' : 'outline'} className="we-tag">{credential.configured ? 'configured' : 'Not configured'}</Tag></div>
            <Input id="webnovel-embedding-key" aria-label="API Key" type="password" autoComplete="off" value={key} disabled={!credential.writable}
              placeholder={credential.configured ? 'Leave blank to keep the existing key' : ''} onChange={event => { invalidateDiscovery(); setModels([]); setKey(event.target.value); setDirty(true) }} />
            <p className="we-hint">by DSH Credentialsservicesave,NowriteOrdinaryConfiguration.stayemptyNoWillClearnowYeskey.</p></div>
        </div>
        <details className="we-advanced"><summary className="we-summary">Advanced settings</summary><div className="we-fields">
          <label className="we-field"><span className="we-label">Credential reference name</span><Input aria-label="Credential reference name" value={ref} onChange={event => change('apiKeyEnv', event.target.value)} /></label>
          {numeric('batchSize', 'Fragments per batch', 1, 128)}{numeric('timeoutMs', 'Request timeout (milliseconds)', 100, 120_000)}
          {numeric('maxRetries', 'Temporary failure retries', 0, 3)}
          <div className="we-field">
            <span className="we-label">Gemini Role parameters</span>
            <SegmentedControl
              id="we-gemini-task-mode"
              label="Gemini Role parameters"
              value={draft.geminiTaskMode ?? 'native'}
              options={[
                { value: 'native', label: 'Native taskType' },
                { value: 'instruction', label: 'Only use directive prefix' },
              ]}
              onChange={next => change('geminiTaskMode', next)}
            />
          </div>
          <label className="we-field"><span className="we-label">Document directive prefix</span><textarea className="we-textarea" aria-label="Document directive prefix" rows={2} value={draft.documentPrefix ?? ''} onChange={event => change('documentPrefix', event.target.value)} /></label>
          <label className="we-field"><span className="we-label">Query command prefix</span><textarea className="we-textarea" aria-label="Query command prefix" rows={2} value={draft.queryPrefix ?? ''} onChange={event => change('queryPrefix', event.target.value)} /></label>
        </div><Checkbox className="we-check" checked={draft.sendDimensions ?? true} onChange={checked => change('sendDimensions', checked)} label="Send dimension parameters to API(fixed dimensionspick upmouthYesClose,The response will stillVerify)" /></details>
        <div className="we-actions">{notice ? <p className="we-error" role="status">{notice}</p> : null}
          <Button variant="outline" size="sm" className="we-discard" disabled={!dirty} onClick={() => { invalidateDiscovery(); setModels([]); dimensionEdited.current = false; setDirty(false); setKey(''); setNotice(''); setDraft({ ...state.value }); setRevision(state.revision) }}>Discard changes</Button>
          <Button variant="primary" size="sm" type="submit" className="we-save" disabled={!dirty}>{busy ? 'Saving...' : 'save'}</Button></div>
      </fieldset>
      {dirty && revision !== state.revision ? <p className="we-hint" role="status">The configuration has been updated elsewhere; discard the current changes to load the latest configuration.</p> : null}
    </form> : null}
  </li>
}

export function apply(host: Context): void {
  installAuxiliaryCards(host)
  const scope = host.configForms.get<EmbeddingSettings>(NS)
  host.effect(() => {
    if (typeof document === 'undefined') return () => {}
    const style = document.createElement('style'); style.textContent = css; document.head.append(style)
    return () => style.remove()
  }, 'webnovel embeddings: settings style')
  host.slots.inject('plugins.row.config', () => RETRIEVAL_BUNDLES.map(bundle =>
    host.slots.register({ name: 'plugins.row.config', key: `${bundle}#${NS}` }, ({ view }: PluginConfigViewProps) =>
      view === 'summary'
        ? 'Configure the interface, vector model, and dimensions used by hybrid retrieval.'
        : <div className="webnovel-embedding-section"><ul className="we-list"><EmbeddingCard host={host} scope={scope} defaultOpen /></ul></div>),
  ))
  host.slots.inject('settings.models.footer', () => host.slots.register({ name: 'settings.models.footer', id: NS, order: 50 }, () =>
    <section className="webnovel-embedding-section">
      <div className="we-footer-notice">
        <p className="we-footer-text">Writer Search enhancement(Embed API,scene recognition,Reorder)Migrated to plugin management page.</p>
        <Button variant="outline" size="sm" onClick={() => openRetrievalPluginSettings(host)}>Go to the plugin page settings</Button>
      </div>
    </section>))
}
