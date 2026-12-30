import React, { useEffect, useId, useRef, useState } from 'react'
import { Input, Pill, SegmentedControl } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ChapterView, StudyShelf } from '../study/types'
import { IconChevronLeft, IconChevronRight, IconOpen, IconRefresh, IconSearch, IconSettings } from './icons'
import { usePreferences } from './preferences'
import { openPluginSettings } from './plugin-nav'
import type { ClientHost } from './host'
import { SelectMenu } from './select-menu'
import { HintTooltip } from './tooltip'
import { RelationshipGraph } from './relationship-graph'
import { WritingWorkflow } from './workflow-view'
import type { StudyUI } from './browser'
import type { EditorStore } from './store'
import { useEditor, useSession, useStudy } from './hooks'

type ViewProps = { sessionId: string; space: string; store: EditorStore; refresh: number }
// Older hosts expose the canonical phase 'Complete'; newer hosts return the actual finalized fact.
const finalized = (item: ChapterView['chapters'][number]) => item.finalized ?? item.status === 'Complete'

export function ChapterProgress({ sessionId, space, store, refresh }: ViewProps) {
  const data = useStudy<ChapterView>(sessionId, 'chapters', { space }, refresh)
  const [volume, setVolume] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [page, setPage] = useState(0)
  const chapters = data.value?.chapters ?? []
  const volumes = [...new Set(chapters.map(item => item.volume))].sort((a, b) => a - b)
  const latestVolume = volumes.at(-1) ?? 0
  const selectedVolume = volume ?? latestVolume
  const done = chapters.filter(item => finalized(item)).length
  const needle = query.trim().toLocaleLowerCase()
  const selected = chapters.filter(item => (selectedVolume === 0 || item.volume === selectedVolume)
    && (status === 'all' || (status === 'done' ? finalized(item) : !finalized(item)))
    && (!needle || (String(item.chapter).padStart(4, '0') + ' ' + item.title + ' ' + item.status).toLocaleLowerCase().includes(needle)))
  const pages = Math.max(1, Math.ceil(selected.length / 40))
  const current = Math.min(page, pages - 1)
  useEffect(() => setPage(0), [volume, query, status])
  if (data.error) return <p className="nw-error" role="alert">{data.error}</p>
  if (!data.value) return <p className="nw-empty">Reading chapter progress...</p>
  return <>
    <div className="nw-viz-overview">
      <div className="nw-viz-stat"><span className="nw-viz-stat-label">Book chapters</span><strong>{chapters.length}</strong></div><div className="nw-viz-stat"><span className="nw-viz-stat-label">Finalized</span><strong>{done}</strong></div>
      <div className="nw-viz-stat"><span className="nw-viz-stat-label">Advancing</span><strong>{chapters.length - done}</strong></div><div className="nw-viz-stat"><span className="nw-viz-stat-label">Number of volumes</span><strong>{volumes.length}</strong></div>
      <progress aria-label="Book finalization progress" max={Math.max(1, chapters.length)} value={done} />
    </div>
    <div className="nw-viz-toolbar">
      <Input className="nw-viz-search" icon={<IconSearch size={14} />} aria-label="Search chapter" placeholder="Search the entire book by chapter number, title or status" value={query} onChange={event => { setQuery(event.target.value); if (event.target.value.trim()) setVolume(0) }} />
      <SelectMenu label="Filter chapter status" value={status} onChange={setStatus} options={STATUS_OPTIONS} />
    </div>
    <nav className="nw-volume-tabs" aria-label="Filter by volume">
      <Pill active={selectedVolume === 0} aria-pressed={selectedVolume === 0} onClick={() => setVolume(0)}>whole book</Pill>
      {volumes.map(number => <Pill key={number} active={selectedVolume === number} aria-pressed={selectedVolume === number} onClick={() => setVolume(number)}>volume {String(number).padStart(2, '0')}<small className="nw-volume-count">{chapters.filter(item => item.volume === number).length}</small></Pill>)}
    </nav>
    <div className="nw-chapter-list" role="list" aria-label="Chapter progress list">
      {selected.slice(current * 40, (current + 1) * 40).map(item => <button type="button" role="listitem" className="nw-chapter-line" key={JSON.stringify([item.volume, item.chapter, item.title])}
        disabled={!item.source} title={item.source ? 'Open chapter source' : 'There are currently no sources to open.'} onClick={() => { if (item.source) void store.open(sessionId, item.source) }}>
        <span className="nw-chapter-order">{item.chapter > 0 ? String(item.chapter).padStart(4, '0') : 'To be numbered'}</span>
        <span className="nw-chapter-title"><strong>{item.title}</strong>{selectedVolume === 0 ? <small>volume {item.volume}</small> : null}</span>
        <span className={'nw-chapter-state ' + (finalized(item) ? 'is-done' : '')}>{finalized(item) ? 'Finalized' : item.status}</span><IconOpen size={14} className="nw-chapter-open" />
      </button>)}
      {!selected.length ? <p className="nw-empty">There are no chapters matching the filter criteria.</p> : null}
    </div>
    <footer className="nw-viz-pagination"><span className="nw-viz-page-info">{selected.length}  Chapter · No. {current + 1} / {pages}  page</span>
      <HintTooltip tip="Previous page"><button type="button" className="nw-icon" aria-label="Previous page chapter" disabled={current === 0} onClick={() => setPage(current - 1)}><IconChevronLeft size={16} /></button></HintTooltip>
      <HintTooltip tip="Next page"><button type="button" className="nw-icon" aria-label="Next page chapter" disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}><IconChevronRight size={16} /></button></HintTooltip>
    </footer>
  </>
}

