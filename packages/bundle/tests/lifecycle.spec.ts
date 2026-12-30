import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { apply, currentWorkspaceRoot, registerWorkspaceRoot, resetWorkspaceRoot } from '../src/index'
import { NOVEL_TOOL_NAMES } from '../src/novel-tools'
import { removeFixtureSync } from '../../core/tests/helpers/remove-fixture'

const roots: string[] = []
afterAll(() => {
  resetWorkspaceRoot()
  for (const r of roots) removeFixtureSync(r)
})

/** Temporary scope of work:oneBenbringcontractofbook. */
function makeWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-lifecycle-'))
  roots.push(dir)
  const book = path.join(dir, 'stars')
  fs.mkdirSync(path.join(book, 'work contract'), { recursive: true })
  fs.writeFileSync(path.join(book, 'work contract', 'contract.md'), '---\nbookid: xingchen-001\n---\nText\n', 'utf8')
  return dir
}

const writingPresets = { serviceFor: (_agent: unknown, key: string) => (key === 'webnovelWriting' ? { mode: 'writing' as const } : undefined) }

interface FakeAgentCtx {
  systemPrompt: { context: (c: unknown) => () => void; section: (s: unknown) => () => void }
  inject: (deps: unknown, cb: (scope: unknown) => void) => { dispose: () => Promise<void> }
  on: (e: string) => void
  get: (name: string) => unknown
}

/**
 * agent.ctx pile(audit B4).
 *
 * Both places must be according to the true type,Otherwise B2 ThatclassLeak testNooutCome:
 * 1. `systemPrompt.context/section` True types return the unregister function
 *    (dsh system-prompt index.d.ts:185/192 `(...): () => void`)--Back to original post undefined,
 *    Should this return value be lost in the production code?,testwatch completelyNoout.
 * 2. `inject` True type return `Fiber & PromiseLike<Fiber>`(cordis registry.d.ts:111),
 *    its `dispose: () => Promise<void>`(fiber.d.ts:112)--Back to original post undefined,
 *    atYes「fork of scope acrossUninstallsurvive"ThisArticlepathintestinsiderootBendoes not exist.
 *
 * Return record writing released,byuseExampleasserttwoEverythinghand backGot it.
 */
function makeAgentsRegistry(items: Array<{ readonly id: string; readonly ctx: unknown }>) {
  return {
    list: () => items,
    get: (id: string) => items.find(item => item.id === id),
  }
}

/** DSH 0.4 workspaceRegistertablepile:Pass defaultEnvironmentId with environments readDirectory. */
function makeWorkspaceRegistry(...groups: ReadonlyArray<string | readonly string[]>) {
  const entries = groups.map((group, index) => {
    const dirs = typeof group === 'string' ? [group] : [...group]
    const id = `env-${index + 1}`
    return {
      workspace: { defaultEnvironmentId: id },
      id,
      resources: dirs.map(dir => ({ kind: 'dir' as const, path: dir })),
    }
  })
  const byId = new Map(entries.map(entry => [entry.id, entry]))
  return {
    list: () => entries.map(entry => entry.workspace),
    environments: {
      mainDirectory: (id: string) => {
        const found = byId.get(id)
        if (!found || found.resources.length === 0) throw new Error(`unknown env: ${id}`)
        return found.resources[0]!.path
      },
      get: (id: string) => {
        const found = byId.get(id)
        return found ? { id: found.id, resources: found.resources } : undefined
      },
    },
  }
}

function makeAgentCtx(sink: unknown[], released: string[] = [], injected: string[] = [], extraServices: Record<string, unknown> = {}): FakeAgentCtx {
  const self: FakeAgentCtx = {
    systemPrompt: {
      context: (c) => { sink.push(c); return () => { released.push('context') } },
      section: () => () => { released.push('section') },
    },
    inject: (deps, cb) => {
      injected.push('inject')
      if ((deps as string[]).every(name => name in self)) cb(self)
      return { dispose: async () => { released.push('fiber') } }
    },
    on: () => {},
    get: (name) => (name === 'agentPresets' ? writingPresets : extraServices[name]),
  }
  return self
}

