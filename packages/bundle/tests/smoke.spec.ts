import { afterAll, describe, expect, it } from 'vitest';
import { apply, currentWorkspaceRoot, name, registerWorkspaceRoot, resetWorkspaceRoot } from '../src/index';
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { removeFixtureSync } from '../../core/tests/helpers/remove-fixture'

const roots: string[] = []
afterAll(() => {
  resetWorkspaceRoot()
  for (const r of roots) removeFixtureSync(r)
})

function makeWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-bundle-'))
  roots.push(dir)
  const book = path.join(dir, 'stars')
  fs.mkdirSync(path.join(book, 'work contract'), { recursive: true })
  fs.writeFileSync(path.join(book, 'work contract', 'contract.md'), '---\nbookid: xingchen-001\n---\nText\n', 'utf8')
  return dir
}

describe('The bag is smoking', () => {
  it('Importable', () => {
    expect(name).toBe('webnovel-bundle');
  });

  it('Wiring:agent/created trigger status context Registration and file access control mounting', () => {
    const ws = makeWorkspace()
    registerWorkspaceRoot(ws)

    const createdListeners: Array<(p: { agent: AgentLike }) => void> = []
    const agentCtxEvents: string[] = []
    const registeredContexts: Array<{ name: string; order: number; text: (a: unknown) => string }> = []

    interface AgentLike { id: string; ctx: FakeAgentCtx }
    interface FakeAgentCtx {
      systemPrompt: { context: (c: unknown) => void }
      inject: (deps: unknown, cb: (scope: unknown) => void) => unknown
      on: (e: string) => void
      get: (name: string) => unknown
    }

    const liveAgents: AgentLike[] = []
    const agents = { list: () => liveAgents, get: (id: string) => liveAgents.find((item) => item.id === id) }
    const makeAgentCtx = (): FakeAgentCtx => {
      const ctxObj: FakeAgentCtx = {
        systemPrompt: {
          context: (c) => { registeredContexts.push(c as never) },
        },
        inject: (deps, cb) => {
          if ((deps as string[]).every(name => name in ctxObj)) cb(ctxObj)
          return undefined
        },
        on: (e) => { agentCtxEvents.push(e) },
        get: (name: string) => (
          name === 'agents' ? agents
            : name === 'agentPresets' ? { serviceFor: (_agent: unknown, key: string) => (key === 'webnovelWriting' ? { mode: 'writing' as const } : undefined) }
              : undefined
        ),
      }
      return ctxObj
    }
    const fakeCtx = makeAgentCtx()
    liveAgents.push({ id: 'sess-1', ctx: fakeCtx })

    const hostCtx = {
      logger: { info: () => {}, warn: () => {} },
      get: (n: string) => {
        if (n === 'workspaceRegistry') {
          return {
            list: () => [{ defaultEnvironmentId: 'env-smoke' }],
            environments: {
              mainDirectory: (id: string) => (id === 'env-smoke' ? ws : ''),
              get: (id: string) => (id === 'env-smoke' ? { resources: [{ kind: 'dir', path: ws }] } : undefined),
            },
          }
        }
        if (n === 'agents') return agents
        return undefined
      },
      on: (e: string, l: unknown) => { if (e === 'agent/created') createdListeners.push(l as never) },
    }

    // apply Will register agent/created Listener and initialize existing agents
    apply(hostCtx as never)

    // First time outfit:nowYes sess-1 Already attach
    expect(registeredContexts.length).toBeGreaterThanOrEqual(1)
    const status = registeredContexts.find((c) => c.name === 'webnovel.status')
    expect(status).toBeDefined()
    expect(status!.text({})).toContain('[Workspace Overview]')
    expect(status!.text({})).toContain('"Stars"')

    // agent/created new beginning agent also attach
    const newCtx = makeAgentCtx()
    const createdAgent: AgentLike = { id: 'sess-2', ctx: newCtx }
    liveAgents.push(createdAgent)
    for (const l of createdListeners) l({ agent: createdAgent })
    const created = registeredContexts.filter((c) => c.name === 'webnovel.status')
    expect(created.length).toBe(2)

  });

  it('headless Keep everything in mind:None workspaceRegistry Return process during service cwd,Overview Not silently absent', () => {
    // The scope of work is module level singleton,Survival across use cases(audit B5):Clear the claim residue of the previous use case by explicitly resetting the entry
    resetWorkspaceRoot()
    // Real machine evidence(2026-09-01):workspaceRegistry only dsh-host-apiproxy / dsh-web-app Depend on,
    // headless profile don't install it -- inject of setup never execute.thisbeforeThe situationshapedownScope of workrecognizeNoArrive,
    // State injection returns empty string to be assembled side filter(text.length > 0) discard,Overview Silent AbsenceandNoneanyReport an error.
    const registered: Array<{ name: string; text: unknown }> = []
    const fakeCtx = {
      systemPrompt: {
        context: (c: unknown) => { registered.push(c as never) },
        variable: () => {},
      },
      inject: (_d: unknown, cb: (s: unknown) => void) => { cb(fakeCtx); return undefined },
      on: () => {},
    }
    const hostCtx = {
      logger: { info: () => {}, warn: () => {} },
      // headless:workspaceRegistry absent
      get: (n: string) => (n === 'agents' ? { list: () => [{ id: 'h-1', ctx: fakeCtx }] } : undefined),
      inject: (deps: readonly string[], cb: (s: unknown) => void) => { if (!deps.includes('connection')) cb(hostCtx); return undefined },
      on: () => {},
    }

    apply(hostCtx as never)

    expect(currentWorkspaceRoot()).toBe(process.cwd())
  });
});
