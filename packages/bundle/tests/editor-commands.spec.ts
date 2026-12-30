import { describe, expect, it } from 'vitest'
import { EditorState, type StateCommand } from '@codemirror/state'
import { history, redo, undo, undoDepth } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import { countChars, insertRule, minimalChange, outlineOf, setLineKind, toggleWrap } from '../src/client/editor/commands'
import { readableDiff } from '../src/client/editor/diff'
import { EditorMemory } from '../src/client/editor/memory'
import { isOwnSaveEcho } from '../src/client/editor/sync'
import { nextSaveToast, type SaveToastSource } from '../src/client/editor/save-toast'
import { fileKey } from '../src/client/store'
import type { StudyDocument } from '../src/study/types'

function apply(doc: string, command: StateCommand, selection?: { anchor: number; head: number }) {
  let state = EditorState.create({
    doc,
    extensions: [markdown()],
    ...(selection ? { selection } : {}),
  })
  const ran = command({ state, dispatch(transaction) { state = transaction.state } })
  return { ran, text: state.doc.toString(), state }
}

const draft = (path: string): StudyDocument => ({
  ref: { space: 'book:one', path }, owner: 'works', name: path, absolutePath: '/works/' + path, body: 'Text_2', hash: 'h', version: 1,
})

describe('Edit command', () => {
  it('Format commands for read-only documents do not dispatch modifications or add undo history.', () => {
    for (const command of [toggleWrap('**'), toggleWrap('*'), ...(['h1', 'h2', 'h3', 'p', 'quote', 'list'] as const).map(setLineKind), insertRule]) {
      let state = EditorState.create({ doc: '# Cannot be modified', selection: { anchor: 2, head: 6 }, extensions: [markdown(), history(), EditorState.readOnly.of(true)] })
      const initial = state
      let dispatched = 0
      expect(command({ state, dispatch(transaction) { dispatched++; state = transaction.state } })).toBe(false)
      expect(dispatched).toBe(0)
      expect(state).toBe(initial)
      expect(undoDepth(state)).toBe(0)
    }
  })

  it('Switch the row type and execute the same level header again to remove the mark.', () => {
    expect(apply('Text_2', setLineKind('h1')).text).toBe('# Text')
    expect(apply('# Text', setLineKind('h1')).text).toBe('Text_2')
    expect(apply('Text_2', setLineKind('h2')).text).toBe('## Text')
    expect(apply('## Section', setLineKind('h1')).text).toBe('# Section')
    expect(apply('Text_2', setLineKind('quote')).text).toBe('> Text')
    expect(apply('Text_2', setLineKind('list')).text).toBe('- Text')
    expect(apply('# Text', setLineKind('p')).text).toBe('Text_2')
  })

  it('Formatting commands for editable documents can still be undone and redone', () => {
    for (const command of [toggleWrap('**'), toggleWrap('*'), ...(['h1', 'h2', 'h3', 'p', 'quote', 'list'] as const).map(setLineKind), insertRule]) {
      let state = EditorState.create({ doc: '# Original paragraph', selection: { anchor: 2, head: 6 }, extensions: [markdown(), history()] })
      const run = (cmd: StateCommand) => cmd({ state, dispatch(transaction) { state = transaction.state } })
      expect(run(command)).toBe(true)
      const formatted = state.doc.toString()
      expect(formatted).not.toBe('# Original paragraph')
      expect(undoDepth(state)).toBe(1)
      expect(run(undo)).toBe(true)
      expect(state.doc.toString()).toBe('# Original paragraph')
      expect(run(redo)).toBe(true)
      expect(state.doc.toString()).toBe(formatted)
    }
  })

  it('Package and Cancel Bold', () => {
    const wrapped = apply('text', toggleWrap('**'), { anchor: 0, head: 2 })
    expect(wrapped.ran).toBe(true)
    expect(wrapped.text).toBe('**text**')
    const undone = apply(wrapped.text, toggleWrap('**'), { anchor: 2, head: 4 })
    expect(undone.text).toBe('text')
  })

  it('Insert a separator line in an empty line, and start a new paragraph in a non-empty line.', () => {
    expect(apply('', insertRule).text).toBe('---')
    expect(apply('paragraph', insertRule).text).toBe('paragraph\n\n---\n')
  })

  it('Remove marks and spaces when counting numbers', () => {
    expect(countChars('# Title\n\nhim**say**passed *good* `code`')).toBe(7)
    expect(countChars('')).toBe(0)
  })

  it('from Markdown Syntax tree extracts titles', () => {
    const state = EditorState.create({ doc: '# Letter\n\nText\n\n## ferry\n', extensions: [markdown()] })
    expect(outlineOf(state).map(entry => [entry.level, entry.text])).toEqual([[1, 'Letter'], [2, 'ferry']])
  })

  it('Minimum difference only replaces the middle changed section', () => {
    expect(minimalChange('abcdef', 'abXYef')).toEqual({ from: 2, to: 4, insert: 'XY' })
    expect(minimalChange('Same', 'Same')).toEqual({ from: 2, to: 2, insert: '' })
    expect(minimalChange('', 'New')).toEqual({ from: 0, to: 0, insert: 'New' })
    expect(minimalChange('delete', '')).toEqual({ from: 0, to: 2, insert: '' })
  })

  it('Word-level differences can restore the original text and suggestions, and mark changes', () => {
    const parts = readableDiff('He comes slowly', 'He came gently')
    const before = parts.filter(part => part.type !== 'ins').map(part => part.text).join('')
    const after = parts.filter(part => part.type !== 'del').map(part => part.text).join('')
    expect(before).toBe('He comes slowly')
    expect(after).toBe('He came gently')
    expect(parts.some(part => part.type === 'del' && part.text.includes('slowly'))).toBe(true)
    expect(parts.some(part => part.type === 'ins' && part.text.includes('gently'))).toBe(true)
  })
})

