import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Button, Checkbox, Input, PathLabel, SegmentedControl, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import type { StoryGraphRecord } from '../study/graph-types'
import type { GraphReaderRequest, GraphReaderView, ReaderPage, ReaderRelation } from '../study/graph-reader'
import { IconChevronLeft, IconChevronRight, IconClose, IconOpen, IconSearch } from './icons'
import type { EditorStore } from './store'
import type { ClientHost } from './host'
import { useStudy } from './hooks'
import { GraphCanvas } from './graph-canvas'
import { GraphControls } from './graph-controls'
import type { Point } from './graph-model'
import { SelectMenu } from './select-menu'
import { collapseVisual } from './visual-expansion'
import { DEFAULT_WEBNOVEL_PREFERENCES, type WebnovelPreferences } from '../preferences'

const MODES = [{ value: 'person', label: 'Character focus' }, { value: 'chapter', label: 'Record of this chapter' }, { value: 'all', label: 'full book star cluster' }] as const
const qualifiers: Record<string, string> = { asserted: 'original statement', negated: 'Negate', reported: 'What others say', uncertain: 'Uncertain or expected' }
function Pager({ page, label, change }: { page: ReaderPage<unknown>; label: string; change(value: number): void }) {
  if (page.pages < 2) return null
  return <div className="nw-reader-pages"><span className="nw-viz-note">{page.page + 1} / {page.pages} · {page.total}item</span>
    <Button size="sm" variant="ghost" icon={<IconChevronLeft size={14} />} aria-label={`Previous page${label}`} disabled={!page.page} onClick={() => change(page.page - 1)} />
    <Button size="sm" variant="ghost" icon={<IconChevronRight size={14} />} aria-label={`Next page${label}`} disabled={page.page + 1 === page.pages} onClick={() => change(page.page + 1)} /></div>
}
const stateLabel = (view: GraphReaderView) => {
  const state = view.graph.index?.state
  if (view.graph.index?.cache === 'invalid') return 'Cache to be checked'
  if (!state?.enabled) return 'Extraction not enabled'
  if (state.paused) return 'Suspended'
  if (state.phase === 'running' || state.phase === 'queued') return `Updating ${state.completed ?? 0}/${state.total ?? 0}`
  if (view.graph.index?.cache === 'stale') return 'Evidence to be updated'
  return state.phase === 'ready' ? 'Index is ready' : 'Index needs attention'
}

