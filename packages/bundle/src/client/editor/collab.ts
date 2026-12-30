import { type ChangeDesc, type EditorState, type Extension, type Range, StateEffect, StateField, type Transaction, type TransactionSpec } from '@codemirror/state'
import { Decoration, type DecorationSet, EditorView, WidgetType } from '@codemirror/view'
import { invertedEffects, isolateHistory } from '@codemirror/commands'
import type { EditorIntent, EditorReply } from '../../study/editor-requests'
import { LINE_PREFIX } from './commands'
import { readableDiff } from './diff'

export type Intent = EditorIntent
export const INTENT_LABEL: Record<Intent, string> = {
  polish: 'Polish', expand: 'Expand', condense: 'Streamline', review: 'Review_2', continue: 'ContinueWriting', custom: 'ChangeAsRequired',
}

const WRITE_INTENTS: readonly Intent[] = ['polish', 'expand', 'condense', 'continue', 'custom']
export const isWriteIntent = (intent: Intent) => WRITE_INTENTS.includes(intent)

interface Anchored { id: string; from: number; to: number }
export interface PendingItem extends Anchored { kind: 'pending'; intent: Intent; original: string; status: 'sending' | 'queued' | 'working'; touched: boolean }
export interface SuggestionItem extends Anchored { kind: 'suggestion'; intent: Intent; original: string; text: string; note?: string; touched: boolean; confirm?: boolean }
export interface GhostItem extends Anchored { kind: 'ghost'; intent: Intent; text: string; note?: string }
export interface CommentItem extends Anchored { kind: 'comment'; requestId: string; note: string; index: number }
export type CollabItem = PendingItem | SuggestionItem | GhostItem | CommentItem

export interface EditorSurface {
  readonly state: EditorState
  dispatch(spec: Transaction | TransactionSpec): void
}

const CONTEXT_LIMIT = 400
const SELECTION_LIMIT = 8000
const textLength = (text: string) => Array.from(text).length
const head = (text: string, limit: number) => {
  const units = Array.from(text)
  return units.length <= limit ? text : units.slice(0, limit).join('')
}
const tail = (text: string, limit: number) => {
  const units = Array.from(text)
  return units.length <= limit ? text : units.slice(-limit).join('')
}

function mapItem<T extends CollabItem>(item: T, changes: ChangeDesc): T {
  const from = changes.mapPos(item.from, item.from === item.to ? -1 : 1)
  const to = item.from === item.to ? from : Math.max(from, changes.mapPos(item.to, -1))
  return { ...item, from, to }
}

export const addItems = StateEffect.define<readonly CollabItem[]>({ map: (items, changes) => items.map(item => mapItem(item, changes)) })
export const removeItems = StateEffect.define<readonly string[]>()
export const patchItem = StateEffect.define<{ id: string; patch: { status?: PendingItem['status']; touched?: boolean; confirm?: boolean } }>()
export const restoreItem = StateEffect.define<CollabItem>({ map: (item, changes) => mapItem(item, changes) })
export const noteAdopted = StateEffect.define<string>()
export const forgetAdopted = StateEffect.define<string>()

/** A change strictly inside an anchored range means the author rewrote what the Agent is working on. */
function editedInside(changes: ChangeDesc, from: number, to: number): boolean {
  let inside = false
  changes.iterChangedRanges((changeFrom, changeTo) => {
    if (changeFrom < to && changeTo > from) inside = true
    else if (changeFrom === changeTo && changeFrom > from && changeFrom < to) inside = true
  })
  return inside
}

