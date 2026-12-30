/* @webnovel/review -- Behavior specifications see docs/book-format.md(single source of truth);This package only contains implementation */
export const pkg = '@webnovel/review'

export { makeFinding, type Finding } from './finding'
export { getCheck, listChecks, registerCheck, resetChecks, type CheckInput, type CheckModule } from './registry'
export {
  M0_REQUIRED_CHECKS,
  registerDefaultChecks,
  runCanonCheck,
  runTextNorm,
  findingId,
  SetupAndTimingCheck,
  SettingAndTimingCheckName,
  TextSpecificationCheck,
  TextSpecificationCheckName,
} from './checks'
export { computeReview, ingestFindings, planReview, recordAuthorFinding, runReview, type ReviewKey, type RunReviewResult, type ReviewProseStats } from './run'