/** Pages are projected on the Host; full-book evidence never becomes a giant DOM or response. */
export function RelationshipGraph({ sessionId, space, store, refresh, host, preferences = DEFAULT_WEBNOVEL_PREFERENCES }: {
  sessionId: string; space: string; store: EditorStore; refresh: number; host?: ClientHost; preferences?: WebnovelPreferences
}) {
  const [version, setVersion] = useState(0), [request, setRequest] = useState<GraphReaderRequest>({ mode: 'person' })
  const [query, setQuery] = useState(''), [peopleOpen, setPeopleOpen] = useState(false), [recordsOpen, setRecordsOpen] = useState(false)
  const [focus, setFocus] = useState<{ id: string }>()
  const explorer = useRef<HTMLDivElement>(null), views = useId()
  const layout = useRef({ key: '', points: new Map<string, Point>() })
  const dragged = useRef({ wide: new Map<string, Point>(), narrow: new Map<string, Point>() })
  const options: GraphReaderRequest = { reader: preferences.defaultGraphPerspective === 'reader', unknown: preferences.defaultGraphShowUnknown,
    plans: preferences.defaultGraphShowPlans, ...request }
  const data = useStudy<GraphReaderView>(sessionId, 'graph-view', { space, ...options }, refresh + version)
  const prior = useRef<GraphReaderView | undefined>(undefined)
  if (data.value) prior.current = data.value
  const view = data.value ?? prior.current
  useEffect(() => {
    if (request.evidenceId && data.value) explorer.current?.querySelector('[data-evidence-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [request.evidenceId, data.value])
  const patch = (next: GraphReaderRequest) => setRequest(previous => ({ ...previous, ...next }))
  useEffect(() => {
    if (query === (request.query ?? '')) return
    const timer = setTimeout(() => patch({ query, catalogPage: 0, relationPage: 0, evidencePage: 0 }), 180)
    return () => clearTimeout(timer)
  }, [query])
  useEffect(() => {
    if (!view?.graph.index?.state?.enabled || view.graph.index.state.paused) return
    const timer = setTimeout(() => setVersion(value => value + 1), ['running', 'queued'].includes(view.graph.index.state.phase) ? 1500 : 15000)
    return () => clearTimeout(timer)
  }, [view])
  const points = useMemo(() => {
    if (!view) return new Map<string, Point>()
    const key = view.person?.id ?? ''
    if (layout.current.key !== key) { layout.current = { key, points: new Map() }; dragged.current.wide.clear(); dragged.current.narrow.clear() }
    const visible = new Set(view.graph.records.map(item => item.id))
    const positions = new Map([...layout.current.points].filter(([id]) => visible.has(id)))
    if (key) positions.set(key, { x: 300, y: 220 })
    let slot = 0
    for (const item of view.graph.records) if (!positions.has(item.id)) {
      let point: Point
      do {
        const angle = -Math.PI / 2 + slot % 8 / 8 * Math.PI * 2, ring = 1 + Math.floor(slot / 8); slot++
        point = { x: 300 + Math.cos(angle) * 235 * ring, y: 220 + Math.sin(angle) * 150 * ring }
      } while ([...positions.values()].some(value => Math.hypot(value.x - point.x, value.y - point.y) < 1))
      positions.set(item.id, point)
    }
    layout.current.points = positions
    return positions
  }, [view?.graph.records, view?.person?.id])
  if (!view) return <p className={data.error ? 'nw-error' : 'nw-empty'} role="status">{data.error || 'Reading relational index...'}</p>
  const chapter = view.filter.chapter, mode = view.mode, person = view.person
  const selectPerson = (id: string) => {
    patch({ person: id, cluster: undefined, relation: undefined, relationPage: 0, evidencePage: 0, clusterPage: 0, memberPage: 0, transitionPage: 0, evidenceId: undefined, mode: 'person' })
    setRecordsOpen(false); setFocus({ id }); setPeopleOpen(false)
  }
  const selectRelation = (relation: ReaderRelation) => { patch({ relation: relation.id, evidencePage: 0, transitionPage: 0, evidenceId: undefined }); setRecordsOpen(true) }
  const select = (id?: string) => {
    if (id?.startsWith('group-link:')) id = id.slice(11)
    if (id?.startsWith('cluster:')) { patch({ cluster: id.slice(8), relation: undefined, relationPage: 0, memberPage: 0, evidencePage: 0, evidenceId: undefined }); setRecordsOpen(false); return }
    const edge = view.relations.items.find(item => item.id === id) ?? (view.selectedRelation?.id === id ? view.selectedRelation : undefined)
    if (edge) selectRelation(edge)
    else if (id) selectPerson(id)
  }
  const jumpChapter = (next: number) => patch({ chapter: next, relationPage: 0, evidencePage: 0 })
  const previous = view.recordChapters.filter(at => at < chapter).at(-1), next = view.recordChapters.find(at => at > chapter)
  const open = async (record: StoryGraphRecord) => {
    collapseVisual(explorer.current)
    await store.open(sessionId, record.source, view.evidence.find(item => item.id === record.evidenceId)?.location)
  }
  const sceneNames = new Map([...view.catalog.items, ...view.graph.records, ...(person ? [person] : [])].map(item => [item.id, item.label]))
  const otherName = (relation: ReaderRelation) => sceneNames.get(relation.from === person?.id ? relation.to : relation.from)
    ?? (relation.from === person?.id ? relation.to : relation.from).split('/').at(-1)?.replace(/\.md$/, '')
  const groupedEdges = view.graph.records.filter(item => item.kind === 'StarCluster' && person && mode !== 'all').map(item => ({ id: `group-link:${item.id}`, from: person!.id, to: item.id, label: '', grouped: true }))
  const selected = view.selectedRelation?.id ?? person?.id
  return <div className="nw-relations nw-reader" aria-busy={data.loading}>
    <div className="nw-reader-status"><span className="nw-viz-note">As of {chapter}  Chapter · {view.totals.entities}item information · {view.totals.evidence}visible evidence</span>
      <details className="nw-reader-manage"><summary className="nw-relation-options-title">{stateLabel(view)}  · management</summary>
        <GraphControls graph={view.graph} {...{ sessionId, space, host }} changed={() => setVersion(value => value + 1)} openSource={path => { void store.open(sessionId, { space, path }) }} /></details></div>
    <div className="nw-reader-toolbar"><Button variant="ghost" size="sm" aria-expanded={peopleOpen} onClick={() => setPeopleOpen(value => !value)}>Character index</Button>
      <SegmentedControl id={views} label="relational reading" value={mode} options={MODES} onChange={mode => patch({ mode, cluster: undefined, relation: undefined, relationPage: 0, evidencePage: 0 })} />
      <details className="nw-relation-options"><summary className="nw-relation-options-title">Reading range</summary><div className="nw-reader-filters">
        <SelectMenu label="Cluster grouping field" value={view.groupField ?? ''} options={view.groupFields.map(field => ({ value: field, label: field }))} onChange={groupField => patch({ groupField, cluster: undefined, clusterPage: 0, memberPage: 0, relationPage: 0 })} />
        <Checkbox checked={view.filter.reader} label="only explicitly disclosed" onChange={reader => patch({ reader })} />
        <Checkbox checked={view.filter.unknown} disabled={view.filter.reader} label="including unknown time" onChange={unknown => patch({ unknown })} />
        <Checkbox checked={view.filter.plans} label="Include planning information" onChange={plans => patch({ plans })} />
        <label className="nw-reader-field">Older Relationship Threshold (Chapter)<Input type="number" aria-label="earlier relation threshold" min={1} max={1000000} value={request.foldAfter ?? 180} onChange={e => { const n = Number(e.target.value); if (Number.isSafeInteger(n) && n > 0) patch({ foldAfter: n, relationPage: 0 }) }} /></label>
        <span className="nw-viz-note">Star cluster according to visible power/familylabelreceiveaccepted earlierevidence,NoIndicates exitorrelationshipInvalid.</span></div></details>
    </div>
    {data.error ? <p className="nw-error" role="alert">{data.error}</p> : null}
    <div className={`nw-reader-workspace ${peopleOpen ? 'people-open' : ''}`}>
      <aside className="nw-people-index" aria-label="Character index"><div className="nw-reader-section-head"><strong>People and information</strong><Tag>{view.catalog.total}</Tag></div>
        <Input icon={<IconSearch size={14} />} aria-label="Search graph" placeholder="name, alias, path" value={query} onChange={e => setQuery(e.target.value)} />
        <div className="nw-people-list">{view.catalog.items.map(item => <button type="button" className="nw-person-row" key={item.id} aria-pressed={person?.id === item.id} onClick={() => selectPerson(item.id)}>
          <span className="nw-person-name">{item.displayName}</span><span className="nw-person-note">{item.kind} · {item.recordChapter ? `recent records No.${item.recordChapter}Chapter` : 'Time unknown'}</span></button>)}</div>
        <Pager page={view.catalog} label="Character index" change={catalogPage => patch({ catalogPage })} />
      </aside>
      <div className="nw-reader-content">
        <div className="nw-reader-breadcrumb"><strong>{person?.displayName ?? 'relationship information'}</strong>
          {view.cluster ? <><span className="nw-viz-note">/ {view.cluster.label} · {view.cluster.members}people</span><Button variant="ghost" size="sm" icon={<IconClose size={14} />} onClick={() => patch({ cluster: undefined, relationPage: 0 })}>Collapse star cluster</Button></> : <span className="nw-viz-note">{view.clusters.total}star cluster · {view.groupField ? `Press "${view.groupField}"` : 'Unmarked grouping field'}  · exceed{view.foldAfter}Chapter folded when no new evidence</span>}</div>
        <div ref={explorer} className="nw-story-explorer nw-explorer has-detail nw-reader-explorer">
          <div className="nw-reader-canvas-column"><GraphCanvas label="Character relationship diagram" compact readingCards positions={points} dragged={dragged.current} fullscreenRoot={explorer}
            nodes={view.graph.records.map(node => ({ ...points.get(node.id)!, id: node.id, label: node.label, kind: node.kind, sublabel: node.status, plan: node.plan, card: true }))}
            edges={[...view.graph.edges.map(edge => ({ ...edge, label: `${edge.label}${edge.qualifier && edge.qualifier !== 'asserted' ? ' · ' + qualifiers[edge.qualifier] : ''}`,
              caption: `${edge.label.replace(' · recent records', '')}${edge.qualifier && edge.qualifier !== 'asserted' ? ' · ' + qualifiers[edge.qualifier] : ''}`,
              dashed: !edge.relation, extracted: edge.evidenceKind === 'extracted', active: edge.from === selected || edge.to === selected || edge.id === selected })), ...groupedEdges.map(edge => ({ ...edge, active: selected === person?.id }))]}
            selected={selected} focus={focus} onSelect={select} />
            <div className="nw-reader-timeline"><Button size="sm" variant="ghost" icon={<IconChevronLeft size={14} />} aria-label="Previous record chapter" disabled={previous === undefined} onClick={() => jumpChapter(previous!)} />
              <label className="nw-reader-chapter">Up to chapter<Input type="number" aria-label="Map chapter" min={1} max={view.graph.maxChapter} value={chapter} onChange={e => { const at = Number(e.target.value); if (Number.isSafeInteger(at) && at > 0) jumpChapter(at) }} /></label>
              <span className="nw-viz-note">/ {view.graph.maxChapter}</span><Button size="sm" variant="ghost" icon={<IconChevronRight size={14} />} aria-label="Next record chapter" disabled={next === undefined} onClick={() => jumpChapter(next!)} />
              <Button size="sm" variant="ghost" onClick={() => jumpChapter(view.graph.maxChapter)}>Latest</Button></div>
            <p className="nw-reader-legend">sidetextforrecent records,Norepresentcurrentrelationship.solid line · clear relationship pointline · pumptake arrow · Quote star cluster · Expand information</p>
          </div>
          <aside className="nw-inspector nw-reader-inspector" aria-label="Details of relationship evidence">
            <div className="nw-reader-section-head"><strong>{view.selectedRelation ? 'evidence of relationship' : person?.displayName ?? 'Information details'}</strong><Button size="sm" variant="ghost" onClick={() => { setRecordsOpen(value => !value); patch({ relation: undefined, evidencePage: 0 }) }}>{recordsOpen ? 'Related parties' : 'Character records'}</Button></div>
            {!recordsOpen ? <>
              {view.cluster && view.members.total ? <details className="nw-relation-options"><summary className="nw-relation-options-title">cluster members · {view.members.total}</summary>{view.members.items.map(member => <button type="button" key={member.id} className="nw-person-row" onClick={() => selectPerson(member.id)}>{member.displayName}</button>)}<Pager page={view.members} label="cluster members" change={memberPage => patch({ memberPage })} /></details> : null}
              {view.clusters.total && !view.cluster ? <section aria-label="relationship cluster"><h3 className="nw-relation-section-title">{mode === 'all' ? 'Tag cluster' : 'earlier relationship cluster'}</h3>
                {view.clusters.items.map(cluster => <button type="button" className="nw-cluster-row" key={cluster.id} onClick={() => { patch({ cluster: cluster.id, relationPage: 0, memberPage: 0, relation: undefined }); setRecordsOpen(false) }}><strong>{cluster.label}</strong><span className="nw-person-note">{cluster.members}people · {cluster.evidence}pieces of evidence{cluster.lastChapter ? ` · most recent${cluster.lastChapter}Chapter` : ''}</span></button>)}<Pager page={view.clusters} label="StarCluster" change={clusterPage => patch({ clusterPage })} /></section> : null}
              <section aria-label="Full list of relationship evidence"><h3 className="nw-relation-section-title">{view.cluster ? 'Star cluster related parties' : mode === 'person' ? 'Recent related parties' : 'Relationships and References'} · {view.relations.total}</h3>
                {view.relations.items.map(relation => <button type="button" key={relation.id} className="nw-relation-line" onClick={() => selectRelation(relation)}><strong className="nw-person-name">{otherName(relation)}</strong>
                  <span className="nw-relation-line-label">Recent records:{relation.latest?.label}{relation.latest?.qualifier ? ` · ${qualifiers[relation.latest.qualifier]}` : ''}</span>
                  <span className="nw-person-note">{relation.count}pieces of evidence · {relation.lastChapter ? `most recent${relation.lastChapter}Chapter` : 'Time unknown'}{relation.changed ? ' · Record of this chapter' : ''}</span></button>)}
                {!view.relations.total ? <p className="nw-empty">There are no related parties in the current scope. You can expand the cluster or adjust the chapter.</p> : null}
                <Pager page={view.relations} label="Related parties" change={relationPage => patch({ relationPage })} /></section>
            </> : <><h3 className="nw-relation-section-title">{view.selectedRelation ? 'Relationship records and changes' : 'Person-by-person records'} · {view.details.total}</h3>
              {view.selectedRelation ? <section aria-label="Relationship record changes"><p className="nw-viz-note">The following are variations of labels or qualifications in evidence and do not represent full relationship status.</p><ol className="nw-reader-transitions">{view.transitions.items.map(point => <li key={point.id}><button type="button" className="nw-link-button" onClick={() => patch({ evidenceId: point.evidenceId ?? point.id })}>{point.chapter ? `No.${point.chapter}Chapter` : 'Time unknown'} · {point.label}{point.qualifier ? `(${qualifiers[point.qualifier]})` : ''}</button></li>)}</ol><Pager page={view.transitions} label="relationship changes" change={transitionPage => patch({ transitionPage })} /></section> : null}
              <ol className="nw-graph-history">{view.details.items.map((item, i) => {
                const evidence = view.evidence.find(row => row.id === item.evidenceId)
                const qualifier = 'qualifier' in item ? String(item.qualifier) : undefined
                return <li key={`${item.id}:${item.line}:${i}`} data-evidence-selected={request.evidenceId === item.evidenceId || request.evidenceId === item.id || undefined}><span className="nw-person-note">{item.recordChapter ? `No. ${item.recordChapter} Chapter records` : 'Recording time unknown'}{qualifier ? ' · ' + qualifiers[qualifier] : ''}</span>
                  <p className="nw-evidence-quote">{evidence?.location.quote ?? item.preview}</p><PathLabel path={item.source.path} />
                  <button type="button" className="nw-link-button" aria-label={`Open the ${evidence?.location.startLine ?? item.line} Line historical sources`} onClick={() => void open(item)}><IconOpen size={14} />Open the original text</button>
                  {evidence?.relatedChapters?.map(ref => <button type="button" key={ref.path} className="nw-link-button" onClick={() => { collapseVisual(explorer.current); void store.open(sessionId, ref) }}>Related Final Chapter · {ref.path.split('/').at(-1)}</button>)}</li>
              })}</ol><Pager page={view.details} label="original text evidence" change={evidencePage => patch({ evidencePage, evidenceId: undefined })} /></>}
          </aside>
        </div>
      </div>
    </div>
    {view.unassigned.total ? <details className="nw-unassigned"><summary className="nw-relation-options-title">unattributed evidence · {view.unassigned.total}</summary>{view.unassigned.items.map(item => <div key={item.id}><p className="nw-viz-note">{item.from} → {item.to} · {item.label} · {qualifiers[item.qualifier]}</p><button type="button" className="nw-link-button" onClick={() => void open(item)}>Open the original text</button></div>)}<Pager page={view.unassigned} label="unattributed evidence" change={unassignedPage => patch({ unassignedPage })} /></details> : null}
    {view.graph.warnings.length ? <details className="nw-viz-notes"><summary className="nw-relation-options-title">Source Diagnosis · {view.graph.warnings.length}</summary><ul className="nw-viz-notes-list">{view.graph.warnings.map((item, i) => <li key={i}><button type="button" className="nw-link-button" onClick={() => void store.open(sessionId, { space, path: item.path })}>{item.path}</button>:{item.message}</li>)}</ul></details> : null}
  </div>
}
