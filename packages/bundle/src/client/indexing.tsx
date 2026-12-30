import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Button, DisclosureRow, Input, StateDot, type StateDotState } from '@deepseek-ai/dsh-client-ui-primitives'
import type { IndexAction } from '@webnovel/core'
import type { IndexView } from '../indexing/manager'
import type { StudyShelf } from '../study/types'
import type { ClientHost } from './host'
import { mainSessionOf } from './host'
import { callStudy } from './api'
import { useStudy } from './hooks'
import { createIndexSelection, isNewerIndexView, type IndexSelection } from './index-state'
import { IconActivity, IconPause, IconPlay, IconRebuild, IconRefresh, IconWarning, IconSettings } from './icons'
import { SelectMenu } from './select-menu'
import { HintTooltip } from './tooltip'
import { openPluginSettings } from './plugin-nav'
import { preferencesFor } from './preferences'

const TAB_ID = '@webnovel/bundle/index'
const TAB_KIND = 'webnovel-index'
const labels: Record<IndexView['phase'], string> = {
  disabled: 'Automatic updates are turned off', unconfigured: 'Waiting for configuration of embedded model', queued: 'Waiting for background processing', scanning: 'Calibration finalizing',
  scenes: 'Recognizing scene', embedding: 'Generating vector', retrying: 'Wait for automatic retry', paused: 'Suspended', ready: 'Index synchronized', failed: 'Index needs processing',
}
const dots: Record<IndexView['phase'], StateDotState> = {
  disabled: 'idle', unconfigured: 'warning', queued: 'ongoing', scanning: 'ongoing', scenes: 'ongoing', embedding: 'ongoing',
  retrying: 'warning', paused: 'idle', ready: 'done', failed: 'error',
}
export type OpenIndex = (sessionId: string, space?: string) => void