/**
 * host ctx pile:Service button name one by one"Ready",inject recordDepend onStatement.
 * ready Services not found in are considered not yet ready(pending),Corresponds to the real machine workspaceRegistry wait
 * storageDomain ofThatonecarve.
 */
function makeHost(opts: {
  readonly ready: Record<string, unknown>
}) {
  const injected: Array<{ deps: readonly string[]; run: (scope: unknown) => void }> = []
  const effects: Array<{ label?: string; disposers: Array<() => void> }> = []
  const listeners = new Map<string, Array<(...a: never[]) => unknown>>()

  const host: Record<string, unknown> = {
    logger: { info: () => {}, warn: () => {} },
    get: (n: string) => opts.ready[n],
    on: (e: string, l: (...a: never[]) => unknown) => {
      const arr = listeners.get(e) ?? []
      arr.push(l)
      listeners.set(e, arr)
      return () => {}
    },
    inject: (deps: readonly string[], run: (scope: unknown) => void) => {
      injected.push({ deps, run })
      // Run only when all dependencies are ready,Simulation cordis「Depend onappearThat isActivate
      if (deps.every((d) => opts.ready[d] !== undefined)) run(host)
      return undefined
    },
    effect: (execute: () => unknown, label?: string) => {
      const rec: { label?: string; disposers: Array<() => void> } = { label, disposers: [] }
      effects.push(rec)
      const r = execute()
      if (typeof r === 'function') rec.disposers.push(r as () => void)
      else if (r !== null && typeof r === 'object' && Symbol.iterator in (r as object)) {
        for (const d of r as Iterable<() => void>) rec.disposers.push(d)
      }
      return () => { for (const d of [...rec.disposers].reverse()) d() }
    },
  }
  return { host, injected, effects, listeners }
}

