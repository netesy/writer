export interface DocumentFieldContract {
  readonly name: string
  readonly description: string
  readonly type: 'positive-integer' | 'single-line-text'
  readonly owner: 'system' | 'content'
}

export const DOCUMENT_FIELDS = {
  bookFormatVersion: {
    name: 'BookstoreFormatVersion', description: 'A version of the bookstore persistence format, not a content revision or machine protocol version',
    type: 'positive-integer', owner: 'system',
  },
  timelineEvent: {
    name: 'Event', description: 'Description of the event that actually occurred, not the name of the event entry or record chapter number',
    type: 'single-line-text', owner: 'content',
  },
  storyTime: {
    name: 'TimePoint', description: 'A relative or absolute point in the story of an event; unknown if not specified',
    type: 'single-line-text', owner: 'content', unknown: 'unknown',
  },
  timelineChapter: {
    name: 'ChapterNumber', description: 'The final chapter number that records the fact and is not used to infer the story point.',
    type: 'single-line-text', owner: 'system',
  },
  timelineSource: {
    name: 'Source_2', description: 'The final source of this precipitation is provided by the writer',
    type: 'single-line-text', owner: 'system',
  },
  timelineDecision: {
    name: 'RecordOfDecision', description: 'The author\'s decision record for this precipitation is provided by the writer',
    type: 'single-line-text', owner: 'system',
  },
} as const satisfies Readonly<Record<string, DocumentFieldContract & { readonly unknown?: string }>>

export const TIMELINE_FIELD_KEYS = [
  DOCUMENT_FIELDS.timelineEvent.name, DOCUMENT_FIELDS.storyTime.name, DOCUMENT_FIELDS.timelineChapter.name,
  DOCUMENT_FIELDS.timelineSource.name, DOCUMENT_FIELDS.timelineDecision.name,
] as const

export const WORLDBOOK_NATURES = ['Plan_2', 'Facts'] as const
export const WORLDBOOK_STATES = ['Confirmed', 'Tentative', 'LeaveBlank', 'Already a fact'] as const

/** Only evidenced design inputs; graph reader fallbacks are not writable synonyms. */
export const WORLDBOOK_INPUT_FIELDS = {
  Type: { description: 'entryType(Such as characters/rules/location);NewRequired,updateOmitReserve', requiredOnCreate: true, type: 'single-line-text', allowEmpty: false, owner: 'plan-content' },
  Nature: { description: 'plan/facts;NewRequiredandcan onlyforplan.BenToolsCreate onlyorModify plan,factsbyFinalized and archivedwrite,ModifygoCorrection/Eat books;updateOmitReserve', requiredOnCreate: true, type: 'single-line-text', allowEmpty: false, owner: 'plan-content', values: WORLDBOOK_NATURES },
  Status: { description: 'world book status:Confirmed/Tentative/Leave blank/Already a fact;NewRequired,updateOmitReserve', requiredOnCreate: true, type: 'single-line-text', allowEmpty: false, owner: 'plan-content', values: WORLDBOOK_STATES },
  Source_2: { description: 'planentrySource(Such as Dialogue and co-creation or Source citedOK);NewRequired,updateOmitReserve', requiredOnCreate: true, type: 'single-line-text', allowEmpty: false, owner: 'plan-content' },
  Alias: { description: 'Alias text; can be an empty string to indicate no alias, omit to retain the old value, and do not delete the field', requiredOnCreate: false, type: 'single-line-text', allowEmpty: true, owner: 'plan-content' },
  Text_2: { description: 'planfirst paragraphText(Markdown);OmitReserveold text,NewOmitUseTitle;Does not containsystemAppendthe factsegment', requiredOnCreate: false, type: 'markdown', allowEmpty: true, owner: 'plan-content' },
} as const

export function isDocumentFieldValue(field: DocumentFieldContract, value: unknown): boolean {
  return field.type === 'positive-integer'
    ? typeof value === 'number' && Number.isSafeInteger(value) && value > 0
    : typeof value === 'string' && value.trim().length > 0 && !/[\r\n]/.test(value)
}
