import { describe, expect, it } from 'vitest'
import type { Session } from '@deepseek-ai/dsh-session'
import { WorkflowObserver } from '../src/study/workflow'
import { resultState, toolStages } from '../src/study/workflow-types'
import { graphLayout, graphPath, neighbors } from '../src/client/graph-model'
import { projectStoryGraph, type StoryGraph, type StoryGraphEdge, type StoryGraphRecord } from '../src/study/graph-types'

function runtime() {
  const events: { type: string; data: unknown; time: number }[] = []
  const agent = { status: 'running', session: { get seq() { return events.length }, eventAt: ((i: number) => events[i]) as Session['eventAt'] } }
  const push = (type: string, data: unknown) => events.push({ type, data, time: events.length * 1000 })
  push('turn/start', { turn: 1 })
  const start = (id: string, name = 'novel_assemble_materials', bookId = 'a') => push('tool/call', { callId: id, name, arguments: JSON.stringify({ bookId, Chapter: 3 }) })
  const finish = (id: string, value: unknown, error = false) => push('tool/result', { message: { toolCallId: id, isError: error, content: [{ type: 'text', text: JSON.stringify(value) }] } })
  return { agent, push, start, finish }
}
describe('Run diagrams are semantically projected from real events', () => {
  it('The maintenance operation does not light up the writing process, and preview and recovery are still marked as pending.', () => {
    for (const name of ['novel_preview_book_upgrade', 'novel_apply_book_upgrade', 'novel_resume_book_upgrade']) expect(toolStages[name]).toBeUndefined()
    for (const state of ['ready', 'blocked', 'recovered']) {
      expect(resultState([{ type: 'text', text: JSON.stringify({ ok: true, maintenance: 'book-upgrade', state }) }], false, undefined).state).toBe('attention')
    }
    expect(resultState([{ type: 'text', text: JSON.stringify({ ok: false, maintenance: 'book-upgrade', state: 'written-pending-commit' }) }], false, undefined).state).toBe('error')
  })
  it('Distinguish between volume planning and end-of-paper summary based on structured objectives, instead of guessing from copywriting', () => {
    const r = runtime(), observer = new WorkflowObserver()
    r.push('tool/call', { callId: 'close', name: 'novel_confirm_volume_outline', arguments: JSON.stringify({ bookId: 'a', Target: 'VolumeSummary' }) })
    r.push('tool/call', { callId: 'plan', name: 'novel_confirm_volume_outline', arguments: JSON.stringify({ bookId: 'a', Target: 'Outline' }) })
    expect(observer.read(r.agent, 'a').calls.map(c => c.stage)).toEqual(['volume-close', 'volume'])
  })
  it('The request does not pretend to be executed, and the actual entry and result are updated separately.', () => {
    const r = runtime(), observer = new WorkflowObserver()
    r.start('one')
    expect(observer.read(r.agent, 'a').calls[0]?.state).toBe('preparing')
    const leave = observer.enter(r.agent, 'one')
    expect(observer.read(r.agent, 'a').calls[0]).toMatchObject({ state: 'running', stage: 'materials', chapter: 3 })
    leave(); r.finish('one', { ok: true })
    expect(observer.read(r.agent, 'a').calls[0]?.state).toBe('success')
  })
  it('Business failure and pending processing cannot be covered by successful return', () => {
    const r = runtime(), observer = new WorkflowObserver()
    r.start('a'); r.finish('a', { ok: true, commitState: 'failed' })
    r.start('b'); r.finish('b', { ok: true, Approved: false })
    expect(observer.read(r.agent, 'a').calls.map(c => c.state)).toEqual(['error', 'attention'])
    expect(resultState([{ type: 'text', text: '{"ok":true}' }], true, { code: 'interrupted' }).state).toBe('stopped')
  })
  it('After recovery, historical requests do not claim to be still running, and repeated reads are idempotent.', () => {
    const r = runtime(), observer = new WorkflowObserver()
    r.start('one'); r.agent.status = 'idle'
    expect(observer.read(r.agent, 'a').calls[0]?.state).toBe('unknown')
    expect(observer.read(r.agent, 'a')).toEqual(observer.read(r.agent, 'a'))
    r.push('turn/end', { reason: 'interrupted' })
    expect(observer.read(r.agent, 'a').calls[0]?.ended).toBeDefined()
  })
  it('Book, conversation, and late results are assigned separately, and the query does not highlight writing.', () => {
    const r = runtime(), observer = new WorkflowObserver()
    r.start('a', 'novel_get_story_status', 'a'); r.start('b', 'novel_prepare_pack', 'b')
    r.finish('a', { ok: true })
    expect(observer.read(r.agent, 'a').calls).toHaveLength(1)
    expect(observer.read(r.agent, 'a').calls[0]?.stage).toBeUndefined()
    expect(observer.read(r.agent, 'b').calls[0]?.stage).toBe('settle')
    expect(observer.read(runtime().agent, 'a').calls).toHaveLength(0)
  })
  it('There is no writing stage for chapter opening and active inspection, and uninspected results are retained for processing.', () => {
    const r = runtime(), observer = new WorkflowObserver()
    r.start('begin', 'novel_begin_chapter', 'a')
    r.finish('begin', { ok: true, ChapterOpeningAndVerification: { Status: 'Need to restore' }, BookWarehouseInspection: { Status: 'Not checked' } })
    r.start('check', 'novel_check_book', 'a')
    r.finish('check', { ok: true, BookWarehouseInspection: { Status: 'checked', Conclusion: 'No known issues found', Question: [], UncheckedRange: [], Snapshot: { Stable: true } } })
    expect(observer.read(r.agent, 'a').calls.map(call => ({ stage: call.stage, state: call.state }))).toEqual([
      { stage: undefined, state: 'attention' }, { stage: undefined, state: 'success' },
    ])
  })
  it('PTC Failure of a subcall will not be overridden by success of the outer layer', () => {
    const r = runtime(), observer = new WorkflowObserver()
    r.start('outer', 'run_code')
    r.push('tool/ptc-dispatch-start', { rootCallId: 'outer', parentCallId: 'outer', subCallId: 'inner', name: 'novel_apply_revision', arguments: { bookId: 'a', Chapter: 3 } })
    const leave = observer.enter(r.agent, 'inner')
    expect(observer.read(r.agent, 'a').calls.find(c => c.id === 'inner')?.state).toBe('running')
    leave()
    r.push('tool/ptc-dispatch', { subCallId: 'inner', isError: true, content: [] })
    r.finish('outer', { ok: true })
    expect(observer.read(r.agent, 'a').calls.find(c => c.id === 'inner')?.state).toBe('error')
  })
  it('The author waits only for real requests and resumes execution after finishing', () => {
    const r = runtime(), observer = new WorkflowObserver()
    r.start('one', 'novel_settle_chapter')
    const leave = observer.enter(r.agent, 'one'), answer = observer.ask(r.agent)
    expect(observer.read(r.agent, 'a').calls[0]?.state).toBe('waiting')
    answer()
    expect(observer.read(r.agent, 'a').calls[0]?.state).toBe('running')
    leave()
    r.push('approval/asked', { id: 'question', callId: 'one' })
    expect(observer.read(r.agent, 'a').calls[0]?.state).toBe('waiting')
    r.push('approval/decided', { id: 'question', outcome: 'rejected' })
    expect(observer.read(r.agent, 'a').waiting).toBe(false)
  })
  it('Missing host capabilities are explicitly downgraded; incomplete results remain unknown', () => {
    expect(new WorkflowObserver().read({ session: {} }, 'a').available).toBe(false)
    expect(resultState([{ type: 'text', text: 'done' }], false, undefined).state).toBe('unknown')
    expect(resultState([{ type: 'text', text: '{"ok":true,"commitState":"new-state"}' }], false, undefined).state).toBe('unknown')
  })
  it.each(['ABORTED', 'ABORTED_BEFORE_DISPATCH', 'interrupted', 'ASK_ABORTED'])('Identify the actual host cancellation code %s', code => {
    expect(resultState([], true, { code }).state).toBe('stopped')
  })
})

