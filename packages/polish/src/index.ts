/* @webnovel/polish -- Behavior specifications see docs/book-format.md(single source of truth);This package only contains implementation */
export const pkg = '@webnovel/polish'

export { applyPolishRules, BANNED_OPENERS, type ApplyRulesResult, type PolishChange } from './rules'
export { checkFidelity, countCjk, extractHardCores, CJK_LOSS_LIMIT, type FidelityRisk } from './fidelity'
export { polishDraft, type PolishInput, type PolishResult } from './run'
