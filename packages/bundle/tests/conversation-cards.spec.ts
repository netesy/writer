import React, { useState } from 'react'
import { act, create } from 'react-test-renderer'
import { describe, expect, it, vi } from 'vitest'
import type { ToolCallViewProps } from '@deepseek-ai/dsh-client-ui-tool/client'
import type { SessionInput } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { NovelToolCard } from '../src/client/tool-result-card'
import { resultFiles } from '../src/client/result-files'
import { createQuoteInputs, insertQuoteReference, quoteReference, quoteSource } from '../src/client/quote-reference'
import type { StudyDocument } from '../src/study/types'
import { documentQuote } from '../src/client/quote'
import { savedSummary } from '../src/study/web'
import { callStudy } from '../src/client/api'
import type { ClientHost } from '../src/client/host'
import { saveNotice, SaveNotice } from '../src/client/save-notice'
import type { ChatNodeViewProps } from '@deepseek-ai/dsh-client-ui-chat/client'

vi.mock('../src/client/api', () => ({ callStudy: vi.fn() }))

const document: StudyDocument = { ref: { space: 'book:fog', path: 'Draft area/draft/volume01-Letter/manuscript1.md' }, owner: 'Fog Harbor', name: 'manuscript1.md', absolutePath: 'C:/works space/Fog Harbor/Draft area/draft/volume01-Letter/manuscript1.md', body: 'Letter.\nRepeat.\nRepeat.', hash: 'a'.repeat(64), version: 1 }
function props(value: unknown, args = '{ "bookId": "fog" }'): ToolCallViewProps {
  return { toolName: 'novel_get_book_progress', sessionId: 'session-a', phase: 'result', openFile: vi.fn(), inspect: vi.fn(),
    block: { content: [{ type: 'text', text: JSON.stringify(value) }], call: { argsRaw: args }, isError: false },
    useDisclosure: () => { const [expanded, setExpanded] = useState(false); return { expanded, toggle: () => setExpanded(value => !value) } },
  } as unknown as ToolCallViewProps
}

