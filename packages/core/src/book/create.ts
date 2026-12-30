/**
 * Book building action(PRD §3.2 / Plug-in specifications §5):control point+originalsonservice,Notnode.
 * prefix:The book title is legal ∧ No name;Failure to clear,Zero residue.R20:bookbuildinScope of workdown.
 * R16:Not writing registration documents(Book catalog discovered by scan,§2.3);bookid Generate and write contracts frontmatter(§3.1).
 * N2 Repair:Verify the completeness and confirmation status of the idea before creating the book(checkConceptCompleteness),If not mentionedsupplycompleteConfirmConceptionrulerejectJianshu.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { spawnSync } from 'node:child_process'
import { formatCommitMessage } from '../commit/message'
import { assertSegment, validateSegment } from '../repo/paths'
import { removeSync } from '../repo/remove'
import { scaffoldBookFiles } from './scaffold'
import { scanWorkspaceBooks } from './identity'
import { withBookLock } from '../repo/lock'
import { checkConceptCompleteness, type Concept } from '../inspire/concept'

export interface CreateBookInput {
  /** work scope root(R20:The book is built under it). */
  readonly workspaceRoot: string
  readonly BookTitle: string
  /** Book building concept(N2: Required and must be confirmed to be complete). */
  readonly concept: Concept
}

export type CreateBookResult =
  | { readonly ok: true; readonly bookRoot: string; readonly bookId: string; readonly commit: string }
  | { readonly ok: false; readonly reason: string }

const FIRST_COMMIT = formatCommitMessage({ prefix: 'vol', summary: 'Jianshu' })

/** bookid generate:certainty(Same book title Hengtong id),ASCII short logo,Does not drift with name changes(Format specification §2.3). */
export function generateBookId(BookTitle: string): string {
  let h = 5381
  for (const ch of BookTitle) {
    h = ((h << 5) + h + ch.codePointAt(0)!) >>> 0 // djb2
  }
  return `b-${h.toString(36)}`
}

export function createBook(input: CreateBookInput): CreateBookResult {
  if (validateSegment(input.BookTitle).length > 0) {
    try { assertSegment(input.BookTitle, 'BookTitle') } catch (err) {
      return { ok: false, reason: String(err) }
    }
  }

  if (input.BookTitle.normalize('NFC') === 'study room') return { ok: false, reason: 'The study room is a shared data storage directory. Please change the book name.' }

  const { workspaceRoot } = input
  if (!fs.existsSync(workspaceRoot) || !fs.statSync(workspaceRoot).isDirectory()) {
    return { ok: false, reason: 'The scope of work does not exist' }
  }

  const bookRoot = path.join(workspaceRoot, input.BookTitle)
  if (fs.existsSync(bookRoot)) {
    return { ok: false, reason: `The target directory already exists:${bookRoot}` }
  }

  // N2: Strictly verify concept integrity and confirmation status
  const completeness = checkConceptCompleteness(input.concept)
  if (!completeness.ok) {
    return { ok: false, reason: `Idea is not confirmed or incomplete,rejectJianshu(Missing: ${completeness.gaps.join(', ')})` }
  }

  try {
    return withBookLock(workspaceRoot, () => {
      const bookId = generateBookId(input.BookTitle)
      if (scanWorkspaceBooks(workspaceRoot).some(book => book.bookId === bookId)) {
        return { ok: false, reason: `bookidAlready existsorcollision:${bookId},pleaseChangeonebook title;Already have a bookidWill not rewrite` }
      }
      let created = false
      try {
        fs.mkdirSync(bookRoot)
        created = true
        scaffoldBookFiles(bookRoot, input.concept, { bookId })
        const commit = initFirstCommit(bookRoot)
        return { ok: true, bookRoot, bookId, commit }
      } catch (err) {
        if (created) {
          try { removeSync(bookRoot) } catch { /* Try your best to clear the library */ }
        }
        return { ok: false, reason: `Book creation failed and has been rolled back:${err instanceof Error ? err.message : String(err)}` }
      }
    })
  } catch (error) {
    return { ok: false, reason: `Book creation failed:${error instanceof Error ? error.message : String(error)}` }
  }
}

function initFirstCommit(bookRoot: string): string {
  runGit(bookRoot, ['init'])
  runGit(bookRoot, ['config', 'user.email', 'writer@local'])
  runGit(bookRoot, ['config', 'user.name', 'writer'])
  runGit(bookRoot, ['config', 'commit.gpgsign', 'false'])
  runGit(bookRoot, ['add', '-A'])
  runGit(bookRoot, ['commit', '-m', FIRST_COMMIT])
  return FIRST_COMMIT
}

function runGit(cwd: string, args: readonly string[]): void {
  const r = spawnSync('git', args, { cwd, encoding: 'utf-8', windowsHide: true })
  if (r.error) throw new Error(`git ${args[0]} failed:${r.error.message}`)
  if ((r.status ?? 1) !== 0) {
    throw new Error(`git ${args.join(' ')} failed:${(r.stderr ?? '').trim() || (r.stdout ?? '').trim() || 'Non-zero exit'}`)
  }
}
