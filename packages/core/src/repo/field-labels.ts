/** Map human-readable on-disk field labels (and identifier label aliases) to canonical field keys. */
const CANONICAL: Readonly<Record<string, string>> = {
  name: 'Name_2', name2: 'Name_2', title: 'Title_2', title2: 'Title_2',
  source: 'Source_2', source2: 'Source_2', text: 'Text_2', text2: 'Text_2',
  chapter: 'Chapter_2', chapter2: 'Chapter_2', reason: 'Reason_2', reason2: 'Reason_2',
  description: 'Description_2', description2: 'Description_2',
  plansource: 'PlanSource', actuallandingpoint: 'ActualLandingPoint',
  recordofdecision: 'RecordOfDecision', rulingrecord: 'RecordOfDecision', adjudicationrecord: 'RecordOfDecision', recordofadjudication: 'RecordOfDecision',
  embeddingpoint: 'EmbeddingPoint', buriedpoint: 'EmbeddingPoint',
  expectedredemptionrange: 'ExpectedRedemptionRange', expectedredemptioninterval: 'ExpectedRedemptionRange',
  reasonforgivingup: 'ReasonForGivingUp', reasonforabandonment: 'ReasonForGivingUp',
  event: 'Event', time: 'TimePoint', timepoint: 'TimePoint', chapternumber: 'ChapterNumber',
  type: 'Type', status: 'Status', nature: 'Nature', alias: 'Alias', class: 'Class',
}

export function canonicalFieldName(raw: string): string {
  const key = raw.trim().toLowerCase().replace(/[\s_-]+/g, '')
  return CANONICAL[key] ?? raw.trim()
}

/** Natural labels used when writing structured fields back to the book repository. */
export const LEDGER_FIELD_LABELS: Readonly<Record<string, string>> = {
  Name_2: 'Name', Type: 'Type', Status: 'Status', PlanSource: 'Plan source',
  ActualLandingPoint: 'Actual landing point', Source_2: 'Source', RecordOfDecision: 'Ruling Record',
  EmbeddingPoint: 'embedding point', ExpectedRedemptionRange: 'Expected redemption range',
  ReasonForGivingUp: 'Reason for giving up',
}

export const TIMELINE_FIELD_LABELS: Readonly<Record<string, string>> = {
  Event: 'Event', TimePoint: 'Time', ChapterNumber: 'Chapter number',
  Source_2: 'Source', RecordOfDecision: 'record of decision',
}
