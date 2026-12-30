export interface AnnouncedSave {
  readonly commit: 'saved' | 'not-required' | 'failed'
  readonly notification: 'delivered' | 'failed' | 'not-required'
}

export interface SaveToastSource {
  readonly draftBadge?: string
  readonly pendingDraftPath?: string | null
  readonly operationId: string
  readonly changed: boolean
  readonly previousPath: string
  readonly path: string
  readonly commit: AnnouncedSave['commit']
  readonly notification: AnnouncedSave['notification']
}

/** presswithAlreadyTipsStatusofdifferencegeneratetextcase,andReturnupdateafterofrecord.NonedifferencetimeInheritoriginalComeof Map. */
export function nextSaveToast(
  saved: SaveToastSource | undefined,
  announced: ReadonlyMap<string, AnnouncedSave>,
): { readonly text?: string; readonly announced: ReadonlyMap<string, AnnouncedSave> } {
  if (!saved) return { announced }
  const before = announced.get(saved.operationId)
  if (before && before.commit === saved.commit && before.notification === saved.notification) return { announced }
  const parts: string[] = []
  if (!before) {
    parts.push(saved.changed ? (saved.previousPath !== saved.path ? 'File saved · New manuscript has been generated' : 'File saved') : 'No changes to the document')
    if (saved.changed && saved.draftBadge === 'alternative draft') parts.push(saved.pendingDraftPath
      ? `alternative draft,Still in use pending review ${saved.pendingDraftPath.split('/').at(-1)}` : saved.pendingDraftPath === null ? 'Alternative manuscripts, there are currently no manuscripts waiting for review' : 'Alternative draft, not replacing the draft to be reviewed')
    if (saved.changed && saved.draftBadge === 'ManuscriptToBeReviewed') parts.push('Manuscripts currently awaiting review')
  }
  if (saved.commit === 'saved' && before?.commit !== 'saved') parts.push('Version has been submitted')
  if (saved.notification === 'delivered' && before?.notification !== 'delivered') parts.push('It has been handed over to the main control. Please see the dialogue for the processing result.')
  const next = new Map(announced)
  next.set(saved.operationId, { commit: saved.commit, notification: saved.notification })
  return parts.length ? { text: parts.join(' · '), announced: next } : { announced: next }
}
