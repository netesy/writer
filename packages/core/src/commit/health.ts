/**
 * git health check(mechanism B6):The author does not face git Report an error.M0 Detection of merge in progress/rebasing with index lock.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'

export type GitHealth =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: string }

function exists(p: string): boolean {
  try { return fs.existsSync(p) } catch { return false }
}

/**
 * Analysis of Shucanggen gitdir.
 * In a regular warehouse `<root>/.git` is a directory;worktree Here it is a text that says `gitdir: <path>` files,
 * In progress status(MERGE_HEAD Wait)exists in the pointer directory rather than under the root `.git`.
 * Failure to distinguish between the two will result in the following three checks not being able to find files.,Return when you should stop the most ok.
 */
function resolveGitDir(root: string): string | undefined {
  const dotGit = path.join(root, '.git')
  let stat: fs.Stats
  try { stat = fs.statSync(dotGit) } catch { return undefined }
  if (stat.isDirectory()) return dotGit
  if (!stat.isFile()) return undefined
  let text: string
  try { text = fs.readFileSync(dotGit, 'utf-8') } catch { return undefined }
  const pointer = /^\s*gitdir:\s*(.+?)\s*$/m.exec(text)?.[1]
  if (pointer === undefined || pointer === '') return undefined
  // The pointer can be a relative path,pressshucanggenparse.
  const resolved = path.isAbsolute(pointer) ? pointer : path.resolve(root, pointer)
  return exists(resolved) ? resolved : undefined
}

/** Shucanggen must be git warehouse;In progressOperationorlockreject all. */
export function checkGitHealth(bookRoot: string): GitHealth {
  const root = path.resolve(bookRoot)
  if (/OneDrive|nut cloud/i.test(root)) {
    return { ok: false, reason: 'The book warehouse is located in the network disk synchronization directory and submission is refused. Please ask the author to move the book warehouse to an out-of-sync local directory.' }
  }
  const gitDir = resolveGitDir(root)
  if (gitDir === undefined) return { ok: false, reason: 'book warehouseShangnot initializedRepository,NonelawSubmit.pleaseAuthorinbook warehouseDirectoryrun git init' }
  if (exists(path.join(gitDir, 'MERGE_HEAD'))) return { ok: false, reason: 'The book warehouse is Git merge,rejectSubmittoHalf freeSubmit.pleaseAuthorfirstCompleteorputabandon thistimesmerge' }
  if (exists(path.join(gitDir, 'rebase-merge')) || exists(path.join(gitDir, 'rebase-apply'))) {
    return { ok: false, reason: 'The book warehouse is Git Rebase,rejectSubmittoHalf freeSubmit.pleaseAuthorfirstCompleteorputabandon thistimesRebase' }
  }
  if (exists(path.join(gitDir, 'index.lock'))) return { ok: false, reason: 'RepositoryLocked(savein .git/index.lock),rejectSubmit.pleaseWaitOthers Git OperationendafterTry again;NoOthers Git Operationtime,pleaseAuthorDeletethisaFile' }
  return { ok: true }
}
