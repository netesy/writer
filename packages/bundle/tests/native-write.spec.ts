import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import type { ToolExecutionInput, ToolExecutionResult, ToolExecutionToken } from '@deepseek-ai/dsh-tools'
import { Context } from '@deepseek-ai/cordis'
import Tools, { defineTool } from '@deepseek-ai/dsh-tools'
import { NativeToolRegistry } from '@deepseek-ai/dsh-tools/pipeline'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import SessionDataPersisted from '@deepseek-ai/dsh-session-data-persisted'
import Projection from '@deepseek-ai/dsh-session-projection'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { createNativeWriteBridge, nativeToolRuntime, trustedWriteRuntime, type NativeToolRuntime as ToolRuntime } from '../src/native-write'
import { mountWritingPtcRoot, nestedParentOf, writingTool } from '../src/host-tools'
import { createNovelTools, type ToolExecContext } from '../src/novel-tools'
import { removeSync } from '../../core/src/repo/remove'

let root: string
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-native-')) })
afterEach(() => { removeSync(root) })
const op = { relPath: 'outline/Story skeleton.md', content: '# full text\n' }
const success: ToolExecutionResult = { isError: false, value: { written: true }, content: [] }
const context = (signal = new AbortController().signal): ToolExecContext => ({
  agent: { id: 'main' }, token: Symbol('business-call') as ToolExecutionToken,
  callId: 'business-call', rootCallId: 'model-call', signal,
})

