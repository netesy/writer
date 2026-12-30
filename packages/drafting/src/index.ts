/* @webnovel/drafting -- Behavior specifications see docs/book-format.md(single source of truth);This package only contains implementation */
export const pkg = '@webnovel/drafting'

export { loadDraftContext, type DraftContext } from './context'
export {
  importAuthorDraft,
  listDrafts,
  selectDraft,
  writeDraft,
  type DraftInfo,
  type ImportAuthorDraftInput,
  type ImportAuthorDraftResult,
  type WriteDraftInput,
  type WriteDraftResult,
} from './write'
