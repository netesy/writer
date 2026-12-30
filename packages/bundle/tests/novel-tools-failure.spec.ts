import { afterAll, describe, expect, it, vi } from 'vitest'
import * as core from '@webnovel/core'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { createNovelTools } from '../src/novel-tools'
import { nativeWriteStub } from './fixtures/native-write-stub'
import { removeSync } from '../../core/src/repo/remove'
import { settlementPack } from './fixtures/settlement-pack'

const roots: string[] = []
afterAll(() => { for (const root of roots) removeSync(root) })

const LEAK = /Error:|\(B\d|askFn|ASK_ABORTED|Not installed|PRD §/

describe('The failure results of all tools are code with next(PR-6)', () => {
  it('missingorInvalidparameterstime,eachfailedresultbring code,next,andNoleakinternalDetails', async () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'tool-failure-'))
    roots.push(ws)
    const tools = createNovelTools({ workspaceRoot: () => ws, bookRootOfBookId: () => undefined, nativeWrite: nativeWriteStub })
    let failures = 0
    for (const tool of tools) {
      for (const args of [{}, { bookId: 'missing-book', Volume: 0, Chapter: 0, ChapterName: '' }]) {
        let result: unknown
        try { result = await tool.execute(args) } catch { continue }
        const value = result as Record<string, unknown>
        if (value?.['ok'] !== false) continue
        failures++
        expect(typeof value['code'], `${tool.name} code`).toBe('string')
        expect(String(value['next'] ?? ''), `${tool.name} next`).not.toBe('')
        expect(String(value['reason']), `${tool.name} reason`).not.toMatch(LEAK)
      }
    }
    expect(failures).toBeGreaterThan(20)
  })

  it('output schema All declared code with next', () => {
    const tools = createNovelTools({ workspaceRoot: () => undefined, bookRootOfBookId: () => undefined })
    for (const tool of tools) {
      const properties = (tool.output as { schema?: { properties?: Record<string, unknown> } }).schema?.properties
      if (properties === undefined) continue
      expect(properties, tool.name).toHaveProperty('code')
      expect(properties, tool.name).toHaveProperty('next')
    }
  })

  it('Given when the adjudication channel is unavailable host-unavailable', async () => {
    const tools = createNovelTools({ workspaceRoot: () => undefined, bookRootOfBookId: () => undefined })
    const result = await tools.find(tool => tool.name === 'novel_settle_chapter')!.execute({ bookId: 'b' }) as Record<string, unknown>
    expect(result).toMatchObject({ ok: false, code: 'host-unavailable' })
    expect(String(result['reason'])).toContain('Judgment channel')
  })

  it('The running directory link will not be mistakenly reported as needing to change parameters.', async () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'tool-runtime-link-')); roots.push(ws)
    const book = path.join(ws, 'book')
    const target = path.join(ws, 'runtime')
    fs.mkdirSync(book); fs.mkdirSync(target)
    fs.symlinkSync(target, path.join(book, '.webnovel'), process.platform === 'win32' ? 'junction' : 'dir')
    const tools = createNovelTools({ workspaceRoot: () => ws, bookRootOfBookId: () => book, nativeWrite: nativeWriteStub })
    for (const [name, args] of [
      ['novel_roll_window', { bookId: 'b', Volume: 1, action: 'Append', Name_2: 'new chapter' }],
      ['novel_note_pending', { bookId: 'b' }],
    ] as const) {
      const result = await tools.find(tool => tool.name === name)!.execute(args)
      expect(result).toMatchObject({ ok: false, code: 'runtime-link', next: expect.stringContaining('Run path') })
    }
    expect(fs.readdirSync(target)).toEqual([])
  })

  it('Known failures returned by book-eating requests are retained when transferred to the outer layer code with next', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'retcon-failure-result-')); roots.push(root)
    const failure = { ok: false as const, reason: 'opaque', code: 'transaction-conflict', next: 'Check current quarantine backups' }
    const request = vi.spyOn(core, 'archiveRetconRequest').mockReturnValue(failure)
    try {
      const tools = createNovelTools({ workspaceRoot: () => root, bookRootOfBookId: () => root,
        askFn: async () => ({ answers: [{ id: 'CompensationForEatingBooks', selected: ['Approve'] }] }),
      })
      const result = await tools.find(tool => tool.name === 'novel_apply_retcon')!.execute({ bookId: 'b', Volume: 1, Chapter: 1, ChapterName: 'test', CorrectedText: 'Correct text' })
      expect(request).toHaveBeenCalledOnce()
      expect(result).toEqual(failure)
    } finally { request.mockRestore() }
  })

  it('After the ruling is completed, the lock fails and the unified business failure is still returned.', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'settle-lock-failure-')); roots.push(root)
    settlementPack(root, 'b', { Volume: 1, Chapter: 1, ChapterName: 'test' })
    fs.writeFileSync(path.join(root, '.webnovel/book.lock'), JSON.stringify({ pid: process.pid, hostname: os.hostname() }))
    const tools = createNovelTools({ workspaceRoot: () => root, bookRootOfBookId: () => root,
      askFn: async () => ({ answers: [{ id: 'FinalizedAndArchived', selected: ['Approve'] }] }),
    })
    const result = await tools.find(tool => tool.name === 'novel_settle_chapter')!.execute({ bookId: 'b', Volume: 1, Chapter: 1, ChapterName: 'test', summary: 'test' })
    expect(result).toMatchObject({ ok: false, code: 'book-locked', reason: expect.any(String), next: expect.stringContaining('Try again') })
  })
})
