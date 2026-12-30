/**
 * truecombinationtest(dsh Align batches at runtime,Manual §11/G1 first block).
 *
 * No rubbing with hands ctx:true cordis runtime+true dsh-tools ToolRuntime+true
 * dsh-system-prompt+true dsh-scope(createScope make agent scope,agent object
 * That is ScopeKey)+true bundle plug-inLoad.hostside userQuestions/agents/
 * workspaceRegistry Use extremely narrow Service stub(trueservicekey,trueeventroadby).
 *
 * Cover:Lord Agent scoped Yesseesex(E1),son Agent restrict rejectexecute(E2/
 * UNKNOWN_TOOL),approval axis R8 Strategy,ToolRunContext pass-through(agent/signal
 * ArriveThis timeruling),Uninstall→OverloadEquivalentsex(B4).
 */
import { afterAll, describe, expect, it } from 'vitest'
import { Context, Service } from '@deepseek-ai/cordis'
import { ToolRuntime, type ToolRuntime as ToolRuntimeType } from '@deepseek-ai/dsh-tools'
import { NativeToolRegistry } from '@deepseek-ai/dsh-tools/pipeline'
import SessionDataPersisted from '@deepseek-ai/dsh-session-data-persisted'
import Projection from '@deepseek-ai/dsh-session-projection'
import { SystemPrompt } from '@deepseek-ai/dsh-system-prompt'
import { createScope } from '@deepseek-ai/dsh-scope'
import * as fs from 'node:fs'
import * as nodePath from 'node:path'
import * as os from 'node:os'
import { apply, resetWorkspaceRoot } from '../src'
import { isMainAgent, isWritingAgent } from '../src/agent-mode'
import { trustedWriteRuntime } from '../src/native-write'
import { NOVEL_TOOL_NAMES } from '../src/novel-tools'
import { removeSync } from '../../core/src/repo/remove'
import { settlementPack } from './fixtures/settlement-pack'

const roots: string[] = []
afterAll(() => {
  for (const r of roots) {
    removeSync(r)
  }
  resetWorkspaceRoot()
})

/** Extremely narrow userQuestions stub:trueservicekey,CaptureRequest,pressPresetanswerreturn. */
class UserQuestionsStub extends Service {
  static captured: Array<{ questions: ReadonlyArray<{ id: string }>; signal?: AbortSignal; agent?: unknown }> = []
  answer: { answers: Array<{ id: string; selected: string[] }> } = { answers: [] }
  constructor(ctx: Context) { super(ctx, 'userQuestions') }
  ask = async (request: { questions: ReadonlyArray<{ id: string }>; signal?: AbortSignal; agent?: unknown }): Promise<unknown> => {
    UserQuestionsStub.captured.push(request)
    if (request.signal?.aborted) {
      throw Object.assign(new Error('ask aborted'), { code: 'ASK_ABORTED' })
    }
    return this.answer
  }
}

/** Extremely narrow agents stub:trueservicekey,At the same timementionsupply list() with exact instance get(id). */
class AgentsStub extends Service {
  items: Array<{ readonly id: string }> = []
  constructor(ctx: Context) { super(ctx, 'agents') }
  list = (): unknown[] => this.items
  get = (id: string): unknown => this.items.find(item => item.id === id)
}

/** theseAlignmentuseExampleSimulationwriting mode;OrdinarymodeNoRegistersmallsayTools. */
class WritingPresetStub extends Service {
  constructor(ctx: Context) { super(ctx, 'agentPresets') }
  serviceFor = (): { mode: 'writing' } => ({ mode: 'writing' })
}

/** Extremely narrow workspaceRegistry stub(DSH 0.4 environmentmodel):trueservicekey,claimTest work scope. */
class WorkspaceRegistryStub extends Service {
  constructor(ctx: Context, private readonly workspace: string) { super(ctx, 'workspaceRegistry') }
  readonly environments = {
    mainDirectory: (id: string): string => {
      if (id === 'env-test') return this.workspace
      throw new Error(`unknown env: ${id}`)
    },
    get: (id: string) => (id === 'env-test' ? { id, resources: [{ kind: 'dir', path: this.workspace }] } : undefined),
  }
  list = (): unknown[] => [{ defaultEnvironmentId: 'env-test', title: 'Test work scope' }]
}

