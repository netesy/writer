import { afterEach, describe, expect, it, vi } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import type { PostToolDecision, ToolExecution, ToolExecutionResult } from '@deepseek-ai/dsh-tools'
import { serializeDocument } from '@webnovel/core'
import { removeSync } from '../../core/src/repo/remove'
import { attachDraftLengthFeedbackToAgent } from '../src/draft-length-feedback'

const roots: string[] = []
afterEach(() => roots.splice(0).forEach(removeSync))
function setup() {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'draft-feedback-'))
  roots.push(workspace)
  const book = path.join(workspace, 'test book')
  fs.mkdirSync(path.join(book, 'work contract'), { recursive: true })
  fs.writeFileSync(path.join(book, 'work contract/contract.md'), serializeDocument({ Bookid: 'test' },
    '## Reading experience and emotional commitment [Confirmed〕\n### Chapter length\n- Target number of English characters: 3\n- Minimum number of English characters: 2\n- Maximum number of English characters: 4'))
  const agent = { id: 'owner' }
  const file = path.join(book, 'Draft area/draft/volume01-Night ferry/manuscript1.md')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, 'The disk may have been modified by subsequent operations')
  let listener: (exec: ToolExecution, result: ToolExecutionResult, next: () => Promise<PostToolDecision>) => Promise<PostToolDecision>
  const off = vi.fn()
  const warn = vi.fn()
  const undo = attachDraftLengthFeedbackToAgent({ on: (_name, fn) => { listener = fn as never; return off } }, { agent, workspaceRoot: () => workspace, warn })!
  const exec = { agent, name: 'write', arguments: { file_path: file, content: 'Don\'t believe in parameters' }, signal: new AbortController().signal } as unknown as ToolExecution
  const result: ToolExecutionResult = { isError: false, value: { path: file, before: null, after: 'A and B𠮷' }, content: [{ type: 'text', text: 'Save results natively' }] }
  return { workspace, agent, file, exec, result, warn, off, undo,
    invoke: (execution = exec, outcome = result, decision: PostToolDecision = { kind: 'accept' }) => listener(execution, outcome, async () => decision) }
}
function receipt(decision: PostToolDecision) {
  const message = decision.additionalContexts?.at(-1)
  const block = message?.content[0]
  if (block?.type !== 'text') throw new Error('missing feedback')
  return JSON.parse(block.text.split('\n')[1]!)
}

