/** Current ledger metadata; historical format detectors keep their own frozen keys. */
export const LEDGER_FIELD_KEYS = ['Name_2', 'Type', 'Status', 'PlanSource', 'ActualLandingPoint', 'Source_2', 'RecordOfDecision'] as const
export const CLUE_FIELDS = ['EmbeddingPoint', 'ExpectedRedemptionRange', 'ReasonForGivingUp'] as const

export const LEDGER_STATES = ['In progress', 'Cashed', 'ended', 'Abandoned'] as const
export const CLUE_STATES = ['Buried', 'Shown', 'Received', 'abandoned'] as const
export const ACTIVE_CLUE_STATES = ['Buried', 'Shown'] as const satisfies readonly (typeof CLUE_STATES)[number][]

export type LedgerField = (typeof LEDGER_FIELD_KEYS)[number]
export type ClueField = (typeof CLUE_FIELDS)[number]

/** Candidate rules do not make historical readers require these fields. */
export const LEDGER_FIELD_RULES = {
  Name_2: { owner: 'heading', candidate: 'optional-match-heading', empty: 'use-heading' },
  Type: { owner: 'classification', candidate: 'optional-match-classification', empty: 'use-classification' },
  Status: { owner: 'candidate', candidate: 'required-domain-state', empty: 'reject' },
  PlanSource: { owner: 'candidate', candidate: 'required-text', empty: 'reject' },
  ActualLandingPoint: { owner: 'settlement', candidate: 'overwritten', empty: 'use-approved-chapter' },
  Source_2: { owner: 'settlement', candidate: 'overwritten', empty: 'use-approved-source' },
  RecordOfDecision: { owner: 'settlement', candidate: 'overwritten', empty: 'use-approved-decision' },
} as const satisfies Readonly<Record<LedgerField, { readonly owner: string; readonly candidate: string; readonly empty: string }>>

export const CLUE_FIELD_RULES = {
  EmbeddingPoint: { owner: 'candidate', candidate: 'required-text', empty: 'reject' },
  ExpectedRedemptionRange: { owner: 'candidate', candidate: 'required-text', empty: 'reject' },
  ReasonForGivingUp: { owner: 'candidate', candidate: 'required-when-abandoned', empty: 'allowed-unless-abandoned' },
} as const satisfies Readonly<Record<ClueField, { readonly owner: string; readonly candidate: string; readonly empty: string }>>
