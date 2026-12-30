import React, { useEffect, useRef, useState } from 'react'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import type { GraphPreview } from '../indexing/graph-manager'
import type { GraphState } from '../indexing/graph-storage'
import type { BookInspection } from '@webnovel/core'
import type { StoryGraph } from '../study/graph-types'
import type { ClientHost } from './host'
import { callStudy } from './api'
import { openPluginSettings } from './plugin-nav'

const phases: Record<GraphState['phase'], string> = { disabled: 'Extraction is not enabled', ready: 'Index is ready', queued: 'waiting for update', running: 'Extracting evidence', paused: 'Suspended', failed: 'Some sources are pending', unconfigured: 'Model to be configured', 'model-changed': 'The model has changed and updates will be confirmed.' }
export function GraphControls({ graph, sessionId, space, host, changed, openSource }: { graph: StoryGraph; sessionId: string; space: string; host?: ClientHost; changed(): void; openSource?(path: string): void }) {
  const [preview, setPreview] = useState<{ action: string; value: GraphPreview }>(), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const [details, setDetails] = useState(false)
  const [inspection, setInspection] = useState<{ value: BookInspection; fingerprint?: string }>()
  const controller = useRef<AbortController | undefined>(undefined)
  useEffect(() => () => controller.current?.abort(), [])
  const state = graph.index?.state
  const inspect = async () => {
    const abort = new AbortController(); controller.current?.abort(); controller.current = abort
    setBusy(true); setError('')
    try {
      const value = await callStudy<BookInspection>(sessionId, 'book-inspection', { space }, abort.signal)
      if (!abort.signal.aborted) setInspection({ value, fingerprint: graph.fingerprint })
    } catch (e) { if (!abort.signal.aborted) setError(e instanceof Error ? e.message : 'Bookstore check failed') }
    finally { if (!abort.signal.aborted) setBusy(false) }
  }
  const start = async (action: string) => {
    controller.current?.abort(); const abort = new AbortController(); controller.current = abort
    setBusy(true); setError('')
    try {
      if (action === 'pause' || action === 'disable') { await callStudy(sessionId, 'graph-control', { space, action }, abort.signal); if (!abort.signal.aborted) changed() }
      else {
        const value = await callStudy<GraphPreview>(sessionId, 'graph-preview', { space, action }, abort.signal)
        if (!abort.signal.aborted) setPreview({ action, value })
      }
    } catch (e) { if (!abort.signal.aborted) setError(e instanceof Error ? e.message : 'Map operation failed') }
    finally { if (!abort.signal.aborted) setBusy(false) }
  }
  const confirm = async () => {
    if (!preview) return
    const abort = new AbortController(); controller.current?.abort(); controller.current = abort
    setBusy(true); setError('')
    try {
      await callStudy(sessionId, 'graph-control', { space, action: preview.action, token: preview.value.token }, abort.signal)
      if (!abort.signal.aborted) { setPreview(undefined); changed() }
    } catch (e) { if (!abort.signal.aborted) { setError(e instanceof Error ? e.message : 'Map operation failed'); setPreview(undefined) } }
    finally { if (!abort.signal.aborted) setBusy(false) }
  }
  return <section className="nw-graph-control" aria-label="Map index">
    <div className="nw-graph-control-row"><Tag tone={state?.phase === 'failed' || graph.index?.cache === 'invalid' ? 'warning' : 'neutral'}>{graph.index?.cache === 'invalid' ? 'Cache to be checked' : graph.index?.cache === 'missing' && state?.phase === 'ready' ? 'cache miss' : state ? phases[state.phase] : 'deterministic data'}</Tag>
      {graph.format && !graph.format.ok ? <Tag tone="warning">{graph.format.kind === 'unversioned' ? 'The format is not marked' : 'Format to be checked'}</Tag> : null}
      {graph.index?.cache === 'stale' ? <span className="nw-viz-note">The source or extraction rules have changed and old evidence needs to be rechecked</span> : null}
      {state?.phase === 'running' ? <span className="nw-viz-note">{state.completed ?? 0} / {state.total ?? 0}  Article</span> : null}
      <div className="nw-graph-control-actions">
        {state?.enabled ? <>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void start(state.paused ? 'resume' : 'update')}>{state.paused ? 'Preview recovery' : 'Preview updates'}</Button>
          <Button size="sm" variant="ghost" disabled={busy || state.paused} onClick={() => void start('pause')}>pause</Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void start('disable')}>Turn off extraction</Button>
        </> : <Button size="sm" variant="outline" disabled={busy} onClick={() => void start('enable')}>Enable sediment extraction</Button>}
        {host ? <Button size="sm" variant="ghost" onClick={() => openPluginSettings(host, { kind: 'row', rowId: 'webnovel-graph' })}>graph model</Button> : null}
        <Button size="sm" variant="ghost" aria-expanded={details} onClick={() => setDetails(value => !value)}>Index details</Button>
      </div>
    </div>
    {state?.error || graph.index?.error ? <p className="nw-viz-note" role="status">{state?.error || graph.index?.error}</p> : null}
    {state?.phase === 'failed' ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void start('retry')}>Preview retry failed items</Button> : null}
    {details ? <div className="nw-relation-options" aria-label="Index operations and usage">
      <p className="nw-viz-note">{state?.calls ?? 0}  Drafttake.Alreadyreportinput {state?.inputTokens ?? 0},output {state?.outputTokens ?? 0}  token;actualAmountunknown.</p>
      <div className="nw-graph-control-actions"><Button size="sm" variant="ghost" disabled={busy} onClick={() => void start('build')}>Update deterministic information</Button><Button size="sm" variant="ghost" disabled={busy} onClick={() => void start('rebuild')}>Preview full rebuild</Button><Button size="sm" variant="ghost" disabled={busy} onClick={() => void inspect()}>Check the bookbin format</Button></div>
    </div> : null}
    {inspection ? <details className="nw-viz-notes" open><summary className="nw-relation-options-title">{inspection.fingerprint === graph.fingerprint ? 'latest check' : 'Source updated · last checked'}:{inspection.value.Status} · {inspection.value.Conclusion}</summary>
      <p className="nw-viz-note">Checked at {inspection.value.Snapshot.EndTime};{inspection.value.InspectionScope.length}  itemunder inspection,{inspection.value.UncheckedRange.length}  itemNot checked.{inspection.value.Snapshot.Stable ? 'The source was stable during the inspection.' : 'If the source changes during the inspection, the results must be rechecked.'}Fixes still require separate preview and approval.</p>
      <ul className="nw-viz-notes-list">{inspection.value.Question.map((item, index) => <li key={index}><button className="nw-link-button" type="button" onClick={() => openSource?.(item.Path)}>{item.Path}</button>:{item.Description_2}</li>)}</ul>
    </details> : null}
    {error ? <p className="nw-error" role="alert">{error}</p> : null}
    {preview ? <div className="nw-graph-preview" role="dialog" aria-label="Confirm the spectrum extraction range">
      <strong>{preview.value.bookName} · {preview.action === 'build' ? 'Update deterministic information' : preview.action === 'rebuild' ? 'Complete reconstruction of the map' : 'Precipitation extraction preview'}</strong>
      <p className="nw-viz-note">The scope is the facts that have occurred in the world book and the recorded ledgers and timelines, including the names and aliases of the entities in the book. Do not send finalized text, drafts, or chats.</p>
      <p className="nw-graph-preview-copy">{preview.value.records}  ArticleYespumptakeprecipitation,{preview.value.pending}  ArticlePending.model:{preview.value.provider ? `${preview.value.provider.provider} / ${preview.value.provider.model}` : 'Not configured yet'}.</p>
      {preview.value.providerIssue ? <p className="nw-error">{preview.value.providerIssue}</p> : null}
      <p className="nw-viz-note">{preview.action === 'build' ? 'Only existing explicit data is updated and the model is not called.' : `Total pending inputs ${preview.value.inputChars.toLocaleString()} character.The output length inherits the host model settings;actualRequestandfeeusetoserviceaccountSingleforAccurate.`}{preview.action === 'rebuild' ? 'The old cache will be retained as a backup, and all can be extracted and reprocessed.' : ''}</p>
      <p className="nw-viz-note">first timestartuseafterautomaticincreasequantity,YesFollowtimepauseorClose.APIErrororSupertimeWillReserveCompletedresult;Try againonlyProcessfaileditem,usequantityrecordcontinueReserve.</p>
      <div className="nw-graph-control-actions"><Button size="sm" variant="ghost" disabled={busy} onClick={() => setPreview(undefined)}>Cancel</Button>
        <Button size="sm" variant="primary" disabled={busy || preview.action !== 'build' && !preview.value.provider} onClick={() => void confirm()}>{busy ? 'Processing...' : 'Confirm scope and continue'}</Button></div>
    </div> : null}
  </section>
}