describe('Native draft tool post-receipt', () => {
  it('Use native after,NoheavyreadText,NochangechangeAlreadyprojection/ondowntext;UninstallYesclearreason', async () => {
    const s = setup()
    const original: PostToolDecision = { kind: 'accept', value: 'Projections from other plugins', additionalContexts: [] }
    const response = await s.invoke(s.exec, s.result, original)
    expect(response).toMatchObject({ kind: 'accept', value: 'Projections from other plugins' })
    expect(original.additionalContexts).toEqual([])
    expect(receipt(response)).toMatchObject({ Bookid: 'test', TextStatistics: { NumberOfEnglishCharacters: 3 }, LengthCheck: { Result: 'within range' } })
    expect(s.result.content).toEqual([{ type: 'text', text: 'Save results natively' }])
    expect(response.additionalContexts?.[0]?.source.kind).toBe('plugin:webnovel-draft-length')
    s.undo()
    expect(s.off).toHaveBeenCalledOnce()
  })

  it('respectreject,Cancel,Error,brotherorSame id ofAnotheronerealExample,NotTextNoreturnExecute', async () => {
    const s = setup()
    const block: PostToolDecision = { kind: 'block', feedback: [] }
    expect(await s.invoke(s.exec, s.result, block)).toBe(block)
    const error = { isError: true, error: { message: 'refuse to write' }, content: [] } as ToolExecutionResult
    expect(await s.invoke(s.exec, error)).not.toHaveProperty('additionalContexts')
    const cancelled = AbortSignal.abort()
    for (const execution of [{ ...s.exec, signal: cancelled }, { ...s.exec, agent: { id: 'owner' } },
      { ...s.exec, name: 'read' }, { ...s.exec, name: 'str_replace_editor', arguments: { command: 'view', path: s.file } }]) {
      expect(await s.invoke(execution as ToolExecution)).not.toHaveProperty('additionalContexts')
    }
    for (const file of [path.join(s.workspace, 'outside.md'), s.file.replace('manuscript1.md', 'Remarks.txt'), path.join(s.workspace, 'test book/Finalize/volume01-Night ferry/manuscript1.md')]) {
      const outcome = { ...s.result, value: { path: file, after: 'A and B' } } as ToolExecutionResult
      expect(await s.invoke({ ...s.exec, arguments: { file_path: file } }, outcome)).not.toHaveProperty('additionalContexts')
    }
    const mismatch = { ...s.result, value: { path: s.file.replace('manuscript1.md', 'manuscript2.md'), after: 'A and B' } } as ToolExecutionResult
    expect(await s.invoke(s.exec, mismatch)).not.toHaveProperty('additionalContexts')
  })

  it('unknowncompleteSnapshotclearNot verified,stage Only report cumulativevalue;contractevery timetakeCurrent version', async () => {
    const s = setup()
    const replacement = { ...s.exec, name: 'str_replace_editor', arguments: { command: 'insert', path: s.file } }
    expect(receipt(await s.invoke(replacement, { ...s.result, value: 'only partial fragments' } as ToolExecutionResult))).toMatchObject({ StatisticalStatus: 'Not verified' })
    const stagedPath = s.file.replace('.md', '.Under drafting.txt')
    const staged = { ...s.result, value: { path: stagedPath, after: 'A' } } as ToolExecutionResult
    const exec = { ...s.exec, arguments: { file_path: stagedPath } }
    expect(receipt(await s.invoke(exec, staged))).toMatchObject({ TextStage: 'drafting temporary', TheNumberOfRemainingEnglishCharactersFromTheTarget: 2 })
    expect(receipt(await s.invoke(exec, staged))).not.toHaveProperty('LengthCheck')
    expect(receipt(await s.invoke(exec, staged))).not.toHaveProperty('IdentityCheck')
    const contract = path.join(s.workspace, 'test book/work contract/contract.md')
    fs.writeFileSync(contract, serializeDocument({ Bookid: 'test' },
      '## Reading experience and emotional commitment [Confirmed〕\n### Chapter length\n- Target number of English characters: 1\n- Minimum number of English characters: 1\n- Maximum number of English characters: 2'))
    expect(receipt(await s.invoke())).toMatchObject({ LengthCheck: { Result: 'Longer', Difference: 1 } })
    fs.appendFileSync(contract, '\n- Maximum number of English characters: 2')
    expect(receipt(await s.invoke())).toMatchObject({ LengthCheck: { Result: 'Configuration error' } })
    fs.unlinkSync(path.join(s.workspace, 'test book/work contract/contract.md'))
    // Without a book identity there is no safe book to attach a count to.
    expect(await s.invoke()).not.toHaveProperty('additionalContexts')
  })

  it('successsavestringidentitytimeimmediatelyFeedback question,legalobjectpress after Check without changing the original result', async () => {
    const s = setup()
    const bad = { ...s.result, value: { path: s.file, after: serializeDocument({ Identity: 'volume01-0005-Night ferry', Version: 3 }, 'A and B𠮷') } } as ToolExecutionResult
    const decision = { kind: 'accept' as const, value: 'native projection' }
    const response = await s.invoke(s.exec, bad, decision)
    expect(response).toMatchObject(decision)
    expect(receipt(response)).toMatchObject({ TextStatistics: { NumberOfEnglishCharacters: 3 }, IdentityCheck: { Status: 'Need to check' } })
    expect(bad.isError).toBe(false)
    const good = { ...s.result, value: { path: s.file, after: serializeDocument({ Identity: { Volume: 1, Chapter: 5, ChapterName: 'Night ferry' }, Version: 3 }, 'A and B𠮷') } } as ToolExecutionResult
    expect(receipt(await s.invoke(s.exec, good))).toMatchObject({ IdentityCheck: { Range: 'Format and Table of Contents', Status: 'Pass', Question: [] } })
    expect(fs.readFileSync(s.file, 'utf8')).toBe('The disk may have been modified by subsequent operations')
  })
})