describe('B6 Depend on reactivity(inject continuing contract,Not apply snapshot of time)', () => {
  beforeEach(() => { resetWorkspaceRoot() })

  it('FollowpackageSkillschangebywritingDefaulthangload,hostNoAgainBecausemissing skills Alarm', () => {
    const missing = makeHost({ ready: {} })
    const warn = vi.fn()
    missing.host.logger = { info: () => {}, warn }
    apply(missing.host as never)
    expect(warn).not.toHaveBeenCalled()
    expect(missing.injected.some(item => item.deps.includes('skills'))).toBe(false)
  })

  it('workspaceRegistry in apply Not ready yet:still inject Statement,Recognize the scope of work upon arrival', () => {
    const ws = makeWorkspace()
    const sink: unknown[] = []
    const services: Record<string, unknown> = {}
    const agentCtx = makeAgentCtx(sink, [], [], services)
    const agents = makeAgentsRegistry([{ id: 'sess-1', ctx: agentCtx }])
    services['agents'] = agents
    // apply moment workspaceRegistry absent(pending),only agents/tools in
    const { host, injected } = makeHost({
      ready: { agents },
    })

    apply(host as never)

    // key:Must go through inject Statement workspaceRegistry,instead of apply moment get give up once
    const decl = injected.find((i) => i.deps.includes('workspaceRegistry'))
    expect(decl, 'workspaceRegistry should be passed ctx.inject Statement').toBeDefined()

    // Dependency arrives later:cordis Will run again setup,registry should override the value of headless The process of getting to the bottom of things cwd
    decl!.run({ workspaceRegistry: makeWorkspaceRegistry(ws) })
    expect(currentWorkspaceRoot()).toBe(ws)
  })

  it('DSH 0.4 MuchDirectoryworkspace:DynamicLordDirectory,In-wheel removalattachedadd/Nested directory protection vs. apply_patch access control', async () => {
    const mainWs = makeWorkspace()
    const extraWs = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-extra-dir-'))
    roots.push(extraWs)
    const nestedWs = path.join(mainWs, 'nested-workspace')
    fs.mkdirSync(nestedWs, { recursive: true })
    const extraRef = path.join(extraWs, 'study room', 'ReferenceBooks', 'sample.md')
    const extraPrivate = path.join(extraWs, 'study room', 'ReferenceBooks', 'ref-1', '.analysis', 'manifest.json')
    const nestedRef = path.join(nestedWs, 'study room', 'ReferenceBooks', 'Nested samples.md')
    fs.mkdirSync(path.dirname(extraPrivate), { recursive: true })
    fs.mkdirSync(path.dirname(nestedRef), { recursive: true })
    let dirs = [mainWs, extraWs, nestedWs]
    let listed = [{ defaultEnvironmentId: 'env-1' }]
    const dynamicRegistry = {
      list: () => listed,
      environments: {
        mainDirectory: (id: string) => {
          if (id !== 'env-1' || dirs.length === 0) throw new Error(`unknown env: ${id}`)
          return dirs[0]!
        },
        get: (id: string) => (id === 'env-1' ? { id, resources: dirs.map(dir => ({ kind: 'dir' as const, path: dir })) } : undefined),
      },
    }
    let preExecuteListener: ((exec: unknown, next: () => Promise<unknown>) => Promise<unknown>) | undefined
    const grantedExtraRoots = [extraWs]
    let writingEnabled = true
    const dynamicPresets = {
      serviceFor: (_agent: unknown, key: string) => (writingEnabled && key === 'webnovelWriting' ? { mode: 'writing' as const } : undefined),
    }
    let resolveOverride: ((target: string) => { displayPath: string; physicalPath: string }) | undefined
    const services: Record<string, unknown> = {
      agentPresets: dynamicPresets,
      fs: {
        resolve: async (target: string) => resolveOverride ? resolveOverride(target) : { displayPath: target, physicalPath: target },
        processPath: (resolved: { physicalPath?: string; displayPath: string }) => resolved.physicalPath ?? resolved.displayPath,
      },
      workingDirectory: { ensure: async () => mainWs },
      sandboxPolicy: { resolve: () => ({ mode: 'workspace-write', workspaceRoot: mainWs, additionalWritableRoots: grantedExtraRoots }) },
    }
    const agentCtx = {
      systemPrompt: { context: () => () => {}, section: () => () => {} },
      inject: () => ({ dispose: () => Promise.resolve() }),
      on: (event: string, listener: (exec: unknown, next: () => Promise<unknown>) => Promise<unknown>) => {
        if (event === 'tools/pre-execute') preExecuteListener = listener
        return () => {}
      },
      get: (name: string) => services[name],
    }
    const agent = { id: 'sess-multi', session: { header: { id: 'sess-multi', cwd: mainWs } }, ctx: agentCtx }
    const agents = makeAgentsRegistry([agent])
    services['agents'] = agents
    const { host, effects, listeners } = makeHost({
      ready: {
        workspaceRegistry: dynamicRegistry,
        agents,
      },
    })
    apply(host as never)
    expect(currentWorkspaceRoot()).toBe(mainWs)
    // Simulation step=1 Capture current round directory snapshot
    for (const listener of listeners.get('agent/pre-step') ?? []) {
      await (listener as (payload: unknown, next: () => Promise<unknown>) => Promise<unknown>)({ agent, step: 1 }, async () => undefined)
    }
    expect(preExecuteListener).toBeDefined()

    // In-wheel removal extraWs with nestedWs after,currentwheelof read/write/apply_patch remain rejected
    dirs = [mainWs]
    // That ismakeinSamewheelwithinstopuseandheavynewhangloadwritingAbility,alsoNot allowedcleardropcurrentwheelSnapshotcauseNestedDirectoryfall
    writingEnabled = false
    for (const listener of listeners.get('agent-preset/selected') ?? []) {
      (listener as (sessionId: string) => void)('sess-multi')
    }
    writingEnabled = true
    for (const listener of listeners.get('agent-preset/selected') ?? []) {
      (listener as (sessionId: string) => void)('sess-multi')
    }
    const readPrivateAfterRemoval = await preExecuteListener!(
      { name: 'read', arguments: { file_path: extraPrivate }, agent },
      async () => ({ kind: 'allow' }),
    )
    expect(readPrivateAfterRemoval).toMatchObject({ kind: 'deny', reason: expect.stringContaining('Managed source and machine status') })
    const writeExtraAfterRemoval = await preExecuteListener!(
      { name: 'write', arguments: { file_path: extraRef, content: 'overwrite' }, agent },
      async () => ({ kind: 'allow' }),
    )
    expect(writeExtraAfterRemoval).toMatchObject({ kind: 'deny', reason: expect.stringContaining('The reference library is maintained by the book-splitting tool') })
    const writeNestedAfterRemoval = await preExecuteListener!(
      { name: 'write', arguments: { file_path: nestedRef, content: 'overwrite' }, agent },
      async () => ({ kind: 'allow' }),
    )
    expect(writeNestedAfterRemoval).toMatchObject({ kind: 'deny', reason: expect.stringContaining('The reference library is maintained by the book-splitting tool') })
    const patchExtra = await preExecuteListener!(
      { name: 'apply_patch', arguments: { input: `*** Begin Patch\n*** Add File: ${extraRef}\n+x\n*** End Patch` }, agent },
      async () => ({ kind: 'allow' }),
    )
    expect(patchExtra).toMatchObject({ kind: 'deny', reason: expect.stringContaining('The reference library is maintained by the book-splitting tool') })
    // resolveTarget Must be taken first filesystem.processPath(avoid POSIX link+.. Looking back displayPath point tofalsetargetaroundpassedaccess control)
    resolveOverride = () => ({ displayPath: path.join(mainWs, 'harmless.md'), physicalPath: extraRef })
    const viaProcessPath = await preExecuteListener!(
      { name: 'write', arguments: { file_path: 'link/../sample.md', content: 'escape' }, agent },
      async () => ({ kind: 'allow' }),
    )
    expect(viaProcessPath).toMatchObject({ kind: 'deny', reason: expect.stringContaining('The reference library is maintained by the book-splitting tool') })
    resolveOverride = undefined

    // rearrangewithDeleteworkspacetime,currentWorkspaceRoot Dynamically reflect the latest home directory instead of caching old values
    dirs = [extraWs, mainWs]
    expect(currentWorkspaceRoot()).toBe(extraWs)
    listed = []
    expect(currentWorkspaceRoot()).toBeUndefined()

    for (const e of [...effects].reverse()) {
      for (const d of [...e.disposers].reverse()) d()
    }
  })

  it('tools You can also register tools later(Registration comes with agent Installation,Reactive declarations remain the same,Not because of apply Absent from time to time and given up forever)', () => {
    const registered: string[] = []
    // dsh Align batches at runtime:Registerfallpoint=agent of scope layer.pile agent of ctx exposed
    // tools recorddevice,Reactionreturntune(tools/userQuestions ready)triggertimeby agentCtx.get Yesreach.
    const recorder = { register: (t: { name: string }) => { registered.push(t.name); return () => {} } }
    const services: Record<string, unknown> = { tools: recorder, agentPresets: writingPresets }
    const agentCtx = { get: (n: string) => services[n] }
    const agents = makeAgentsRegistry([{ id: 'sess-9', ctx: agentCtx }])
    services['agents'] = agents
    const { host, injected } = makeHost({ ready: { agents } })

    apply(host as never)

    const decl = injected.find((i) => i.deps.includes('tools') && i.deps.includes('userQuestions'))
    expect(decl, 'tools+userQuestions should be passed ctx.inject Statement').toBeDefined()
    expect(registered.length).toBe(0)

    decl!.run({ logger: { info: () => {}, warn: () => {} } })
    expect(registered.length).toBeGreaterThan(0)
    expect(registered).toContain('novel_create_book')
    expect(registered).toContain('novel_editor_suggest')
    expect(registered).toHaveLength(NOVEL_TOOL_NAMES.length)
  })
})