describe('Trusted native write bridge', () => {
  it('Press the same Agent ofstepsCheckcurrentdefinition,Nofrom PTC The hidden binding of write', () => {
    const agent = context().agent, current = { name: 'write' }, get = vi.fn(() => current)
    const host = { tools: { get } } as never
    expect(writingTool(host, 'write', agent as never)).toBe(current)
    expect(writingTool(host, 'write', agent as never, { agent, declares: (tool: unknown) => tool === current })).toBe(current)
    expect(writingTool(host, 'write', agent as never, { agent: { id: agent!.id }, declares: () => true })).toBeUndefined()
    expect(writingTool(host, 'write', agent as never, { agent, declares: () => false })).toBeUndefined()
    const hidden = vi.fn(() => undefined)
    expect(writingTool({ tools: { get: hidden } } as never, 'write', agent as never)).toBeUndefined()
    expect(hidden.mock.calls).toHaveLength(1)
  })
  it('Only self-sustained PTC Trusted writing is only allowed when the step is clearly stated and fixed. write/subagent;Nonesteps,publicentrancewithNot yetRegisterrootaverageinvisible', async () => {
    const agent = context().agent!
    let writeRuns = 0
    const writeDef = defineTool({
      name: 'write', description: 'Mock write', parameters: {},
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      execute: () => { writeRuns++; return 'ok' },
    })
    const subagentDef = defineTool({
      name: 'subagent', description: 'Mock subagent', parameters: {},
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      execute: () => 'subagent-ok',
    })
    const replacementWrite = defineTool({
      name: 'write', description: 'Replaced write', parameters: {},
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      execute: () => 'replaced',
    })
    const liveEntries = new Map<string, ReturnType<typeof defineTool>>()
    const ptcCtx = new Context()
    ptcCtx.provide('tools', {
      get: (name: string) => liveEntries.get(name),
      checkGuards: () => undefined,
    })
    let scopeBindings: unknown[] = [writeDef, subagentDef]
    let stepBindings: unknown[] = [writeDef, subagentDef]
    let mountedEntry: ReturnType<typeof defineTool> | undefined
    class FakePtcToolRegistry {
      private readonly entry
      constructor(_ctx: Context, options: { name: string }) {
        this.entry = defineTool({
          name: options.name, description: 'ptc', parameters: {},
          output: { schema: { type: 'string' }, render: () => [] }, execute: () => 'ptc',
        })
      }
      get(name: string) { return name === this.entry.name ? this.entry : undefined }
      bindings(_scope?: unknown, step?: unknown) { return step ? stepBindings : scopeBindings }
      mountRoot() {
        mountedEntry = this.entry
        liveEntries.set(this.entry.name, this.entry)
        return () => { liveEntries.delete(this.entry.name) }
      }
    }
    vi.doMock('@deepseek-ai/dsh-tool-registry-ptc', () => ({ PtcToolRegistry: FakePtcToolRegistry }))
    try {
      let fork!: ReturnType<Context['plugin']>
      fork = ptcCtx.plugin(scope => mountWritingPtcRoot(scope, {}))
      await fork.await()
      expect(mountedEntry).toBeDefined()
      const validStep = { agent, declares: (tool: unknown) => tool === mountedEntry }
      // Without a ToolStep, hidden PTC bindings must never resolve even for trusted callers.
      expect(writingTool(ptcCtx, 'write', agent as never, undefined, { allowOwnedPtc: true })).toBeUndefined()
      expect(writingTool(ptcCtx, 'subagent', agent as never, undefined, { allowOwnedPtc: true })).toBeUndefined()
      const steplessTrusted = await trustedWriteRuntime(ptcCtx, () => true).execute({
        callId: 'stepless-ptc-write' as never, agent: agent as never,
        signal: new AbortController().signal, name: 'write', arguments: {},
      })
      expect(steplessTrusted.isError).toBe(true)
      expect(writeRuns).toBe(0)

      expect(writingTool(ptcCtx, 'write', agent as never, validStep)).toBeUndefined()
      expect(writingTool(ptcCtx, 'subagent', agent as never, validStep)).toBeUndefined()
      expect(writingTool(ptcCtx, 'write', agent as never, validStep, { allowOwnedPtc: true })).toBe(writeDef)
      expect(writingTool(ptcCtx, 'subagent', agent as never, validStep, { allowOwnedPtc: true })).toBe(subagentDef)
      const steppedTrusted = await trustedWriteRuntime(ptcCtx, () => true).execute({
        callId: 'stepped-ptc-write' as never, agent: agent as never, toolStep: validStep as never,
        signal: new AbortController().signal, name: 'write', arguments: {},
      })
      expect(steppedTrusted.isError).toBe(false)
      expect(writeRuns).toBe(1)

      const publicResult = await nativeToolRuntime(ptcCtx).execute({
        callId: 'public-ptc-probe' as never, agent: agent as never, toolStep: validStep as never,
        signal: new AbortController().signal, name: 'write', arguments: {},
      })
      expect(publicResult.isError).toBe(true)
      expect(writingTool(ptcCtx, 'write', agent as never, { agent: { id: agent.id }, declares: () => true }, { allowOwnedPtc: true })).toBeUndefined()
      expect(writingTool(ptcCtx, 'write', agent as never, { agent, declares: () => false }, { allowOwnedPtc: true })).toBeUndefined()
      stepBindings = []
      expect(writingTool(ptcCtx, 'write', agent as never, validStep, { allowOwnedPtc: true })).toBeUndefined()
      stepBindings = [writeDef]
      scopeBindings = [replacementWrite]
      expect(writingTool(ptcCtx, 'write', agent as never, validStep, { allowOwnedPtc: true })).toBeUndefined()
      scopeBindings = []
      expect(writingTool(ptcCtx, 'write', agent as never, validStep, { allowOwnedPtc: true })).toBeUndefined()
      scopeBindings = [writeDef]
      const unownedEntry = { ...mountedEntry! }
      liveEntries.set('run_code', unownedEntry)
      expect(writingTool(ptcCtx, 'write', agent as never, { agent, declares: (tool: unknown) => tool === unownedEntry }, { allowOwnedPtc: true })).toBeUndefined()
      liveEntries.set('run_code', mountedEntry!)
      await fork.dispose()
      expect(writingTool(ptcCtx, 'write', agent as never, validStep, { allowOwnedPtc: true })).toBeUndefined()
    } finally {
      await ptcCtx.fiber.dispose()
      vi.doUnmock('@deepseek-ai/dsh-tool-registry-ptc')
    }
  })

  it('trustedWriteRuntime rejectUnauthorizedcall,andinwaitPeriod authorizationCancelordefinitionreplacetimeblockexecute', async () => {
    const ctx = new Context()
    await ctx.plugin(SessionDataPersisted)
    await ctx.plugin(Projection)
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(Tools)
    ctx.tools.setRoot(new NativeToolRegistry())
    try {
      const invoked: string[] = []
      const firstWrite = defineTool({
        name: 'write', description: 'First write', parameters: {},
        output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
        execute: () => { invoked.push('first'); return 'ok' },
      })
      const secondWrite = defineTool({
        name: 'write', description: 'Second write', parameters: {},
        output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
        execute: () => { invoked.push('second'); return 'ok' },
      })
      let offWrite = ctx.tools.register(firstWrite)
      let authorized = false
      const runtime = trustedWriteRuntime(ctx, () => authorized)
      const base = context()
      const callInput = (callId: string) => ({
        callId: callId as never, rootCallId: base.rootCallId as never, parent: nestedParentOf({ token: base.token! }),
        agent: base.agent as never, signal: base.signal!, name: 'write', arguments: {},
      })
      expect((await runtime.execute(callInput('denied-start'))).isError).toBe(true)
      expect(invoked).toEqual([])

      let hookMode: 'revoke' | 'replace' | 'allow' = 'revoke'
      ctx.on('tools/pre-execute', async (_exec, next) => {
        if (hookMode === 'revoke') authorized = false
        if (hookMode === 'replace') {
          offWrite()
          offWrite = ctx.tools.register(secondWrite)
        }
        return next()
      })
      authorized = true
      expect((await runtime.execute(callInput('revoked-midflight'))).isError).toBe(true)
      expect(invoked).toEqual([])

      hookMode = 'replace'
      authorized = true
      expect((await runtime.execute(callInput('replaced-midflight'))).isError).toBe(true)
      expect(invoked).toEqual([])

      hookMode = 'allow'
      authorized = true
      const okResult = await runtime.execute(callInput('allowed-write'))
      expect(okResult.isError).toBe(false)
      expect(invoked).toEqual(['second'])
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('FindAbnormalwithillegaloldformulafatherparametersinpublicwith privateruntimeaverageunifySettlement,NoOutsideThrowandJust rightgoodsendonce tools/result', async () => {
    const ctx = new Context()
    let bodyRuns = 0
    let resultEvents = 0
    let lookupThrows = false
    let seenParent: unknown
    let seenHost: unknown
    const write = defineTool({
      name: 'write', host: 'bound', description: 'probe', parameters: {},
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: String(value) }] },
      execute: (_args, exec) => { bodyRuns++; seenParent = exec.parent; seenHost = exec.host; return 'ok' },
    })
    ctx.provide('tools', {
      get: (name: string) => {
        if (lookupThrows) throw new Error('registry error')
        return name === 'write' ? write : undefined
      },
      checkGuards: () => undefined,
    })
    ctx.on('tools/result', () => { resultEvents++ })
    const publicRuntime = nativeToolRuntime(ctx)
    const privateRuntime = trustedWriteRuntime(ctx, () => true)
    const base = { callId: 'probe' as never, signal: new AbortController().signal, agent: { id: 'a' } as never, name: 'write', arguments: {} }
    try {
      // Legacy bare Symbol parent is rejected cleanly on both runtimes.
      for (const runtime of [publicRuntime, privateRuntime]) {
        bodyRuns = 0; resultEvents = 0
        const denied = await runtime.execute({ ...base, parent: Symbol('legacy') as never })
        expect(denied.isError).toBe(true)
        expect(denied.error?.message).toMatch(/ToolCallParent/)
        expect(bodyRuns).toBe(0)
        expect(resultEvents).toBe(1)
      }

      // Throwing arguments getter is read once, runs 0 times, settles 1 tools/result on both runtimes.
      for (const runtime of [publicRuntime, privateRuntime]) {
        let argReads = 0
        bodyRuns = 0; resultEvents = 0
        const input = Object.defineProperties({ ...base }, {
          arguments: { enumerable: true, get() { argReads++; throw new Error('bad argument getter') } },
        })
        const failed = await runtime.execute(input)
        expect(failed.isError).toBe(true)
        expect(argReads).toBe(1)
        expect(bodyRuns).toBe(0)
        expect(resultEvents).toBe(1)
      }

      // Registry lookup exception settles through ToolExecutionPipeline on both runtimes without rejecting.
      lookupThrows = true
      for (const runtime of [publicRuntime, privateRuntime]) {
        bodyRuns = 0; resultEvents = 0
        const failed = await runtime.execute(base)
        expect(failed.isError).toBe(true)
        expect(failed.error?.message).toContain('registry error')
        expect(bodyRuns).toBe(0)
        expect(resultEvents).toBe(1)
      }
      lookupThrows = false

      // Single-read parent snapshot: read-once valid parent executes once preserving exact host identity;
      // mutating symbol->object parent and throwing parent getter both settle once with 0 executions.
      for (const runtime of [publicRuntime, privateRuntime]) {
        const hostRef = { id: 'host-identity-check' }
        const tokenRef = Symbol('stable-token')
        let parentReads = 0
        let argReads = 0
        bodyRuns = 0; resultEvents = 0; seenParent = undefined; seenHost = undefined
        const readOnceInput = Object.defineProperties({ ...base }, {
          parent: {
            enumerable: true,
            get() {
              parentReads++
              if (parentReads > 1) throw new Error('parent getter read more than once')
              return { token: tokenRef, host: hostRef }
            },
          },
          arguments: {
            enumerable: true,
            get() { argReads++; return {} },
          },
        })
        const ok = await runtime.execute(readOnceInput)
        expect(ok.isError).toBe(false)
        expect(parentReads).toBe(1)
        expect(argReads).toBe(1)
        expect(bodyRuns).toBe(1)
        expect(resultEvents).toBe(1)
        expect(seenParent).toEqual({ token: tokenRef, host: hostRef })
        expect((seenParent as { host?: unknown }).host).toBe(hostRef)
        expect(seenHost).toBe(hostRef)

        // First read returns bare Symbol, second read would return valid object: must reject using first read only.
        parentReads = 0; bodyRuns = 0; resultEvents = 0; seenParent = undefined
        const mutatingInput = Object.defineProperties({ ...base }, {
          parent: {
            enumerable: true,
            get() {
              parentReads++
              return parentReads === 1 ? Symbol('legacy-first') : { token: tokenRef, host: undefined }
            },
          },
        })
        const rejectedMutating = await runtime.execute(mutatingInput)
        expect(rejectedMutating.isError).toBe(true)
        expect(rejectedMutating.error?.message).toMatch(/ToolCallParent/)
        expect(parentReads).toBe(1)
        expect(bodyRuns).toBe(0)
        expect(resultEvents).toBe(1)

        // First read of parent throws: settles cleanly without rejecting Promise, 0 body executions, 1 tools/result.
        parentReads = 0; bodyRuns = 0; resultEvents = 0
        const throwingParentInput = Object.defineProperties({ ...base }, {
          parent: {
            enumerable: true,
            get() { parentReads++; throw new Error('parent getter exploded') },
          },
        })
        const rejectedThrow = await runtime.execute(throwingParentInput)
        expect(rejectedThrow.isError).toBe(true)
        expect(rejectedThrow.error?.message).toContain('parent getter exploded')
        expect(parentReads).toBe(1)
        expect(bodyRuns).toBe(0)
        expect(resultEvents).toBe(1)
      }
    } finally {
      await ctx.fiber.dispose()
    }
  })
  it('Only release the current nested callId,parent,Agent realExample,write,targetandTextofcompletematch', async () => {
    let dispatch!: ToolExecutionInput
    let resolve!: (result: ToolExecutionResult) => void
    const execute: ToolRuntime['execute'] = async input => {
      dispatch = input
      return new Promise(done => { resolve = done })
    }
    const bridge = createNativeWriteBridge({ execute })
    const base = context()
    const toolStep = { agent: base.agent, declares: () => false }
    const exec = { ...base, toolStep }
    const task = bridge.write(root, op, exec)
    expect(dispatch).toMatchObject({ name: 'write', agent: exec.agent, parent: nestedParentOf({ token: exec.token! }), rootCallId: exec.rootCallId, signal: exec.signal })
    expect(Reflect.get(dispatch, 'toolStep')).toBe(toolStep)
    expect(dispatch.arguments).toEqual({ file_path: path.resolve(root, op.relPath), content: op.content })
    expect(bridge.allows(dispatch)).toBe(true)
    for (const changed of [
      { callId: 'unrelated-call' }, { parent: exec.token }, { parent: Symbol('unrelated') }, { parent: { token: Symbol('unrelated'), host: undefined } },
      { parent: { token: exec.token!, host: { id: 'remote-host' } } }, { parent: undefined },
      { agent: { id: 'main' } }, { name: 'edit' }, { name: 'read' },
      { toolStep: undefined }, { toolStep: { agent: base.agent, declares: () => true } },
      { arguments: { file_path: path.resolve(root, 'work contract/contract.md'), content: op.content } },
      { arguments: { file_path: path.resolve(root, op.relPath), content: 'Forged text' } },
    ]) expect(bridge.allows({ ...dispatch, ...changed } as never)).toBe(false)
    expect(createNativeWriteBridge({ execute }).allows(dispatch)).toBe(false)
    resolve(success)
    await task
    expect(bridge.allows(dispatch)).toBe(false)
  })

  it('Failure and cancellation clear authorization; retain native errors and additional context', async () => {
    const extra = createUserMessage({ content: [{ type: 'text', text: 'Please reread the file and try again' }], source: { kind: 'user' } })
    let dispatch!: ToolExecutionInput
    const execute = vi.fn<ToolRuntime['execute']>(async input => {
      dispatch = input
      return { isError: true, content: [], error: { message: 're-read the file, then retry' }, additionalContexts: [extra] }
    })
    const bridge = createNativeWriteBridge({ execute })
    const deferContext = vi.fn()
    await expect(bridge.write(root, op, { ...context(), deferContext })).rejects.toThrow('re-read the file, then retry')
    expect(deferContext).toHaveBeenCalledWith(extra)
    expect(bridge.allows(dispatch)).toBe(false)
    const controller = new AbortController()
    controller.abort(new Error('Canceled'))
    await expect(bridge.write(root, op, context(controller.signal))).rejects.toThrow('Canceled')
    expect(execute).toHaveBeenCalledTimes(1)
    execute.mockImplementationOnce(async input => {
      dispatch = input
      return new Promise((_resolve, reject) => input.signal.addEventListener('abort', () => reject(input.signal.reason), { once: true }))
    })
    const waiting = new AbortController()
    const task = bridge.write(root, op, context(waiting.signal))
    waiting.abort(new Error('Cancel while waiting'))
    await expect(task).rejects.toThrow('Cancel while waiting')
    expect(bridge.allows(dispatch)).toBe(false)
  })

  it('Passthrough on success concludeTurn,After uninstallingcurrentwithFollow-upcallaverageNoneputOKVoucher', async () => {
    let dispatch!: ToolExecutionInput
    let resolve!: (result: ToolExecutionResult) => void
    const execute = vi.fn<ToolRuntime['execute']>(async input => {
      dispatch = input
      return new Promise(done => { resolve = done })
    })
    const bridge = createNativeWriteBridge({ execute })
    const concludeTurn = vi.fn()
    const task = bridge.write(root, op, { ...context(), concludeTurn })
    bridge.dispose()
    expect(bridge.allows(dispatch)).toBe(false)
    resolve({ ...success, concludesTurn: true })
    await task
    expect(concludeTurn).toHaveBeenCalledTimes(1)
    await expect(bridge.write(root, op, context())).rejects.toThrow(/Context is not available/)
    expect(execute).toHaveBeenCalledTimes(1)
  })

  it('The host is not called when the execution context is missing or the path is out of bounds.', async () => {
    const execute = vi.fn<ToolRuntime['execute']>()
    const bridge = createNativeWriteBridge({ execute })
    for (const exec of [undefined, {}, { ...context(), token: undefined }, { ...context(), agent: undefined }, { ...context(), signal: undefined }]) {
      await expect(bridge.write(root, op, exec)).rejects.toThrow(/Context is not available/)
    }
    await expect(bridge.write(root, { ...op, relPath: '../Cross the line.md' }, context())).rejects.toThrow(/Not in the library/)
    expect(execute).not.toHaveBeenCalled()
  })
})

