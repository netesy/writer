import type { ToolCallPhaseProps } from '@deepseek-ai/dsh-client-ui-tool/client'
import { isStoppedError, maintenanceNeedsAttention } from '../study/workflow-types'

export const novelToolTitles: Readonly<Record<string, string>> = {
  novel_reference_source: 'management reference novel', novel_reference_analyze: 'Gradual dismantling of novels',
  novel_reference_query: 'Find reference mechanism', novel_reference_report: 'Save the results of opening the book',
  novel_select_book: 'Select work', novel_create_book: 'create work', novel_update_contract: 'Update work contract',
  novel_get_story_status: 'Check writing status', novel_search_finalized: 'Retrieve final draft', novel_index_manage: 'Manage search index',
  novel_check_book: 'Check the library', novel_begin_chapter: 'Check before opening chapter',
  novel_preview_draft_retention: 'Preview draft and save it', novel_confirm_draft_retention: 'Confirm the draft and keep it on file',
  novel_prepare_pack: 'Prepare final package', novel_settle_chapter: 'FinalizedAndArchived', novel_new_outline_draft: 'Prepare draft outline',
  novel_confirm_outline: 'Confirm outline', novel_update_skeleton: 'Update story skeleton', novel_update_volume_layout: 'Update volume layout',
  novel_roll_window: 'Update recent window', novel_confirm_worldbook_entry: 'confirm world book', novel_confirm_volume_outline: 'Confirm the outline',
  novel_assemble_materials: 'Assemble writing materials', novel_apply_revision: 'Apply revision', novel_apply_revision_batch: 'Apply batch revision',
  novel_import_draft: 'Import draft', novel_record_review_findings: 'Record review results', novel_record_proposal: 'Record proposal',
  novel_resolve_proposal: 'disposal proposal', novel_apply_retcon: 'Apply book eating compensation', novel_record_memory: 'record memory',
  novel_note_pending: 'Record to-do items', novel_get_book_progress: 'Check the progress of your work',
  novel_editor_suggest: 'Submit editorial suggestions',
}

export interface NovelResultModel {
  state: 'preparing' | 'running' | 'success' | 'attention' | 'error' | 'stopped' | 'unknown'
  label: string
  summary: string
  facts: readonly { label: string; value: string }[]
  raw: string
  args: string
  report?: string
}

const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown): string | undefined => typeof value === 'string' && value.trim() ? value : undefined