describe('isOwnSaveEcho', () => {
  it('Only saving the same document returned is considered your own write-back.', () => {
    const document = { body: 'Text\n' }
    expect(isOwnSaveEcho({ document }, document)).toBe(true)
    expect(isOwnSaveEcho(undefined, document)).toBe(false)
    expect(isOwnSaveEcho({ document: { body: 'Text\n' } }, document)).toBe(false)
  })
})

describe('nextSaveToast', () => {
  const saved = (patch: Partial<SaveToastSource> = {}): SaveToastSource => ({
    operationId: 'op-1', changed: true, previousPath: 'knowledge base/writing notes.md', path: 'knowledge base/writing notes.md',
    commit: 'saved', notification: 'delivered', ...patch,
  })

  it('When saving for the first time, you will be prompted to save, submit and notify at the same time.', () => {
    const first = nextSaveToast(saved(), new Map())
    expect(first.text).toBe('File saved · Version has been submitted · handed over to the master,Processresultseedialogue')
  })

  it('Alternative manuscripts distinguish between manuscript numbers that are still in use and manuscripts that are not yet to be reviewed.', () => {
    const alternate = saved({ draftBadge: 'alternative draft' })
    expect(nextSaveToast({ ...alternate, pendingDraftPath: 'Draft area/draft/volume01-Beginning/manuscript3.md' }, new Map()).text).toContain('Still in use pending review manuscript3.md')
    expect(nextSaveToast({ ...alternate, pendingDraftPath: null }, new Map()).text).toContain('There are currently no manuscripts pending for review')
  })

  it('When the new manuscript is remounted, it still prompts that a new manuscript has been generated.', () => {
    const draft = saved({ previousPath: 'Draft area/manuscript1.md', path: 'Draft area/manuscript2.md' })
    const first = nextSaveToast(draft, new Map())
    expect(first.text).toBe('File saved · New manuscript has been generated · Version has been submitted · handed over to the master,Processresultseedialogue')
  })

  it('Mounting again in the same saved state will no longer prompt you', () => {
    const draft = saved({ previousPath: 'Draft area/manuscript1.md', path: 'Draft area/manuscript2.md' })
    const first = nextSaveToast(draft, new Map())
    const again = nextSaveToast(draft, first.announced)
    expect(again.text).toBeUndefined()
    expect(again.announced).toBe(first.announced)
  })

  it('Submission or notification retry success only prompts the increment', () => {
    const failed = saved({ commit: 'failed', notification: 'failed' })
    const first = nextSaveToast(failed, new Map())
    expect(first.text).toBe('File saved')
    const committed = nextSaveToast(saved({ commit: 'saved', notification: 'failed' }), first.announced)
    expect(committed.text).toBe('Version has been submitted')
    const notified = nextSaveToast(saved(), committed.announced)
    expect(notified.text).toBe('It has been handed over to the main control. Please see the dialogue for the processing result.')
  })

  it('clear You can be prompted again for the same save later.', () => {
    const memory = new EditorMemory()
    const source = saved()
    expect(memory.noteSave(source).text).toContain('File saved')
    expect(memory.noteSave(source).text).toBeUndefined()
    memory.clear()
    expect(memory.noteSave(source).text).toContain('File saved')
  })
})

describe('Editing status migrates with new manuscripts', () => {
  it('Migrate cached state to new path', () => {
    const memory = new EditorMemory()
    const from = draft('Draft area/manuscript1.md')
    const to = draft('Draft area/manuscript2.md')
    const state = EditorState.create({ doc: 'not saved' })
    memory.set('s:' + fileKey(from.ref), state)
    memory.move('s', from, to)
    expect(memory.get('s:' + fileKey(from.ref))).toBeUndefined()
    expect(memory.get('s:' + fileKey(to.ref))).toBe(state)
  })

  it('When the view has not been unloaded, subsequent writes to the old key will fall into the new draft.', () => {
    const memory = new EditorMemory()
    const from = draft('Draft area/manuscript1.md')
    const to = draft('Draft area/manuscript2.md')
    memory.move('s', from, to)
    const state = EditorState.create({ doc: 'Save the text of the moment' })
    memory.set('s:' + fileKey(from.ref), state)
    expect(memory.get('s:' + fileKey(from.ref))).toBeUndefined()
    expect(memory.get('s:' + fileKey(to.ref))).toBe(state)
  })
})
