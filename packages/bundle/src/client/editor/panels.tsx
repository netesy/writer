import * as React from 'react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { EditorView } from '@codemirror/view'
import { SearchQuery, findNext, findPrevious, getSearchQuery, replaceAll, replaceNext, setSearchQuery } from '@codemirror/search'
import { Input } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  IconChevronDown, IconChevronUp, IconClose, IconFontLarger, IconFontSmaller, IconIndent, IconLineHeight, IconMatchCase, IconMinus,
  IconNarrower, IconPageWidth, IconPlus, IconReplace, IconReplaceAll, IconSearch, IconWider,
} from '../icons'
import { HintTooltip } from '../tooltip'
import type { OutlineEntry } from './commands'

export interface Typography { font: 'serif' | 'sans'; size: number; leading: number; measure: 'narrow' | 'medium' | 'full'; indent: boolean }
export const DEFAULT_TYPOGRAPHY: Typography = { font: 'serif', size: 17, leading: 1.9, measure: 'medium', indent: true }
export const TYPE_LIMITS = { sizeMin: 14, sizeMax: 22, leadingMin: 1.6, leadingMax: 2.2 }

function IconButton({ tip, onClick, children, pressed, disabled, className }: {
  tip: string; onClick: () => void; children: React.ReactNode; pressed?: boolean; disabled?: boolean; className?: string
}) {
  return <HintTooltip tip={tip}><button type="button" className={'ed-icon' + (className ? ' ' + className : '')} aria-label={tip.split(' · ')[0]} aria-pressed={pressed} disabled={disabled}
    onMouseDown={event => event.preventDefault()} onClick={onClick}>{children}</button></HintTooltip>
}

function matchInfo(view: EditorView): { index: number; total: number } {
  const query = getSearchQuery(view.state)
  if (!query.valid) return { index: 0, total: 0 }
  const cursor = query.getCursor(view.state)
  const { from, to } = view.state.selection.main
  let total = 0, index = 0
  for (let next = cursor.next(); !next.done; next = cursor.next()) {
    total++
    if (next.value.from === from && next.value.to === to) index = total
    if (total > 999) break
  }
  return { index, total }
}

export function FindPanel({ view, replace, tick, writable, onClose }: {
  view: EditorView; replace: boolean; tick: number; writable: boolean; onClose: () => void
}) {
  const [search, setSearch] = useState(() => getSearchQuery(view.state).search || view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to).split('\n')[0] || '')
  const [replacement, setReplacement] = useState('')
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [showReplace, setShowReplace] = useState(replace && writable)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { if (writable) setShowReplace(value => value || replace) }, [replace, writable])
  useEffect(() => { input.current?.focus(); input.current?.select() }, [])
  useEffect(() => {
    view.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search, replace: replacement, caseSensitive, literal: true })) })
  }, [view, search, replacement, caseSensitive])
  const info = search ? matchInfo(view) : { index: 0, total: 0 }
  void tick
  const keys = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') { event.preventDefault(); onClose() }
    else if (event.key === 'Enter') { event.preventDefault(); (event.shiftKey ? findPrevious : findNext)(view) }
  }
  return <div className="ed-float ed-find" role="search" aria-label="Find and replace">
    <div className="ed-find-row">
      <Input className="ed-find-input" icon={<IconSearch size={14} />} ref={input} value={search} placeholder="Find" aria-label="Find something" onChange={event => setSearch(event.target.value)} onKeyDown={keys} />
      <span className="ed-find-count" aria-live="polite">{search ? info.total ? `${info.index || '–'}/${info.total}` : 'No result' : ''}</span>
      <IconButton tip="case sensitive" pressed={caseSensitive} onClick={() => setCaseSensitive(value => !value)}><IconMatchCase size={16} /></IconButton>
      <IconButton tip="Previous · Shift Enter" disabled={!info.total} onClick={() => findPrevious(view)}><IconChevronUp size={16} /></IconButton>
      <IconButton tip="next · Enter" disabled={!info.total} onClick={() => findNext(view)}><IconChevronDown size={16} /></IconButton>
      <IconButton tip="replace · Ctrl H" pressed={showReplace} disabled={!writable} onClick={() => setShowReplace(value => !value)}><IconReplace size={16} /></IconButton>
      <IconButton tip="Close · Esc" onClick={onClose}><IconClose size={16} /></IconButton>
    </div>
    {showReplace && writable && <div className="ed-find-row">
      <Input className="ed-find-input" icon={<IconReplace size={14} />} value={replacement} placeholder="Replace with" aria-label="Replace with" onChange={event => setReplacement(event.target.value)} onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); onClose() } else if (event.key === 'Enter') { event.preventDefault(); replaceNext(view) } }} />
      <IconButton tip="replace current" disabled={!info.total} onClick={() => replaceNext(view)}><IconReplace size={16} /></IconButton>
      <IconButton tip="Replace all" disabled={!info.total} onClick={() => replaceAll(view)}><IconReplaceAll size={16} /></IconButton>
    </div>}
  </div>
}

