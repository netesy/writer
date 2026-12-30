/**
 * Toolsfailedofunifystructure(Repairplan PR-6).
 *
 * eachfailedresultallreturnanswerthreeaquestion:failedwhat(reason),Where does it belong?oneclass(code),
 * Next stepdowhat(next).Lord Agent press code decideTry again,changeparametersStillaskAuthor.
 */

import { BookLockError, TransactionConflictError, SettlementParseError } from '@webnovel/core'

export type ToolFailureCode =
  | 'invalid-argument'
  | 'book-not-found'
  | 'book-locked'
  | 'lock-interrupted'
  | 'runtime-link'
  | 'transaction-conflict'
  | 'author-declined'
  | 'author-cancelled'
  | 'approval-stale'
  | 'source-conflict'
  | 'parse-error'
  | 'host-unavailable'
  | 'partial-commit'
  | 'internal'

export interface ToolFailure {
  readonly ok: false
  readonly code: string
  readonly reason: string
  readonly next: string
}

/** everyclassfailedofDefaultNext step. */
export const NEXT_STEP: Readonly<Record<ToolFailureCode, string>> = {
  'invalid-argument': 'press reason CorrectionparametersafterRecall.',
  'book-not-found': 'call novel_select_book Check bibliographies and booksid,AgainRecall.',
  'book-locked': 'Wait a few seconds and try again. If it still fails, please check if there are other writing windows open.',
  'lock-interrupted': 'Wait 30 secondsafterTry again.ConfirmholdYesprocessExitof acquire.lock Will automaticallyreturnreceive;BelongNoMingtime,pleaseAuthorCheck and confirmNoOtherswritingwindowafterAgainclearreason.',
  'runtime-link': 'This timeNowrite.pleaseAuthorCheck reason inRun path,Reserveevidence,Don\'tuselinksubstitutebook warehouserunDirectory.',
  'transaction-conflict': 'First submit the backup and current files of the isolated transaction to the author. Handle conflicts before writing, and suspend all writes when the target is unknown.',
  'author-declined': 'Do not recall this tool. First ask the author what he wants to change, and then press the answer to return to the corresponding node.',
  'author-cancelled': 'Nothing was written this time. Wait for explicit approval from the author before calling this tool.',
  'approval-stale': 'The old approval has expired. Resubmit to the author and call again after obtaining new approval.',
  'source-conflict': 'Do not try again with the same parameters. Report the conflicting original text to the author, who will decide which copy to keep.',
  'parse-error': 'press reason refer tooutoflocationCorrectioncontent,AgainRecallonce.stillfailedtime,put reason Original texttellAuthor.',
  'host-unavailable': 'This timeNowrite.pleaseAuthorRestartworkbench,orCheck DSH versionYesNowithplug-inSupporting.',
  'partial-commit': 'The file has been written but not yet committed. Recall this tool with the same parameters to resubmit.',
  internal: 'Don\'tuseSameparametersRepeatTry again.put reason Original texttellAuthor.',
}

export function toolFailure(code: ToolFailureCode, reason: string, next: string = NEXT_STEP[code]): ToolFailure {
  return { ok: false, code, reason, next }
}

/** Errorofreadabletext:Take only message,avoid `Error:` prefixLayersNested. */
export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Expected business errors share the result contract; unknown host errors stay thrown. */
export function expectedFailure(error: unknown): ToolFailure | undefined {
  const seen = new Set<unknown>()
  for (let current = error; current instanceof Error && !seen.has(current); current = current.cause) {
    seen.add(current)
    if (current instanceof BookLockError || current instanceof TransactionConflictError) return toolFailure(current.code, errorText(error))
    if (current instanceof SettlementParseError) return toolFailure('parse-error', errorText(error))
  }
  return undefined
}

/** Preserve typed causes before adding the existing operation-specific context. */
export function failureFrom(error: unknown, prefix = ''): ToolFailure {
  const known = expectedFailure(error)
  const reason = `${prefix}${errorText(error)}`
  return known === undefined ? toolFailure(classifyReason(reason), reason) : { ...known, reason }
}

const RULES: ReadonlyArray<readonly [ToolFailureCode, RegExp]> = [
  ['lock-interrupted', /Lock acquisition was interrupted|acquire\.lock/],
  ['book-locked', /Bookstore write locked|book warehouse.*Lock/],
  ['partial-commit', /Submission failed|Submission not formed|Placed but not submitted/],
  ['author-declined', /Not approved by the author|Author.{0,4}(Dismiss|reject)/],
  ['author-cancelled', /ruling.{0,2}Cancel|The author closed the verdict|The author has canceled/],
  ['approval-stale', /While waiting for the author's decision|old approval/],
  ['source-conflict', /conflict|quarantined|Only increase but not change|has been modified|New archives must create a new chapter final draft and chapter summary at the same time/],
  ['host-unavailable', /Judgment window|Scope of work not ready|Not configured|Not available|Not ready yet/],
  ['book-not-found', /bookid|bookId|bibliography/],
  ['parse-error', /Parsing failed|Uncategorized text|Unable to parse|No\. \d+ OK:/],
  ['invalid-argument', /Must|cannot be empty|Not allowed|illegal|illegal|Required|is empty|missing|does not exist|too long|exceed|Not supported|Must/],
]

/** press reason textreturnclass(only incallSquareNogiven code used when). */
export function classifyReason(reason: string): ToolFailureCode {
  for (const [code, pattern] of RULES) if (pattern.test(reason)) return code
  return 'internal'
}

/**
 * put any `{ ok: false, reason }` resultcompleteforunifystructure:Keep existingField,
 * missing code time button reason returnclass,missing next timegiventheclassofDefaultNext step.
 */
export function normalizeFailure<T>(result: T): T {
  if (result === null || typeof result !== 'object') return result
  const value = result as Record<string, unknown>
  if (value['ok'] !== false || typeof value['reason'] !== 'string') return result
  const known = typeof value['code'] === 'string' && value['code'] in NEXT_STEP ? value['code'] as ToolFailureCode : undefined
  const code = typeof value['code'] === 'string' ? value['code'] : classifyReason(value['reason'])
  const next = typeof value['next'] === 'string' && value['next'] !== ''
    ? value['next']
    : NEXT_STEP[known ?? (code in NEXT_STEP ? code as ToolFailureCode : classifyReason(value['reason']))]
  return { ...value, code, next } as T
}

/** output schema inunifyAppendofFieldDescription. */
export const FAILURE_FIELDS = {
  code: { type: 'string', description: 'failedCategory(Such as invalid-argument,book-locked,author-declined),successtimeNoReturn' },
  next: { type: 'string', description: 'Next step after failure, does not return when successful' },
} as const
