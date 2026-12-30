import { AUTHOR_SAVE_SOURCE, EDITOR_REQUEST_SOURCE } from './message-sources'
import type { ContentBlock } from '@deepseek-ai/dsh-llm'
import type { SessionSeq } from '@deepseek-ai/dsh-session'
import type { commitConfirmed } from '@webnovel/core'
import type { ToolExecContext } from './novel-tools'

interface PtcDispatchData {
  readonly name: string
  readonly arguments: unknown
  readonly isError: boolean
  readonly content: readonly ContentBlock[]
}

function ptcDispatchOf(event: { readonly type: string; readonly data: unknown }): PtcDispatchData | undefined {
  if (event.type !== 'tool/ptc-dispatch' || !event.data || typeof event.data !== 'object') return undefined
  const data = event.data as Record<string, unknown>
  if (typeof data['name'] !== 'string' || typeof data['isError'] !== 'boolean' || !Array.isArray(data['content'])) return undefined
  return data as unknown as PtcDispatchData
}

export const NATIVE_DESIGN_TOOLS = new Set([
  'novel_update_contract', 'novel_update_skeleton', 'novel_update_volume_layout',
  'novel_roll_window', 'novel_confirm_worldbook_entry', 'novel_confirm_volume_outline',
])

export const DESIGN_COMMIT_FIELDS = {
  commitState: { type: 'string' as const, enum: ['committed', 'unchanged', 'not-required', 'failed'], description: 'Submitresult;unchanged YessuccessComplete,NoneedsupplementSubmit' },
  retryable: { type: 'boolean' as const, description: 'Only submission failure is allowed to be retested once with the original parameters after handling the cause. If successful, no retry is allowed.' },
}

type CommitState = 'committed' | 'unchanged' | 'not-required' | 'failed'
export type DesignCommitResult =
  | { readonly ok: true; readonly commitState: Exclude<CommitState, 'failed'>; readonly retryable: false; readonly message: string }
  | { readonly ok: false; readonly commitState: 'failed'; readonly retryable: true; readonly reason: string }

function recordedState(content: readonly ContentBlock[]): CommitState | undefined {
  for (const block of content) {
    if (block.type !== 'text') continue
    try {
      const value: unknown = JSON.parse(block.text)
      if (value === null || typeof value !== 'object' || !('commitState' in value) || !('ok' in value)) continue
      if (value.ok === true && ['committed', 'unchanged', 'not-required'].includes(String(value.commitState))) return value.commitState as CommitState
      if (value.ok === false && value.commitState === 'failed') return 'failed'
    } catch { /* Only this plugin's structured design results are recognized. */ }
  }
  return undefined
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value !== null && typeof value === 'object') {
    return '{' + Object.entries(value).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => JSON.stringify(key) + ':' + canonical(item)).join(',') + '}'
  }
  return JSON.stringify(value) ?? 'undefined'
}

function sameOperation(previous: unknown, args: Record<string, unknown>): boolean {
  if (previous === null || typeof previous !== 'object' || Array.isArray(previous)) return false
  // A new commit summary cannot turn an unchanged design into new work.
  const withoutSummary = (value: object) => Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'summary'))
  return canonical(withoutSummary(previous)) === canonical(withoutSummary(args))
}

/** Read only native call/result evidence in this turn; no parallel progress or replay store. */
export function repeatedDesignNoChange(args: Record<string, unknown>, exec?: ToolExecContext): boolean {
  const session = exec?.agent?.session
  if (!session?.eventAt || session.seq === undefined || !exec?.name || !NATIVE_DESIGN_TOOLS.has(exec.name)) return false
  const results = new Map<string, CommitState>()
  for (let seq = session.seq - 1; seq >= 0; seq--) {
    const event = session.eventAt(seq as SessionSeq)
    if (!event) continue
    if (event.type === 'turn/start' || event.type === 'turn/end') break
    if (event.type === 'user/message' && (event.data.source.kind === 'user'
      || event.data.source.kind === AUTHOR_SAVE_SOURCE
      || event.data.source.kind === EDITOR_REQUEST_SOURCE)) break
    if (event.type === 'tool/result') {
      const block = event.data.message
      const state = block.isError ? undefined : recordedState(block.content)
      if (state !== undefined) results.set(block.toolCallId, state)
    }
    if (event.type === 'tool/call' && NATIVE_DESIGN_TOOLS.has(event.data.name) && results.has(event.data.callId)) {
      try {
        return results.get(event.data.callId) === 'unchanged' && event.data.name === exec.name
          && sameOperation(JSON.parse(event.data.arguments), args)
      } catch { return false }
    }
    const ptc = ptcDispatchOf(event)
    if (ptc && NATIVE_DESIGN_TOOLS.has(ptc.name)) {
      const state = ptc.isError ? undefined : recordedState(ptc.content)
      if (state !== undefined) return state === 'unchanged' && ptc.name === exec.name && sameOperation(ptc.arguments, args)
    }
  }
  return false
}

export function designCommitResult(
  commit: ReturnType<typeof commitConfirmed>, summary: string, args: Record<string, unknown>, exec?: ToolExecContext,
): DesignCommitResult {
  if (!commit.ok) return {
    ok: false, commitState: 'failed', retryable: true,
    reason: `Placed but not submitted:${commit.reason}. After handling the cause of failure, the original parameters can be retried once at most; if it still fails, it will stop and report without rewriting the content.`,
  }
  const stopped = commit.noChanges === true && !!exec?.concludeTurn && repeatedDesignNoChange(args, exec)
  if (stopped) exec!.concludeTurn!()
  return {
    ok: true, commitState: commit.noChanges === true ? 'unchanged' : 'committed', retryable: false,
    message: commit.noChanges === true
      ? `${summary} Completed:currentcontentwithSubmittedversionconsistent,No additional submission required,Don'tRepeatcall.${stopped ? 'Completed operations are repeated in the same round and this round has been stopped; there are no new submissions.' : ''}`
      : `${summary} Confirmed(${commit.message})`,
  }
}
