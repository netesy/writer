/**
 * File Tool Path Access Control(Plug-in specifications §14 / Format specification §11 invariant 4/5).
 * The draft area can be written;Finalize/Conception read only;The resttrue sourceonlyBook storage writerwritable.
 */

import * as path from 'node:path'
import { canonicalizePath } from './canonical'
import type { FileAccessDecision } from './types'

export function toPosixRel(rel: string): string {
  return rel.split(/[\\/]/).join('/')
}

/** Parse the target path relative to the library root;escapeorCross the linereject all.
 *  dsh Align batches at runtime(2026-09-06):Both sides first canonical ization--junction/symlink Alias,
 *  Drive letter caseVariants,`\\?\` formNoMisjudgment againescape. */
export function resolveInsideBook(bookRoot: string, target: string):
  | { readonly ok: true; readonly relPath: string }
  | { readonly ok: false; readonly reason: string } {
  const root = canonicalizePath(bookRoot)
  const abs = canonicalizePath(path.isAbsolute(target) ? target : path.resolve(bookRoot, target))
  const rel = path.relative(root, abs)
  if (rel === '') return { ok: false, reason: 'Rewriting the book itself is prohibited' }
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    return { ok: false, reason: 'Path escapes bookstore root, refuses to write' }
  }
  return { ok: true, relPath: toPosixRel(rel) }
}

export function classifyRelPath(relPath: string): 'Draft area' | 'Finalize' | 'Conception' | 'true source' {
  const p = toPosixRel(relPath)
  if (p === 'Draft area' || p.startsWith('Draft area/')) return 'Draft area'
  if (p === 'Finalize' || p.startsWith('Finalize/')) return 'Finalize'
  if (p === 'Conception' || p.startsWith('Conception/')) return 'Conception'
  return 'true source'
}

/** Given the bookstore root and target path,JudgmentFileToolsYesNowrite. */
export function gateFileAccess(bookRoot: string, target: string): FileAccessDecision {
  const resolved = resolveInsideBook(bookRoot, target)
  if (!resolved.ok) return { allow: false, reason: resolved.reason, zone: 'escape' }
  const zone = classifyRelPath(resolved.relPath)
  // Missing paths have no realpath yet. Windows still treats case and trailing
  // dots/spaces as aliases, including when an internal directory is first made.
  const protectedPath = process.platform === 'win32'
    ? resolved.relPath.split('/').map(part => part.replace(/[. ]+$/, '').toLowerCase()).join('/')
    : resolved.relPath
  if (/^Draft area\/\.(archive-receipts|maintenance-receipts|author-edits)(?:\/|$)/.test(protectedPath)) {
    return { allow: false, zone, relPath: resolved.relPath, reason: 'Operation receipts are maintained by the workbench and may not be modified by the documentation tool. When you need to process receipts, please report the situation to the author' }
  }
  if (zone === 'Draft area') return { allow: true, zone, relPath: resolved.relPath }
  if (zone === 'Finalize') {
    return { allow: false, reason: 'Finalization area read only,prohibiteduseFileToolsrewrite.wantModifyFinalizedofChapter,pleasegoCompensation for eating books(novel_apply_retcon),andGet it firstAuthor approval', zone, relPath: resolved.relPath }
  }
  if (zone === 'Conception') {
    return { allow: false, reason: 'Idea snapshot is read-only after creating the book,prohibitedrewrite.wanttunewholeworksdirection,pleaseuse novel_update_contract Modify work contract', zone, relPath: resolved.relPath }
  }
  return {
    allow: false,
    reason: `This file belongs to the true source area and can only be written by special tools. File tools cannot rewrite it.${trueSourceTool(resolved.relPath)}`,
    zone,
    relPath: resolved.relPath,
  }
}

/** True source areaFileCorrespondofspecial tools(rejectFileTool writingtimegivenNext step). */
export function trueSourceTool(relPath: string): string {
  const rules: ReadonlyArray<readonly [RegExp, string]> = [
    [/^work contract\//, 'novel_update_contract'],
    [/^outline\/Story skeleton\.md$/, 'novel_update_skeleton'],
    [/^outline\/Volume layout\.md$/, 'novel_update_volume_layout'],
    [/^outline\/Volume planning\/[^/]+\/recent window\.md$/, 'novel_roll_window'],
    [/^outline\/Volume planning\/[^/]+\/Chapter details\//, 'novel_new_outline_draft and novel_confirm_outline'],
    [/^outline\/Volume planning\/[^/]+\/Chapter summary\//, 'novel_apply_retcon(CorrectionAlreadyChapter summary);SummaryMissingtimepleaseAuthorfirstCheckbackup,NocanuseoutlineToolssupplementwrite'],
    [/^outline\/Volume planning\/[^/]+\/(outline|planning timeline|Volume summary)\.md$/, 'novel_confirm_volume_outline'],
    [/^world book\//, 'novel_confirm_worldbook_entry(Setplanentry);AlreadyFilefact correctiongo novel_apply_retcon'],
    [/^ledger\//, 'novel_settle_chapter(Newprecipitation);AlreadyFileentryCorrectiongo novel_apply_retcon'],
    [/^book memory\//, 'novel_record_memory(bookrange);FinalizecandidateFollow novel_settle_chapter precipitation'],
  ]
  const tool = rules.find(([pattern]) => pattern.test(relPath))?.[1]
  return tool === undefined ? 'Please use the corresponding special tool instead.' : `Please use instead ${tool}.`
}