/** Read only the frozen result, never infer current book state from a historical call. */
export function novelResultModel(props: ToolCallPhaseProps): NovelResultModel {
  const base = { facts: [], raw: '', args: '' }
  if (props.phase === 'preparing') return { ...base, state: 'preparing', label: 'In preparation', summary: 'Preparing call parameters' }
  if (props.phase === 'start') return { ...base, args: props.block.argsRaw, state: 'running', label: 'In progress', summary: 'Wait for the result of this operation to be returned' }
  const block = props.block
  const raw = block.content.map(item => item.type === 'text' ? item.text : JSON.stringify(item, null, 2)).join('\n')
  const result: NovelResultModel = { ...base, raw, args: block.call?.argsRaw ?? '', state: 'unknown', label: 'ToBeVerified', summary: 'Result format is not recognized, please view original details' }
  // Runtime failure always wins, even if a partial result contains ok:true.
  if (isStoppedError(block.error)) return { ...result, state: 'stopped', label: 'Interrupted', summary: 'The operation has been interrupted; please verify the results produced before continuing.' }
  if (block.isError) return { ...result, state: 'error', label: 'Execution exception', summary: 'Please check the error details and check the results before deciding whether to try again' }
  if (block.content.length !== 1 || block.content[0]?.type !== 'text') return result
  let value: unknown
  try { value = JSON.parse(raw) } catch { return result }
  if (!object(value) || typeof value.ok !== 'boolean') return result
  if (value.maintenance === 'draft-retention') return draftRetentionResultModel(result, value)
  if (!value.ok || value.commitState === 'failed') return { ...result, state: 'error', label: 'Not completed', summary: text(value.reason) ?? text(value.message) ?? 'This operation is not completed, please check the details' }
  const facts: { label: string; value: string }[] = []
  if (value.scope === 'book' || value.scope === 'author') facts.push({ label: 'memory ownership', value: value.scope === 'book' ? 'book' : 'Author' })
  if (typeof value.changed === 'boolean') facts.push({ label: 'File', value: value.changed ? 'updated' : 'No change' })
  for (const [key, label] of [['bookName', 'works'], ['bookId', 'book ID'], ['Volume', 'CurrentVolume'], ['PlanningVolume', 'planning target volume']] as const) {
    if (typeof value[key] === 'string' || typeof value[key] === 'number') facts.push({ label, value: String(value[key]) })
  }
  let pending = false
  const inspection = object(value.BookWarehouseInspection) ? value.BookWarehouseInspection : undefined
  const opening = object(value.ChapterOpeningAndVerification) ? value.ChapterOpeningAndVerification : undefined
  if (opening && text(opening.Status)) facts.push({ label: 'ChapterOpeningAndVerification', value: opening.Status as string })
  if (inspection && text(inspection.Status)) facts.push({ label: 'BookWarehouseInspection', value: inspection.Status as string })
  if (inspection && text(inspection.Conclusion)) facts.push({ label: 'Test conclusion', value: inspection.Conclusion as string })
  if (inspection && Array.isArray(inspection.UncheckedRange)) facts.push({ label: 'Items not inspected', value: String(inspection.UncheckedRange.length) })
  if (opening && Array.isArray(opening.Tips) && opening.Tips.length) facts.push({ label: 'Tips for opening a chapter and keeping records', value: String(opening.Tips.length) })
  if (inspection && Array.isArray(inspection.Tips) && inspection.Tips.length) facts.push({ label: 'Tips for keeping files in the bookstore', value: String(inspection.Tips.length) })
  pending ||= maintenanceNeedsAttention(value)
  if (typeof value.verifiedBatches === 'number') facts.push({ label: 'Verified batch', value: String(value.verifiedBatches) })
  if (typeof value.fullBookComplete === 'boolean') facts.push({ label: 'Reporting scope', value: value.fullBookComplete ? 'Full text readable' : 'partial disassembly' })
  if (typeof value.selectedRangeComplete === 'boolean') facts.push({ label: 'Selected range', value: value.selectedRangeComplete ? 'Completed' : 'Not yet completed' })
  if (Array.isArray(value.issues) && value.issues.length) { pending = true; facts.push({ label: 'Issues to be checked', value: String(value.issues.length) }) }
  for (const key of ['NumberToBeDisposed', 'NumberOfDisposalsToBeInherited', 'ModuleToBeWrittenBack', 'PendingDeviation', 'ToBeVerified', 'SuspectedSpaceOccupancyAwaitsVerification', 'ContentIssues']) {
    const item = value[key]
    const count = Array.isArray(item) ? item.length : typeof item === 'number' && Number.isFinite(item) && item >= 0 ? item : undefined
    if (count !== undefined) { facts.push({ label: key, value: String(count) }); if (count > 0) pending = true }
  }
  if (object(value.design)) {
    if (text(value.design.Suggestions)) facts.push({ label: 'Design suggestions', value: value.design.Suggestions as string })
    for (const key of ['ConfirmedNoContent', 'ContentIssues']) {
      const issues = value.design[key]
      if (Array.isArray(issues) && issues.length > 0) { pending = true; facts.push({ label: key, value: String(issues.length) }) }
    }
  }
  if (typeof value.Complete === 'boolean') facts.push({ label: 'Module writeback', value: value.Complete ? 'Write back all' : 'Not all written back yet' })
  if (typeof value.Approved === 'boolean') facts.push({ label: 'Review', value: value.Approved ? 'Pass' : 'Not passed yet' })
  pending ||= value.Complete === false || value.Approved === false
  const commitLabels: Record<string, string> = { committed: 'Submitted', unchanged: 'No changes, no need to resubmit', 'not-required': 'No need to submit' }
  if (typeof value.commitState === 'string') {
    if (!commitLabels[value.commitState]) return result
    facts.push({ label: 'Submit', value: commitLabels[value.commitState]! })
  }
  return { ...result, facts, ...(text(value.Rendering) ? { report: value.Rendering as string } : {}), state: pending ? 'attention' : 'success', label: pending ? 'Pending items' : inspection ? 'Check completed' : value.commitState === 'unchanged' ? 'No change' : 'Operation successful',
    summary: text(value.reason) ?? text(value.message) ?? (pending ? 'This operation has returned, there are still things to check' : 'This operation has been completed and can be expanded to view the results.'),
  }
}