export const collabField = StateField.define<readonly CollabItem[]>({
  create: () => [],
  update(items, tr) {
    let next = items
    if (tr.docChanged) {
      const moved: CollabItem[] = []
      for (const item of items) {
        if (item.kind === 'ghost' && editedInside(tr.changes, item.from - 1, item.to + 1)) continue
        const mapped = mapItem(item, tr.changes)
        if (item.kind === 'comment' && mapped.from === mapped.to) continue
        if ((item.kind === 'pending' || item.kind === 'suggestion') && !item.touched && editedInside(tr.changes, item.from, item.to)) {
          moved.push({ ...mapped, touched: true } as CollabItem)
        } else moved.push(mapped)
      }
      next = moved
    }
    for (const effect of tr.effects) {
      if (effect.is(addItems)) next = [...next.filter(item => !effect.value.some(added => added.id === item.id)), ...effect.value]
      else if (effect.is(restoreItem)) next = [...next.filter(item => item.id !== effect.value.id), effect.value]
      else if (effect.is(removeItems)) next = next.filter(item => !effect.value.includes(item.id))
      else if (effect.is(patchItem)) next = next.map(item => item.id === effect.value.id ? { ...item, ...effect.value.patch } as CollabItem : item)
    }
    return next
  },
  provide: field => EditorView.decorations.compute([field], state => decorate(state.field(field), state)),
})

/** Ids accepted in the buffer and not yet undone. A successful save records them separately so the next save does not repeat them. */
export const adoptedField = StateField.define<readonly string[]>({
  create: () => [],
  update(ids, tr) {
    let next = ids
    for (const effect of tr.effects) {
      if (effect.is(noteAdopted)) {
        if (!next.includes(effect.value)) next = [...next, effect.value]
      } else if (effect.is(forgetAdopted)) {
        if (next.includes(effect.value)) next = next.filter(id => id !== effect.value)
      }
    }
    return next
  },
})

/** Undoing an accept (or a dismissal) brings the suggestion back; redo removes it again. */
export const collabHistory = invertedEffects.of(tr => {
  const inverted: StateEffect<unknown>[] = []
  for (const effect of tr.effects) {
    if (effect.is(noteAdopted)) inverted.push(forgetAdopted.of(effect.value))
    if (effect.is(forgetAdopted)) inverted.push(noteAdopted.of(effect.value))
    if (effect.is(restoreItem)) inverted.push(removeItems.of([effect.value.id]))
    if (!effect.is(removeItems)) continue
    for (const id of effect.value) {
      const item = tr.startState.field(collabField, false)?.find(candidate => candidate.id === id)
      if (item && item.kind !== 'pending') inverted.push(restoreItem.of(item))
    }
  }
  return inverted
})

export const collab: Extension = [collabField, adoptedField, collabHistory]

export function suggestionMode(item: SuggestionItem, current: string): 'inline' | 'block' {
  if (item.touched || current !== item.original) return 'block'
  if (item.original.includes('\n') || item.text.includes('\n')) return 'block'
  const parts = readableDiff(item.original, item.text)
  const changed = parts.filter(part => part.type !== 'equal').reduce((sum, part) => sum + part.text.length, 0)
  return changed / Math.max(1, item.original.length + item.text.length) > 0.55 ? 'block' : 'inline'
}

// Widget DOM is built as HTML inside the CodeMirror view, so these glyphs are drawn here on the DSH 16px grid
// (see client/icons.tsx); the 1.3 stroke is the DSH Medium weight, which keeps them legible at 12-15px.
function iconSvg(name: keyof typeof ICONS): string {
  return `<svg class="cm-icon" viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`
}
const ICONS = {
  check: '<path d="M2.5 8.5L6 12L13.5 4"/>',
  x: '<path d="M3 3L13 13"/><path d="M13 3L3 13"/>',
  retry: '<path d="M14.5 8A6.5 6.5 0 1 1 8 1.5C9.9 1.5 11.7 2.3 13 3.6L14.5 5.1"/><path d="M14.5 1.5V5.1H10.9"/>',
  chat: '<path d="M14 9.5C14 10.33 13.33 11 12.5 11H5.5L2 14V3.5C2 2.67 2.67 2 3.5 2H12.5C13.33 2 14 2.67 14 3.5Z"/>',
  warn: '<path d="M6.87 2.6a1.33 1.33 0 0 1 2.26 0l5.34 9.33A1.33 1.33 0 0 1 13.33 14H2.67a1.33 1.33 0 0 1-1.14-2.07Z"/><path d="M8 6v3"/><path d="M8 11.33h.01"/>',
  spark: '<path d="M8 1.5C8 5.5 10.5 8 14.5 8C10.5 8 8 10.5 8 14.5C8 10.5 5.5 8 1.5 8C5.5 8 8 5.5 8 1.5Z"/>',
  loader: '<path d="M14.5 8A6.5 6.5 0 1 1 10 1.82"/>',
}

