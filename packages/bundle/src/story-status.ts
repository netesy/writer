import {
  deriveDesign,
  diagnoseBookRuntime,
  listConfirmedEmpty,
  listResumable,
  renderStatusCard,
  scanDesign,
  scanDesignDetail,
  selectCurrentVolume,
} from '@webnovel/core'

/** Shared best-effort status projection, not evidence that maintenance checks passed. */
export function readStoryStatus(bookRoot: string) {
  const selection = selectCurrentVolume(bookRoot)
  const derived = deriveDesign(scanDesign(bookRoot, selection.kind === 'active' ? selection.Volume : selection.kind === 'planning' ? selection.PlanningVolume : 1))
  const ConfirmedNoContent = listConfirmedEmpty(scanDesignDetail(bookRoot))
  const design = ConfirmedNoContent.length === 0 ? derived : { ...derived, ConfirmedNoContent }
  const chapters = listResumable(bookRoot).map((r) => ({
    key: r.key,
    Suggestions: r.derived.Suggestions,
    FactualItem: r.derived.FactualItem,
    OverlayMark: r.derived.OverlayMark,
    statusCard: renderStatusCard(bookRoot, r.key),
    ...(r.facts.AuditRecordHash === undefined ? {} : { AuditRecordHash: r.facts.AuditRecordHash }),
  }))
  const ShucangDiagnosis = diagnoseBookRuntime(bookRoot)
  return { design, chapters, ...(ShucangDiagnosis.length === 0 ? {} : { ShucangDiagnosis }) }
}