function draftRetentionResultModel(base: NovelResultModel, value: Record<string, unknown>): NovelResultModel {
  const facts: { label: string; value: string }[] = []
  for (const [key, label] of [['bookId', 'book ID'], ['operationId', 'OperationNumber'], ['commit', 'Submit']] as const) {
    if (text(value[key])) facts.push({ label, value: value[key] as string })
  }
  if (object(value.chapter) && text(value.chapter.ChapterName)) facts.push({ label: 'Chapter_2', value: String(value.chapter.ChapterName) })
  if (object(value.manifest)) {
    if (text(value.manifest.sourceDraft)) facts.push({ label: 'SourceManuscript', value: value.manifest.sourceDraft as string })
    if (Array.isArray(value.manifest.files)) facts.push({ label: 'Filed artifacts', value: String(value.manifest.files.length) })
  }
  for (const [key, label] of [['issues', 'blocker'], ['notices', 'File reminder']] as const) {
    if (Array.isArray(value[key])) facts.push({ label, value: String(value[key].length) })
  }
  const state = text(value.state)
  if (!value.ok) return { ...base, facts, state: 'error', label: state === 'written-pending-commit' ? 'Written to be submitted' : 'Not completed', summary: text(value.reason) ?? 'This filing confirmation has not been completed, please check the current evidence.' }
  const labels: Readonly<Record<string, { state: NovelResultModel['state']; label: string; summary: string }>> = {
    ready: { state: 'attention', label: value.action === 'resume' ? 'Pending approval for renewal' : 'To be confirmed and kept on file', summary: 'This list has been listed, waiting for the author\'s confirmation. These artifacts are only for the historical record of this chapter.' },
    unchanged: { state: 'success', label: 'There is documented evidence', summary: 'The archived evidence in this chapter has been verified and does not require repeated confirmation or new submission.' },
    committed: { state: 'success', label: 'File confirmation has been submitted', summary: 'The current archive list and final metadata for this chapter have been submitted.' },
    'already-committed': { state: 'success', label: 'Original submission verified', summary: 'The original file has been submitted in a credible manner, and there is no duplicate writing this time.' },
    'written-pending-commit': { state: 'error', label: 'Written to be submitted', summary: 'The file confirmation has been written, but the submission has not yet been completed. Preview again and perform the original operation.' },
  }
  return state !== undefined && labels[state] ? { ...base, facts, ...labels[state]! } : { ...base, facts }
}

export type EditorDecisionLabel = 'accepted' | 'rejected' | 'reopened' | 'cancelled' | 'expired'
export type EditorIntentLabel = 'polish' | 'expand' | 'condense' | 'review' | 'continue' | 'custom'

export interface EditorSuggestionOverlay {
  decision?: EditorDecisionLabel
  intent?: EditorIntentLabel
}

const DECISION_LABEL: Record<EditorDecisionLabel, string> = {
  accepted: 'Adopted', rejected: 'Rejected', reopened: 'Adoption withdrawn', cancelled: 'Canceled', expired: 'Expired',
}
const AUTHOR_SUCCESS = 'has been sent to the editor, and the author will decide whether to adopt it.'
const DECISION_SUMMARY: Record<EditorDecisionLabel, string> = {
  accepted: 'The author has adopted this suggestion', rejected: 'The author has rejected this suggestion', reopened: 'The author has withdrawn the acceptance',
  cancelled: 'The author has canceled this request', expired: 'This request has expired',
}
/** Author-facing lines for the four model-facing failure reasons. Anything else stays generic. */
const AUTHOR_FAILURE: Readonly<Record<string, string>> = {
  'Unknown request number; only requests from the study editor can be responded to with this tool.': 'Unknown number',
  'The author has canceled this request, stopped processing, and should not rewrite the file.': 'The author has canceled',
  'This request has already been replied to; it will be reissued when the author requires a new version.': 'Already handed back',
  'This request has been closed and no result has been returned; it will be reinitiated when the author needs a new version, and the file should not be rewritten.': 'The request has been completed and has not been returned.',
}
const AUTHOR_FAILURE_GENERIC = 'No editorial suggestions were submitted this time'
const INTENT_LABEL: Record<EditorIntentLabel, string> = {
  polish: 'Polish', expand: 'Expand', condense: 'Streamline', review: 'Review_2', continue: 'ContinueWriting', custom: 'ChangeAsRequired',
}
const KIND_LABEL: Record<string, string> = { replace: 'Replacement suggestions', insert: 'ContinueWriting', comments: 'Review comments', none: 'No changes required' }