/** escape write HTML Propertiesofvalue;id,TipstextallYescanfromRequestcontent. */
export function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export function actionButton(id: string, action: string, icon: keyof typeof ICONS, tip: string, extra = ''): string {
  const label = tip.split(' · ')[0] ?? tip
  return `<button type="button" class="cm-collab-btn ${escapeAttr(extra)}" data-collab-id="${escapeAttr(id)}" data-collab-action="${escapeAttr(action)}" aria-label="${escapeAttr(label)}" data-tip="${escapeAttr(tip)}">${iconSvg(icon)}</button>`
}

function actionsHtml(item: SuggestionItem | GhostItem): string {
  const confirm = item.kind === 'suggestion' && item.touched
  const accept = confirm && item.confirm
    ? actionButton(item.id, 'accept', 'check', 'Confirm replacement: your changes in this paragraph will be overwritten.', 'is-accept is-danger')
    : confirm
      ? actionButton(item.id, 'accept', 'warn', 'The original text has been changed by you. Click once to view the prompts and then click to confirm the replacement.', 'is-warn')
      : actionButton(item.id, 'accept', 'check', 'accept · Tab', 'is-accept')
  return accept + actionButton(item.id, 'reject', 'x', 'reject · Esc') + actionButton(item.id, 'retry', 'retry', 'Change the version') + actionButton(item.id, 'reveal', 'chat', 'View in conversation')
}

class InsertionWidget extends WidgetType {
  constructor(readonly text: string, readonly className: string) { super() }
  eq(other: WidgetType): boolean { return other instanceof InsertionWidget && other.text === this.text && other.className === this.className }
  toDOM(): HTMLElement {
    const node = document.createElement('span')
    node.className = this.className
    const [first, ...paragraphs] = this.text.split(/\n+/)
    node.append(first ?? '')
    for (const paragraph of paragraphs) {
      const block = document.createElement('span')
      block.className = 'cm-ghost-p'
      block.textContent = paragraph
      node.append(block)
    }
    return node
  }
}

class ActionsWidget extends WidgetType {
  constructor(readonly item: SuggestionItem | GhostItem) { super() }
  eq(other: WidgetType): boolean {
    return other instanceof ActionsWidget && other.item.id === this.item.id
      && (other.item as SuggestionItem).confirm === (this.item as SuggestionItem).confirm
      && (other.item as SuggestionItem).touched === (this.item as SuggestionItem).touched
  }
  toDOM(): HTMLElement {
    const node = document.createElement('span')
    node.className = 'cm-collab-actions'
    node.setAttribute('role', 'group')
    node.setAttribute('aria-label', 'Master suggestion')
    node.innerHTML = actionsHtml(this.item)
    return node
  }
  ignoreEvent(): boolean { return true }
}

class BlockSuggestionWidget extends WidgetType {
  constructor(readonly item: SuggestionItem) { super() }
  eq(other: WidgetType): boolean {
    return other instanceof BlockSuggestionWidget && other.item.id === this.item.id && other.item.text === this.item.text
      && other.item.confirm === this.item.confirm && other.item.touched === this.item.touched
  }
  toDOM(): HTMLElement {
    const node = document.createElement('div')
    node.className = 'cm-sg-block' + (this.item.touched ? ' is-touched' : '')
    node.dataset.collabId = this.item.id
    const body = document.createElement('div')
    body.className = 'cm-sg-block-text'
    for (const paragraph of this.item.text.split(/\n+/)) {
      const paragraphNode = document.createElement('p')
      paragraphNode.textContent = paragraph
      body.append(paragraphNode)
    }
    const footer = document.createElement('div')
    footer.className = 'cm-sg-block-footer'
    const note = document.createElement('span')
    note.className = 'cm-sg-note'
    note.innerHTML = iconSvg('spark')
    note.append(this.item.touched ? 'You have changed the original text. It is recommended to base it on the text before the change.' : this.item.note ?? INTENT_LABEL[this.item.intent])
    const actions = document.createElement('span')
    actions.className = 'cm-collab-actions'
    actions.innerHTML = actionsHtml(this.item)
    footer.append(note, actions)
    node.append(body, footer)
    return node
  }
  ignoreEvent(): boolean { return true }
}