describe('B3 Multi-step installation effect(Reverse rollback if failed midway)', () => {
  beforeEach(() => { resetWorkspaceRoot() })

  it('Installation steps ctx.effect Register,with readable label', () => {
    const ws = makeWorkspace()
    const sink: unknown[] = []
    const services: Record<string, unknown> = {}
    const agentCtx = makeAgentCtx(sink, [], [], services)
    const agents = makeAgentsRegistry([{ id: 'sess-1', ctx: agentCtx }])
    services['agents'] = agents
    const { host, effects } = makeHost({
      ready: {
        workspaceRegistry: makeWorkspaceRegistry(ws),
        agents,
        tools: { register: () => {} },
      },
    })

    apply(host as never)

    expect(effects.length, 'The installation steps should be ctx.effect Register').toBeGreaterThan(0)
    for (const e of effects) {
      expect(e.label, 'effect Should be readable label supply fiber Diagnosis').toBeTruthy()
    }
  })

  it('every step yield The reverse operation is performed in reverse order when uninstalling', () => {
    const ws = makeWorkspace()
    const order: string[] = []
    const sink: unknown[] = []
    const services: Record<string, unknown> = {}
    const agentCtx = makeAgentCtx(sink, [], [], services)
    const agents = makeAgentsRegistry([{ id: 'sess-1', ctx: agentCtx }])
    services['agents'] = agents
    const { host, effects } = makeHost({
      ready: {
        workspaceRegistry: makeWorkspaceRegistry(ws),
        agents,
        tools: { register: () => {} },
      },
    })

    apply(host as never)

    // one by one effect of disposer All should be callable and not throwable
    for (const [i, e] of effects.entries()) {
      for (const d of [...e.disposers].reverse()) {
        expect(() => d()).not.toThrow()
        order.push(`e${i}`)
      }
    }
    expect(order.length).toBe(effects.reduce((n, e) => n + e.disposers.length, 0))
  })
})

