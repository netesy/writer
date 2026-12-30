import { afterAll, describe, expect, it } from 'vitest'
import { apply, registerWorkspaceRoot, resetWorkspaceRoot } from '../src/index'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { removeFixtureSync } from '../../core/tests/helpers/remove-fixture'

const roots: string[] = []
afterAll(() => {
  resetWorkspaceRoot()
  for (const r of roots) removeFixtureSync(r)
})

/** Host injection askFn ofWiring:Judgment channelMustby ctx.userQuestions supplygive,AndNotmodelself-certification. */
function makeWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-ask-wire-'))
  roots.push(dir)
  const book = path.join(dir, 'stars')
  fs.mkdirSync(path.join(book, 'work contract'), { recursive: true })
  fs.writeFileSync(path.join(book, 'work contract', 'contract.md'), '---\nbookid: xingchen-001\n---\nText\n', 'utf8')
  return dir
}

interface Registered { readonly name: string; readonly execute: (a: unknown, e: unknown) => Promise<unknown> }

function applyWith(services: Record<string, unknown>): Registered[] {
  const registered: Registered[] = []
  const declared: string[][] = []
  // dsh Align batches at runtime:Registerfallpoint=agent of scope layer(by agentCtx.get('tools')).
  // pile agent of ctx shared with host tools recorddevice,Simulationserviceby scope chainYesreach.
  const recorder = { register: (t: Registered) => { registered.push(t); return () => {} } }
  const agentList: Array<{ readonly id: string; readonly ctx: unknown }> = []
  const agents = { list: () => agentList, get: (id: string) => agentList.find((item) => item.id === id) }
  const agent = {
    id: 'a-1',
    ctx: {
      get: (n: string) => (
        n === 'tools' ? recorder
          : n === 'agents' ? agents
            : n === 'agentPresets' ? { serviceFor: (_agent: unknown, key: string) => (key === 'webnovelWriting' ? { mode: 'writing' } : undefined) }
              : undefined
      ),
    },
  }
  agentList.push(agent)
  const scope = {
    logger: { info: () => {}, warn: () => {} },
    get: (n: string) => services[n],
    on: () => {},
    inject: (deps: readonly string[], cb: (s: unknown) => void) => {
      declared.push([...deps])
      if (deps.includes('connection')) return undefined
      cb(scope)
      return undefined
    },
  }
  const host = {
    ...scope,
    get: (n: string) => (n === 'agents' ? agents : (services as Record<string, unknown>)[n]),
  }
  ;(host as { inject: unknown }).inject = (deps: readonly string[], cb: (s: unknown) => void) => {
    declared.push([...deps])
    if (deps.includes('connection')) return undefined
    cb(host)
    return undefined
  }
  registerWorkspaceRoot(makeWorkspace())
  apply(host as never)
  ;(applyWith as unknown as { declared: string[][] }).declared = declared
  return registered
}

describe('askFn hostWiring(ruling 14)', () => {
  it('tools Registration Statement userQuestions Depend on,serviceafterArrivealsoYestakeArrive', () => {
    applyWith({})
    const declared = (applyWith as unknown as { declared: string[][] }).declared
    expect(declared.some((d) => d.includes('tools') && d.includes('userQuestions'))).toBe(true)
  })

  it('The host has userQuestions timeInjectJudgment channel,NoAgainBecausemissingpassTaoLeave early', async () => {
    const tools = applyWith({
      userQuestions: {
        // dsh true sourceshapestatus:{ answers: [{ id, selected }] }(user-questions/src/types.ts:63)
        ask: async () => ({ answers: [{ id: 'FinalizedAndArchived', selected: ['return'] }] }),
      },
    })
    const settle = tools.find((t) => t.name === 'novel_settle_chapter')
    expect(settle).toBeDefined()
    const r = (await settle!.execute(
      { bookId: 'xingchen-001', Volume: 1, Chapter: 1, ChapterName: 'Chapter 1', summary: 'x' },
      { agent: { id: 'a-1' } },
    )) as { ok: boolean; reason?: string }
    expect(r.ok).toBe(false)
    // channel injected:Reason for failureNoAgainYes「missingpassTao"(askAuthorrowinbookparseWaitconvenientappropriateprefixofafter).
    expect(String(r.reason)).not.toContain('Adjudication channel not configured')
  })

  it('Host None userQuestions timeNoInject,precipitation fail-closed', async () => {
    const tools = applyWith({})
    const settle = tools.find((t) => t.name === 'novel_settle_chapter')!
    const r = (await settle.execute(
      { bookId: 'xingchen-001', Volume: 1, Chapter: 1, ChapterName: 'Chapter 1', summary: 'x' },
      { agent: { id: 'a-1' } },
    )) as { ok: boolean; reason?: string }
    expect(r.ok).toBe(false)
    expect(String(r.reason)).toContain('Judgment channel')
  })
})