function parsed(raw: string): Record<string, unknown> | undefined {
  if (!raw.trim()) return undefined
  try {
    const value: unknown = JSON.parse(raw)
    return object(value) ? value : undefined
  } catch { return undefined }
}

export function editorRequestId(props: ToolCallPhaseProps): string | undefined {
  if (props.phase === 'preparing') return undefined
  const args = parsed(props.phase === 'start' ? props.block.argsRaw : props.block.call?.argsRaw ?? '')
  const fromArgs = text(args?.requestId)
  if (fromArgs) return fromArgs
  if (props.phase !== 'result') return undefined
  const raw = props.block.content.map(item => item.type === 'text' ? item.text : '').join('\n')
  return text(parsed(raw)?.requestId)
}

/** Frozen tool output, plus the author's decision only while this page still has it. A refresh passes no overlay. */
export function editorSuggestionModel(props: ToolCallPhaseProps, overlay?: EditorSuggestionOverlay): NovelResultModel {
  const base = { facts: [] as { label: string; value: string }[], raw: '', args: '' }
  const requestId = editorRequestId(props)
  const argsRaw = props.phase === 'preparing' ? '' : props.phase === 'start' ? props.block.argsRaw : props.block.call?.argsRaw ?? ''
  const args = parsed(argsRaw)
  const facts: { label: string; value: string }[] = []
  if (requestId) facts.push({ label: 'No', value: '#' + requestId })
  const kind = text(args?.kind)
  const kindLabel = kind ? KIND_LABEL[kind] : undefined
  if (kindLabel) facts.push({ label: 'Type', value: kindLabel })
  const intentLabel = overlay?.intent ? INTENT_LABEL[overlay.intent] : undefined
  if (intentLabel) facts.push({ label: 'intention', value: intentLabel })
  const note = text(args?.note)
  if (note) facts.push({ label: 'Description_2', value: note })
  const decisionLabel = overlay?.decision ? DECISION_LABEL[overlay.decision] : undefined
  if (decisionLabel) facts.push({ label: 'Author decides', value: decisionLabel })
  if (props.phase === 'preparing') return { ...base, state: 'preparing', label: 'In preparation', summary: 'Preparing call parameters' }
  if (props.phase === 'start') return { ...base, facts, args: argsRaw, state: 'running', label: 'In progress', summary: 'Waiting for the suggestion to be returned to the editor' }
  const block = props.block
  const raw = block.content.map(item => item.type === 'text' ? item.text : JSON.stringify(item, null, 2)).join('\n')
  const result: NovelResultModel = { ...base, facts, raw, args: argsRaw, state: 'unknown', label: 'ToBeVerified', summary: 'Result format is not recognized, please view original details' }
  if (isStoppedError(block.error)) return { ...result, state: 'stopped', label: 'Interrupted', summary: 'The operation has been interrupted; please verify the results produced before continuing.' }
  if (block.isError) return { ...result, state: 'error', label: 'Execution exception', summary: 'Please check the error details and check the results before deciding whether to try again' }
  if (block.content.length !== 1 || block.content[0]?.type !== 'text') return result
  const value = parsed(raw)
  if (!value || typeof value.ok !== 'boolean') return result
  if (!value.ok) {
    const reason = text(value.reason)
    return { ...result, state: 'error', label: 'Not completed', summary: (reason && AUTHOR_FAILURE[reason]) ?? AUTHOR_FAILURE_GENERIC }
  }
  return {
    ...result, state: 'success', label: 'returned',
    summary: (overlay?.decision && DECISION_SUMMARY[overlay.decision]) || AUTHOR_SUCCESS,
  }
}
