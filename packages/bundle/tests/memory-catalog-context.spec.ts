import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { writeAuthorMemory, writeBookMemory } from '@webnovel/core'
import { createUserMessage, type UserMessage } from '@deepseek-ai/dsh-llm'
import type { PreStepDecision } from '@deepseek-ai/dsh-agent'
import { attachInitialMemoryCatalog, MEMORY_CATALOG_SOURCE, bookMemoryCatalogText } from '../src/status-context'
import { createNovelTools } from '../src/novel-tools'
import { nativeWriteStub } from './fixtures/native-write-stub'
import { removeSync } from '../../core/src/repo/remove'

const roots: string[] = []
afterAll(() => roots.forEach(root => removeSync(root)))
function makeWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-memctx-'))
  roots.push(dir)
  const book = path.join(dir, 'stars')
  fs.mkdirSync(path.join(book, 'work contract'), { recursive: true })
  fs.writeFileSync(path.join(book, 'work contract/contract.md'), '---\nbookid: xingchen-001\n---\nText\n')
  return dir
}

function harness(workspaceRoot: () => string | undefined, history: UserMessage[] = []) {
  let listener: (payload: unknown, next: () => Promise<PreStepDecision>) => Promise<PreStepDecision>
  let disposed = false
  const ctx = { on: (_name: string, callback: typeof listener) => { listener = callback; return () => { disposed = true } } }
  const agent = { ctx, session: { get seq() { return history.length }, eventAt: (seq: number) => ({ type: 'user/message', data: history[seq] }) } }
  const dispose = attachInitialMemoryCatalog(ctx as never, { workspaceRoot })
  return {
    dispose, history, isDisposed: () => disposed,
    run: async (options: { rejected?: boolean; aborted?: boolean; commit?: boolean; delegated?: boolean; messages?: UserMessage[] } = {}) => {
      const decision: PreStepDecision = options.rejected ? { kind: 'reject', reason: 'fixture' } as PreStepDecision : { kind: 'enter', messages: options.messages ?? [] }
      const signal = options.aborted ? AbortSignal.abort() : new AbortController().signal
      const result = await listener({ agent: options.delegated ? { ...agent, ctx: {} } : agent, signal }, async () => decision)
      if (result.kind === 'enter' && !options.aborted && options.commit !== false) history.push(...result.messages)
      return result
    },
  }
}
const contents = (messages: readonly UserMessage[]) => messages.flatMap(m => m.content.flatMap(p => p.type === 'text' ? [p.text] : [])).join('\n')
const write = (ws: string, name: string) => writeAuthorMemory(ws, { Name_2: name, Description: `The author likes {{${name}}}`, Class: 'style of writing', Label: ['stars'], Source_2: 'conversation', Text_2: 'The text does not enter the table of contents' })

describe('Author\'s memory directory:independentofoncesexNativenews(15A)', () => {
  it('first timesend,Follow-upmemoryorOthersruntimecontextchangeNoheavysend,flowerbracketskeepOriginal text', async () => {
    const ws = makeWorkspace()
    write(ws, 'cold open')
    const host = harness(() => ws)
    await host.run({ delegated: true })
    expect(host.history).toHaveLength(0)
    await host.run()
    expect(host.history).toHaveLength(1)
    expect(host.history[0]!.source).toMatchObject({ kind: MEMORY_CATALOG_SOURCE })
    expect(contents(host.history)).toContain('The author likes {{cold open}}')
    expect(contents(host.history)).not.toContain('The text does not enter the table of contents')
    write(ws, 'new memory')
    for (let i = 0; i < 3; i++) await host.run({ messages: [createUserMessage({ content: [{ type: 'text', text: `changing status${i}` }], source: { kind: 'runtime-context' } })] })
    expect(host.history.filter(m => m.source.kind === MEMORY_CATALOG_SOURCE)).toHaveLength(1)
    expect(contents(host.history)).not.toContain('new memory')
    host.dispose()
    expect(host.isDisposed()).toBe(true)
  })

  it('The work scope is late: it will be sent after it is ready for the first time, and the index entry will be given when there is no memory.', async () => {
    const ws = makeWorkspace()
    let ready = false
    const host = harness(() => ready ? ws : undefined)
    await host.run()
    expect(host.history).toHaveLength(0)
    ready = true
    await host.run()
    expect(contents(host.history)).toContain('There is currently no author memory')
    expect(contents(host.history)).toContain(path.join(ws, 'study room/author memory/Index.md'))
  })

  it('Denied, canceled and unsubmitted steps do not eat up the first send', async () => {
    const ws = makeWorkspace()
    const host = harness(() => ws)
    await host.run({ rejected: true })
    await host.run({ aborted: true })
    await host.run({ commit: false })
    expect(host.history).toHaveLength(0)
    await host.run()
    await host.run()
    expect(host.history).toHaveLength(1)
  })

  it('Recovery will inherit the sent message, and the directory will not be appended if it changes later; new sessions read the new directory', async () => {
    const ws = makeWorkspace()
    const first = harness(() => ws)
    await first.run()
    write(ws, 'Add before restore')
    const restored = harness(() => ws, [...first.history])
    await restored.run()
    expect(restored.history).toHaveLength(1)
    expect(contents(restored.history)).not.toContain('Add before restore')
    const fresh = harness(() => ws)
    await fresh.run()
    expect(contents(fresh.history)).toContain('Add before restore')
  })

  it('Compatibility historycombinedSnapshotofAlreadysendDirectory,NoAnotheraddoneportion', async () => {
    const ws = makeWorkspace()
    const legacy = createUserMessage({ content: [{ type: 'text', text: 'old directory' }], source: { kind: 'runtime-context', form: 'snapshot', sections: [{ name: 'webnovel.memory', text: 'old directory' }] } })
    const host = harness(() => ws, [legacy])
    await host.run()
    expect(host.history).toEqual([legacy])
  })
})