function IndexDetails({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const toggle = useCallback(() => setOpen(value => !value), [])
  return <DisclosureRow className="nw-index-details" icon={icon} title={title} open={open} expandable expandOnRowClick onToggle={toggle}>{children}</DisclosureRow>
}

function IndexPanel({ sessionId, selection, host }: { sessionId: string; selection: IndexSelection; host: ClientHost }) {
  const chosen = useSyncExternalStore(selection.subscribe, () => selection.get(sessionId))
  const shelf = useStudy<StudyShelf>(sessionId, 'shelf')
  const books = shelf.value?.books.filter(book => !book.error) ?? []
  const space = books.some(book => book.id === chosen) ? chosen : books[0]?.id
  const key = `${sessionId}\0${space ?? ''}`
  const [snapshot, setSnapshot] = useState<{ key: string; value?: IndexView; error?: string }>()
  const [busyRequest, setBusyRequest] = useState<{ key: string; abort: AbortController }>()
  const [sceneChapter, setSceneChapter] = useState('')
  const [confirmation, setConfirmation] = useState<{ key: string; action: 'rebuild' | 'rescan-scenes'; chapter?: number }>()
  const active = useRef(key)
  const control = useRef<typeof busyRequest>(undefined)
  active.current = key
  const value = snapshot?.key === key ? snapshot.value : undefined
  const error = snapshot?.key === key ? snapshot.error : undefined
  const busy = busyRequest?.key === key

  const accept = (requestKey: string, next: IndexView) => setSnapshot(previous => {
    if (active.current !== requestKey) return previous
    if (previous?.key === requestKey && !isNewerIndexView(previous.value, next)) return previous
    return { key: requestKey, value: next }
  })
  useEffect(() => {
    if (!space) return
    const abort = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    let live = true
    const poll = async () => {
      try { const next = await callStudy<IndexView>(sessionId, 'index-status', { space }, abort.signal); if (live) accept(key, next) }
      catch (failure) {
        if (live && active.current === key) setSnapshot(previous => ({ key, value: previous?.key === key ? previous.value : undefined, error: failure instanceof Error ? failure.message : 'Unable to read index status' }))
      } finally { if (live) timer = setTimeout(() => { void poll() }, 1200) }
    }
    void poll()
    return () => {
      live = false; abort.abort(); if (timer) clearTimeout(timer)
      const request = control.current
      if (request?.key === key) {
        control.current = undefined
        request.abort.abort()
        setBusyRequest(previous => previous === request ? undefined : previous)
      }
    }
  }, [sessionId, space])

  const pending = confirmation?.key === key ? confirmation : undefined
  const run = async (action: IndexAction, confirmed = false, chapter?: number) => {
    if (!space || busy || control.current?.key === key) return
    if (!confirmed && (action === 'rebuild' || action === 'rescan-scenes')) {
      if (action === 'rescan-scenes' && sceneChapter && (!Number.isSafeInteger(Number(sceneChapter)) || Number(sceneChapter) < 1)) {
        setSnapshot(previous => ({ ...previous, key, error: 'The chapter number must be a positive integer, leave it blank to indicate the entire book' })); return
      }
      setConfirmation({ key, action, ...(action === 'rescan-scenes' && sceneChapter ? { chapter: Number(sceneChapter) } : {}) })
      return
    }
    setConfirmation(undefined)
    control.current?.abort.abort()
    const abort = new AbortController()
    const request = { key, abort }
    control.current = request
    setBusyRequest(request)
    try {
      const next = await callStudy<IndexView>(sessionId, 'index-control', { space, action, ...(action === 'rescan-scenes' && chapter !== undefined ? { chapter } : {}) }, abort.signal)
      if (!abort.signal.aborted && control.current === request) accept(key, next)
    }
    catch (failure) {
      if (!abort.signal.aborted && active.current === key) setSnapshot(previous => ({ key, value: previous?.key === key ? previous.value : undefined, error: failure instanceof Error ? failure.message : 'Index operation failed' }))
    } finally {
      if (control.current === request) control.current = undefined
      setBusyRequest(previous => previous === request ? undefined : previous)
    }
  }

  const working = !!value && ['queued', 'scanning', 'scenes', 'embedding', 'retrying'].includes(value.phase)
  const remaining = value?.retryAt ? Math.max(0, Math.ceil((value.retryAt - Date.now()) / 1000)) : 0
  return <div className="webnovel nw-index">
    <div className="nw-index-book"><span className="nw-index-book-label">works</span><SelectMenu className="nw-index-book-select" label="Select works to index" value={space ?? ''}
      options={books.map(book => ({ value: book.id, label: book.name }))} onChange={id => selection.choose(sessionId, id)} />
      <HintTooltip tip="Open search settings" side="bottom"><button type="button" className="nw-icon" aria-label="Open search settings" onClick={() => openPluginSettings(host, { kind: 'bundle', group: 'retrieval' })}><IconSettings size={16} /></button></HintTooltip></div>
    {shelf.error || error ? <p className="nw-error" role="alert">{shelf.error ?? error}</p> : null}
    {!space && !shelf.loading ? <p className="nw-empty">There are no works available for the current scope of work</p> : null}
    {space && !value ? <p className="nw-empty">Reading index status...</p> : null}
    {value ? <>
      <div className={`nw-index-status is-${value.phase}`} role="status"><StateDot state={dots[value.phase]} /><strong>{labels[value.phase]}</strong></div>
      {!value.providerConfigured ? <div className="nw-index-help"><p>The embedding model has not been configured yet.</p><Button variant="outline" size="sm" onClick={() => openPluginSettings(host, { kind: 'row', rowId: 'webnovel-embeddings' })}>To configure the embedded model</Button></div> : null}
      <p className="nw-index-help">Automatically update after submission{value.auto ? 'Already turned on' : 'Closed'}, which can be adjusted in the plugin preferences. Background updates do not affect text submission; they will continue after closing this page.</p>
      <section className="nw-index-progress" aria-label="Index progress">
        <div className="nw-index-progress-head"><strong>{value.completedChunks} / {value.chunks}</strong><span className="nw-index-progress-label">The clip has been saved</span></div>
        <progress aria-label="index fragment progress" value={value.completedChunks} max={Math.max(1, value.chunks)} />
        <p>{value.completedChapters} / {value.chapters}  Chapter completed</p>
        <dl><div><dt>This generation</dt><dd>{value.generated}</dd></div><div><dt>Reuse</dt><dd>{value.reused}</dd></div><div><dt>Pending</dt><dd>{Math.max(0, value.chunks - value.completedChunks)}</dd></div></dl>
      </section>
      {value.scenes ? <section className="nw-index-progress"><strong>scene recognition {value.scenes.completed} / {value.scenes.total}  Chapter</strong>
        <progress aria-label="Scene recognition progress" value={value.scenes.completed} max={Math.max(1, value.scenes.total)} />
        <p>new identification {value.scenes.generated}  · Reuse {value.scenes.reused}  · rollback paragraph {value.scenes.fallback}</p>
        {value.scenes.model ? <p>Scene model:{value.scenes.model}</p> : null}{value.scenes.warning ? <p role="status">{value.scenes.warning}</p> : null}</section> : null}
      {value.phase === 'retrying' ? <p className="nw-index-retry" role="status">Try again {value.attempt} / {value.maxRetries} · {remaining}  Try again in seconds</p> : null}
      {value.lastError ? <div className="nw-index-error" role="alert"><strong>{value.lastError.message}</strong>
        {value.notice ? <small>{value.notice.delivered ? 'Diagnosis has been handed over to the owning master session' : value.notice.deliveryError ?? 'Diagnostics are on hold, waiting to be received by the owning master session'}</small> : null}
      </div> : null}
      <div className="nw-index-actions">
        <Button variant="outline" size="sm" icon={<IconRefresh size={14} />} disabled={busy || working} onClick={() => { void run(value.phase === 'failed' || value.phase === 'unconfigured' ? 'retry' : 'update') }}>{value.phase === 'failed' || value.phase === 'unconfigured' ? 'Try again now' : 'Update now'}</Button>
        <Button variant="outline" size="sm" icon={value.paused ? <IconPlay size={14} /> : <IconPause size={14} />} disabled={busy || !working && !value.paused} onClick={() => { void run(value.paused ? 'resume' : 'pause') }}>{value.paused ? 'continue' : 'pause'}</Button>
        <Button variant="outline" size="sm" icon={<IconRebuild size={14} />} disabled={busy || working} onClick={() => { void run('rebuild') }}>Reconstruction vector</Button>
      </div>
      {value.sceneConfigured ? <div className="nw-index-actions"><label className="nw-index-scene">Re-identify chapter number <Input className="nw-index-scene-input" aria-label="Re-identify chapter number" type="number" min={1} step={1} value={sceneChapter} placeholder="Leave blank for full book" disabled={busy || working} onChange={event => setSceneChapter(event.target.value)} /></label>
        <Button variant="outline" size="sm" disabled={busy || working} onClick={() => { void run('rescan-scenes') }}>Re-identify the scene</Button></div> : null}
      {pending ? <section className="nw-index-confirm" role="group" aria-label="Confirm indexing operation">
        <p>{pending.action === 'rebuild'
          ? 'Regenerate' + value.bookName + '>All finalized vectors? Scene boundaries will be preserved.'
          : 'Re-identify' + value.bookName + '》' + (pending.chapter ? 'No. ' + pending.chapter + ' Chapter' : 'whole book') + 'scene? The scene model will be recalled and the affected vectors will be updated.'}</p>
        <div className="nw-index-actions"><Button variant="outline" size="sm" disabled={busy} onClick={() => setConfirmation(undefined)}>Cancel</Button>
          <Button variant="primary" size="sm" disabled={busy || working} onClick={() => { if (pending.key === active.current) void run(pending.action, true, pending.chapter) }}>Confirm execution</Button></div>
      </section> : null}
      {value.provider ? <dl className="nw-index-model"><div className="nw-index-model-row"><dt>embedded model</dt><dd>{value.provider.model}</dd></div><div className="nw-index-model-row"><dt>vector dimensions</dt><dd>{value.provider.dimensions}</dd></div></dl> : null}
      {value.head || value.indexedHead ? <div className="nw-index-version"><span>target submission {value.head?.slice(0, 8) ?? 'Not submitted'}</span><span>Synced {value.indexedHead?.slice(0, 8) ?? 'Not yet completed'}</span></div> : null}
      {value.issues?.length ? <IndexDetails icon={<IconWarning size={14} />} title={'Exception source (' + value.issues.length + ')'}><ul className="nw-index-details-list">{value.issues.map(issue => <li key={issue.path}>{issue.path}:{issue.message}</li>)}</ul></IndexDetails> : null}
      {value.errors.length ? <IndexDetails icon={<IconActivity size={14} />} title={'Recent diagnosis (' + value.errors.length + ')'}><ul className="nw-index-details-list">{[...value.errors].reverse().map((entry, index) => <li key={index}><time>{new Date(entry.at).toLocaleTimeString()}</time>  · try {entry.attempt}<br />{entry.error.message}</li>)}</ul></IndexDetails> : null}
    </> : null}
  </div>
}

export function installIndexSidebar(host: ClientHost): OpenIndex {
  const selection = createIndexSelection()
  host.effect(() => () => selection.dispose(), 'webnovel: index view selection')
  host.effect(() => {
    const store = preferencesFor(host)
    let previous: boolean | undefined, off = () => {}
    const sync = () => {
      const enabled = store.getSnapshot().value.showIndexGuideCard
      if (previous === enabled) return
      off(); previous = enabled
      off = host.sidebarRightTabs.register({ id: TAB_ID, kind: TAB_KIND, title: () => 'Search index',
        ...(enabled ? { guide: [{ id: TAB_ID, order: 51, title: () => 'Search index', description: () => 'View background indexing progress, retries, and errors for the current book.' }] } : {}) })
    }
    const unsubscribe = store.subscribe(sync); sync()
    return () => { unsubscribe(); off() }
  }, 'webnovel: index progress tab')
  host.slots.inject('sidebar.right.pane.tab', () => host.slots.register({ name: 'sidebar.right.pane.tab', key: TAB_ID,
    inject: (sessionId: string) => ({ sessionId, selection, host }) }, IndexPanel))
  return (sessionId, space) => {
    if (mainSessionOf(host) !== sessionId) return
    if (space) selection.choose(sessionId, space)
    host.sidebarRight.openTab(TAB_KIND)
  }
}