describe('Design tool writes preconditions', () => {
  it('Direct overwriting is refused when the host capability is absent; native writing is not initiated when business verification fails.', async () => {
    fs.mkdirSync(path.join(root, 'outline/Volume planning/volume01'), { recursive: true })
    fs.writeFileSync(path.join(root, 'outline/Story skeleton.md'), 'Original text\n')
    const deps = { workspaceRoot: () => root, bookRootOfBookId: () => root }
    const missing = createNovelTools(deps).find(tool => tool.name === 'novel_update_skeleton')!
    expect(await missing.execute({ bookId: 'book', Text_2: 'new article' })).toMatchObject({ ok: false, reason: expect.stringMatching(/No version protection/) })
    expect(fs.readFileSync(path.join(root, 'outline/Story skeleton.md'), 'utf8')).toBe('Original text\n')
    const nativeWrite = vi.fn()
    const tools = createNovelTools({ ...deps, nativeWrite })
    const invalid = tools.find(tool => tool.name === 'novel_confirm_volume_outline')!
    expect(await invalid.execute({ bookId: 'book', Volume: 1, Target: 'Outline', Text_2: 'Missing four sections of outline' })).toMatchObject({ ok: false, reason: expect.stringMatching(/Paragraph is incomplete/) })
    fs.writeFileSync(path.join(root, 'outline/Story skeleton.md'), '---\nversion: [bad format\n---\nold article')
    const skeleton = tools.find(tool => tool.name === 'novel_update_skeleton')!
    expect(await skeleton.execute({ bookId: 'book', Text_2: 'new article' })).toMatchObject({ ok: false, reason: expect.stringMatching(/Parsing failed/) })
    expect(nativeWrite).not.toHaveBeenCalled()
  })
})
