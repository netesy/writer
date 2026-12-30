import { describe, expect, it } from 'vitest'
import {
  IRREVERSIBLE_KINDS,
  APPROVE_LABEL,
  applyArbitrationField,
  askAuthor,
  buildAskRequest,
  interpretAnswer,
  parseArbitration,
  serializeArbitration,
  type AskRequest,
} from '../src/arbitration'
import { parseDocument, serializeDocument } from '../src/repo/frontmatter'
import type {
  AskUserQuestionAnswer as DshAskUserQuestionAnswer,
  AskUserQuestionItem as DshAskUserQuestionItem,
} from '@deepseek-ai/dsh-user-questions/types'

describe('irreversible list(Plug-in specifications §6)', () => {
  it('Existing rulings and independent maintenance types are in the list and can generate questions', () => {
    expect([...IRREVERSIBLE_KINDS]).toEqual([
      'FinalizedAndArchived', 'WorldBookEntriesCorrected', 'MemoryIntoMemory', 'CompensationForEatingBooks', 'RuleSourceStatement',
      'BookWarehouseUpgrade', 'BookWarehouseUpgradeAndRenewal', 'KeepDraftForConfirmation',
    ])
    for (const kind of IRREVERSIBLE_KINDS) {
      const req = buildAskRequest(kind, { Range: 'volume01/first meeting', Summary: 'test' })
      expect(req.questions).toHaveLength(1)
      expect(req.questions[0]?.id).toBe(kind)
      expect(req.questions[0]?.options?.map((o) => o.label)).toEqual(['Approve', 'return'])
    }
  })
  it('Maintain approval to clearly implement the original plan and do not borrow literary facts to make the copy effective', () => {
    for (const kind of ['BookWarehouseUpgrade', 'BookWarehouseUpgradeAndRenewal', 'KeepDraftForConfirmation'] as const) {
      const question = buildAskRequest(kind, { Range: 'Book A', Summary: 'fingerprint abc with differences' }).questions[0]!
      expect(question.detail).toContain('fingerprint abc with differences')
      expect(question.detail).toBe('Book A\n\nfingerprint abc with differences')
      expect(question.options?.[0]?.description).not.toContain('Irreversible actions take effect')
      expect(interpretAnswer(kind, { id: 'FinalizedAndArchived', selected: ['Approve'] }).ok).toBe(false)
    }
  })
})

describe('Answer explanation', () => {
  it('approve/return', () => {
    expect(interpretAnswer('FinalizedAndArchived', { id: 'FinalizedAndArchived', selected: ['Approve'] }))
      .toEqual({ ok: true, Decide: 'Approved' })
    expect(interpretAnswer('FinalizedAndArchived', { id: 'FinalizedAndArchived', selected: ['return'] }))
      .toEqual({ ok: true, Decide: 'Returned' })
    expect(interpretAnswer('RuleSourceStatement', { id: 'RuleSourceStatement', selected: ['Approve'] }))
      .toEqual({ ok: true, Decide: 'Confirmed' })
  })

  it('Missing answer or non-option→reject', () => {
    expect(interpretAnswer('FinalizedAndArchived', undefined).ok).toBe(false)
    expect(interpretAnswer('FinalizedAndArchived', { id: 'FinalizedAndArchived', selected: [] }).ok).toBe(false)
    expect(interpretAnswer('FinalizedAndArchived', { id: 'FinalizedAndArchived', selected: ['Whatever'] }).ok).toBe(false)
  })

  it('Other Free text does not count as approval(dsh custom Field,fail-closed)', () => {
    // dsh AskUserQuestionAnswerItem bring custom?:string(free text Other).NoYesreverseaction
    // Name-only approval option:When using free text selected Empty or non-option,reject all,Not allowedputOK.
    expect(interpretAnswer('FinalizedAndArchived', { id: 'FinalizedAndArchived', selected: [], custom: 'Approve' }).ok).toBe(false)
    expect(interpretAnswer('FinalizedAndArchived', { id: 'FinalizedAndArchived', selected: ['Approve', 'return'] }).ok).toBe(false)
    expect(interpretAnswer('FinalizedAndArchived', { id: 'WorldBookEntriesCorrected', selected: ['Approve'] }).ok).toBe(false)
  })

  it('askAuthor inject false askFn', async () => {
    const approved = await askAuthor(
      async () => ({ answers: [{ id: 'MemoryIntoMemory', selected: ['Approve'] }] }),
      'MemoryIntoMemory',
      { Range: 'book memory/style of writing' },
    )
    expect(approved).toMatchObject({ ok: true, Decide: 'Approved' })
    const missing = await askAuthor(
      async () => ({ answers: [] }),
      'CompensationForEatingBooks',
      { Range: 'volume01' },
    )
    expect(missing.ok).toBe(false)
  })

  it('Pre-cancellation does not initiate author Q&A', async () => {
    const controller = new AbortController()
    controller.abort()
    let calls = 0
    const result = await askAuthor(async () => {
      calls++
      return { answers: [{ id: 'CompensationForEatingBooks', selected: ['Approve'] }] }
    }, 'CompensationForEatingBooks', { Range: 'volume01' }, { signal: controller.signal })
    expect(calls).toBe(0)
    expect(result).toMatchObject({ ok: false, reason: expect.stringContaining('ASK_ABORTED') })
  })

  it('Cancellation while waiting ends immediately, late approval does not change the result.', async () => {
    const controller = new AbortController()
    let answer!: (value: { answers: Array<{ id: string; selected: string[] }> }) => void
    const pending = askAuthor(() => new Promise(resolve => { answer = resolve }), 'CompensationForEatingBooks', { Range: 'volume01' }, { signal: controller.signal })
    controller.abort()
    const result = await pending
    expect(result).toMatchObject({ ok: false, reason: expect.stringContaining('ASK_ABORTED') })
    answer({ answers: [{ id: 'CompensationForEatingBooks', selected: ['Approve'] }] })
    await Promise.resolve()
    expect(result.ok).toBe(false)
  })
})

