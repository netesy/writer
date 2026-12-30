/**
 * Single file atomic replacement and multi-file recoverable batches(mechanism B1).
 *
 * - Path verification(with B2 connect):Reject absolute paths with `..` segment,Don't cross the roots of Shucang
 * - three-stage:Write all to temporary files → Back up existing target → Unified name change and implementation
 * - Check the entire old batch before rolling back/newfingerprint;external modificationconflictReservebackupandrejectcontinue
 * - Temporary files are created in**The directory where the target file is located**(F6,2026-09-05):renameSync Only within the same file system
 *   Atomic takes effect--System temporary directory(C disk)With book warehouse(D disk)When crossing the market rename Can throw EXDEV;Create in the same directory
 *   Temporary files are naturally on the same disk,AbnormalreturnrollwithResidueclearreasonalsofunctionatsameDirectory.
 */

import { withBookLock, withBookLockAsync } from './lock'
import { recoverTransactions, runTransaction, type OperationProvenance } from './transaction'
import { relPathProblem } from './rel-path'

export interface FileOp {
  readonly relPath: string
  readonly content: string
}

export interface AtomicWriteOptions {
  readonly provenance?: OperationProvenance
}

function assertRelPath(relPath: string): void {
  const problem = relPathProblem(relPath)
  if (problem === 'absolute') throw new Error(`Atomic write rejects absolute path: "${relPath}". Please use the relative path in the book warehouse instead`)
  if (problem === 'traversal') throw new Error(`Atomic write rejects path traversal: "${relPath}"ContainsYes ...Please use insteadIn the book warehouseofrelative path`)
}

/** Acquire the write boundary and recover interrupted work before any reads. */
export function withBookWrite<T>(root: string, operation: () => T, provenance?: OperationProvenance): T {
  return withBookLock(root, () => {
    recoverTransactions(root)
    return operation()
  }, provenance)
}

export function withBookWriteAsync<T>(root: string, operation: () => Promise<T>, provenance?: OperationProvenance): Promise<T> {
  return withBookLockAsync(root, async () => {
    recoverTransactions(root)
    return operation()
  }, provenance)
}

/** Share the same boundary across synchronous domain writers without changing their signatures. */
export function bookWriter<Args extends unknown[], Result>(
  writer: (root: string, ...args: Args) => Result,
): (root: string, ...args: Args) => Result {
  return (root, ...args) => withBookWrite(root, () => writer(root, ...args))
}

/** Batch replacement with crash recovery; conflicts retain their recovery evidence. */
export function writeBatchAtomic(root: string, ops: readonly FileOp[], options: AtomicWriteOptions = {}): void {
  for (const op of ops) assertRelPath(op.relPath)
  if (ops.length === 0) return
  withBookLock(root, () => {
    // runTransaction recovers first and blocks only targets of conflicting batches.
    try {
      runTransaction(root, ops, options)
    } catch (err) {
      throw new Error(`Atomic write failed:${err instanceof Error ? err.message : String(err)}`, { cause: err })
    }
  }, options.provenance === undefined
    ? { targets: ops.map((op) => op.relPath) }
    : { ...options.provenance, targets: ops.map((op) => op.relPath) })
}

/** Single file atomic write(Special case of batch writing). */
export function writeFileAtomic(root: string, relPath: string, content: string, options: AtomicWriteOptions = {}): void {
  writeBatchAtomic(root, [{ relPath, content }], options)
}
