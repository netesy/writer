/**
 * Check the project library registration agreement(Plug-in specifications §9).
 */

import type { ChapterKey, Finding, ChapterLengthCheck } from '@webnovel/core'

export interface CheckInput {
  readonly bookRoot: string
  readonly key: ChapterKey
  readonly ManuscriptToBeReviewed: string
  readonly DetailedOutline: string
  readonly ReviewNumber: string
  readonly MaterialVersion: string
  /** Actual registered package text, including source-labelled supplements. */
  readonly MaterialSection?: Readonly<Record<string, string>>
  readonly LengthCheck?: ChapterLengthCheck
}

export interface CheckModule {
  readonly Name_2: string
  readonly WhatToInterrogate: string
  readonly DependOnMaterial: readonly string[]
  /** 「Author"form=The author personally writes back the discovery item's channel,foreverNoAutomatically run,NoenterDefaultPlan,NocardCompletestate. */
  readonly ExecutionForm: 'deterministic code' | 'Isolator Agent' | 'Author'
  /** Isolator Agent form,Point to bearer persona/practice skill name(§11.1,Such as Chapter structure review). */
  readonly skill?: string
  readonly ScopeOfApplication: 'Chapter'
  /** Implementation of deterministic code forms;Isolator Agent form by the master Agent Arrange and distribute,None run. */
  run?(input: CheckInput): Finding[]
}

const registry = new Map<string, CheckModule>()

export function registerCheck(mod: CheckModule): void {
  registry.set(mod.Name_2, mod)
}

export function getCheck(name: string): CheckModule | undefined {
  return registry.get(name)
}

export function listChecks(): readonly CheckModule[] {
  return [...registry.values()]
}

export function resetChecks(): void {
  registry.clear()
}
