export const skills = ['novel-director', 'novel-inspiration', 'novel-design', 'novel-outline', 'novel-drafting', 'novel-review', 'novel-polish', 'novel-revision', 'novel-settle', 'novel-export', 'novel-analyze', 'novel-maintenance']
/** Dispatch references must travel with the skills that consume them. */
export const referenceDocs = [
  'skills/novel-analyze/procedures/import-coverage.md',
  'skills/novel-analyze/procedures/fact-extraction.md',
  'skills/novel-analyze/procedures/mechanism-inspiration.md',
  'skills/novel-review/bases/full-review.md',
  'skills/novel-review/bases/chapter-structure-review.md',
  'skills/novel-review/bases/character-relationship-review.md',
  'skills/novel-review/bases/plot-causality-review.md',
  'skills/novel-review/bases/information-disclosure-review.md',
  'skills/novel-review/bases/threads-foreshadowing-review.md',
  'skills/novel-review/bases/pacing-tension-review.md',
  'skills/novel-review/bases/reader-commitment-review.md',
  'skills/novel-review/bases/style-expression-review.md',
  'skills/novel-polish/procedures/1-expression-cleanup.md',
  'skills/novel-polish/procedures/2-rhythm-and-reinvention.md',
  'skills/novel-polish/procedures/3-platform-format.md',
  'skills/novel-revision/bases/revision-charter.md',
  'skills/novel-settle/bases/settlement-reconciliation.md',
  'skills/novel-maintenance/reference/store-format-cheat-sheet.md',
]
export const thinScripts = [
  ['skills/novel-drafting/scripts/check-word-count.mjs', 'draftLengthCli'],
  ['skills/novel-review/scripts/deterministic-check.mjs', 'runChecksCli'],
  ['skills/novel-design/scripts/impact-analysis.mjs', 'analyzeImpactCli'],
  ['skills/novel-outline/scripts/impact-analysis.mjs', 'analyzeImpactCli'],
  ['skills/novel-outline/scripts/material-preparation.mjs', 'materialsCli'],
  ['skills/novel-settle/scripts/settlement-pack.mjs', 'packCli'],
  ['skills/novel-settle/scripts/volume-summary-candidates.mjs', 'volumeSummaryCli'],
  ['skills/novel-export/scripts/minimal-export.mjs', 'exportCli'],
]
