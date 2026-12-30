/**
 * Path verification before submission(invariant 8):book warehouse git Only keepbookartifact.
 * rejectreceiveknowledge baseText,Configurationdomain,AuthorlayermemoryWith book warehouseOutsidepath.
 */

import * as path from 'node:path'

const ALLOWED_TOP = new Set(['Finalize', 'outline', 'world book', 'ledger', 'book memory', 'work contract', 'Conception'])
const REJECT_TOP = new Set(['knowledge base', 'profiles', 'books', 'Draft area'])

export type CommitPathCheck =
  | { readonly ok: true; readonly relPath: string }
  | { readonly ok: false; readonly reason: string }

function toPosix(rel: string): string {
  return rel.split(/[\\/]/).join('/')
}

export function checkCommitPath(bookRoot: string, target: string): CommitPathCheck {
  if (path.isAbsolute(target) || /^[a-zA-Z]:/.test(target)) {
    const root = path.resolve(bookRoot)
    const abs = path.resolve(target)
    const rel = path.relative(root, abs)
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      return { ok: false, reason: 'The submission path exceeds the root of the repository and is rejected.' }
    }
    return checkCommitRelPath(toPosix(rel))
  }
  if (target.split(/[\\/]/).includes('..')) {
    return { ok: false, reason: 'The submitted path contains crossing segments and is rejected.' }
  }
  return checkCommitRelPath(toPosix(target))
}

export function checkCommitRelPath(relPath: string): CommitPathCheck {
  const p = toPosix(relPath).replace(/^\/+/, '')
  if (p === '' || p === '.') return { ok: false, reason: 'The submission path cannot be the book warehouse root' }
  if (p.split('/').includes('..')) return { ok: false, reason: 'The submitted path contains crossing segments and is rejected.' }
  const top = p.split('/')[0] ?? ''
  if (top === 'knowledge base' || p.startsWith('knowledge base/')) {
    return { ok: false, reason: 'The text of the knowledge base entry shall not be submitted for final submission' }
  }
  if (top === 'profiles' || p.startsWith('profiles/')) {
    return { ok: false, reason: 'The configuration domain path must not be entered into the book warehouse for submission.' }
  }
  if (REJECT_TOP.has(top) && top !== 'knowledge base' && top !== 'profiles') {
    return { ok: false, reason: `Path "${top}/"Not allowedenterFinalizeSubmit` }
  }
  if (!ALLOWED_TOP.has(top)) {
    return { ok: false, reason: `Path "${p}"Not the true source of this book, please refuse to submit."` }
  }
  return { ok: true, relPath: p }
}
