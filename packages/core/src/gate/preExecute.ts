/**
 * tools/pre-execute pure strategy(Plug-in specifications §6):Release of non-rewritten tools;rewriteFileToolsfirstpathaccess controlAgainWriting threshold.
 * Missing path/Unresolvable will always be rejected.(fail-closed).
 */

import { gateFileAccess } from './paths'
import type { PreToolDecision, ToolCall } from './types'
import { gateWriteDraft } from './writeDraft'

const MUTATING_FILE_TOOLS = new Set(['write', 'edit', 'str_replace_editor', 'apply_patch'])
const STR_REPLACE_MUTATING = new Set(['create', 'str_replace', 'insert'])
const PATCH_BEGIN = '*** Begin Patch'
const PATCH_END = '*** End Patch'
const PATCH_ADD = '*** Add File: '
const PATCH_DELETE = '*** Delete File: '
const PATCH_UPDATE = '*** Update File: '
const PATCH_MOVE = '*** Move to: '
const PATCH_EOF = '*** End of File'
const PATCH_WS = /\p{White_Space}/u

function trimPatch(value: string): string {
  let start = 0
  while (start < value.length && PATCH_WS.test(value.charAt(start))) start++
  return trimPatchEnd(value.slice(start))
}

function trimPatchEnd(value: string): string {
  let end = value.length
  while (end > 0 && PATCH_WS.test(value.charAt(end - 1))) end--
  return value.slice(0, end)
}

/**
 * parse Codex / DSH `apply_patch` patchtextinplaceYessourcepathwithmovetargetpath.
 * follow `@deepseek-ai/dsh-fs-patch` parserules;Abnormal formatorMissingpathtime fail-closed Return ok:false.
 */
