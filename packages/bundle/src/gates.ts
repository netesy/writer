/**
 * File tool access hook(Plug-in specifications §6 / §14.1 / Format specification §9).
 *
 * R20 Partition(M6 batch③Repair A2a/A2b + N5 Repair):Access control first analyzes the target and then determines the partition.--
 *   1) resolveToBookPath/parseBookPathInput parse input:Naked relative paths are rejected directly(A2a);
 *      bookid:Relative inside the warehouse → The absolute path of the bookstore;absolute path → Verification falls within the working range
 *   2) Determine partition ownership after analysis: `<Scope of work>/study room/` → writable(A2b,The study room is bounded by the study room);
 *      Path outside working scope → ask(N10: Confirmation of successive rights escalations);
 *      In the book warehouse → go core gateFileAccess(The draft area can be written/Final draft idea read only/true source writer only)
 *      + gateWriteDraft(N5: No manuscript can be written without confirming the detailed outline. invariant 1/6)
 * The judgment position is consistent with the writing position(Use absolute path to determine,No more relative path guessing).
 *
 * shell(bash/pwsh/terminal)Not within the scope of this access control--Known limitations,By sandbox+Credit guarantee
 * (M6 batch②record,see plugin-spec §6).
 */

import * as path from 'node:path'
import * as fs from 'node:fs'
import {
  gateFileAccess,
  assertWritableTargets,
  gateWriteDraft,
  isInsidePath,
  canonicalizePath,
  containingBookRoot,
  isFullyQualifiedPath,
  isMutatingFileTool,
  extractToolPaths,
  resolveInsideBook,
  type ToolCall,
  type PreToolDecision,
} from '@webnovel/core'
import { parseBookPathInput } from './paths'
import type { ToolCallParent, ToolHostTarget } from '@deepseek-ai/dsh-tools'
import type { HostToolStep } from './host-tools'

/** with reality dsh ToolExecution consumption intersection(narrow statement). */
export interface PreToolExec {
  readonly toolStep?: HostToolStep
  readonly parent?: ToolCallParent
  readonly callId?: string
  readonly name?: string
  readonly arguments?: unknown
  readonly agent?: { readonly id: string }
  readonly signal?: AbortSignal
  readonly host?: ToolHostTarget
}

/** with reality PreToolDecision permission/reject/Confirmintersection. */
export type PreToolDecisionLike = PreToolDecision

export interface GateDeps {
  readonly trustedNativeWrite?: (exec: PreToolExec) => boolean
  /** current bookid → shucanggen(bookid:relative pathparseuse). */
  readonly bookRootOfId: (bookId: string) => string | undefined
  /** absolute path → Location: Shucanggen(Provided by caller using bookshelf scan,Avoid circular dependencies). */
  readonly bookRootForAbs: (abs: string) => string | undefined
  /** work scope root(Used to determine study room zoning);Not installed undefined. */
  readonly workspaceRoot: () => string | undefined
  /** Resolve through the executing session's actual filesystem backend. */
  readonly resolveTarget?: (target: string, exec: PreToolExec) => Promise<string | undefined>
  readonly managedWorkspaces?: (exec?: PreToolExec) => readonly string[]
}

/**
 * to single agent scoped ctx RegisterFile access control.
 *
 * hand backNoteletter of salenumber(audit B2):`ctx.on` The original logout function returned was discarded -- bundle After uninstalling
 * The access control monitor is still hanging there agent on,ReinstallThat istwoportionaccess controltandem run.
 * None on Surface time fail-open Return undefined.
 */
export function attachFileGateToAgent(
  agentCtx: { readonly on?: (event: string, listener: (...args: never[]) => unknown) => unknown },
  deps: GateDeps,
): (() => void) | undefined {
  if (typeof agentCtx.on !== 'function') return undefined
  try {
    const listener = async (
      exec: PreToolExec | undefined,
      next: () => Promise<unknown>,
    ): Promise<unknown> => {
      if (exec === undefined || exec.agent === undefined) return next()
      if (deps.trustedNativeWrite?.(exec) === true) return next()
      const toolCall = normalizeToolCall(exec)
      if (toolCall === null) return next()
      const extracted = extractToolPaths(toolCall)
      if (!extracted.ok) {
        return { kind: 'deny', reason: extracted.reason }
      }
      if (extracted.paths.length === 0) return next() // Native schemas own malformed arguments or empty patch.
      const mutating = isMutatingFileTool(toolCall)
      const roots = managedRoots(deps, exec)
      for (const target of extracted.paths) {
        let absolute: string | undefined
        try {
          absolute = deps.resolveTarget ? await deps.resolveTarget(target, exec)
            : isFullyQualifiedPath(target) ? canonicalizePath(target)
              : deps.workspaceRoot() ? canonicalizePath(path.resolve(deps.workspaceRoot()!, target)) : undefined
        } catch (error) {
          return { kind: 'deny', reason: error instanceof Error ? error.message : String(error) }
        }
        if (!absolute || !isFullyQualifiedPath(absolute)) {
          if (toolCall.name === 'apply_patch') {
            return { kind: 'deny', reason: `apply_patch targetpathUnable to parseforManagedpath:${target}` }
          }
          continue
        }
        if (roots.some(root => inside(path.join(root, 'study room/Reference books'), absolute!))
          && /(?:^|[\\/])\.(?:analysis|webnovel)(?:[\\/]|$)/i.test(absolute)) {
          return { kind: 'deny', reason: 'The original managed text and machine status are only read by reference tools. Please use open books or fixed-point evidence to check back.' }
        }
        if (mutating) {
          const decision = decideTargetForFile(absolute, deps, exec)
          if (decision.kind !== 'allow') {
            return Promise.resolve(decision as PreToolDecisionLike as never)
          }
        }
      }
      return next()
    }
    const off = agentCtx.on('tools/pre-execute', listener as never)
    return () => { if (typeof off === 'function') (off as () => void)() }
  } catch {
    return undefined
  }
}