class PendingWidget extends WidgetType {
  constructor(readonly item: PendingItem) { super() }
  eq(other: WidgetType): boolean {
    return other instanceof PendingWidget && other.item.id === this.item.id && other.item.status === this.item.status && other.item.touched === this.item.touched
  }
  toDOM(): HTMLElement {
    const node = document.createElement('span')
    node.className = 'cm-collab-pending-chip is-' + this.item.status
    const label = INTENT_LABEL[this.item.intent]
    const statusLabel = this.item.status === 'queued' ? 'Queuing' : this.item.status === 'sending' ? 'Sending' : 'Processing'
    const tip = this.item.status === 'queued' ? `Queuing: After the main control finishes processing the previous item, it will${label}` : this.item.status === 'sending' ? 'Being handed over to the master' : `The main control is${label}`
    node.setAttribute('role', 'status')
    node.setAttribute('aria-label', statusLabel)
    node.innerHTML = `<span class="cm-collab-spinner" data-tip="${escapeAttr(tip + (this.item.touched ? ' · This original text has been changed by you' : ''))}">${iconSvg('loader')}</span>` + actionButton(this.item.id, 'cancel', 'x', 'Cancel this request', 'cm-collab-cancel')
    return node
  }
  ignoreEvent(): boolean { return true }
}

class CommentMarker extends WidgetType {
  constructor(readonly item: CommentItem) { super() }
  eq(other: WidgetType): boolean { return other instanceof CommentMarker && other.item.id === this.item.id && other.item.index === this.item.index }
  toDOM(): HTMLElement {
    const node = document.createElement('button')
    node.type = 'button'
    node.className = 'cm-note-marker'
    node.dataset.collabId = this.item.id
    node.dataset.collabAction = 'comment-open'
    node.setAttribute('aria-label', 'View review comments ' + this.item.index)
    node.dataset.tip = 'Review comments · Click to view'
    node.textContent = String(this.item.index)
    return node
  }
  ignoreEvent(): boolean { return true }
}

function decorate(items: readonly CollabItem[], state: EditorState): DecorationSet {
  const ranges: Range<Decoration>[] = []
  for (const item of items) {
    if (item.kind === 'pending') {
      if (item.to > item.from) ranges.push(Decoration.mark({ class: 'cm-collab-pending' }).range(item.from, item.to))
      ranges.push(Decoration.widget({ widget: new PendingWidget(item), side: 1 }).range(item.to))
    } else if (item.kind === 'suggestion') {
      const current = state.sliceDoc(item.from, item.to)
      if (suggestionMode(item, current) === 'inline') {
        let pos = item.from
        for (const part of readableDiff(item.original, item.text)) {
          if (part.type === 'equal') pos += part.text.length
          else if (part.type === 'del') {
            ranges.push(Decoration.mark({ class: 'cm-sg-del' }).range(pos, pos + part.text.length))
            pos += part.text.length
          } else ranges.push(Decoration.widget({ widget: new InsertionWidget(part.text, 'cm-sg-ins'), side: 1 }).range(pos))
        }
        ranges.push(Decoration.widget({ widget: new ActionsWidget(item), side: 2 }).range(item.to))
      } else {
        if (item.to > item.from) ranges.push(Decoration.mark({ class: 'cm-sg-old' }).range(item.from, item.to))
        ranges.push(Decoration.widget({ widget: new BlockSuggestionWidget(item), block: true, side: 1 }).range(state.doc.lineAt(item.to).to))
      }
    } else if (item.kind === 'ghost') {
      ranges.push(Decoration.widget({ widget: new InsertionWidget(item.text, 'cm-ghost'), side: 1 }).range(item.from))
      ranges.push(Decoration.widget({ widget: new ActionsWidget(item), side: 2 }).range(item.from))
    } else {
      if (item.to > item.from) ranges.push(Decoration.mark({ class: 'cm-note-range', attributes: { 'data-collab-id': item.id } }).range(item.from, item.to))
      ranges.push(Decoration.widget({ widget: new CommentMarker(item), side: 1 }).range(item.to))
    }
  }
  return Decoration.set(ranges, true)
}

