import React, { useEffect, useId, useState } from 'react'
import { FileTypeIcon, Input, PathLabel, SegmentedTabs, Tag, classifyFileType, type TagTone } from '@deepseek-ai/dsh-client-ui-primitives'
import type { FileRef, StudyShelf, TreeEntry } from '../study/types'
import { IconBook, IconChevronRight, IconDatabase, IconFolder, IconFolderOpen, IconRefresh, IconSearch, IconSettings } from './icons'
import { openPluginSettings } from './plugin-nav'
import { HintTooltip } from './tooltip'
import type { ClientHost, WorkspaceProps } from './host'
import type { EditorStore } from './store'
import { fileKey } from './store'
import { useEditor, useSession, useStudy } from './hooks'
import { useDirectoryWatch } from './watch'
import type { OpenIndex } from './indexing'

export interface StudyUI { readonly host: ClientHost; readonly store: EditorStore; readonly openIndex?: OpenIndex }
type DirectoryUI = StudyUI & { sessionId: string; watchProtocol: StudyShelf['watchProtocol'] }

const depthStyle = (depth: number) => ({ '--nw-depth': depth }) as React.CSSProperties
const BADGE_TONES: Readonly<Record<string, TagTone>> = { AbnormalFormat: 'danger', ManuscriptToBeReviewed: 'warning', AuthorSHandModification: 'warning', AtWork: 'warning' }

/** DSH's own file-type glyph, the same one its file sidebar draws at 16px; the kind stays readable for probes. */
function FileIcon({ name }: { name: string }) {
  const kind = classifyFileType(name)
  return <span className="nw-file-icon" data-file-type={kind}><FileTypeIcon kind={kind} size={16} /></span>
}

function Badge({ text }: { text: string }) {
  return <Tag className="nw-badge" tone={BADGE_TONES[text] ?? 'neutral'}>{text}</Tag>
}

function Tree({ refValue, absolutePath, depth = 0, ...ui }: DirectoryUI & { refValue: FileRef; absolutePath?: string; depth?: number }) {
  const { host, sessionId, store, watchProtocol } = ui
  useDirectoryWatch(host, sessionId, absolutePath, store, watchProtocol)
  const state = useEditor(store, sessionId)
  const { value, error, loading } = useStudy<readonly TreeEntry[]>(sessionId, 'tree', { ref: refValue }, state.refresh)
  if (loading && !value) return <div className="nw-tree-skeleton" style={depthStyle(depth)} role="status" aria-label="Reading..."><span className="nw-tree-skeleton-line" /><span className="nw-tree-skeleton-line" /></div>
  if (error) return <p className="nw-error nw-tree-note" style={depthStyle(depth)} role="alert">{error}</p>
  if (!value?.length) return <p className="nw-empty nw-tree-note" style={depthStyle(depth)}>Empty directory</p>
  return <ul className="nw-tree" style={depthStyle(depth)} aria-label={refValue.path || 'File directory'}>{value.map(entry => <TreeRow key={fileKey(entry.ref)} {...ui} entry={entry} depth={depth} />)}</ul>
}

function TreeRow({ entry, depth, ...ui }: DirectoryUI & { entry: TreeEntry; depth: number }) {
  const { sessionId, store } = ui
  const [expanded, setExpanded] = useState(false)
  const state = useEditor(store, sessionId)
  const key = fileKey(entry.ref)
  const buffer = state.buffers[key]
  const dirty = !!buffer && buffer.text !== buffer.document.body
  return <li>
    <button type="button" className={`nw-tree-row ${entry.draft ? 'nw-draft' : ''} ${state.current === key ? 'is-selected' : ''}`}
      aria-expanded={entry.directory ? expanded : undefined} disabled={!!entry.error} title={entry.error ?? entry.ref.path}
      onClick={() => entry.directory ? setExpanded(!expanded) : void store.open(sessionId, entry.ref)}>
      {entry.directory ? <><IconChevronRight size={12} className={`nw-chevron ${expanded ? 'nw-rotate' : ''}`} />{expanded ? <IconFolderOpen size={16} className="nw-folder" /> : <IconFolder size={16} className="nw-folder" />}</> : <><span className="nw-tree-spacer" /><FileIcon name={entry.name} /></>}
      <span className="nw-file-name">{entry.name}</span>{dirty ? <span className="nw-dirty" title="Changes not saved">●</span> : null}
      {entry.badge ? <Badge text={entry.badge} /> : entry.name === 'Draft area' ? <Badge text="AtWork" /> : null}
    </button>
    {entry.error ? <small className="nw-error">{entry.error}</small> : null}
    {entry.directory && expanded ? <Tree {...ui} refValue={entry.ref} absolutePath={entry.absolutePath} depth={depth + 1} /> : null}
  </li>
}

