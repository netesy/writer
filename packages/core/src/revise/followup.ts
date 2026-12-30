/**
 * Follow-up scope report(M1 The whole chain of revision design §4):by「New text+Confirm details+currentAudit records"pure functionCalculate,
 * Not called runReview / polish.Hard constraint review failedwritereport,Not blockingsave;formalConclusionhand overafterofreview.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import type { ChapterKey } from '../derive/scan'
import { classifyHardConstraint, parseOutline } from '../outline/parse'
import { paths } from '../repo/paths'
import type { ReviewRecord } from '../evidence/record'

export interface FollowupReport {
  /** Hard constraint review failed:Class miss occurs/Constraint lines that prohibit class hits(Categories that require review are not included in this list). */
  readonly HardConstraintReviewFailed: readonly string[]
  /** F1:Semantic class hard constraints--Deterministic code cannot be determined,Requires semantic reading. */
  readonly RequiresSemanticReading: readonly string[]
  /** currentrecordinsidestill「Pending"ofDiscovery(NomoveDispose,Report only). */
  readonly StillPending: readonly {
    readonly DiscoveryNumber: string
    readonly ModuleName: string
    readonly SuggestedReturnNode: string | null
  }[]
  /** of items still pending Suggestion Review Module/Suggested return node returnandoutofRecommended to run againset(module name). */
  readonly RecommendedToRunAgain: readonly string[]
}

function readText(root: string, rel: string): string | null {
  try {
    return fs.readFileSync(path.join(root, rel), 'utf-8')
  } catch {
    return null
  }
}

export function followupReport(
  bookRoot: string,
  key: Pick<ChapterKey, 'Volume' | 'Chapter' | 'ChapterName'>,
  NewText: string,
  record: ReviewRecord | null,
): FollowupReport {
  // Hard constraint review(F1 contract):Determine one by one according to the classifier--Class miss occurs/Disable class hit inclusion failure;
  // The deterministic code that needs to be reviewed cannot be determined.,Semantic review of single columns
  const HardConstraintReviewFailed: string[] = []
  const RequiresSemanticReading: string[] = []
  const DetailedOutline_2 = readText(bookRoot, paths.ConfirmDetails(key.Volume, key.Chapter, key.ChapterName))
  if (DetailedOutline_2 !== null) {
    const parsed = parseOutline(DetailedOutline_2)
    for (const c of parsed.constraints) {
      if (c.mark !== 'Hard') continue
      const rule = classifyHardConstraint(c.line)
      if (rule.kind === 'appear' && !NewText.includes(rule.term)) HardConstraintReviewFailed.push(c.line)
      if (rule.kind === 'prohibited' && NewText.includes(rule.term)) HardConstraintReviewFailed.push(c.line)
      if (rule.kind === 'RequiresReview') RequiresSemanticReading.push(rule.Source)
    }
  }

  const StillPending = (record?.Question ?? [])
    .filter((p) => p.DispositionStatus === 'Pending')
    .map((p) => ({
      DiscoveryNumber: p.DiscoveryNumber,
      ModuleName: p.ModuleName,
      SuggestedReturnNode: p.SuggestedReturnNode ?? null,
    }))

  const RecommendedToRunAgain = new Set<string>()
  for (const p of (record?.Question ?? [])) {
    if (p.DispositionStatus !== 'Pending') continue
    const from = (p as { readonly SuggestionReviewModule?: string }).SuggestionReviewModule
    if (from && from.trim() !== '') RecommendedToRunAgain.add(from.trim())
    if (p.SuggestedReturnNode && p.SuggestedReturnNode !== 'Revise the manuscript') RecommendedToRunAgain.add(p.SuggestedReturnNode)
  }

  return { HardConstraintReviewFailed, RequiresSemanticReading, StillPending, RecommendedToRunAgain: [...RecommendedToRunAgain] }
}