type Mode = 'progress' | 'graph'
const STATUS_OPTIONS = [{ value: 'all', label: 'All status' }, { value: 'active', label: 'Advancing' }, { value: 'done', label: 'Finalized' }]
const MODES = [{ value: 'graph', label: 'Relationship' }, { value: 'progress', label: 'Progress' }] as const satisfies readonly { value: Mode; label: string }[]

function WorkspaceVisual({ sessionId, store, host }: { sessionId: string; store: EditorStore; host: ClientHost }) {
  const preferences = usePreferences(host).value
  const state = useEditor(store, sessionId)
  const shelf = useStudy<StudyShelf>(sessionId, 'shelf', {}, state.refresh)
  const books = shelf.value?.books.filter(book => !book.error) ?? []
  const [choice, setChoice] = useState('')
  const [choiceMode, setMode] = useState<Mode>()
  const [factsAt, setFactsAt] = useState(0)
  const chapterSection = useRef<HTMLElement>(null), initialTarget = useRef('')
  const mode = choiceMode ?? (preferences.defaultVisualMode === 'graph' ? 'graph' : 'progress')
  const views = useId()
  const space = books.some(book => book.id === choice) ? choice : books[0]?.id
  useEffect(() => {
    if (!space || initialTarget.current === space) return
    initialTarget.current = space
    if (!choiceMode && preferences.defaultVisualMode === 'chapters') chapterSection.current?.scrollIntoView({ block: 'start' })
  }, [space, choiceMode, preferences.defaultVisualMode])
  return <div className="nw-viz">
    <header className="nw-viz-header"><SegmentedControl className="nw-viz-switch" id={views} label="Visualization view" value={mode} options={MODES} onChange={setMode} />
      <div className="nw-viz-header-actions"><SelectMenu className="nw-viz-book" label="Choose a visualization" value={space ?? ''} onChange={setChoice} options={books.map(book => ({ value: book.id, label: book.name }))} />
        <HintTooltip tip="Open view settings" side="bottom"><button type="button" className="nw-icon" aria-label="Open view settings" onClick={() => openPluginSettings(host, { kind: 'bundle', group: 'views' })}><IconSettings size={16} /></button></HintTooltip>
        <HintTooltip tip="Refresh project view" side="bottom"><button type="button" className="nw-icon" aria-label="Refresh project view" onClick={() => store.update(sessionId, { refresh: state.refresh + 1 })}><IconRefresh size={16} /></button></HintTooltip></div></header>
    {shelf.error ? <p className="nw-error">{shelf.error}</p> : null}
    {space ? <div key={space} id={`${views}-${mode}-panel`} role="tabpanel" aria-labelledby={`${views}-${mode}`}>{mode === 'graph' ? <RelationshipGraph host={host} preferences={preferences} {...{ sessionId, space, store, refresh: state.refresh }} /> : <>
      <WritingWorkflow compact onFactsChange={setFactsAt} {...{ sessionId, space, store, refresh: state.refresh }} />
      <section ref={chapterSection} className="nw-progress-chapters" aria-label="Chapter progress"><h3 className="nw-relation-section-title">Chapter progress</h3><ChapterProgress {...{ sessionId, space, store, refresh: state.refresh + factsAt }} /></section>
    </>}</div>
      : <p className="nw-empty">{shelf.loading ? 'Reading work...' : 'There are currently no works in the current scope of work.'}</p>}
  </div>
}

export function VisualView({ host, store }: StudyUI) {
  const sessionId = useSession(host)
  return <div className="webnovel nw-visual-root">{sessionId ? <WorkspaceVisual key={sessionId} {...{ sessionId, store, host }} /> : <p className="nw-empty">Please open a workspace session first</p>}</div>
}