interface TestAgent {
  readonly id: string
  ctx: Context
  readonly session?: {
    readonly header?: { readonly origin?: string; readonly cwd?: string }
    append(type: string, data: unknown): unknown
  }
}

interface SessionEvents {
  events: Array<{ type: string; data: unknown }>
}

function mkWorkspace(): string {
  const ws = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'webnovel-align-'))
  roots.push(ws)
  const book = nodePath.join(ws, 'test book')
  fs.mkdirSync(nodePath.join(book, 'work contract'), { recursive: true })
  fs.writeFileSync(
    nodePath.join(book, 'work contract', 'contract.md'),
    '---\nbookid: test-book\n---\n\n# work contract\n\ntest book.\n',
    'utf-8',
  )
  return ws
}

function makeAgent(
  root: Context,
  id: string,
  opts: { parent?: TestAgent; origin?: string; cwd?: string },
): { agent: TestAgent; events: SessionEvents; scope: Awaited<ReturnType<typeof createScope>> } {
  const events: SessionEvents = { events: [] }
  const agent: TestAgent = { id, ctx: undefined as unknown as Context }
  const scope = createScope(root, agent, opts.parent === undefined ? {} : { parent: opts.parent })
  agent.ctx = scope.ctx
  agent.session = {
    header: { ...(opts.origin === undefined ? {} : { origin: opts.origin }), ...(opts.cwd === undefined ? {} : { cwd: opts.cwd }) },
    append: (type: string, data: unknown) => { events.events.push({ type, data }); return undefined },
  }
  return { agent, events, scope }
}

async function loadBundle(root: Context, ws: string, agents: Array<{ readonly id: string }>): Promise<{ unload: () => Promise<void>; uq: UserQuestionsStub; agentsStub: AgentsStub }> {
  await root.plugin(WritingPresetStub)
  await root.plugin(UserQuestionsStub)
  await root.plugin(WorkspaceRegistryStubFactory(ws))
  await root.plugin(AgentsStub)
  const svc = (name: string): unknown => (root as unknown as { get(n: string): unknown }).get(name)
  const agentsStub = svc('agents') as AgentsStub
  agentsStub.items.push(...agents)
  const bundle = await import('../src')
  const fiber = await root.plugin({ name: bundle.name, apply: bundle.apply })
  return {
    uq: svc('userQuestions') as UserQuestionsStub,
    agentsStub,
    unload: async () => { await fiber.dispose() },
  }
}

/** WorkspaceRegistryStub Each test needs to be different workspace,usefactoryplug-inbear. */
function WorkspaceRegistryStubFactory(workspace: string): new (ctx: Context) => Service {
  return class extends WorkspaceRegistryStub {
    constructor(ctx: Context) { super(ctx, workspace) }
  }
}

async function disposeRoot(root: Context): Promise<void> {
  await (root as unknown as { dispose?: () => unknown }).dispose?.()
}

function mountNativeRoot(root: Context): void {
  const tools = (root as unknown as { get(n: string): ToolRuntimeType }).get('tools')
  tools.setRoot(new NativeToolRegistry())
}

function schemasOf(tools: ToolRuntimeType, agent: TestAgent): string[] {
  const schemas = tools.getAll(agent) as ReadonlyArray<{ name?: string }>
  return schemas.map((s) => String(s.name ?? ''))
}

