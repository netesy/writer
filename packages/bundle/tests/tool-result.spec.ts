import { describe, expect, it } from 'vitest'
import type { ToolCallPhaseProps } from '@deepseek-ai/dsh-client-ui-tool/client'
import { editorSuggestionModel, novelResultModel, novelToolTitles } from '../src/client/tool-result'
import { NOVEL_TOOL_NAMES } from '../src/novel-tools'
import { NOVEL_CONDITIONAL_TOOL_NAMES } from '../src/tool-catalog'
import {
  EDITOR_CANCELLED_REASON, EDITOR_DELIVERED_MESSAGE, EDITOR_DUPLICATE_REASON, EDITOR_UNANSWERED_REASON, EDITOR_UNKNOWN_REASON,
} from '../src/study/editor-requests'

const settled = (value: unknown): Extract<ToolCallPhaseProps, { phase: 'result' }> => ({ phase: 'result', block: {
  kind: 'tool-result', seq: 3, time: 3, callTime: 2, callId: 'one', call: { name: 'novel_record_review_findings', argsRaw: '{}' },
  content: [{ type: 'text', text: JSON.stringify(value) }], isError: false, subCalls: [],
} })

describe('Evidence Boundaries for Novel Result Cards', () => {
  it('Memory card shows actual range and unchanged results', () => {
    expect(novelToolTitles.novel_record_memory).toBe('record memory')
    expect(novelResultModel(settled({ ok: true, scope: 'author', changed: false, commitState: 'not-required' })).facts)
      .toEqual(expect.arrayContaining([{ label: 'memory ownership', value: 'Author' }, { label: 'File', value: 'No change' }]))
  })
  it('Business result cards cover business tools; conditional delegation continues to use native result display', () => {
    expect(Object.keys(novelToolTitles).sort()).toEqual([...NOVEL_TOOL_NAMES].sort())
    for (const name of NOVEL_CONDITIONAL_TOOL_NAMES) expect(novelToolTitles).not.toHaveProperty(name)
  })
  it('The module is completed but the problem has not been resolved, and the approval is not displayed.', () => {
    const model = novelResultModel(settled({ ok: true, Complete: true, Approved: false, NumberToBeDisposed: 2, ModuleToBeWrittenBack: [] }))
    expect(model.state).toBe('attention')
    expect(model.facts).toContainEqual({ label: 'Review', value: 'Not passed yet' })
  })
  it('Read-only verification is completed but does not call the chapter started; unchecked, missing fields or unstable does not display green success', () => {
    const inspection = { Status: 'checked', Conclusion: 'No known issues found', UncheckedRange: [], Question: [], Snapshot: { Stable: true } }
    const complete = { ok: true, StatusReading: { ok: true }, ChapterOpeningAndVerification: { Status: 'Boundaries checked', Snapshot: { Stable: true } }, BookWarehouseInspection: inspection }
    expect(novelResultModel(settled(complete))).toMatchObject({ state: 'success', label: 'Check completed' })
    expect(novelResultModel(settled(complete)).facts).toContainEqual({ label: 'ChapterOpeningAndVerification', value: 'Boundaries checked' })
    for (const value of [
      { ...complete, BookWarehouseInspection: { Status: 'Not checked', Reason: 'Need to be restored first' } },
      { ...complete, BookWarehouseInspection: { ...inspection, Status: 'partial failure' } },
      { ...complete, BookWarehouseInspection: { ...inspection, Conclusion: 'Need to upgrade' } },
      { ...complete, BookWarehouseInspection: { ...inspection, Snapshot: { Stable: false } } },
      { ...complete, BookWarehouseInspection: { ...inspection, UncheckedRange: [{ Path: 'unknown.json' }] } },
      { ...complete, BookWarehouseInspection: { ...inspection, Question: [{ Description_2: 'Read failed' }] } },
      { ...complete, StatusReading: { ok: false } },
      { ...complete, ChapterOpeningAndVerification: { Status: 'Need to restore' } },
      { ok: true, ChapterOpeningAndVerification: { Status: 'Boundaries checked' } },
    ]) expect(novelResultModel(settled(value)).state).toBe('attention')
  })
  it('Business failures and runtime errors take precedence over success messages', () => {
    expect(novelResultModel(settled({ ok: false, reason: 'Old approval has expired', message: 'success' })).summary).toBe('Old approval has expired')
    const input = settled({ ok: true, message: 'success' }); input.block.isError = true
    expect(novelResultModel(input).state).toBe('error')
    input.block.error = { name: 'Abort', code: 'interrupted' }
    expect(novelResultModel(input).state).toBe('stopped')
    expect(novelResultModel(settled({ ok: true, commitState: 'failed' })).state).toBe('error')
  })
  it('Upgrade preview, recovery, and written and undelivered reports are reported separately, and inspection or recovery is not regarded as upgrade completion.', () => {
    const result = (ok: boolean, state: string) => settled({ maintenance: 'book-upgrade', ok, state, operationId: 'a'.repeat(64), paths: ['work contract/contract.md'] })
    expect(novelResultModel(result(true, 'ready'))).toMatchObject({ state: 'attention', label: 'Pending approval' })
    expect(novelResultModel(result(true, 'blocked'))).toMatchObject({ state: 'attention', label: 'Not available for upgrade yet' })
    expect(novelResultModel(result(true, 'recovered'))).toMatchObject({ state: 'attention', label: 'Restored, waiting to be previewed again' })
    expect(novelResultModel(result(false, 'written-pending-commit'))).toMatchObject({ state: 'error', label: 'Written to be submitted' })
    expect(novelResultModel(result(true, 'written-pending-commit')).state).toBe('error')
    expect(novelResultModel(result(true, 'committed'))).toMatchObject({ state: 'success', label: 'Upgrade submitted' })
    expect(novelResultModel(result(true, 'already-committed'))).toMatchObject({ state: 'success', label: 'Original submission verified' })
    expect(novelResultModel(result(true, 'unchanged'))).toMatchObject({ state: 'success', label: 'No upgrade required' })
    expect(novelResultModel(result(true, 'new-unknown-state')).state).toBe('unknown')
    const stopped = result(true, 'committed'); stopped.block.error = { name: 'Abort', code: 'interrupted' }
    expect(novelResultModel(stopped).state).toBe('stopped')
  })
  it('The upgrade card distinguishes between original book inspection, unwritten status and expected material expiration.', () => {
    const model = novelResultModel(settled({ maintenance: 'book-upgrade', ok: true, state: 'ready',
      inspectionBefore: { Conclusion: 'Need to upgrade' }, inspectionAfter: { Conclusion: 'Need processing' }, expectedStaleIssues: [{ Code: 'EVIDENCE_STALE' }], issues: [],
    }))
    expect(model).toMatchObject({ state: 'attention', label: 'Pending approval' })
    expect(model.facts).toEqual(expect.arrayContaining([
      { label: 'Original book inspection', value: 'Need to upgrade' }, { label: 'Post-transformation check (not written)', value: 'Need processing' },
      { label: 'Expected expired materials', value: '1' }, { label: 'blocker', value: '0' },
    ]))
  })
  it('There is no need to retry if there is no change; the progress needs to be checked and the rendered text is retained.', () => {
    expect(novelResultModel(settled({ ok: true, commitState: 'unchanged' })).label).toBe('No change')
    const model = novelResultModel(settled({ ok: true, Rendering: 'Skeleton missing text', ContentIssues: ['Skeleton missing text'], SuspectedSpaceOccupancyAwaitsVerification: ['Event A'] }))
    expect(model.state).toBe('attention'); expect(model.report).toBe('Skeleton missing text')
  })
  it('unknown/mixcontentAs isrollback,Nofromitsinpickonesuccessobject', () => {
    expect(novelResultModel(settled({ message: 'success' })).state).toBe('unknown')
    const input = settled({ ok: true }); input.block.content = [...input.block.content, { type: 'text', text: 'Another incomplete result' }]
    expect(novelResultModel(input).state).toBe('unknown')
    expect(novelResultModel(input).raw).toContain('Another incomplete result')
  })
  it('PTC Subcalls and missing history call headers only display their own frozen results.', () => {
    const input = settled({ ok: true, bookId: 'A' }); input.block.parentCallId = 'parent'; input.block.call = null
    const original = JSON.stringify(input)
    expect(novelResultModel(input).facts).toContainEqual({ label: 'book ID', value: 'A' })
    expect(JSON.stringify(input)).toBe(original)
    expect(novelResultModel(settled({ ok: true, bookId: 'B' })).facts).not.toContainEqual({ label: 'book ID', value: 'A' })
  })
  it('Editors suggest that abstracts be directed to the authors and that the original results remain with the original text of the model', () => {
    const frozen = settled({ ok: true, requestId: 'polish1', delivered: true, message: EDITOR_DELIVERED_MESSAGE })
    frozen.block.call = { name: 'novel_editor_suggest', argsRaw: JSON.stringify({ requestId: 'polish1', kind: 'replace', note: 'Smoother' }) }
    const live = editorSuggestionModel(frozen, { decision: 'accepted', intent: 'polish' })
    expect(live.state).toBe('success')
    expect(live.summary).toBe('The author has adopted this suggestion')
    expect(live.summary).not.toContain('Don\'t')
    expect(live.raw).toContain(EDITOR_DELIVERED_MESSAGE)
    expect(live.facts).toContainEqual({ label: 'No', value: '#polish1' })
    expect(live.facts).toContainEqual({ label: 'Type', value: 'Replacement suggestions' })
    expect(live.facts).toContainEqual({ label: 'intention', value: 'Polish' })
    expect(live.facts).toContainEqual({ label: 'Description_2', value: 'Smoother' })
    expect(live.facts).toContainEqual({ label: 'Author decides', value: 'Adopted' })
    const cold = editorSuggestionModel(frozen)
    expect(cold.facts.find(fact => fact.label === 'Author decides')).toBeUndefined()
    expect(cold.facts.find(fact => fact.label === 'intention')).toBeUndefined()
    expect(cold.facts).toContainEqual({ label: 'No', value: '#polish1' })
    expect(cold.summary).toBe('has been sent to the editor, and the author will decide whether to adopt it.')
    expect(cold.raw).toBe(live.raw)
    for (const [decision, summary, label] of [
      ['rejected', 'The author has rejected this suggestion', 'Rejected'],
      ['reopened', 'The author has withdrawn the acceptance', 'Adoption withdrawn'],
      ['expired', 'This request has expired', 'Expired'],
    ] as const) {
      const model = editorSuggestionModel(frozen, { decision })
      expect(model.summary).toBe(summary)
      expect(model.facts).toContainEqual({ label: 'Author decides', value: label })
    }
    const reasons = [
      [EDITOR_UNKNOWN_REASON, 'Unknown number'],
      [EDITOR_CANCELLED_REASON, 'The author has canceled'],
      [EDITOR_DUPLICATE_REASON, 'Already handed back'],
      [EDITOR_UNANSWERED_REASON, 'The request has been completed and has not been returned.'],
    ] as const
    for (const [reason, summary] of reasons) {
      const failed = settled({ ok: false, requestId: 'gone1', reason })
      failed.block.call = { name: 'novel_editor_suggest', argsRaw: JSON.stringify({ requestId: 'gone1', kind: 'replace' }) }
      const model = editorSuggestionModel(failed, { decision: 'cancelled' })
      expect(model.state).toBe('error')
      expect(model.summary).toBe(summary)
      expect(model.summary).not.toContain('Don\'t')
      expect(model.raw).toContain(reason)
      expect(model.facts).toContainEqual({ label: 'Author decides', value: 'Canceled' })
    }
    const generic = settled({ ok: false, requestId: 'gone1', reason: 'replacetextcannot be empty;NoneNeedModifytimePlease use instead none.' })
    generic.block.call = { name: 'novel_editor_suggest', argsRaw: JSON.stringify({ requestId: 'gone1', kind: 'replace' }) }
    expect(editorSuggestionModel(generic).summary).toBe('No editorial suggestions were submitted this time')
  })
  it('The preparation state does not display parameters, and the running state does not predict success.', () => {
    const block = { phase: 'preparing' as const, callId: 'p', name: 'novel_settle_chapter', turn: 1, step: 1, time: 1, subCalls: [] }
    expect(novelResultModel({ phase: 'preparing', block })).toMatchObject({ state: 'preparing', args: '' })
    expect(novelResultModel({ phase: 'start', block: { ...block, phase: 'start', argsRaw: '{}' } }).state).toBe('running')
  })
})
