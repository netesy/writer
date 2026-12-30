import { describe, expect, it } from 'vitest'
import { classifyReason, errorText, failureFrom, NEXT_STEP, normalizeFailure, toolFailure } from '../src/tool-failure'
import { BookLockError, TransactionConflictError } from '@webnovel/core'

describe('unifyfailedstructure(PR-6)', () => {
  it('from type and cause ReserveErrorcode,prefixNochangechangerestoreguidelines', () => {
    const errors = [
      ...(['book-locked', 'lock-interrupted', 'runtime-link'] as const).map(code => new BookLockError(code, 'opaque')),
      new TransactionConflictError('opaque', []),
    ]
    for (const error of errors) {
      const wrapped = new Error('outer', { cause: error })
      expect(failureFrom(wrapped, 'Read failed:')).toEqual({ ok: false, code: error.code, reason: 'Read failed:outer', next: NEXT_STEP[error.code] })
      expect(failureFrom(error).code).toBe(error.code)
    }
    expect(failureFrom(new Error('Chapter number must be passed in'), 'Check failed:')).toMatchObject({ code: 'invalid-argument', reason: 'Check failed: chapter number must be passed in' })
  })
  it('press reason Categorize and add the next step', () => {
    const cases: Array<[string, string]> = [
      ['Bookstore write locked: another write operation is in progress', 'book-locked'],
      ['Book warehouse lock acquisition has been interrupted,staydownGot it .webnovel/acquire.lock', 'lock-interrupted'],
      ['Not approved by author: Author has returned', 'author-declined'],
      ['The author closed the ruling window and no decision was made', 'author-cancelled'],
      ['Pending manuscript packages have changed while awaiting author approval and old approvals cannot be used', 'approval-stale'],
      ['Final version only adds but does not change: the target exists, but there is no matching trusted receipt', 'source-conflict'],
      ['The check before archive writing failed, no writing was done this time: the new archive must create a final version of the chapter and a summary of the chapter at the same time.', 'source-conflict'],
      ['The minimum design has been written but the submission failed (rerun the tool to resubmit)', 'partial-commit'],
      ['The volume must be from 1 starting positive integer', 'invalid-argument'],
      ['bookiddoes not exist or is not unique', 'book-not-found'],
      ['An unknown situation occurred', 'internal'],
    ]
    for (const [reason, code] of cases) expect(classifyReason(reason), reason).toBe(code)
  })

  it('Keep existing fields and code,Only make upMissingof next', () => {
    expect(normalizeFailure({ ok: false, reason: 'Volume must be a positive integer', extra: 1 })).toEqual({ ok: false, reason: 'Volume must be a positive integer', extra: 1, code: 'invalid-argument', next: NEXT_STEP['invalid-argument'] })
    expect(normalizeFailure({ ok: false, code: 'book-busy', reason: 'The book warehouse is being locked by other operations' })).toMatchObject({ code: 'book-busy', next: NEXT_STEP['book-locked'] })
    expect(normalizeFailure({ ok: true, message: 'done' })).toEqual({ ok: true, message: 'done' })
    expect(toolFailure('author-declined', 'Not approved by the author')).toEqual({ ok: false, code: 'author-declined', reason: 'Not approved by the author', next: NEXT_STEP['author-declined'] })
  })

  it('Error text only takes message', () => {
    expect(errorText(new Error('Outer layer: Inner layer'))).toBe('Outer layer: Inner layer')
    expect(errorText('string')).toBe('string')
  })
})

describe('classifyReason:parsedevicebringLine numberofReport an error', () => {
  it('「No. N OK:"returnfor parse-error,That ismakeTextContains「illegal""missing"', () => {
    expect(classifyReason('Account book changes No. 4 OK:entry「clues/paper crane"Illegal status「In progress";legal value:Buried,Shown,Received,abandoned;Correction method:put「Status"changeintolegal valueofone')).toBe('parse-error')
    expect(classifyReason('Timeline changes no. 3 OK:event「Entering the city"Missing event field;Correction method:addoneOK')).toBe('parse-error')
  })
})
