/** Display vocabulary only. These stages never schedule or authorize work. */
export const workflowStages = [
  { id: 'idea', label: 'Conceive', group: 'book', note: 'Gather ideas and decide what the book is going to be about.' },
  { id: 'design', label: 'settings', group: 'book', note: 'Setting the tone, characters and world of the work.' },
  { id: 'skeleton', label: 'Skeleton', group: 'book', note: 'Organize the main storyline and key turning points of the story.' },
  { id: 'volumes', label: 'DivideIntoVolumes', group: 'book', note: 'Arrange the goals and length of each volume.' },
  { id: 'volume', label: 'Outline', group: 'book', note: 'Plan the current volume and upcoming chapters.' },
  { id: 'volume-close', label: 'Tie at the end of the roll', group: 'book', note: 'Check end-of-volume status and confirm volume summary.' },
  { id: 'outline', label: 'DetailedOutline', group: 'chapter', note: 'Prepare and confirm the chapter outline.' },
  { id: 'materials', label: 'Prepare materials', group: 'chapter', note: 'Check and organize the writing materials for this chapter.' },
  { id: 'draft', label: 'writing', group: 'chapter', note: 'Complete the main text according to the outline and materials.' },
  { id: 'polish', label: 'Polish', group: 'chapter', note: 'Polish the text and retain the original meaning.' },
  { id: 'review', label: 'Review_2', group: 'chapter', note: 'Review this chapter and note any issues that need to be addressed.' },
  { id: 'revise', label: 'Revise the manuscript', group: 'chapter', note: 'Modify according to the confirmed opinions and re-read if necessary.' },
  { id: 'settle', label: 'precipitation', group: 'chapter', note: 'Organize summaries, clues and world books, and prepare a draft package to be finalized.' },
  { id: 'confirm', label: 'Finalize', group: 'chapter', note: 'Waiting for the author\'s decision and filing after approval. After completing this chapter, the next chapter will not automatically open.' },
] as const
export type WorkflowStage = typeof workflowStages[number]['id']
export type RunState = 'preparing' | 'running' | 'waiting' | 'success' | 'attention' | 'error' | 'stopped' | 'unknown'
export const runLabels: Record<RunState, string> = { preparing: 'In preparation', running: 'In progress', waiting: 'To be confirmed', success: 'Operation completed', attention: 'Pending', error: 'something went wrong', stopped: 'Interrupted', unknown: 'ToBeVerified' }
export const toolStages: Readonly<Record<string, WorkflowStage>> = {
  novel_create_book: 'idea', novel_update_contract: 'design', novel_confirm_worldbook_entry: 'design',
  novel_update_skeleton: 'skeleton', novel_update_volume_layout: 'volumes', novel_confirm_volume_outline: 'volume', novel_roll_window: 'volume',
  novel_new_outline_draft: 'outline', novel_confirm_outline: 'outline', novel_assemble_materials: 'materials',
  novel_import_draft: 'draft', novel_record_review_findings: 'review', novel_apply_revision: 'revise', novel_apply_revision_batch: 'revise',
  novel_prepare_pack: 'settle', novel_settle_chapter: 'confirm',
}
export interface WorkflowCall {
  id: string
  name: string
  stage?: WorkflowStage
  bookId?: string
  chapter?: number
  state: RunState
  started: number
  ended?: number
  summary: string
  failureCode?: string
  activationId?: string
  activationName?: string
  /** Receipt time bounds the initial activation; later resumes belong to other work. */
  receiptAt?: number
  role?: string
  settledAt?: number
  /** This call's lifecycle is independent of the parent turn. */
  background?: boolean
  lifecycleVerified?: boolean
}
export interface WorkflowView {
  available: boolean
  active: boolean
  syncing: boolean
  asOf: number
  calls: WorkflowCall[]
  otherActive: number
  waiting: boolean
}
export const recordOf = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
export const isStoppedError = (error: unknown): boolean => ['interrupted', 'ABORTED', 'ABORTED_BEFORE_DISPATCH', 'ASK_ABORTED'].includes(String(recordOf(error).code))

/** Request completion cannot cover an unchecked, partial or unstable maintenance result. */
export function maintenanceNeedsAttention(value: Record<string, unknown>): boolean {
  if (value.maintenance === 'draft-retention') return !['committed', 'already-committed', 'unchanged'].includes(String(value.state))
  if (!Object.hasOwn(value, 'BookWarehouseInspection') && !Object.hasOwn(value, 'ChapterOpeningAndVerification')) return false
  const inspection = recordOf(value.BookWarehouseInspection)
  if (inspection.Status !== 'checked' || inspection.Conclusion !== 'No known issues found' || recordOf(inspection.Snapshot).Stable !== true) return true
  if (!Array.isArray(inspection.UncheckedRange) || inspection.UncheckedRange.length > 0 || !Array.isArray(inspection.Question) || inspection.Question.length > 0) return true
  if (Object.hasOwn(value, 'ChapterOpeningAndVerification')) {
    const opening = recordOf(value.ChapterOpeningAndVerification)
    if (opening.Status !== 'Boundaries checked' || recordOf(opening.Snapshot).Stable !== true) return true
  }
  return Object.hasOwn(value, 'StatusReading') && recordOf(value.StatusReading).ok !== true
}

export function resultState(content: unknown, isError: unknown, error: unknown): Pick<WorkflowCall, 'state' | 'summary'> {
  if (isStoppedError(error)) return { state: 'stopped', summary: 'The operation has been interrupted, please check the existing results.' }
  if (isError === true) return { state: 'error', summary: 'The operation failed, please check the error details in the conversation.' }
  const parts = Array.isArray(content) ? content : []
  if (parts.length !== 1 || recordOf(parts[0]).type !== 'text') return { state: 'unknown', summary: 'The results have been returned and the completion status needs to be verified.' }
  let value: Record<string, unknown>
  try { value = recordOf(JSON.parse(String(recordOf(parts[0]).text))) } catch { return { state: 'unknown', summary: 'The results have been returned and the completion status needs to be verified.' } }
  if (typeof value.ok !== 'boolean') return { state: 'unknown', summary: 'The results have been returned and the completion status needs to be verified.' }
  if (!value.ok || value.commitState === 'failed') return { state: 'error', summary: 'The operation is not completed, please see the reason in the conversation.' }
  if (value.commitState !== undefined && !['committed', 'unchanged', 'not-required'].includes(String(value.commitState))) return { state: 'unknown', summary: 'Submit the results for verification.' }
  const pending = maintenanceNeedsAttention(value) || value.Complete === false || value.Approved === false || ['NumberToBeDisposed', 'NumberOfDisposalsToBeInherited', 'ModuleToBeWrittenBack', 'PendingDeviation', 'ToBeVerified', 'ContentIssues'].some(key => typeof value[key] === 'number' ? Number(value[key]) > 0 : Array.isArray(value[key]) && value[key].length > 0)
  return pending ? { state: 'attention', summary: 'This operation has returned and there are still matters to be processed.' } : { state: 'success', summary: 'The completion of this operation does not mean that the entire link has been completed.' }
}