describe('Author\'s verdict frontmatter round trip', () => {
  it('serializeDocument/parseDocument restore record', () => {
    const rec = {
      Who: 'Author',
      When: '2026-08-23T00:00:00.000Z',
      Version: 3,
      Range: 'volume01/first meeting',
      Kind: 'FinalizedAndArchived' as const,
      Decide: 'Approved' as const,
    }
    const text = serializeDocument(applyArbitrationField({ Status: 'Approved pending filing' }, rec), 'Text_2')
    const parsed = parseDocument(text)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parseArbitration(parsed.data.fields['AuthorSVerdict'])).toEqual(rec)
    expect(parseArbitration(serializeArbitration(rec))).toEqual(rec)
  })
})

describe('ruling 14:Request shape alignment dsh userQuestions true source type', () => {
  it('buildAskRequest Output can be assigned directly to dsh AskUserQuestionItem[]', () => {
    // Verification at compile time:Type incompatibility tsc Report an error(The test only confirms that the runtime fields are complete)
    const req = buildAskRequest('FinalizedAndArchived', { Range: 'volume01/first meeting', Summary: 'x' })
    const items: DshAskUserQuestionItem[] = req.questions.map((q) => ({ ...q, options: q.options?.map((o) => ({ ...o })) }))
    expect(items[0]?.id).toBe('FinalizedAndArchived')
    expect(items[0]?.multiSelect).toBe(false)
  })

  it('dsh The answer shape can be fed directly interpretAnswer', () => {
    const answer: DshAskUserQuestionAnswer = { answers: [{ id: 'FinalizedAndArchived', selected: ['Approve'] }] }
    expect(interpretAnswer('FinalizedAndArchived', answer.answers[0])).toEqual({ ok: true, Decide: 'Approved' })
  })

  it('intent Named approval option:Inferring verdicts without relying on order of options(ruling 11 Approval≠Judgment point)', () => {
    const req = buildAskRequest('FinalizedAndArchived', { Range: 'volume01/first meeting', Summary: 'x' })
    const q = req.questions[0]!
    expect(q.intent).toEqual({ kind: 'plan-review', approve: APPROVE_LABEL })
    // dsh side hard constraints:approve You must name an option for this question,Otherwise ask() reject
    expect(q.options?.map((o) => o.label)).toContain(q.intent!.approve)
  })

  it('of every irreversible action intent.approve All within their own options', () => {
    for (const kind of IRREVERSIBLE_KINDS) {
      const q = buildAskRequest(kind, { Range: 'x' }).questions[0]!
      expect(q.options?.map((o) => o.label), `${kind}: approve This question option should be named`).toContain(q.intent!.approve)
    }
  })
})

describe('ruling 14:askAuthor Alignment dsh ctx.userQuestions.ask() real signature', () => {
  it('askFn Requests received can be assigned directly to dsh AskUserQuestionRequest', async () => {
    let seen: AskRequest | undefined
    const r = await askAuthor(
      async (req) => { seen = req; return { answers: [{ id: 'FinalizedAndArchived', selected: ['Approve'] }] } },
      'FinalizedAndArchived',
      { Range: 'volume01/first meeting' },
    )
    expect(r).toEqual({ ok: true, Decide: 'Approved', kind: 'FinalizedAndArchived' })
    expect(seen!.questions[0]?.id).toBe('FinalizedAndArchived')
  })

  it('pass-through agent with signal:dsh Damn agent judge living body,If missing, skip verification', async () => {
    let seen: AskRequest | undefined
    const agent = { id: 'agent-1' } as never
    const ac = new AbortController()
    await askAuthor(
      async (req) => { seen = req; return { answers: [{ id: 'MemoryIntoMemory', selected: ['Approve'] }] } },
      'MemoryIntoMemory',
      { Range: 'x' },
      { agent, signal: ac.signal },
    )
    expect(seen!.agent).toBe(agent)
    expect(seen!.signal).toBe(ac.signal)
  })

  it('askFn throw error(Such as CALLER_NOT_LIVE)Don\'t swallow:Throw to the caller', async () => {
    await expect(askAuthor(
      async () => { throw new Error('CALLER_NOT_LIVE') },
      'FinalizedAndArchived',
      { Range: 'x' },
    )).rejects.toThrow('CALLER_NOT_LIVE')
  })

  // dsh ask() One-handed restraint(user-questions/src/index.ts:130):bring intent The question must have
  // detail,Otherwise throw BAD_INTENT.AuthorwantapproveNoYesreverseaction,OriginallyMustlookseeapproveyeswhat.
  it('buildAskRequest: range/When all abstracts are empty detail Still not empty(Otherwise the real machine ask() Throw BAD_INTENT)', () => {
    const q = buildAskRequest('FinalizedAndArchived', {}).questions[0]!
    expect(q.intent).toBeDefined()
    expect(q.detail).toBeTypeOf('string')
    expect((q.detail as string).trim().length).toBeGreaterThan(0)
  })

  it('buildAskRequest: five irreversible actions detail Never empty', () => {
    for (const kind of ['FinalizedAndArchived', 'WorldBookEntriesCorrected', 'MemoryIntoMemory', 'CompensationForEatingBooks', 'RuleSourceStatement'] as const) {
      const q = buildAskRequest(kind, {}).questions[0]!
      expect((q.detail ?? '').trim().length, `${kind}: detail Should not be empty`).toBeGreaterThan(0)
    }
  })
})
