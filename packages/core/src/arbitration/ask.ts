/**
 * userQuestions RequestshapestatuswithAnswer explanation.missinganswer/Notchooseitemreject all.
 *
 * Type taken from dsh `@deepseek-ai/dsh-user-questions/types`(ruling 14).thesonpathWithout
 * cordis/service import,core Keep Source Logic Pure,NointroducehostruntimeDepend on.
 */

import type {
  AskUserQuestionAnswer,
  AskUserQuestionAnswerItem,
  AskUserQuestionItem,
} from '@deepseek-ai/dsh-user-questions/types'
import type { IrreversibleKind } from './kinds'
import type { AdjudicationDecision } from './record'

export const APPROVE_LABEL = 'Approve'
export const REJECT_LABEL = 'return'

export type AskQuestion = AskUserQuestionItem
export type AskAnswer = AskUserQuestionAnswerItem
export type AskResponse = AskUserQuestionAnswer

/**
 * with dsh `AskUserQuestionRequest` structureCompatible.thisatNofromLordentranceimportShould answermouth:Main entrance statement
 * bring cordis/dsh-agent/dsh-llm dependency chain,core Only use `/types` thisoneWithoutchainofsonpath.
 * `agent` So don't anchor to death dsh `Agent` Type,byhostsideincomingtimereceivenarrow.
 */
export interface AskRequest {
  questions: AskQuestion[]
  agent?: unknown
  signal?: AbortSignal
}

export interface ArbitrationPayload {
  readonly Range: string
  readonly Version?: string | number
  readonly Summary?: string
}

/**
 * emptyloadKeep everything in mindtextcase.dsh `ask()` reject「bring intent but none detail"ofquestion
 * (user-questions/src/index.ts:130,BAD_INTENT):UI put detail as the thing to be judged
 * show,None detail JustWaitatletAuthor approvallookNoseeofcontent.range/Summaryallmissingtimeuseit topon.
 */
const KIND_FALLBACK_DETAIL: Record<IrreversibleKind, string> = {
  FinalizedAndArchived: 'This chapter is finalized and archived:After being archived, it will only be added but not modified.,Follow-upCorrectiongoCompensation for eating books.',
  WorldBookEntriesCorrected: 'World Book entry changed from plan to fact:turnRightafterintofordowntravelYesDepend onoftrue source.',
  MemoryIntoMemory: 'Candidates for this book\'s memory:entered into long-term memory,Follow-upSearchYessee.',
  CompensationForEatingBooks: 'Book-eating compensation event:Archived content conflicts with subsequent settings,tocompensationwayreceivemouth.',
  RuleSourceStatement: 'Rule source statement:StatementafterasrulingBasisBeQuote.',
  KeepDraftForConfirmation: 'It is clearly confirmed that the workpieces currently listed are only for the historical record of this chapter; renewal will only make up for the original operation and will not expand the list.',
}

const KIND_QUESTION: Record<IrreversibleKind, string> = {
  FinalizedAndArchived: 'Do you approve the final version of this chapter for filing??',
  WorldBookEntriesCorrected: 'Do you want to approve the conversion of this World Book entry from plan to fact??',
  MemoryIntoMemory: 'Do you approve the inclusion of this book in memory??',
  CompensationForEatingBooks: 'Whether to approve the book-eating compensation event??',
  RuleSourceStatement: 'Whether to confirm the source statement of this rule?',
  KeepDraftForConfirmation: 'Are you sure that these artifacts are only for historical records of this chapter?',
}

export function buildAskRequest(kind: IrreversibleKind, payload: ArbitrationPayload): AskRequest {
  const parts = [payload.Range, payload.Summary].filter((x): x is string => typeof x === 'string' && x.trim() !== '')
  const detail = parts.length > 0 ? parts.join(['KeepDraftForConfirmation', 'FinalizedAndArchived'].includes(kind) ? '\n\n' : ' · ') : KIND_FALLBACK_DETAIL[kind]
  return {
    questions: [
      {
        id: kind,
        header: kind,
        question: KIND_QUESTION[kind],
        detail,
        options: [
          { label: APPROVE_LABEL, description: kind === 'KeepDraftForConfirmation' ? 'Confirm the current list and submit the evidence for this filing' : 'Irreversible actions take effect' },
          { label: REJECT_LABEL, description: 'return,Not effective' },
        ],
        multiSelect: false,
        // Named approval option:UI Do not infer verdict from option order(dsh side ask() Verify approve This question option must be named)
        intent: { kind: 'plan-review', approve: APPROVE_LABEL },
      },
    ],
  }
}

export type InterpretedAnswer =
  | { readonly ok: true; readonly Decide: AdjudicationDecision }
  | { readonly ok: false; readonly reason: string }

export function interpretAnswer(kind: IrreversibleKind, answer: AskAnswer | undefined): InterpretedAnswer {
  if (!answer) return { ok: false, reason: 'missinganswer,reject(fail-closed)' }
  if (answer.id !== kind) return { ok: false, reason: 'answer id withKindno match,reject' }
  const selected = answer.selected
  if (!Array.isArray(selected) || selected.length !== 1) return { ok: false, reason: 'Answer is missing or non-single option, reject' }
  const label = selected[0]
  if (label === APPROVE_LABEL) return { ok: true, Decide: kind === 'RuleSourceStatement' ? 'Confirmed' : 'Approved' }
  if (label === REJECT_LABEL) return { ok: true, Decide: 'Returned' }
  return { ok: false, reason: `Answer "${String(label)}"Not among the options provided, reject` }
}