describe('Book memory directory:FollowchoosebookresultReturn(15A)', () => {
  it('novel_select_book Return successfully memory directory(When choosing a bookSnapshot);OrdinaryQueryNoattachedDirectory;cutbookChangebibliographyrecord', async () => {
    const ws = makeWorkspace()
    const bookRoot = path.join(ws, 'stars')
    writeBookMemory(bookRoot, { Class: 'decision making', Name_2: 'Not writing the system', Text_2: 'No system panel in the book', Source_2: 'Finalize/volume01/0001-Beginning.md', RecordOfDecision: 'Author approval' })
    const tools = createNovelTools({ nativeWrite: nativeWriteStub, workspaceRoot: () => ws, bookRootOfBookId: () => bookRoot })
    const select = tools.find((t) => t.name === 'novel_select_book')!
    const res = (await select.execute({ bookId: 'xingchen-001' })) as { ok: boolean; bookId: string; MemoryDirectory: string; message: string }
    expect(res.ok).toBe(true)
    expect(res.bookId).toBe('xingchen-001')
    expect(res.MemoryDirectory).toContain('[Book Memory Catalog]When choosing a book')
    expect(res.MemoryDirectory).toContain('- Not writing the system - (Missing description)|class:decision making')
    expect(res.MemoryDirectory).toContain(path.join(bookRoot, 'BookMemory', 'Index.md'))
    expect(res.MemoryDirectory).not.toContain('No system panel in the book')
    expect(res.message).not.toContain('MemoryDirectory')
    const status = tools.find((t) => t.name === 'novel_get_story_status')!
    const statusRes = (await status.execute({ bookId: 'xingchen-001' })) as Record<string, unknown>
    expect(statusRes['MemoryDirectory']).toBeUndefined()
    expect(JSON.stringify(statusRes)).not.toContain('MemoryDirectory')
    // cutbook:AnotheronebookReturnmyselfofDirectory
    const other = path.join(ws, 'Night flight')
    fs.mkdirSync(path.join(other, 'work contract'), { recursive: true })
    fs.writeFileSync(path.join(other, 'work contract', 'contract.md'), '---\nbookid: yehang-002\n---\n', 'utf8')
    const res2 = (await select.execute({ bookId: 'yehang-002' })) as { ok: boolean; MemoryDirectory: string }
    expect(res2.ok).toBe(true)
    expect(res2.MemoryDirectory).toContain('There is currently no memory for this book')
    expect(res2.MemoryDirectory).toContain(path.join(other, 'BookMemory', 'Index.md'))
    expect(res2.MemoryDirectory).not.toContain('Not writing the system')
    // Book selection failed without table of contents
    const bad = (await select.execute({ bookId: 'does not exist' })) as Record<string, unknown>
    expect(bad['ok']).toBe(false)
    expect(bad['MemoryDirectory']).toBeUndefined()
    expect(bookMemoryCatalogText(path.join(ws, 'non-existent book'))).toContain('There is currently no memory for this book')
  })
})
