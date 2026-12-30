import React, { useEffect, useRef, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { workflowStages, runLabels, type WorkflowView as WorkflowData } from '../study/workflow-types'
import { IconActivity, IconClose, IconLocate, IconOpen } from './icons'
import { SelectMenu } from './select-menu'
import { HintTooltip } from './tooltip'
import type { ChapterView } from '../study/types'
import { callStudy } from './api'
import { useStudy } from './hooks'
import type { EditorStore } from './store'
import { ArchifyWorkflow } from './workflow-artwork-view'
import { callsForNode, workflowDisplay, workflowNodes, type WorkflowNodeId } from './workflow-display'
import { novelToolTitles } from './tool-result'

function useWorkflow(sessionId: string, space: string) {
  const [value, setValue] = useState<WorkflowData>(), [error, setError] = useState('')
  useEffect(() => {
    const abort = new AbortController(); let timer: ReturnType<typeof setTimeout>
    const update = async () => {
      try {
        const next = await callStudy<WorkflowData>(sessionId, 'workflow', { space }, abort.signal)
        if (!abort.signal.aborted) { setValue(next); setError('') }
      } catch { if (!abort.signal.aborted) setError('The connection has been disconnected and is being reconnected.') }
      if (!abort.signal.aborted) timer = setTimeout(() => void update(), document.hidden ? 3000 : 750)
    }
    void update()
    return () => { abort.abort(); clearTimeout(timer) }
  }, [sessionId, space])
  return { value, error }
}
interface Props { sessionId: string; space: string; store: EditorStore; refresh: number; compact?: boolean; onFactsChange?(at: number): void }
export function WritingWorkflow(props: Props) {
  // Remount the entire projection on identity changes; never show another book's old selection.
  return <WorkflowContent key={props.sessionId + ':' + props.space} {...props} />
}
function WorkflowContent({ sessionId, space, store, refresh, compact, onFactsChange }: Props) {
  const [expanded, setExpanded] = useState(!compact)
  const live = useWorkflow(sessionId, space)
  // A tool result invalidates the facts; only the chapter API can confirm completion.
  const settledAt = (live.value?.calls ?? []).reduce((latest, call) => call.stage ? Math.max(latest, call.ended ?? 0) : latest, 0)
  const notifiedFacts = useRef(0)
  useEffect(() => { if (settledAt && notifiedFacts.current !== settledAt) { notifiedFacts.current = settledAt; onFactsChange?.(settledAt) } }, [settledAt, onFactsChange])
  const chapters = useStudy<ChapterView>(sessionId, 'chapters', { space }, refresh + settledAt)
  const [picked, setPicked] = useState<WorkflowNodeId>(), [focus, setFocus] = useState<{ id: string }>(), [chapter, setChapter] = useState(0)
  const display = workflowDisplay(live.value, chapter, Boolean(live.error))
  const currentStage = workflowStages.find(s => s.id === display.current?.stage)
  const selected = workflowNodes.find(s => s.id === picked)
  const selectionCalls = picked ? callsForNode(display.calls, picked).slice().sort((a, b) => b.started - a.started).slice(0, 8) : []
  const chapterOptions = [...new Set([...(chapters.value?.chapters.map(c => c.chapter) ?? []), ...(live.value?.calls ?? []).flatMap(c => c.chapter ? [c.chapter] : [])])].filter(n => n > 0).sort((a, b) => a - b)
  const isFinalized = (c: ChapterView['chapters'][number]) => c.finalized ?? c.status === 'Complete'
  const finalized = Boolean(chapter && chapters.value?.chapters.some(c => c.chapter === chapter && isFinalized(c)))
  const title = live.error ? 'The connection has been lost' : !live.value ? 'Connecting' : !live.value.available ? 'Running records are temporarily unavailable' : live.value.syncing ? 'Reading records'
    : display.current ? (currentStage?.label ?? 'Processing') + ' · ' + runLabels[display.current.state]
    : chapter ? 'There are no ongoing operations in this chapter.' : live.value.waiting ? 'this session · To be confirmed' : live.value.active ? 'This session is being processed' : 'There are currently no operations in progress'
  return <>
    <div className="nw-flow-summary" role="status"><IconActivity size={20} className="nw-flow-icon" /><div className="nw-flow-text"><strong>{title}</strong><span className="nw-flow-detail">{chapter ? 'No. ' + chapter + ' Chapter' : display.current?.chapter ? 'No. ' + display.current.chapter + ' Chapter' : 'Follow tool calls for this session'}</span></div>
      {display.currentNode ? <Button variant="ghost" size="sm" icon={<IconLocate size={14} />} onClick={() => { setExpanded(true); setPicked(display.currentNode); setFocus({ id: display.currentNode! }) }}>Back to the present</Button> : null}</div>
    <div className="nw-flow-toolbar">
      <SelectMenu label="Select process chapter" value={String(chapter)} onChange={value => setChapter(Number(value))}
        options={[{ value: '0', label: 'All chapters' }, ...chapterOptions.map(n => ({ value: String(n), label: 'No. ' + n + ' Chapter' }))]} />
      <span className="nw-viz-note">{chapters.value?.chapters.filter(isFinalized).length ?? 0}  Chapter has been finalized</span>
      {compact ? <Button variant="ghost" size="sm" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? 'Close the complete process' : 'Expand the complete process'}</Button> : null}
    </div>
    {compact && !expanded ? <div className="nw-stage-list" aria-label="Checkable steps in this chapter">{display.nodes.filter(node => ['outline', 'materials', 'draft', 'review', 'revision', 'package', 'approval', 'settled'].includes(node.id)).map(node => <button type="button" className="nw-stage-item" key={node.id} onClick={() => { setExpanded(true); setPicked(node.id) }}><span className="nw-stage-name">{workflowNodes.find(item => item.id === node.id)?.label}</span><span className="nw-viz-note">{node.label || 'No execution record'}</span></button>)}</div> : null}
    {expanded ? <div className={'nw-explorer nw-flow-explorer ' + (selected ? 'has-detail' : '')}>
      <ArchifyWorkflow activities={display.nodes} selected={picked} focus={focus} onSelect={setPicked} finalized={finalized} />
      {selected ? <aside className="nw-inspector"><HintTooltip tip="Close details" side="left"><button type="button" className="nw-icon nw-inspector-close" aria-label="Close details" onClick={() => setPicked(undefined)}><IconClose size={16} /></button></HintTooltip>
        <small>{chapter ? 'No. ' + chapter + ' Chapter' : 'All chapters'}</small><h3>{selected.label}</h3><p>{selected.note}</p>
        {picked === 'wait' && chapter ? <p>{finalized ? 'This chapter has been finalized.' : 'There are no finalized facts for this chapter.'}</p> : null}
        <h4>recent operations</h4>
        {!selectionCalls.length ? <p>There is currently no corresponding record for this session.</p> : <ol className="nw-run-list">{selectionCalls.map(call => <li key={call.id}>
          <strong>{runLabels[call.state]}{call.chapter ? ' · No. ' + call.chapter + ' Chapter' : ''}</strong>
          <p>{workflowStages.find(s => s.id === call.stage)?.label ?? 'Others'} · {novelToolTitles[call.name] ?? call.name}</p>
          <p>{call.summary}</p><small>{new Date(call.started).toLocaleTimeString('zh-CN')}{call.ended !== undefined ? ' · ' + Math.max(0, Math.round((call.ended - call.started) / 1000)) + ' seconds' : ''}</small>
        </li>)}</ol>}
        {chapters.value?.chapters.filter(c => c.source && c.chapter > 0 && (!chapter || c.chapter === chapter)).slice(-3).map(c => <button type="button" className="nw-source-button" key={c.volume + '-' + c.chapter} onClick={() => { if (c.source) void store.open(sessionId, c.source) }}><IconOpen size={14} />No. {c.chapter}  Chapter · Open the original text</button>)}
      </aside> : null}
    </div> : null}
    <p className="nw-viz-note">The node mark indicates the status of the operation and does not mean that the entire link has been completed.</p>
    {live.error ? <p className="nw-viz-note" role="alert">{live.error}.</p> : null}
    {display.calls.some(c => !c.stage) || (!chapter && live.value?.otherActive) ? <p className="nw-viz-note">The process cannot be determined for some operations. You can check the details in the conversation.</p> : null}
    {chapters.error ? <p className="nw-error">Failed to read chapter data:{chapters.error}</p> : null}
  </>
}