async function execTool(tools: ToolRuntimeType, agent: TestAgent, name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<unknown> {
  const result = await tools.execute({
    calls: [{ type: 'tool-call', id: `call-${Math.random().toString(36).slice(2)}`, name, arguments: JSON.stringify(args) }],
    agent,
    signal: signal ?? new AbortController().signal,
  } as never)
  return result.results[0]!.result
}

const approveAnswer = (): { answers: Array<{ id: string; selected: string[] }> } => ({ answers: [{ id: 'FinalizedAndArchived', selected: ['Approve'] }] })

describe('dsh runtime alignment:Lord Agent scoped Tool surface', () => {
  it('NoneNativedelegateoffixturein,Lord Agent Business Tools &amp; NOVEL_TOOL_NAMES consistent;irrelevant scope invisible', async () => {
    resetWorkspaceRoot()
    const ws = mkWorkspace()
    const root = new Context()
    await root.plugin(SessionDataPersisted)
    await root.plugin(Projection)
    await root.plugin(SystemPrompt)
    await root.plugin(ToolRuntime)
    mountNativeRoot(root)

    const main = makeAgent(root, 'main-1', { cwd: ws })
    // Uninstalled exterior scope:with main Nonefather and sonchain,alsoNot here agents.list inside--
    // E1 Leak resolution:scoped Layer registration must not fall to the global layer(Otherwise any scope All visible)
    const outsider = makeAgent(root, 'outsider-1', {})
    await loadBundle(root, ws, [main.agent])

    const tools = (root as unknown as { get(n: string): unknown }).get('tools') as ToolRuntimeType
    const mainNames = schemasOf(tools, main.agent)
    for (const n of NOVEL_TOOL_NAMES) expect(mainNames).toContain(n)
    expect(mainNames.filter((n) => n.startsWith('novel_'))).toHaveLength(NOVEL_TOOL_NAMES.length)
    expect(schemasOf(tools, outsider.agent).filter((n) => n.startsWith('novel_'))).toEqual([])
    await disposeRoot(root)
  })

  it('son Agent:inheritance quilt restrict Put it away;Execute the novel tool UNKNOWN_TOOL isError;Lord Agent Unrestricted', async () => {
    resetWorkspaceRoot()
    const ws = mkWorkspace()
    const root = new Context()
    await root.plugin(SessionDataPersisted)
    await root.plugin(Projection)
    await root.plugin(SystemPrompt)
    await root.plugin(ToolRuntime)
    mountNativeRoot(root)

    const main = makeAgent(root, 'main-2', { cwd: ws })
    const sub = makeAgent(root, 'sub-2', { parent: main.agent, origin: 'subagent', cwd: ws })
    await loadBundle(root, ws, [main.agent, sub.agent])

    const tools = (root as unknown as { get(n: string): unknown }).get('tools') as ToolRuntimeType
    const subNames = schemasOf(tools, sub.agent)
    expect(subNames.filter((n) => NOVEL_TOOL_NAMES.includes(n))).toEqual([])

    // son Agent execute → materialize isError,UNKNOWN_TOOL(No throw)
    const rejected = await execTool(tools, sub.agent, 'novel_select_book', { bookId: 'test-book' })
    const text = JSON.stringify(rejected)
    expect(text).toContain('UNKNOWN_TOOL')
    expect((rejected as { isError?: boolean }).isError).toBe(true)
    const rejectedEditor = await execTool(tools, sub.agent, 'novel_editor_suggest', { requestId: 'abcdef', kind: 'none' })
    expect(JSON.stringify(rejectedEditor)).toContain('UNKNOWN_TOOL')
    expect((rejectedEditor as { isError?: boolean }).isError).toBe(true)

    // Lord Agent Calls with the same name are actually executed(Not UNKNOWN_TOOL)
    const mainResult = await execTool(tools, main.agent, 'novel_select_book', { bookId: 'test-book' })
    const mainText = JSON.stringify(mainResult)
    expect(mainText).not.toContain('UNKNOWN_TOOL')
    expect(mainText).toContain('test-book')
    // restrict successor Agent Face does not shrink
    expect(schemasOf(tools, main.agent).filter((n) => NOVEL_TOOL_NAMES.includes(n))).toHaveLength(NOVEL_TOOL_NAMES.length)
    await disposeRoot(root)
  })
})

describe('dsh runtime alignment:ToolRunContext Transmission and Authorial Judgment', () => {
  it('agent/signal incomingThis timeruling,Noattachedaddsessionrecord', async () => {
    resetWorkspaceRoot()
    UserQuestionsStub.captured = []
    const ws = mkWorkspace()
    const root = new Context()
    await root.plugin(SessionDataPersisted)
    await root.plugin(Projection)
    await root.plugin(SystemPrompt)
    await root.plugin(ToolRuntime)
    mountNativeRoot(root)

    const main = makeAgent(root, 'main-3', { cwd: ws })
    const { unload, uq } = await loadBundle(root, ws, [main.agent])
    uq.answer = approveAnswer()

    const tools = (root as unknown as { get(n: string): unknown }).get('tools') as ToolRuntimeType
    const controller = new AbortController()
    settlementPack(nodePath.join(ws, 'test book'), 'test-book', { Volume: 1, Chapter: 1, ChapterName: 'Chapter 1' })
    // The real prepared inventory is verified before asking; the host context still passes through.
    const result = await execTool(tools, main.agent, 'novel_settle_chapter', {
      bookId: 'test-book', Volume: 1, Chapter: 1, ChapterName: 'Chapter 1', summary: 'test',
    }, controller.signal)

    // Adjudication request capture:agent with signal Full transmission
    expect(UserQuestionsStub.captured.length).toBeGreaterThanOrEqual(1)
    const captured = UserQuestionsStub.captured[0]!
    expect(captured.signal).toBe(controller.signal)
    expect((captured.agent as { id?: string } | undefined)?.id).toBe('main-3')

    expect(main.events!.events).toEqual([])
    void result
    await unload()
    await disposeRoot(root)
  })

  it('The author returns and still refuses to archive, and does not attach session records.', async () => {
    resetWorkspaceRoot()
    UserQuestionsStub.captured = []
    const ws = mkWorkspace()
    const root = new Context()
    await root.plugin(SessionDataPersisted)
    await root.plugin(Projection)
    await root.plugin(SystemPrompt)
    await root.plugin(ToolRuntime)
    mountNativeRoot(root)

    const main = makeAgent(root, 'main-4', { cwd: ws })
    const { unload, uq } = await loadBundle(root, ws, [main.agent])
    // Author returns:Valid answer but decided=Returned
    uq.answer = { answers: [{ id: 'FinalizedAndArchived', selected: ['return'] }] }
    settlementPack(nodePath.join(ws, 'test book'), 'test-book', { Volume: 1, Chapter: 1, ChapterName: 'Chapter 1' })
    const tools = (root as unknown as { get(n: string): unknown }).get('tools') as ToolRuntimeType

    const rejected = await execTool(tools, main.agent, 'novel_settle_chapter', {
      bookId: 'test-book', Volume: 1, Chapter: 1, ChapterName: 'Chapter 1', summary: 'test',
    })
    expect(main.events!.events).toEqual([])
    expect(JSON.stringify(rejected)).toContain('Not approved by the author')

    await unload()
    await disposeRoot(root)
  })
})

describe('dsh runtime alignment:son Agent Approval policy and offload reload equivalence', () => {
  it('Uninstall→Tool undo;Overload→Equivalent to new equipment;son Agent Still blocked after reloading', async () => {
    resetWorkspaceRoot()
    const ws = mkWorkspace()
    const root = new Context()
    await root.plugin(SessionDataPersisted)
    await root.plugin(Projection)
    await root.plugin(SystemPrompt)
    await root.plugin(ToolRuntime)
    mountNativeRoot(root)

    const main = makeAgent(root, 'main-5', { cwd: ws })
    const sub = makeAgent(root, 'sub-5', { parent: main.agent, origin: 'subagent', cwd: ws })
    const { unload } = await loadBundle(root, ws, [main.agent, sub.agent])

    const tools = (root as unknown as { get(n: string): unknown }).get('tools') as ToolRuntimeType
    const before = schemasOf(tools, main.agent).filter((n) => NOVEL_TOOL_NAMES.includes(n))
    expect(before).toHaveLength(NOVEL_TOOL_NAMES.length)

    // Uninstall:plug-in effect reverse operation undo scoped Register
    await unload()
    expect(schemasOf(tools, main.agent).filter((n) => NOVEL_TOOL_NAMES.includes(n))).toEqual([])

    // Overload:stub The service is still there root on,Just reinstall bundle Ontology;agents.list The initial installation path is correct for the existing master. Agent Reinstall
    const bundle = await import('../src')
    await root.plugin({ name: bundle.name, apply: bundle.apply })
    const after = schemasOf(tools, main.agent).filter((n) => NOVEL_TOOL_NAMES.includes(n))
    expect(after).toHaveLength(NOVEL_TOOL_NAMES.length)
    expect([...after].sort()).toEqual([...before].sort())

    // Overloading the queen Agent Still blocked(Initial installation path pair Agent rehang restrict)
    expect(schemasOf(tools, sub.agent).filter((n) => NOVEL_TOOL_NAMES.includes(n))).toEqual([])
    const subRejected = await execTool(tools, sub.agent, 'novel_select_book', { bookId: 'test-book' })
    expect(JSON.stringify(subRejected)).toContain('UNKNOWN_TOOL')
    await disposeRoot(root)
  })

  it('master controlidentityVerifyinRegistertableMissing,throw error,passedtimerealExampleand pre-execute average cancellation time fail-closed', async () => {
    for (const mode of ['missing', 'get-error', 'lookup-error', 'stale', 'subagent', 'live'] as const) {
      const agent = {
        id: 'same',
        session: { header: { origin: mode === 'subagent' ? 'subagent' : 'user' } },
        ctx: {
          get(name: string) {
            if (name === 'agents') {
              if (mode === 'get-error') throw new Error('agents unavailable')
              if (mode === 'missing') return undefined
              return {
                get() {
                  if (mode === 'lookup-error') throw new Error('lookup failed')
                  return mode === 'stale' ? { ...agent } : agent
                },
              }
            }
            if (name === 'agentPresets') return { serviceFor: () => ({ mode: 'writing' }) }
            return undefined
          },
        },
      }
      expect(isMainAgent(agent) && isWritingAgent(agent), mode).toBe(mode === 'live')
    }

    resetWorkspaceRoot()
    const ws = mkWorkspace()
    const root = new Context()
    await root.plugin(SessionDataPersisted)
    await root.plugin(Projection)
    await root.plugin(SystemPrompt)
    await root.plugin(ToolRuntime)
    mountNativeRoot(root)

    const main = makeAgent(root, 'main-revoke', { cwd: ws })
    const { unload, agentsStub } = await loadBundle(root, ws, [main.agent])
    const tools = (root as unknown as { get(n: string): ToolRuntimeType }).get('tools')
    let writeRuns = 0
    const offWrite = tools.register({
      name: 'write', description: 'Revoke probe write', parameters: {},
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: String(value) }] },
      execute: () => { writeRuns++; return 'ok' },
    })
    const results: Array<{ isError: boolean }> = []
    const offResult = root.on('tools/result', (_exec, result) => { results.push({ isError: result.isError }) })
    const offPre = root.on('tools/pre-execute', async (_exec, next) => {
      agentsStub.items = []
      return next()
    })
    try {
      const runtime = trustedWriteRuntime(root, input =>
        input.agent !== undefined && isMainAgent(input.agent as never) && isWritingAgent(input.agent as never))
      const denied = await runtime.execute({
        callId: 'revoked-agent-write' as never,
        agent: main.agent as never,
        signal: new AbortController().signal,
        name: 'write',
        arguments: {},
      })
      expect(denied.isError).toBe(true)
      expect(writeRuns).toBe(0)
      expect(results).toEqual([{ isError: true }])
    } finally {
      offPre(); offResult(); offWrite()
      await unload()
      await disposeRoot(root)
    }
  })
})
