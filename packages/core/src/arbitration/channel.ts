/**
 * Author verdict channel wrapper:ask + interpret.unittestinject false askFn,Not dependent on live broadcast dsh.
 */

import type { IrreversibleKind } from './kinds'
import { buildAskRequest, interpretAnswer, type AskRequest, type AskResponse } from './ask'
import type { ArbitrationPayload } from './ask'
import type { AdjudicationDecision } from './record'

/**
 * with dsh `ctx.userQuestions.ask()` Sameshape.hostdirectlyThe methodpassCome inThat isYes.
 *
 * `agent` Transparently passed by the caller:dsh It is used to determine whether the caller is a living runtime root.,DefaultruleskiptheVerify.
 * Inanimate or in custody of others agent Can throw `CALLER_NOT_LIVE` / `DELEGATED_CALLER`,
 * This floor will not be swallowed,As isonThrow.
 */
export type AskFn = (request: AskRequest) => Promise<AskResponse>

/** pass through dsh ofcallwhoondowntext. */
export interface AskContext {
  readonly agent?: AskRequest['agent']
  readonly signal?: AbortSignal
}

export type AuthorDecision =
  | { readonly ok: true; readonly Decide: AdjudicationDecision; readonly kind: IrreversibleKind }
  | { readonly ok: false; readonly reason: string; readonly kind: IrreversibleKind }

export async function askAuthor(
  askFn: AskFn,
  kind: IrreversibleKind,
  payload: ArbitrationPayload,
  askCtx?: AskContext,
): Promise<AuthorDecision> {
  const request = { ...buildAskRequest(kind, payload), ...askCtx }
  const signal = request.signal
  const cancelled: AuthorDecision = { ok: false, reason: 'Author\'s verdictCanceled(ASK_ABORTED)', kind }
  if (signal?.aborted) return cancelled
  let onAbort: (() => void) | undefined
  try {
    // responderYesCan it be too lateArriveorNot respondingCancel;callend withwriteXuYesNocanDepend onitLordmovereject.
    const cancellation = signal === undefined ? undefined : new Promise<undefined>((resolve) => {
      onAbort = () => { resolve(undefined) }
      signal.addEventListener('abort', onAbort, { once: true })
    })
    const pending = askFn(request)
    const response = cancellation === undefined ? await pending : await Promise.race([pending, cancellation])
    if (signal?.aborted || response === undefined) return cancelled
    const answer = response.answers.find((a) => a.id === kind) ?? response.answers[0]
    const interpreted = interpretAnswer(kind, answer)
    if (!interpreted.ok) return { ok: false, reason: interpreted.reason, kind }
    return { ok: true, Decide: interpreted.Decide, kind }
  } finally {
    if (onAbort !== undefined) signal?.removeEventListener('abort', onAbort)
  }
}