describe('B4 Confluence test(Manual §13:LoadA→UninstallA→LoadB→UninstallB→LoadA Equivalent to direct loadingA)', () => {
  beforeEach(() => { resetWorkspaceRoot() })

  /** A full round of loading,ReturnYesobserveStatuswithUninstallletternumber. */
  function load(ws: string) {
    const contexts: unknown[] = []
    const toolNames: string[] = []
    const released: string[] = []
    const injected: string[] = []
    const services: Record<string, unknown> = {}
    const agentCtx = makeAgentCtx(contexts, released, injected, services)
    const agents = makeAgentsRegistry([{ id: 'sess-1', ctx: agentCtx }])
    services['agents'] = agents
    const { host, effects } = makeHost({
      ready: {
        workspaceRegistry: makeWorkspaceRegistry(ws),
        agents,
        tools: { register: (t: { name: string }) => { toolNames.push(t.name) } },
      },
    })
    apply(host as never)
    // Uninstall and just run effect The inverse operation of -- No additional adjustment resetWorkspaceRoot Keep everything in mind:
    // That's equivalent to handing back the production code.,reverseOperationTrueMissedStill green.
    const unload = () => {
      for (const e of [...effects].reverse()) {
        for (const d of [...e.disposers].reverse()) d()
      }
    }
    return { contexts, toolNames, released, injected, unload, root: currentWorkspaceRoot() }
  }

  it('A→unloadA→B→unloadB→A Observable state versus direct loading A Equivalent', () => {
    const wsA = makeWorkspace()
    const wsB = makeWorkspace()

    const baseline = load(wsA)
    const baselineShape = {
      root: baseline.root,
      tools: [...baseline.toolNames].sort(),
      contexts: baseline.contexts.length,
    }
    baseline.unload()

    const b = load(wsB)
    expect(b.root).toBe(wsB)
    b.unload()

    const again = load(wsA)
    expect({
      root: again.root,
      tools: [...again.toolNames].sort(),
      contexts: again.contexts.length,
    }).toEqual(baselineShape)
    again.unload()
  })

  it('After uninstalling per-agent Return all three items:status context / persona section / inject of fork', () => {
    const ws = makeWorkspace()
    const r = load(ws)
    expect(r.released, 'There should be no handover during loading').toEqual([])

    r.unload()

    // threelikeeachsinceofhand backRequiredsendgive birth to.fiber Yes fork come out scope,
    // No dispose then survives across uninstalls together with dependent subscriptions,Overlay upon reinstallation(audit B2).
    expect(r.released, 'status context The logout function should be returned').toContain('context')
    expect(r.released, 'persona section The logout function should be returned').toContain('section')
    // Compare by times:persona with status each inject once,onlynumber「YesNo fiber"ofwords
    // One of the leaks dispose Still green(persona This was how I missed it earlier).
    const disposed = r.released.filter((x) => x === 'fiber').length
    expect(disposed, 'every time inject of fork All should dispose,You can\'t just hand back one of them').toBe(r.injected.length)
    expect(r.injected.length, 'at least there persona with status two inject').toBeGreaterThanOrEqual(2)
    expect(currentWorkspaceRoot(), 'The scope of work should be handed back by the reverse operation,Don\'t rely on testing to find out').toBeUndefined()
  })

  it('Reinstallation does not stack up:The number of registrations and returns in both rounds are equal', () => {
    const ws = makeWorkspace()
    const first = load(ws)
    const firstContexts = first.contexts.length
    first.unload()
    const firstReleased = [...first.released]

    const second = load(ws)
    expect(second.contexts.length, 'The number of registrations for reinstallation should be the same as for the first installation(Not stacked)').toBe(firstContexts)
    second.unload()
    expect([...second.released].sort(), 'The shape of the two rounds of return should be consistent').toEqual(firstReleased.sort())
  })
})