export const findItem = (state: EditorState, id: string) => state.field(collabField, false)?.find(item => item.id === id)

export function requestBlocked(state: EditorState, from: number, to: number): boolean {
  return state.field(collabField, false)?.some(item => {
    if (item.kind !== 'pending' && item.kind !== 'suggestion' && item.kind !== 'ghost') return false
    if (from === to && item.from === item.to) return item.from === from
    return item.from < Math.max(to, from + 1) && item.to > from
  }) ?? false
}

export type AskTarget = { ok: true; from: number; to: number; text: string; line: number; before: string; after: string } | { ok: false; message: string }

/** Selection, current paragraph, or continue-at-caret. Rejects an empty write target, an overlong selection, and a range that already has a request. */
export function resolveAsk(state: EditorState, intent: Intent, range?: { from: number; to: number }): AskTarget {
  let from = range?.from ?? state.selection.main.from
  let to = range?.to ?? state.selection.main.to
  if (intent === 'continue') {
    const at = !range && from === to ? state.doc.lineAt(to).to : to
    from = at
    to = at
  } else if (from === to) {
    const line = state.doc.lineAt(from)
    if (!line.text.trim()) return { ok: false, message: 'Select the text first, or put the cursor into a text' }
    const prefix = LINE_PREFIX.exec(line.text)?.[0].length ?? 0
    from = line.from + prefix
    to = line.to
  }
  const text = state.sliceDoc(from, to)
  if (intent !== 'continue' && !text.trim()) return { ok: false, message: 'Select the text first, or put the cursor into a text' }
  if (textLength(text) > SELECTION_LIMIT) return { ok: false, message: 'The constituency exceeds 8000 word,pleaseshrinkshortafterAgainGive it to the master' }
  if (requestBlocked(state, from, to)) return { ok: false, message: 'There is already a request being processed for this section' }
  return {
    ok: true, from, to, text, line: state.doc.lineAt(from).number,
    before: tail(state.sliceDoc(0, from), CONTEXT_LIMIT),
    after: head(state.sliceDoc(to, state.doc.length), CONTEXT_LIMIT),
  }
}

export function acceptItem(id: string): (target: { state: EditorState; dispatch: (transaction: Transaction) => void }) => boolean {
  return ({ state, dispatch }) => {
    const item = findItem(state, id)
    if (!item || (item.kind !== 'suggestion' && item.kind !== 'ghost')) return false
    if (item.kind === 'suggestion' && item.touched && !item.confirm) {
      dispatch(state.update({ effects: patchItem.of({ id, patch: { confirm: true } }) }))
      return false
    }
    const insert = item.text
    dispatch(state.update({
      changes: { from: item.from, to: item.to, insert },
      selection: { anchor: item.from + insert.length },
      effects: [removeItems.of([id]), noteAdopted.of(id)],
      annotations: isolateHistory.of('full'),
      userEvent: 'input.agent',
      scrollIntoView: true,
    }))
    return true
  }
}

export function dismissItem(id: string): (target: { state: EditorState; dispatch: (transaction: Transaction) => void }) => boolean {
  return ({ state, dispatch }) => {
    if (!findItem(state, id)) return false
    dispatch(state.update({ effects: removeItems.of([id]), annotations: isolateHistory.of('full') }))
    return true
  }
}

