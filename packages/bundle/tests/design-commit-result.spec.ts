import { describe, expect, it, vi } from 'vitest'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import { designCommitResult, repeatedDesignNoChange } from '../src/design-commit-result'
import { EDITOR_REQUEST_SOURCE } from '../src/message-sources'
import type { ToolExecContext } from '../src/novel-tools'

const name = 'novel_update_contract'
const args = { bookId: 'book', partName: 'CreativeForbiddenAreasAndNonNegotiableItems', state: 'Confirmed', content: 'Branch lines are not expanded.' }
// Only fields consumed by the trace reader; the real AgentLoop test covers durable envelopes.
const event = (type: string, data: object = {}) => ({ type, data }) as SessionEvent
const text = (commitState = 'unchanged') => [{ type: 'text', text: JSON.stringify({ ok: commitState !== 'failed', commitState }) }]
function trace(previous = args, commitState = 'unchanged', toolName = name) {
  return [event('turn/start', { turn: 1 }),
    event('tool/call', { callId: 'one', name: toolName, arguments: JSON.stringify(previous) }),
    event('tool/result', { message: { toolCallId: 'one', content: text(commitState) } }),
  ]
}
function context(events: SessionEvent[]): ToolExecContext {
  return { name, concludeTurn: vi.fn(), agent: { id: 'main', session: { seq: events.length, eventAt: seq => events[seq] } } }
}

describe('#167 Round protection for no-ops of the same design', () => {
  it('The same operation in the current round will end only if it is repeated without any changes. Reading and host snapshots will not reset the completed evidence.', () => {
    const events = [...trace(), event('user/message', { source: { kind: 'runtime-context', form: 'snapshot' } }),
      event('tool/call', { callId: 'read', name: 'read', arguments: '{}' }),
      event('tool/result', { message: { toolCallId: 'read', content: [{ type: 'text', text: 'Text_2' }] } }),
    ]
    const exec = context(events)
    expect(repeatedDesignNoChange({ content: args.content, state: args.state, partName: args.partName, bookId: args.bookId, summary: 'Changed submission summary' }, exec)).toBe(true)
    expect(designCommitResult({ ok: true, noChanges: true }, 'Contract', args, exec)).toMatchObject({ ok: true, commitState: 'unchanged', retryable: false })
    expect(exec.concludeTurn).toHaveBeenCalledOnce()
  })

  it('The first no-operation, different operations, submission failures and actual submissions are not considered repeated completions', () => {
    for (const events of [[event('turn/start')], trace({ ...args, content: 'Other text' }), trace(args, 'committed'), trace(args, 'failed'), trace(args, 'unchanged', 'novel_roll_window')]) {
      const exec = context(events)
      designCommitResult({ ok: true, noChanges: true }, 'Contract', args, exec)
      expect(exec.concludeTurn).not.toHaveBeenCalled()
    }
    const exec = context(trace())
    designCommitResult({ ok: true, message: 'design: change' }, 'Contract', args, exec)
    designCommitResult({ ok: false, reason: 'index locked' }, 'Contract', args, exec)
    expect(exec.concludeTurn).not.toHaveBeenCalled()
  })

  it('New rounds, new user instructions or new study room save notifications do not inherit the stop judgment of the previous operation.', () => {
    for (const boundary of [event('turn/end'), event('turn/start'), event('user/message', { source: { kind: 'user' } }), event('user/message', { source: { kind: 'plugin:webnovel' } }), event('user/message', { source: { kind: EDITOR_REQUEST_SOURCE, requestId: 'polish1' } })]) {
      expect(repeatedDesignNoChange(args, context([...trace(), boundary]))).toBe(false)
    }
    expect(repeatedDesignNoChange(args, { name, agent: { id: 'other' } })).toBe(false)
  })

  it('Do not return similar ones from other tools JSON Or damaged parameters when this plug-in operation is successful', () => {
    expect(repeatedDesignNoChange(args, context(trace(args, 'unchanged', 'read')))).toBe(false)
    const events = trace()
    events[1] = event('tool/call', { callId: 'one', name, arguments: '{' })
    expect(repeatedDesignNoChange(args, context(events))).toBe(false)
  })

  it('Only recognize successful natives tool-role result,emptycontentwithErrorresultNoCalculateComplete', () => {
    const events = trace()
    events[2] = event('tool/result', { message: { toolCallId: 'one', isError: true, content: text() } })
    expect(repeatedDesignNoChange(args, context(events))).toBe(false)
    events[2] = event('tool/result', { message: { toolCallId: 'one', content: [] } })
    expect(repeatedDesignNoChange(args, context(events))).toBe(false)
  })

  it('PTC read onlytakeCompletedofitselfsoncall,NofailedoronlystartofcallCalculateComplete', () => {
    const base = { name, arguments: args, content: text(), isError: false }
    expect(repeatedDesignNoChange(args, context([event('turn/start'), event('tool/ptc-dispatch', base)]))).toBe(true)
    expect(repeatedDesignNoChange(args, context([event('turn/start'), event('tool/ptc-dispatch', { ...base, isError: true })]))).toBe(false)
    expect(repeatedDesignNoChange(args, context([event('turn/start'), event('tool/ptc-dispatch-start', base)]))).toBe(false)
  })
})