function Book({ book, initial, ...ui }: DirectoryUI & { book: StudyShelf['books'][number]; initial: boolean }) {
  const [expanded, setExpanded] = useState(initial)
  return <section className="nw-book">
    <button type="button" className="nw-book-row" aria-expanded={expanded} disabled={!!book.error} onClick={() => setExpanded(!expanded)}>
      <IconChevronRight size={14} className={`nw-chevron ${expanded ? 'nw-rotate' : ''}`} /><span className="nw-book-icon"><IconBook size={20} /></span>
      <span className="nw-book-description"><strong>{book.name}</strong><small>{book.error ?? book.progress}</small></span>
    </button>
    {expanded && !book.error ? <Tree {...ui} refValue={{ space: book.id, path: '' }} absolutePath={book.absolutePath} /> : null}
  </section>
}

function StudyBrowser({ sessionId, store, host, openIndex, useSectionScroller }: { sessionId: string; store: EditorStore; host: ClientHost; openIndex?: OpenIndex; useSectionScroller: WorkspaceProps['useSectionScroller'] }) {
  const sectionScroller = useSectionScroller()
  const state = useEditor(store, sessionId)
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  useEffect(() => { const timer = window.setTimeout(() => setSearch(query.trim()), 200); return () => window.clearTimeout(timer) }, [query])
  const shelf = useStudy<StudyShelf>(sessionId, 'shelf', {}, state.refresh)
  const ui = { host, sessionId, store, watchProtocol: shelf.value?.watchProtocol }
  const watchError = useDirectoryWatch(host, sessionId, shelf.value?.workspace, store, ui.watchProtocol)
  const found = useStudy<{ entries: readonly TreeEntry[]; limited: boolean }>(sessionId, search ? 'search' : null, { query: search }, state.refresh)
  return <div className="nw-study">
    <div className="nw-search-row"><Input className="nw-search" icon={<IconSearch size={14} />} aria-label="Search for a book title or file" placeholder="Search for a book title or file..." value={query} onChange={event => setQuery(event.target.value)} />
      <HintTooltip tip="Open plugin settings" side="bottom"><button type="button" className="nw-icon" aria-label="Open plugin settings" onClick={() => openPluginSettings(host, { kind: 'bundle' })}><IconSettings size={16} /></button></HintTooltip>
      {openIndex ? <HintTooltip tip="Search index" side="bottom"><button type="button" className="nw-icon" aria-label="View search index" disabled={!shelf.value?.books.some(book => !book.error)} onClick={() => openIndex(sessionId)}><IconDatabase size={16} /></button></HintTooltip> : null}
      <HintTooltip tip="Refresh table of contents and opened text" side="bottom"><button type="button" className="nw-icon" aria-label="Refresh study room" onClick={() => void store.refresh(sessionId)}><IconRefresh size={16} /></button></HintTooltip></div>
    {watchError ? <p className="nw-empty" role="status">{watchError}</p> : null}
    {state.error || shelf.error ? <p className="nw-error" role="alert">{state.error ?? shelf.error}</p> : null}
    <div className="nw-shelf-scroll" ref={sectionScroller.bindScrollerRef}>
      {shelf.loading && !shelf.value ? <p className="nw-empty">Reading the study...</p> : null}
      {query.trim() ? <>
        {found.error ? <p className="nw-error" role="alert">{found.error}</p> : null}
        {found.loading && !found.value || search !== query.trim() ? <p className="nw-empty">Searching...</p> : null}
        {found.value?.entries.map(entry => <button type="button" className="nw-search-result" key={fileKey(entry.ref)} onClick={() => void store.open(sessionId, entry.ref)}>
          <FileIcon name={entry.name} /><span className="nw-search-result-text"><strong>{entry.name}</strong><small>{entry.ref.space === 'shared' ? 'Share information' : shelf.value?.books.find(book => book.id === entry.ref.space)?.name} / {entry.ref.path}</small></span>
        </button>)}
        {found.value && !found.value.entries.length ? <p className="nw-empty">No matching manuscripts or materials</p> : null}
        {found.value?.limited ? <p className="nw-empty">There are many results, please narrow the search scope</p> : null}
      </> : shelf.value ? <>
        <div className="nw-section-title"><span>my work</span><span>{shelf.value.books.length}</span></div>
        {shelf.value.books.map((book, index) => <Book key={book.id} {...ui} book={book} initial={index === 0} />)}
        {!shelf.value.books.length ? <p className="nw-empty">There are no works in the current scope of work. Start ideating in a conversation, or switch to a workspace that already has a library.</p> : null}
        <div className="nw-section-title"><span>Share information</span></div>
        {shelf.value.shared ? <Tree {...ui} refValue={{ space: 'shared', path: '' }} absolutePath={shelf.value.workspace + '/study room'} /> : <p className={shelf.value.sharedError ? 'nw-error' : 'nw-empty'}>{shelf.value.sharedError ?? 'There is currently no shared information in the study room.'}</p>}
      </> : null}
    </div>
    {shelf.value ? <footer className="nw-workspace-path"><PathLabel path={shelf.value.workspace} /></footer> : null}
  </div>
}