/** The suggestion nearest the caret is the one Tab and Esc act on. */
export function focusedItem(state: EditorState): SuggestionItem | GhostItem | undefined {
  const items = state.field(collabField, false)
  if (!items) return undefined
  const headPos = state.selection.main.head
  let best: SuggestionItem | GhostItem | undefined
  let distance = Infinity
  for (const item of items) {
    if (item.kind !== 'suggestion' && item.kind !== 'ghost') continue
    const gap = headPos < item.from ? item.from - headPos : headPos > item.to ? headPos - item.to : 0
    if (gap < distance) { best = item; distance = gap }
  }
  return distance <= 400 ? best : undefined
}

export interface ReplyPlan {
  status: 'applied' | 'none' | 'expired'
  message?: string
  effects: readonly StateEffect<unknown>[]
}

export function planReply(state: EditorState, requestId: string, reply: EditorReply): ReplyPlan {
  const item = findItem(state, requestId)
  if (!item || item.kind !== 'pending') return { status: 'expired', effects: [] }
  if (reply.kind === 'none') {
    return { status: 'none', message: reply.note || 'The master thinks no changes are needed', effects: [removeItems.of([requestId])] }
  }
  if (reply.kind === 'replace') {
    const suggestion: SuggestionItem = {
      kind: 'suggestion', id: item.id, intent: item.intent, from: item.from, to: item.to,
      original: item.original, text: reply.text, touched: item.touched, ...(reply.note ? { note: reply.note } : {}),
    }
    return { status: 'applied', effects: [addItems.of([suggestion])] }
  }
  if (reply.kind === 'insert') {
    const ghost: GhostItem = {
      kind: 'ghost', id: item.id, intent: item.intent, from: item.to, to: item.to, text: reply.text,
      ...(reply.note ? { note: reply.note } : {}),
    }
    return { status: 'applied', effects: [addItems.of([ghost])] }
  }
  const text = state.sliceDoc(item.from, item.to)
  let index = 0
  for (const existing of state.field(collabField)) if (existing.kind === 'comment') index = Math.max(index, existing.index)
  const notes: CommentItem[] = []
  reply.comments.forEach((entry, offset) => {
    if (!entry.quote) return
    const at = text.indexOf(entry.quote)
    if (at < 0) return
    index += 1
    notes.push({
      kind: 'comment', id: item.id + '-' + offset, requestId: item.id,
      from: item.from + at, to: item.from + at + entry.quote.length, note: entry.note, index,
    })
  })
  if (!notes.length) {
    return { status: 'none', message: reply.note || 'The review is complete, there is nothing to mark.', effects: [removeItems.of([requestId])] }
  }
  return { status: 'applied', effects: [removeItems.of([requestId]), addItems.of(notes)] }
}

export function planStatus(state: EditorState, id: string, status: PendingItem['status']): StateEffect<unknown> | undefined {
  const item = findItem(state, id)
  if (!item || item.kind !== 'pending' || item.status === status) return undefined
  return patchItem.of({ id, patch: { status } })
}

/** Pending items whose whole range was deleted. Point items (Continue writing) are left alone. */
export function collapsedPending(tr: Transaction): string[] {
  if (!tr.docChanged) return []
  const before = tr.startState.field(collabField, false) ?? []
  const after = tr.state.field(collabField, false) ?? []
  const ids: string[] = []
  for (const item of before) {
    if (item.kind !== 'pending' || item.from === item.to) continue
    const mapped = after.find(next => next.id === item.id && next.kind === 'pending')
    if (mapped && mapped.from === mapped.to) ids.push(item.id)
  }
  return ids
}

/** Ghosts removed because the author edited next to the insertion point, not because they were dismissed. */
export function expiredGhosts(tr: Transaction): string[] {
  if (!tr.docChanged) return []
  const removed = new Set<string>()
  for (const effect of tr.effects) if (effect.is(removeItems)) for (const id of effect.value) removed.add(id)
  const after = tr.state.field(collabField, false) ?? []
  const ids: string[] = []
  for (const item of tr.startState.field(collabField, false) ?? []) {
    if (item.kind !== 'ghost' || removed.has(item.id)) continue
    if (!after.some(next => next.id === item.id)) ids.push(item.id)
  }
  return ids
}
