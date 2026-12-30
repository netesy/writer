/**
 * List of irreversible actions(Plug-in specifications §6):All scriptures ctx.userQuestions,modeltouchNoArriveJudgment channel.
 */

export const IRREVERSIBLE_KINDS = [
  'FinalizedAndArchived',
  'WorldBookEntriesCorrected',
  'MemoryIntoMemory',
  'CompensationForEatingBooks',
  'RuleSourceStatement',
  'KeepDraftForConfirmation',
] as const

export type IrreversibleKind = (typeof IRREVERSIBLE_KINDS)[number]

export function isIrreversibleKind(value: string): value is IrreversibleKind {
  return (IRREVERSIBLE_KINDS as readonly string[]).includes(value)
}