export function TypePanel({ value, onChange, onClose }: { value: Typography; onChange: (patch: Partial<Typography>) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { ref.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true }) }, [])
  const set = onChange
  return <div ref={ref} className="ed-float ed-type" role="dialog" aria-label="Typesetting" onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); onClose() } }}>
    <div className="ed-type-row" role="group" aria-label="font">
      <HintTooltip tip="Song Dynasty"><button type="button" className="ed-font-sample is-serif" aria-label="Song Dynasty" aria-pressed={value.font === 'serif'} onClick={() => set({ font: 'serif' })}>text</button></HintTooltip>
      <HintTooltip tip="black body"><button type="button" className="ed-font-sample is-sans" aria-label="black body" aria-pressed={value.font === 'sans'} onClick={() => set({ font: 'sans' })}>text</button></HintTooltip>
      <span className="ed-type-gap" />
      <IconButton tip="Indent the first line by two words" pressed={value.indent} onClick={() => set({ indent: !value.indent })}><IconIndent size={16} /></IconButton>
      <IconButton tip="Close · Esc" onClick={onClose}><IconClose size={16} /></IconButton>
    </div>
    <div className="ed-type-row" role="group" aria-label="Font size">
      <IconButton tip="Reduce font size" disabled={value.size <= TYPE_LIMITS.sizeMin} onClick={() => set({ size: value.size - 1 })}><IconFontSmaller size={16} /></IconButton>
      <span className="ed-type-value" aria-label={'Font size ' + value.size}>{value.size}</span>
      <IconButton tip="Enlarge font size" disabled={value.size >= TYPE_LIMITS.sizeMax} onClick={() => set({ size: value.size + 1 })}><IconFontLarger size={16} /></IconButton>
      <span className="ed-type-gap" />
      <IconLineHeight size={16} className="ed-type-lead" />
      <IconButton tip="Tighten line spacing" disabled={value.leading <= TYPE_LIMITS.leadingMin} onClick={() => set({ leading: Math.round((value.leading - 0.1) * 10) / 10 })}><IconMinus size={16} /></IconButton>
      <span className="ed-type-value" aria-label={'line spacing ' + value.leading}>{value.leading.toFixed(1)}</span>
      <IconButton tip="widen line spacing" disabled={value.leading >= TYPE_LIMITS.leadingMax} onClick={() => set({ leading: Math.round((value.leading + 0.1) * 10) / 10 })}><IconPlus size={16} /></IconButton>
    </div>
    <div className="ed-type-row" role="group" aria-label="Core width">
      <IconButton tip="Narrow core" pressed={value.measure === 'narrow'} onClick={() => set({ measure: 'narrow' })}><IconNarrower size={16} /></IconButton>
      <IconButton tip="Standard version" pressed={value.measure === 'medium'} onClick={() => set({ measure: 'medium' })}><IconPageWidth size={16} /></IconButton>
      <IconButton tip="Cover the side rails" pressed={value.measure === 'full'} onClick={() => set({ measure: 'full' })}><IconWider size={16} /></IconButton>
    </div>
  </div>
}

export function OutlinePanel({ entries, current, onPick, onClose }: { entries: OutlineEntry[]; current: number; onPick: (entry: OutlineEntry) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { ref.current?.querySelector<HTMLButtonElement>('.is-current, button')?.focus({ preventScroll: true }) }, [])
  const keys = (event: React.KeyboardEvent) => {
    const list = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('.ed-outline-item') ?? [])
    const index = list.indexOf(document.activeElement as HTMLButtonElement)
    if (event.key === 'Escape') { event.preventDefault(); onClose() }
    else if (event.key === 'ArrowDown' && list.length) { event.preventDefault(); list[(index + 1) % list.length]?.focus() }
    else if (event.key === 'ArrowUp' && list.length) { event.preventDefault(); list[(index - 1 + list.length) % list.length]?.focus() }
  }
  return <div ref={ref} className="ed-float ed-outline" role="dialog" aria-label="outline" onKeyDown={keys}>
    {entries.length ? entries.map((entry, index) => <button key={entry.from} type="button" className={'ed-outline-item level-' + entry.level + (index === current ? ' is-current' : '')}
      onClick={() => onPick(entry)}>{entry.text || 'Untitled'}</button>) : <p className="ed-outline-empty">This document has no title</p>}
  </div>
}