describe('Native scorecards and quotes', () => {
  it('Only the declared save notifications are adapted, and old messages, index failures and other trigger sources are returned to the host.', async () => {
    const Native = vi.fn(() => React.createElement('div', null, 'native trigger'))
    for (const source of [{ kind: 'plugin:webnovel' }, { kind: 'goal', form: 'notice', summary: 'Goal accomplished' }, { kind: 'plugin:webnovel', form: 'notice' }]) {
      expect(saveNotice(source)).toBeUndefined()
      let card!: ReturnType<typeof create>
      await act(async () => { card = create(React.createElement(SaveNotice, { props: { node: { data: { source, content: [] } } } as unknown as ChatNodeViewProps<'turn-trigger'>, Native, host: {} as ClientHost })) })
      expect(card.root.findByType('div').children).toEqual(['native trigger'])
      await act(async () => card.unmount())
    }
    expect(Native).toHaveBeenCalledTimes(3)
  })

  it('When the save notification is collapsed, only the author summary is displayed. When expanded, the complete text that exceeds the host preview limit is retained.', async () => {
    const raw = 'saveNo.:test-operation\nFileHash:' + 'a'.repeat(64) + '\nThis timedifference:' + 'Complete original text.'.repeat(5000)
    const Native = vi.fn(() => null), source = { kind: 'plugin:webnovel', form: 'notice', summary: 'Fog Harbor · manuscript2.md saved;Please check the main control for this modification' }
    let card!: ReturnType<typeof create>
    await act(async () => { card = create(React.createElement(SaveNotice, { props: { node: { data: { source, content: [{ type: 'text', text: raw }] } } } as unknown as ChatNodeViewProps<'turn-trigger'>, Native, host: {} as ClientHost })) })
    try {
      expect(card.root.findAllByType('pre')).toHaveLength(0)
      await act(async () => card.root.findByType('button').props.onClick())
      expect(card.root.findByType('pre').children.join('')).toBe(raw)
      expect(Native).not.toHaveBeenCalled()
    } finally { await act(async () => card.unmount()) }
  })
  it('The original text view completely retains the parameters and results, and switching does not change the host status or execution tool.', async () => {
    const original = { ok: true, Complete: true, Approved: false, NumberToBeDisposed: 2, message: 'YesquestionneedProcess.\nNo.twoOKReserve.' }
    const input = props(original, '{\n "bookId": "fog", "Extra": "raw bytes"\n}')
    let card!: ReturnType<typeof create>
    await act(async () => { card = create(React.createElement(NovelToolCard, input)) })
    try {
      expect(card.root.findByType('section').props['data-state']).toBe('attention')
      expect(card.root.findAllByType('pre')).toHaveLength(0)
      await act(async () => { card.root.findByProps({ className: 'nw-result-heading' }).props.onClick() })
      expect(card.root.findByProps({ className: 'nw-result-detail' }).children.join('')).toBe(original.message)
      await act(async () => { card.root.findAllByProps({ role: 'tab' }).find(tab => tab.children.includes('OriginalText'))!.props.onClick() })
      expect(card.root.findAllByType('pre').map(node => node.children.join(''))).toEqual(['{\n "bookId": "fog", "Extra": "raw bytes"\n}', JSON.stringify(original)])
      expect(input.openFile).not.toHaveBeenCalled()
      expect(input.inspect).not.toHaveBeenCalled()
    } finally { await act(async () => card.unmount()) }
  })

  it('Only locate the file field in the result, and do not treat the path, cross-directory or protocol in the text as an openable file.', () => {
    const files = resultFiles(props({ ok: true, relPath: 'Draft area/manuscript2.md', body: { path: 'Other text.md' }, files: ['../Cross the line.md', 'https://example.com/a.md', 'C:/Exported/Finished product.txt'], hits: [{ path: 'Finalize/volume01/0001-Letter.md' }] }))
    expect(files.map(file => file.path)).toEqual(['Draft area/manuscript2.md', 'C:/Exported/Finished product.txt', 'Finalize/volume01/0001-Letter.md'])
    expect(files[0]?.bookId).toBe('fog')
    expect(files[1]?.bookId).toBeUndefined()
    const mixed = props({ ok: true, path: 'a.md' })
    if (mixed.phase === 'result') mixed.block.content.push({ type: 'text', text: 'another result' })
    expect(resultFiles(mixed)).toEqual([])
    expect(resultFiles(props({ ok: true, files: [{ path: 'outline/Correct.md', description: 'Please refer to another document.md' }] })).map(file => file.path)).toEqual(['outline/Correct.md'])
    expect(resultFiles(props({ ok: true, reportPath: 'C:/study room/Reference novel/report.md' })).map(file => file.path)).toEqual(['C:/study room/Reference novel/report.md'])
    expect(resultFiles(props({ ok: true, ContentIssues: [{ Path: 'work contract/contract.md', Question: 'Missing branch' }, { Path: 'work contract/contract.md', Question: 'Next part is missing' }] })).map(file => file.path)).toEqual(['work contract/contract.md'])
  })

  it.each(['switch', 'unmount', 'next-click'] as const)('Before file positioning returns %s,ExpiredRequestDo not openArrivecurrentsidebar', async action => {
    let snapshot = { byId: { 'session-a': { retainedBy: { mainView: 1 } } } }
    let mounted = 'session-a'
    const host = { sessions: { list: { getSnapshot: () => snapshot } }, sidebarRight: { mounted: { getSnapshot: () => mounted } } } as unknown as ClientHost
    const input = { ...props({ ok: true, relPath: 'Draft area/manuscript1.md' }), host }
    let resolve!: (value: StudyDocument) => void
    vi.mocked(callStudy).mockReset().mockImplementationOnce(() => new Promise(done => { resolve = done as typeof resolve })).mockResolvedValue(document)
    let card!: ReturnType<typeof create>, pending!: Promise<void>
    await act(async () => { card = create(React.createElement(NovelToolCard, input)) })
    await act(async () => { card.root.findByProps({ className: 'nw-result-heading' }).props.onClick() })
    await act(async () => { card.root.findAllByType('button').find(button => button.children.includes('manuscript1.md'))!.props.onClick() })
    if (action === 'switch') { snapshot = { byId: { 'session-a': { retainedBy: { mainView: 0 } } } }; mounted = 'session-b' }
    if (action === 'unmount') await act(async () => card.unmount())
    if (action === 'next-click') await act(async () => { pending = card.root.findAllByType('button').find(button => button.children.includes('manuscript1.md'))!.props.onClick(); await pending })
    await act(async () => { resolve(document) })
    expect(input.openFile).toHaveBeenCalledTimes(action === 'next-click' ? 1 : 0)
    if (action !== 'unmount') await act(async () => card.unmount())
  })

  it('The author\'s memory is positioned relative to the output of the workspace, and the shared root study is not spliced repeatedly.', async () => {
    const input = props({ ok: true, scope: 'author', relPath: 'study room/author memory/Rhythm.md' }, '{"scope":"author"}')
    vi.mocked(callStudy).mockReset().mockResolvedValue(document)
    let card!: ReturnType<typeof create>
    await act(async () => { card = create(React.createElement(NovelToolCard, input)) })
    try {
      await act(async () => card.root.findByProps({ className: 'nw-result-heading' }).props.onClick())
      await act(async () => card.root.findAllByType('button').find(button => button.children.includes('Rhythm.md'))!.props.onClick())
      expect(callStudy).toHaveBeenCalledWith('session-a', 'read', { ref: { space: 'shared', path: 'author memory/Rhythm.md' } }, expect.any(AbortSignal))
      expect(input.openFile).toHaveBeenCalledWith(document.absolutePath)
    } finally { await act(async () => card.unmount()) }
  })

  it('The reference snapshot remains intact without saving the original text and location; the unencrypted path is copied, and no bypass storage is required for sending and restoring.', async () => {
    const text = document.body + '\nnewwriteofonesegment.'
    const reference = quoteReference('session-a', document, text, 'Repeat.', 3)
    expect(reference.label).toContain('not saved')
    expect(reference.label).not.toContain('%')
    expect(reference.clipboardText).toBe(documentQuote(document, text, 'Repeat.', 3))
    const restored = JSON.parse(JSON.stringify(reference))
    const source = quoteSource(vi.fn())
    const serialized = await source.codec!.serialize(restored.ref, new AbortController().signal)
    expect(serialized).toContain('Edits are not saved, the disk hash only identifies the edit baseline')
    expect(serialized).toContain('Text No. 3 start')
    expect(serialized).toContain(document.hash)
    expect(serialized).toContain('> Repeat.')
    expect(source.codec!.clipboardText(restored.ref)).not.toContain('%20')
    const aborted = new AbortController(); aborted.abort()
    await expect(source.codec!.serialize(restored.ref, aborted.signal)).rejects.toThrow()
  })

  it('Append references use the current end and version, and do not overwrite existing tags or text when inserting.', () => {
    const insertReference = vi.fn(() => false)
    const input = { insertReference, state: { getSnapshot: () => ({ draft: 'Already have tags and questions', draftRev: 7, phase: 'plain', occurrences: [] }) } } as unknown as Pick<SessionInput, 'state' | 'insertReference'>
    const reference = quoteReference('session-a', document, document.body, 'Letters.')
    expect(insertQuoteReference(input, { captureInsertion: () => ({ start: 3, end: 7, draftRev: 7 }) }, reference)).toBe(false)
    expect(insertReference).toHaveBeenCalledExactlyOnceWith(reference, { start: 7, end: 7, draftRev: 7 })
    const open = vi.fn(), source = quoteSource(open)
    expect(source.openReference!({ sessionId: 'other' } as never, reference)).toBe(false)
    expect(open).not.toHaveBeenCalled()
    expect(source.openReference!({ sessionId: 'session-a' } as never, reference)).toBe(true)
    expect(open).toHaveBeenCalledWith('session-a', document.absolutePath)
  })

  it.each(['plain', 'claimed'])('%s ReservehostNativeQuoteblockandFilelabel,NofromExpandtextRecalculate coordinates', phase => {
    const insertReference = vi.fn(() => true)
    const input = { insertReference, state: { getSnapshot: () => ({ draft: 'Expanded long quote text'.repeat(20), draftRev: 19, phase }) } } as unknown as Pick<SessionInput, 'state' | 'insertReference'>
    expect(insertQuoteReference(input, { captureInsertion: () => ({ start: 2, end: 9, draftRev: 20 }) }, quoteReference('session-a', document, document.body, 'Letters.'))).toBe(true)
    expect(insertReference.mock.calls[0]?.[1]).toEqual({ start: 9, end: 9, draftRev: 20 })
  })

  it.each(['submitting', 'sending'])('%s Don\'t issue reference insert while locked', phase => {
    const insertReference = vi.fn()
    const input = { insertReference, state: { getSnapshot: () => ({ phase }) } } as unknown as Pick<SessionInput, 'state' | 'insertReference'>
    expect(insertQuoteReference(input, { captureInsertion: () => { throw new Error('must not capture while sending') } }, quoteReference('session-a', document, document.body, 'Letters.'))).toBe(false)
    expect(insertReference).not.toHaveBeenCalled()
  })

  it('The insertion point before the command refuses to be quoted, keeping the original command from being downgraded.', () => {
    const input = { insertReference: vi.fn(), state: { getSnapshot: () => ({ phase: 'claimed' }) } } as unknown as Pick<SessionInput, 'state' | 'insertReference'>
    expect(insertQuoteReference(input, { captureInsertion: () => ({ start: 0, end: 0, draftRev: 1 }) }, quoteReference('session-a', document, document.body, 'Letters.'))).toBe(false)
    expect(input.insertReference).not.toHaveBeenCalled()
  })

  it('Input actions are bound by session, and old mounts cannot be uninstalled. Actions for new mounts cannot be cleared.', () => {
    const inputs = createQuoteInputs(), capture = () => ({ start: 0, end: 1, draftRev: 3 })
    const offOld = inputs.bind('session-a', { captureInsertion: capture })
    const offNew = inputs.bind('session-a', { captureInsertion: capture })
    offOld()
    const input = { insertReference: vi.fn(() => true), state: { getSnapshot: () => ({ phase: 'plain' }) } } as unknown as Pick<SessionInput, 'state' | 'insertReference'>
    const quote = quoteReference('session-a', document, document.body, 'Letters.')
    expect(inputs.insert('other', input, quote)).toBe(false)
    expect(inputs.insert('session-a', input, quote)).toBe(true)
    offNew(); expect(inputs.insert('session-a', input, quote)).toBe(false)
  })

  it('The notification summary distinguishes between saving and submitting. Long file names do not swallow up the meaning of the main control to be checked.', () => {
    expect(savedSummary({ document, commit: 'saved' })).toBe('Fog Harbor · manuscript1.md saved;Please check the main control for this modification')
    expect(savedSummary({ document, commit: 'failed' })).toContain('Submit for retry')
    const long = savedSummary({ document: { ...document, owner: 'book'.repeat(300), name: 'text'.repeat(300) }, commit: 'failed' })
    expect(Array.from(long).length).toBeLessThanOrEqual(120)
    expect(long).toContain('Please check the main control for this modification')
    expect(long).not.toContain(document.hash)
  })
})