export function extractApplyPatchPaths(patch: string): { readonly ok: true; readonly paths: readonly string[] } | { readonly ok: false; readonly reason: string } {
  let lines = trimPatch(patch).split(/\r?\n/u)
  if (lines.length >= 4 && ['<<EOF', "<<'EOF'", '<<"EOF"'].includes(lines[0]!) && lines.at(-1)!.endsWith('EOF')) {
    lines = lines.slice(1, -1)
  }
  if (lines.length < 2 || trimPatch(lines[0]!) !== PATCH_BEGIN || trimPatch(lines.at(-1)!) !== PATCH_END) {
    return { ok: false, reason: 'apply_patch patchmissinglegaloffromStopmark,rejectwrite' }
  }
  const normalized = lines.map((line, index) => (index < lines.length - 1 ? line.replace(/\r$/u, '') : line))
  const paths: string[] = []
  let mode: 'none' | 'add' | 'delete' | 'update' = 'none'
  let updateHunk: 'none' | 'empty' | 'nonempty' = 'none'
  let updateSawMove = false
  let updateAfterEof = false
  let ended = false
  const addTarget = (raw: string): boolean => {
    if (raw === '' || trimPatch(raw) === '') return false
    // strictgridReservebeforeguideemptywhite,with @deepseek-ai/dsh-fs-patch/src/parse.ts Alignment,avoidaccess controlwithexecutedeviceparsedifference.
    paths.push(raw)
    return true
  }
  const finishUpdate = (): boolean => mode !== 'update' || updateHunk === 'nonempty'
  for (let index = 1; index < normalized.length; index++) {
    const line = normalized[index]!
    const isLast = index === normalized.length - 1
    const header = mode === 'update' && !isLast ? trimPatchEnd(line) : trimPatch(line)
    if (ended && !isLast) {
      if (trimPatch(line) !== '') return { ok: false, reason: 'apply_patch endmarkaftersaveinMuchsurpluscontent,rejectwrite' }
      continue
    }
    if (header === PATCH_END) {
      if (!finishUpdate()) return { ok: false, reason: 'apply_patch updateOperationmissingvalidchangeblock,rejectwrite' }
      ended = true
      mode = 'none'
    } else if (header.startsWith(PATCH_ADD)) {
      if (!finishUpdate()) return { ok: false, reason: 'apply_patch updateOperationmissingvalidchangeblock,rejectwrite' }
      if (!addTarget(header.slice(PATCH_ADD.length))) return { ok: false, reason: 'apply_patch Add File missingtargetpath,rejectwrite' }
      mode = 'add'
    } else if (header.startsWith(PATCH_DELETE)) {
      if (!finishUpdate()) return { ok: false, reason: 'apply_patch updateOperationmissingvalidchangeblock,rejectwrite' }
      if (!addTarget(header.slice(PATCH_DELETE.length))) return { ok: false, reason: 'apply_patch Delete File missingtargetpath,rejectwrite' }
      mode = 'delete'
    } else if (header.startsWith(PATCH_UPDATE)) {
      if (!finishUpdate()) return { ok: false, reason: 'apply_patch updateOperationmissingvalidchangeblock,rejectwrite' }
      if (!addTarget(header.slice(PATCH_UPDATE.length))) return { ok: false, reason: 'apply_patch Update File missingtargetpath,rejectwrite' }
      mode = 'update'
      updateHunk = 'none'
      updateSawMove = false
      updateAfterEof = false
    } else if (paths.length === 0 && header.startsWith('*** Environment ID:')) {
      return { ok: false, reason: 'apply_patch Not supported Environment ID head,rejectwrite' }
    } else if (mode === 'add' && line.startsWith('+')) {
      continue
    } else if (mode === 'update') {
      const text = trimPatchEnd(line)
      const isMarker = text === '@@' || text.startsWith('@@ ')
      if (updateAfterEof) {
        if (text === '') continue
        if (!isMarker) return { ok: false, reason: 'apply_patch End of File aftermissingnewofchangeBig head,rejectwrite' }
      }
      if (updateHunk === 'none' && !updateSawMove && text.startsWith(PATCH_MOVE)) {
        if (!addTarget(text.slice(PATCH_MOVE.length))) return { ok: false, reason: 'apply_patch Move to missingtargetpath,rejectwrite' }
        updateSawMove = true
      } else if (isMarker) {
        if (updateHunk === 'empty') return { ok: false, reason: 'apply_patch saveinemptychangeblock,rejectwrite' }
        updateHunk = 'empty'
        updateAfterEof = false
      } else if (text === PATCH_EOF) {
        if (updateHunk === 'empty') return { ok: false, reason: 'apply_patch saveinemptychangeblock,rejectwrite' }
        if (updateHunk === 'nonempty') updateAfterEof = true
      } else if (line === '' || line.startsWith(' ') || line.startsWith('+') || line.startsWith('-')) {
        updateHunk = 'nonempty'
      } else {
        return { ok: false, reason: 'apply_patch updateblockInvalid format,rejectwrite' }
      }
    } else {
      return { ok: false, reason: 'apply_patch OperationheadInvalid,rejectwrite' }
    }
  }
  if (!ended) return { ok: false, reason: 'apply_patch patchNot yetCorrectend,rejectwrite' }
  return { ok: true, paths: [...new Set(paths)] }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function stringField(obj: Record<string, unknown> | null, key: string): string | null {
  if (!obj) return null
  const v = obj[key]
  return typeof v === 'string' && v !== '' ? v : null
}

export function isMutatingFileTool(exec: ToolCall): boolean {
  if (!MUTATING_FILE_TOOLS.has(exec.name)) return false
  if (exec.name !== 'str_replace_editor') return true
  const cmd = stringField(asRecord(exec.arguments), 'command')
  if (cmd === 'view') return false
  if (cmd === null) return true
  return STR_REPLACE_MUTATING.has(cmd) || cmd !== 'view'
}

export function extractToolPath(exec: ToolCall): string | null {
  const args = asRecord(exec.arguments)
  if (exec.name === 'read' || exec.name === 'write' || exec.name === 'edit') return stringField(args, 'file_path')
  if (exec.name === 'str_replace_editor') return stringField(args, 'path')
  return null
}

export function extractToolPaths(exec: ToolCall): { readonly ok: true; readonly paths: readonly string[] } | { readonly ok: false; readonly reason: string } {
  if (exec.name === 'apply_patch') {
    const args = asRecord(exec.arguments)
    const raw = args?.['input']
    if (typeof raw !== 'string') return { ok: false, reason: 'apply_patch missingYesparseofpatchtext,rejectwrite' }
    return extractApplyPatchPaths(raw)
  }
  const single = extractToolPath(exec)
  return { ok: true, paths: single === null ? [] : [single] }
}

export function decidePreExecute(bookRoot: string, exec: ToolCall): PreToolDecision {
  if (!isMutatingFileTool(exec)) return { kind: 'allow' }
  const extracted = extractToolPaths(exec)
  if (!extracted.ok) return { kind: 'deny', reason: extracted.reason }
  if (extracted.paths.length === 0) {
    if (exec.name === 'apply_patch') return { kind: 'allow' }
    return { kind: 'deny', reason: 'The file tool lacks a resolvable path and refuses to write. Please give the target file path in the parameter' }
  }
  for (const target of extracted.paths) {
    const access = gateFileAccess(bookRoot, target)
    if (!access.allow) return { kind: 'deny', reason: access.reason }
    const draft = gateWriteDraft(bookRoot, access.relPath)
    if (!draft.allow) return { kind: 'deny', reason: draft.reason }
  }
  return { kind: 'allow' }
}
