import { runLabels, type RunState, type WorkflowCall, type WorkflowView } from '../study/workflow-types'

/** Display groups follow the approved Archify artwork; they never authorize or schedule work. */
export const workflowNodes = [
  { id: 'concept', label: 'Conceive project', note: 'The idea is explored, the author confirms it, then builds the book and selects the current work.' },
  { id: 'design', label: 'The work sets the tone', note: 'The contract, world book, skeleton, volumes and outline are confirmed by the author; it is allowed to be left blank in the future.' },
  { id: 'outline', label: 'Chapter details', note: 'Position this chapter from the recent window, report and confirm the details.' },
  { id: 'materials', label: 'Writing preparation', note: 'Read the true sources and materials, check for gaps; continue writing this chapter when it has been commissioned.' },
  { id: 'draft', label: 'draft · polish', note: 'AI first draftfirstFidelitypolish;AuthorManuscript to be revieweddirectreview,pressrequestTalentpolish.' },
  { id: 'review', label: 'comprehensive review', note: 'The review results must be applicable to the current draft, the write-backs must be complete, and the findings must be effectively dealt with before it can be passed.' },
  { id: 'revision', label: 'Modify text', note: 'The new draft will be implemented as authorized; the main text may be re-examined based on changes, and upstream changes will lead to separate proposals.' },
  { id: 'package', label: 'Prepare package · report', note: 'Check the seven candidates, text evidence and volume reconciliation, and then ask the author to make a decision after complete submission.' },
  { id: 'approval', label: 'AuthorSVerdict', note: 'Only answers that are actually pending are marked for confirmation. The author can approve the submission, return the manuscript, or adjust the candidate for deposition.' },
  { id: 'settled', label: 'FinalizedAndArchived', note: 'Displays the execution and results of the finalization tool; successful invocation does not alone prove completion of the entire chapter.' },
  { id: 'wait', label: 'This chapter is completed', note: 'The completion facts come from the book warehouse finalized records. This chapter will be stopped after it is archived, and new commissions are required for cross-chapters.' },
  { id: 'export', label: 'Export collection', note: 'Confirm the scope and new directory and then export the local Markdown withsource list.UniversalwritediskNoSpeculateforExportexecute.' },
  { id: 'volume', label: 'Tie at the end of the roll', note: 'Check the final draft, remaining matters and summary of the volume, and then entrust the planning of the next volume after confirmation.' },
] as const
export type WorkflowNodeId = typeof workflowNodes[number]['id']
export interface NodeActivity { id: WorkflowNodeId; state?: RunState; label?: string; activeCount: number }
export const inFlight = (call: WorkflowCall) => call.ended === undefined && ['running', 'preparing', 'waiting'].includes(call.state)

export function workflowNodeForCall(call: WorkflowCall): WorkflowNodeId | undefined {
  if (call.stage === 'confirm') return call.state === 'waiting' ? 'approval' : 'settled'
  const mapping: Partial<Record<NonNullable<WorkflowCall['stage']>, WorkflowNodeId>> = {
    idea: 'concept', design: 'design', skeleton: 'design', volumes: 'design', volume: 'design',
    outline: 'outline', materials: 'materials', draft: 'draft', polish: 'draft',
    review: 'review', revise: 'revision', settle: 'package', 'volume-close': 'volume',
  }
  return call.stage ? mapping[call.stage] : undefined
}
export function callsForNode(calls: readonly WorkflowCall[], id: WorkflowNodeId) {
  // The approval inspector retains the related call after the actual wait ends.
  return calls.filter(c => id === 'approval' ? c.stage === 'confirm' : workflowNodeForCall(c) === id)
}
export function workflowDisplay(value: WorkflowView | undefined, chapter: number, disconnected = false) {
  const live = Boolean(value?.available && value.active && !value.syncing && !disconnected)
  const calls = (value?.calls ?? []).filter(c => !chapter || c.chapter === chapter).map(c =>
    !live && inFlight(c) ? { ...c, state: 'unknown' as const, summary: 'The execution status needs to be verified.' } : c)
  const latest = (items: readonly WorkflowCall[]) => items.reduce<WorkflowCall | undefined>((a, b) => !a || b.started >= a.started ? b : a, undefined)
  const current = live ? latest(calls.filter(inFlight)) : undefined
  const nodes: NodeActivity[] = workflowNodes.map(node => {
    const matching = calls.filter(c => workflowNodeForCall(c) === node.id)
    const active = matching.filter(inFlight)
    const waiting = active.filter(c => c.state === 'waiting')
    const recent = latest(waiting.length ? waiting : active.length ? active : matching)
    return { id: node.id, state: recent?.state, label: recent ? (active.length > 1 ? active.length + ' item · ' : '') + runLabels[recent.state] : undefined, activeCount: active.length }
  })
  return { calls, current, currentNode: current && workflowNodeForCall(current), nodes }
}