export function WorkspaceStudyTabs({ wide, expandSidebar, renderSlot, useSectionScroller, host, store, openIndex }: WorkspaceProps & StudyUI) {
  const [tab, setTab] = useState<'workspace' | 'study'>('study')
  const sessionId = useSession(host)
  const id = useId()
  useEffect(() => { const show = () => setTab('study'); window.addEventListener('webnovel:show-study', show); return () => window.removeEventListener('webnovel:show-study', show) }, [])
  if (!wide) return <div className="webnovel nw-rail"><HintTooltip tip="Expand study" side="right"><button type="button" className="nw-icon" aria-label="Expand study" onClick={expandSidebar}><IconBook size={20} /></button></HintTooltip></div>
  const tabs = [
    { value: 'workspace' as const, id: id + 'workspace', panelId: id + 'workspace-panel', label: <><IconFolder size={14} />workspace</> },
    { value: 'study' as const, id: id + 'study', panelId: id + 'study-panel', label: <><IconBook size={14} />study room</> },
  ] as const
  return <div className="webnovel nw-left" data-section-scroller="">
    <SegmentedTabs className="nw-tabs" label="Navigation categories" items={tabs} value={tab} onChange={setTab} />
    <div className="nw-native-workspaces" id={tabs[0].panelId} role="tabpanel" aria-labelledby={tabs[0].id} hidden={tab !== 'workspace'}>{renderSlot('webnovel.workspaces', { wide: wide && tab === 'workspace', expandSidebar, useSectionScroller })}</div>
    {tab === 'study' ? <div className="nw-study-panel" id={tabs[1].panelId} role="tabpanel" aria-labelledby={tabs[1].id}>
      {sessionId ? <StudyBrowser key={sessionId} sessionId={sessionId} store={store} host={host} openIndex={openIndex} useSectionScroller={useSectionScroller} /> : <p className="nw-empty">Once you open a workspace session, you can browse your work and shared materials.</p>}
    </div> : null}
  </div>
}
