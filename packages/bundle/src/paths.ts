/**
 * Current book path analysis(PRD §4.7 / plugin-spec §12).
 *
 * Tool face does not close naked relative path--Only accept:
 *   1) `bookid:Relative path within the warehouse` compound(bookid Explicit marking)
 *   2) absolute path(Whether it fell into the book warehouse/Partitions are gated by paths gateFileAccess Judgment)
 * Model gives bare relative path(No book sign)Reject and report an error,NoGuess.
 */

import * as path from 'node:path'

export type ResolveTarget =
  | { readonly kind: 'absolute'; readonly abs: string }
  | { readonly kind: 'book-relative'; readonly bookId: string; readonly rel: string }
  | { readonly kind: 'bare-relative'; readonly detail: string }

/** parse input:absolute path / bookid:relative path / naked relative path(reject). */
export function parseBookPathInput(input: string): ResolveTarget {
  if (path.isAbsolute(input)) return { kind: 'absolute', abs: input }
  const idx = input.indexOf(':')
  if (idx > 0) {
    const bookId = input.slice(0, idx)
    const rel = input.slice(idx + 1)
    if (bookId !== '' && rel !== '') return { kind: 'book-relative', bookId, rel }
  }
  return { kind: 'bare-relative', detail: 'Naked relative paths rejected:pleasecarry bookid:Relative path within the warehouse or absolute path(PRD §4.7)' }
}

/** Sub-path determination(immutable,guard against ../ escape). */
function isSubOf(root: string, target: string): boolean {
  const rel = path.relative(root, target)
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel)
}

/**
 * parsetargetinputforAbsolute path within the warehouse.
 * - book-relative:root=rootOfBook(bookId),join must still be in the library,Otherwise reject(escape)
 * - absolute:Return directly(Access control and re-zoning)
 */
export function resolveToBookPath(
  rootOfBook: (bookId: string) => string | undefined,
  input: string,
): { readonly ok: true; readonly path: string } | { readonly ok: false; readonly reason: string } {
  const target = parseBookPathInput(input)
  if (target.kind === 'bare-relative') return { ok: false, reason: target.detail }
  if (target.kind === 'absolute') return { ok: true, path: target.abs }
  const bookRoot = rootOfBook(target.bookId)
  if (bookRoot === undefined) return { ok: false, reason: `Unknown books:${target.bookId}(bookid Must have been discovered in bookshelf scan)` }
  const abs = path.resolve(bookRoot, target.rel)
  if (!isSubOf(bookRoot, abs)) return { ok: false, reason: 'path escape book warehouse roots,reject(invariant 4)' }
  return { ok: true, path: abs }
}