const node = (id: string, chapter = 1): StoryGraphRecord => ({ id, label: id, chapter, revealChapter: chapter, kind: 'Characters', status: '', plan: false, source: { space: 'book:a', path: `${id}.md` }, line: 1, preview: '' })
const edge = (from: string, to: string, relation = true): StoryGraphEdge => ({ ...node(`${from}-${to}`), from, to, relation })
describe('Exploration of character relationships', () => {
  it('Expand relationships by layer; directed references are not inferred backwards', () => {
    const edges = [edge('a', 'b'), edge('b', 'c', false)]
    expect([...neighbors('a', edges, 1)]).toEqual(['a', 'b'])
    expect([...neighbors('a', edges, 2)]).toEqual(['a', 'b', 'c'])
    expect(graphPath('a', 'c', edges)).toEqual(['a', 'b', 'c'])
    expect(graphPath('c', 'a', edges)).toBeUndefined()
  })
  it('Paths only see the time and disclosure after projection, hidden nodes cannot be traversed', () => {
    const graph: StoryGraph = { bookId: 'a', bookName: 'test', maxChapter: 8, records: [node('a'), node('b', 5), node('c')], edges: [edge('a', 'b'), edge('b', 'c')], events: [], warnings: [] }
    expect(graphPath('a', 'c', projectStoryGraph(graph, { chapter: 3, reader: true, plans: false, unknown: false }).edges)).toBeUndefined()
    expect(graphPath('a', 'c', projectStoryGraph(graph, { chapter: 6, reader: true, plans: false, unknown: false }).edges)).toEqual(['a', 'b', 'c'])
  })
  it('The layout of the same complete map is determined, and the five types of nodes will not overlap.', () => {
    const records = Array.from({ length: 180 }, (_, i) => node(String(i)))
    const layout = graphLayout(records, [])
    expect(layout).toEqual(graphLayout(records.slice().reverse(), []))
    const points = [...layout.values()]
    for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) expect(Math.hypot(points[i]!.x - points[j]!.x, points[i]!.y - points[j]!.y) >= 72).toBe(true)
  })
  it('New data retains the location of existing nodes, and new nodes do not occupy existing locations.', () => {
    const original = graphLayout([node('b'), node('c')], [edge('b', 'c')])
    const next = graphLayout([node('a'), node('b'), node('c')], [edge('a', 'c'), edge('b', 'c')], original)
    expect(next.get('b')).toEqual(original.get('b'))
    expect(next.get('c')).toEqual(original.get('c'))
    expect(next.get('a')).not.toEqual(original.get('b'))
    expect(next.get('a')).not.toEqual(original.get('c'))
  })
})