describe('B2 per-agent Registration is returned with uninstallation(persona / status / access control)', () => {
  beforeEach(() => { resetWorkspaceRoot() })

  it('attachPersonaToAgent hand back sys.section The logout function', async () => {
    const { attachPersonaToAgent } = await import('../src/persona')
    let disposed = 0
    const self: Record<string, unknown> = {}
    self.systemPrompt = { section: () => () => { disposed += 1 } }
    self.inject = (_d: unknown, cb: (s: unknown) => void) => { cb(self); return undefined }

    const undo = attachPersonaToAgent(self as never)
    expect(typeof undo, 'persona The unregister function should be returned instead of boolean').toBe('function')
    ;(undo as () => void)()
    expect(disposed, 'Uninstall should call section The logout function').toBe(1)
  })

  it('attachFileGateToAgent hand back tools/pre-execute The logout function', async () => {
    const { attachFileGateToAgent } = await import('../src/gates')
    let disposed = 0
    const agentCtx = {
      on: (_e: string, _l: unknown) => () => { disposed += 1 },
    }
    const undo = attachFileGateToAgent(agentCtx as never, {
      bookRootOfId: () => undefined,
      bookRootForAbs: () => undefined,
      workspaceRoot: () => undefined,
    })
    expect(typeof undo, 'The access control should be handed back to the logout function').toBe('function')
    ;(undo as () => void)()
    expect(disposed, 'Uninstall should log out tools/pre-execute monitor').toBe(1)
  })

  it('None systemPrompt / None on return on the surface undefined(fail-open,Don\'t throw)', async () => {
    const { attachPersonaToAgent } = await import('../src/persona')
    const { attachFileGateToAgent } = await import('../src/gates')
    expect(attachPersonaToAgent(undefined)).toBeUndefined()
    expect(attachFileGateToAgent({} as never, {
      bookRootOfId: () => undefined,
      bookRootForAbs: () => undefined,
      workspaceRoot: () => undefined,
    })).toBeUndefined()
  })

  it('apply Pretending per-agent Registered at effect Hand everything back when uninstalling', () => {
    const ws = makeWorkspace()
    const sectionDisposed: string[] = []
    const contexts: unknown[] = []
    const self: Record<string, unknown> = {}
    self.systemPrompt = {
      context: (c: unknown) => { contexts.push(c); return () => { sectionDisposed.push('context') } },
      section: () => () => { sectionDisposed.push('section') },
    }
    self.inject = (deps: string[], cb: (s: unknown) => void) => {
      if (deps.every(name => name in self)) cb(self)
      return { dispose: () => Promise.resolve() }
    }
    self.on = () => () => { sectionDisposed.push('on') }
    const services: Record<string, unknown> = { agentPresets: writingPresets }
    self.get = (name: string) => services[name]
    const agents = makeAgentsRegistry([{ id: 'sess-1', ctx: self }])
    services['agents'] = agents

    const { host, effects } = makeHost({
      ready: {
        workspaceRegistry: makeWorkspaceRegistry(ws),
        agents,
      },
    })
    apply(host as never)

    for (const e of [...effects].reverse()) {
      for (const d of [...e.disposers].reverse()) d()
    }
    expect(sectionDisposed, 'persona section and access control monitoring should be returned').toContain('section')
    expect(sectionDisposed).toContain('on')
  })
})

