import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { createNovelTools, type NovelToolsDeps } from '../src/novel-tools'
import { APPROVE_LABEL, REJECT_LABEL, type AskRequest, type AskResponse } from '@webnovel/core'
import { removeSync } from '../../core/src/repo/remove'
import { settlementPack } from './fixtures/settlement-pack'

const roots: string[] = []
function mkWs(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-settle-'))
  roots.push(dir)
  return dir
}
afterAll(() => { for (const r of roots) removeSync(r) })

const AGENT = { agent: { id: 'agent-1', session: { append: () => {} } } }
const CONCEPT = {
  Status: 'Confirmed',
  CoreIdeas: 'x', SubjectMatterAndTargetReaders: 'x', ProtagonistSCoreDesires: 'x', MainConflict: 'x',
  CoreHighlights: 'x', DifferentiationDirection: 'x', MakeItClearWhatYouDonTWant: 'x',
}

async function setup(ask?: NovelToolsDeps['askFn']) {
  const ws = mkWs()
  const tools = createNovelTools({
    workspaceRoot: () => ws,
    bookRootOfBookId: () => path.join(ws, 'Approval letter'),
    askFn: ask,
  })
  const call = async (name: string, args: Record<string, unknown>) => {
    const tool = tools.find((t) => t.name === name)!
    return (await tool.execute(args, AGENT)) as Record<string, unknown> & { ok: boolean }
  }
  const created = await call('novel_create_book', { bookName: 'Approval letter', concept: CONCEPT }) as { bookId: string }
  settlementPack(path.join(ws, 'Approval letter'), created.bookId, KEY)
  return { call, bookId: created.bookId }
}

const KEY = { Volume: 1, Chapter: 1, ChapterName: 'Chapter 1', summary: 'x' }

describe('Final draft precipitation:AuthorApprovalNoYesbymodelself-certification(ruling 11/14)', () => {
  it('Not injected askFn:Refuse to settle,No files left', async () => {
    const { call, bookId } = await setup(undefined)
    const r = await call('novel_settle_chapter', { bookId, ...KEY })
    expect(r.ok).toBe(false)
    expect(String(r.reason)).toContain('Judgment channel')
  })

  it('The author rejects:Refuse to settle', async () => {
    const { call, bookId } = await setup(async () => ({ answers: [{ id: 'FinalizedAndArchived', selected: [REJECT_LABEL] }] }))
    const r = await call('novel_settle_chapter', { bookId, ...KEY })
    expect(r.ok).toBe(false)
    expect(String(r.reason)).toContain('Not approved by the author')
  })

  it('Author approval:Enter the precipitation according to the actual finalized package', async () => {
    let seen: AskRequest | undefined
    const { call, bookId } = await setup(async (req): Promise<AskResponse> => {
      seen = req
      return { answers: [{ id: 'FinalizedAndArchived', selected: [APPROVE_LABEL] }] }
    })
    const r = await call('novel_settle_chapter', { bookId, ...KEY })
    expect(seen, 'askFn should be called').toBeDefined()
    expect(seen!.questions[0]?.id).toBe('FinalizedAndArchived')
    expect(r.ok, String(r.reason)).toBe(true)
  })

  it('Model cannot be bypassed with parameters:record of decision No longer a participant', async () => {
    const { call, bookId } = await setup(undefined)
    const tools = createNovelTools({ workspaceRoot: () => '', bookRootOfBookId: () => undefined })
    const settle = tools.find((t) => t.name === 'novel_settle_chapter')!
    const required = (settle.parameters as { required: string[] }).required
    expect(required).not.toContain('RecordOfDecision')
    const r = await call('novel_settle_chapter', { bookId, ...KEY, RecordOfDecision: 'The author says yes' })
    expect(r.ok).toBe(false)
  })
})
