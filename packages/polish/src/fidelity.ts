/**
 * Fidelity check:Hard constraints must still appear;CJK deleteminusNot allowedpassedBig.
 */

import { classifyHardConstraint, hardConstraintCore, parseOutline, type HardConstraintRule } from '@webnovel/core'

export const CJK_LOSS_LIMIT = 0.2

export interface FidelityRisk {
  readonly kind: 'Missing hard constraints' | 'hard constraint violation' | 'RequiresReview' | 'CJKDelete too much'
  readonly detail: string
}

export function countCjk(text: string): number {
  const m = text.match(/[\u3400-\u9fff]/g)
  return m === null ? 0 : m.length
}

export function extractHardCores(outlineText: string): readonly string[] {
  return parseOutline(outlineText).constraints
    .filter((c) => c.mark === 'Hard')
    .map((c) => hardConstraintCore(c.line))
    .filter((s) => s !== '')
}

export function checkFidelity(input: {
  readonly draft: string
  readonly polished: string
  readonly outlineText: string
}): readonly FidelityRisk[] {
  const risks: FidelityRisk[] = []
  for (const hit of parseOutline(input.outlineText).constraints.filter((c) => c.mark === 'Hard')) {
    const rule: HardConstraintRule = classifyHardConstraint(hit.line)
    if (rule.kind === 'RequiresReview') {
      // Fidelity cannot establish a semantic violation. Leave the prose
      // eligible for the normal review lane, where the semantic reviewer can
      // inspect it, instead of manufacturing a polish failure.
      continue
    } else if (rule.kind === 'appear' && !input.polished.includes(rule.term)) {
      risks.push({ kind: 'Missing hard constraints', detail: rule.term })
    } else if (rule.kind === 'prohibited' && input.polished.includes(rule.term)) {
      risks.push({ kind: 'hard constraint violation', detail: rule.term })
    }
  }
  const before = countCjk(input.draft)
  const after = countCjk(input.polished)
  if (before > 0 && (before - after) / before > CJK_LOSS_LIMIT) {
    risks.push({ kind: 'CJKDelete too much', detail: `${before}→${after}` })
  }
  return risks
}