describe('B5 The status of the work scope varies fiber life cycle(Not a module level leak)', () => {
  beforeEach(() => { resetWorkspaceRoot() })

  it('Handing over the work scope after uninstallation,Reloading does not inherit the value from the previous round.', () => {
    const wsA = makeWorkspace()
    const sink: unknown[] = []
    const services: Record<string, unknown> = {}
    const agentCtx = makeAgentCtx(sink, [], [], services)
    const agents = makeAgentsRegistry([{ id: 'sess-1', ctx: agentCtx }])
    services['agents'] = agents
    const { host, effects } = makeHost({
      ready: {
        workspaceRegistry: makeWorkspaceRegistry(wsA),
        agents,
      },
    })
    apply(host as never)
    expect(currentWorkspaceRoot()).toBe(wsA)

    for (const e of [...effects].reverse()) {
      for (const d of [...e.disposers].reverse()) d()
    }
    expect(currentWorkspaceRoot(), 'The scope of work should be handed back after unloading').toBeUndefined()
  })

  it('The working scopes of the two host instances do not conflict with each other.(Post-installation does not cover the bookshelf view of the first-installation)', () => {
    const wsA = makeWorkspace()
    const wsB = makeWorkspace()
    const sinkA: unknown[] = []
    const sinkB: unknown[] = []

    const servicesA: Record<string, unknown> = {}
    const agentCtxA = makeAgentCtx(sinkA, [], [], servicesA)
    const agentsA = makeAgentsRegistry([{ id: 'a-1', ctx: agentCtxA }])
    servicesA['agents'] = agentsA
    const a = makeHost({
      ready: {
        workspaceRegistry: makeWorkspaceRegistry(wsA),
        agents: agentsA,
      },
    })
    apply(a.host as never)
    const rootAfterA = currentWorkspaceRoot()
    expect(rootAfterA).toBe(wsA)

    // Install the second instance:The observation value that was installed first should not be silently rewritten.
    const servicesB: Record<string, unknown> = {}
    const agentCtxB = makeAgentCtx(sinkB, [], [], servicesB)
    const agentsB = makeAgentsRegistry([{ id: 'b-1', ctx: agentCtxB }])
    servicesB['agents'] = agentsB
    const b = makeHost({
      ready: {
        workspaceRegistry: makeWorkspaceRegistry(wsB),
        agents: agentsB,
      },
    })
    apply(b.host as never)

    // claimWorkspaceRoot Idempotent:Once you recognize it, don't change it(First come first served),B Not covered A
    expect(currentWorkspaceRoot(), 'When the scope of work has been recognized, after-installation should not cover').toBe(wsA)

    for (const e of [...b.effects, ...a.effects].reverse()) {
      for (const d of [...e.disposers].reverse()) d()
    }
    expect(currentWorkspaceRoot()).toBeUndefined()
  })
})
