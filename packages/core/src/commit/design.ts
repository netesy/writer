/**
 * Design side confirmation submission(Final decision 1/7:Follow the author to confirm the submission point;The only decision points are finalization and filing and compensation for eating books.).
 *
 * Writer(writeContract / confirmOutline / seedMinDesign Wait)onlywriteFile,Notouch git;
 * 「Author confirmed"ThisafactsonlyToolslayer of knowledgeTao,Therefore, the submission occurs in the tool layer confirmation action.,byBentongTaoexecute.
 *
 * Idempotent and replayable(Final decision 2):true sourceAlreadyfallBit,candidateAlreadydeletetimererunConfirmTools=Only make upSubmit,Do not rewrite files--
 * Files and HEAD There are differences add Submit normally after;completely consistent(The last submission was successful)ruleNo changes,NoemptySubmit.
 * Proposal batch granularity(Final decision 7):paths Receive the entire batch of rectification documents(ontravelartifact+ Not affectedFinalizedowntravel),Confirm once and submit once.
 */

import * as path from 'node:path'
import { checkGitHealth } from './health'
import { formatCommitMessage } from './message'
import { checkCommitPath } from './paths'
import { commitWithIsolatedIndex } from './git'
import { withBookLock } from '../repo/lock'
import { recoverTransactions } from '../repo/transaction'
import type { OperationProvenance } from '../repo/transaction'

export interface CommitConfirmedOptions {
  readonly bookRoot: string
  /** Whole batch of rectified documents(Book warehouse relative path);Going through the path whitelist one by one,RenoneNopassedThat isWholereject. */
  readonly paths: readonly string[]
  /** SetplansideConfirm=design;Author's hand modificationtrue sourcenormative=fix. */
  readonly prefix: 'design' | 'fix'
  readonly summary: string
  /** Active chapter number(Chapter numbers are consecutive throughout the book);If there is no active chapter, it will not be carried. Scope. */
  readonly chapterScope?: number
  readonly lines?: readonly string[]
  readonly provenance?: OperationProvenance
}

export type CommitConfirmedResult =
  | { readonly ok: true; readonly message: string; readonly dests: readonly string[]; readonly noChanges?: boolean }
  | { readonly ok: false; readonly reason: string }

export function commitConfirmed(opts: CommitConfirmedOptions): CommitConfirmedResult {
  return withBookLock(opts.bookRoot, () => {
    recoverTransactions(opts.bookRoot)
    return commitConfirmedLocked(opts)
  }, opts.provenance === undefined ? { targets: opts.paths } : { ...opts.provenance, targets: opts.paths })
}

function commitConfirmedLocked(opts: CommitConfirmedOptions): CommitConfirmedResult {
  if (opts.paths.length === 0) return { ok: false, reason: 'Submission list is empty, rejected' }

  const dests: string[] = []
  for (const target of opts.paths) {
    const check = checkCommitPath(opts.bookRoot, target)
    if (!check.ok) return check
    if (!dests.includes(check.relPath)) dests.push(check.relPath)
  }

  const health = checkGitHealth(opts.bookRoot)
  if (!health.ok) return health

  // The file has been dropped to disk by the writer;Only do here add→commit,Do not do list reading with sha256 Verify,
  // alsoNodo「targetAlready existsThat isreject"(The design side is overwrite writing).
  const message = formatCommitMessage({
    prefix: opts.prefix,
    summary: opts.summary,
    lines: opts.lines,
    chapterScope: opts.chapterScope,
  })
  const commit = commitWithIsolatedIndex(opts.bookRoot, dests, message)
  if (commit.noChanges) {
    return { ok: true, message: 'No changes, no commits', dests, noChanges: true }
  }
  if (commit.status !== 0) {
    return { ok: false, reason: `The file was written but the commit failed and no commit was formed:${commit.stderr.trim() || 'git commit failed'}` }
  }
  return { ok: true, message, dests }
}

/** Standardize the relative path of the book warehouse as posix(with paths Isomorphic modules);For tool layer assembly paths use. */
export function toBookRelPath(bookRoot: string, target: string): string {
  return path.relative(path.resolve(bookRoot), path.resolve(bookRoot, target)).split(path.sep).join('/')
}