/** regularized as pure Tool surface(Take only name/arguments). */
function normalizeToolCall(exec: PreToolExec): ToolCall | null {
  const name = exec.name
  if (typeof name !== 'string' || name === '') return null
  const args = exec.arguments
  if (args === null || typeof args !== 'object' || Array.isArray(args)) return null
  return { name, arguments: args }
}

/**
 * The target can be written:Return PreToolDecision(allow | deny | ask).
 * A2a:Naked relative paths rejected; A2b:The study can be written; Outside the scope of work:ask (N10); Walking inside the book warehouse core Partition + Writing threshold (N5).
 */
export function decideTargetForFile(target: string, deps: GateDeps, exec?: PreToolExec): PreToolDecision {
  const ws = deps.workspaceRoot()
  const parsed = parseBookPathInput(target)
  if (parsed.kind !== 'book-relative') {
    const abs = parsed.kind === 'absolute' ? parsed.abs : ws ? path.resolve(ws, target) : undefined
    if (abs === undefined) return { kind: 'allow' }
    const bookRoot = deps.bookRootForAbs(abs) ?? containingBookRoot(abs)
    // Study partition:to Scope of work/study room Writable for boundaries(A2b)
    for (const root of managedRoots(deps, exec)) {
      if (!inside(path.join(root, 'study room'), abs)) continue
      if (inside(path.join(root, 'study room/Reference books'), abs)) return { kind: 'deny', reason: 'The reference library is maintained by the book splitting tool; to modify the mechanism, please save the version in the study editor' }
      if (fs.existsSync(path.join(root, 'study room/work contract/contract.md'))) return { kind: 'deny', reason: 'The shared directory overlaps with the bookstore and the shared write exemption is denied.' }
    }
    if (bookRoot === undefined) return { kind: 'allow' }
    return gateBookRoot(bookRoot, abs)
  }

  // book-relative: bookid → shucanggen → Partition in the book warehouse
  const bookRoot = deps.bookRootOfId(parsed.bookId)
  if (bookRoot === undefined) return { kind: 'deny', reason: `Unknown books:${parsed.bookId}.bookid Must have been discovered in Bookshelf Scan;pleasefirstcall novel_select_book Checklistid` }
  return gateBookRoot(bookRoot, parsed.rel)
}

function managedRoots(deps: GateDeps, exec?: PreToolExec): string[] {
  const root = deps.workspaceRoot()
  return [...new Set([...(root ? [root] : []), ...deps.managedWorkspaces?.(exec) ?? []])].filter(isFullyQualifiedPath)
}

/** Determination of zoning in the book warehouse:The draft area can be written(Leave only path shape verification,R1 Detailed outline after coding/Material status change report);Finalize/Conception read only;true source writer only. */
function gateBookRoot(bookRoot: string, target: string): PreToolDecision {
  const access = gateFileAccess(bookRoot, target)
  if (!access.allow) return { kind: 'deny', reason: access.reason }
  // Scratch area path shape check(R1 Drop the code:Details not confirmed/The material package cannot be written and changed to broadcast,No more rejection)
  const resolved = resolveInsideBook(bookRoot, target)
  if (!resolved.ok) return { kind: 'deny', reason: resolved.reason }
  const draft = gateWriteDraft(bookRoot, resolved.relPath)
  if (!draft.allow) return { kind: 'deny', reason: draft.reason }
  try { assertWritableTargets(bookRoot, [resolved.relPath]) } catch (error) {
    return { kind: 'deny', reason: error instanceof Error ? error.message : String(error) }
  }
  return { kind: 'allow' }
}

/** Sub-path determination(dsh Align batches at runtime:canonical Compare after transformation,junction/The drive letter case alias is no longer misjudged). */
function inside(root: string, target: string): boolean {
  return isInsidePath(root, target)
}
