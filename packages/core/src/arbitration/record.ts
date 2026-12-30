/**
 * Author decision record(Format specification §7.1):who / when / which version / what range + Kindwithdecide.
 */

import type { IrreversibleKind } from './kinds'
import { isIrreversibleKind } from './kinds'

export const DecisionWord = ['Approved', 'Returned', 'Confirmed'] as const
export type AdjudicationDecision = (typeof DecisionWord)[number]

export interface AuthorDecisionRecord {
  readonly Who: string
  readonly When: string
  readonly Version: string | number
  readonly Range: string
  readonly Kind: IrreversibleKind
  readonly Decide: AdjudicationDecision
}

export function serializeArbitration(record: AuthorDecisionRecord): Record<string, unknown> {
  return {
    Who: record.Who,
    When: record.When,
    Version: record.Version,
    Range: record.Range,
    Kind: record.Kind,
    Decide: record.Decide,
  }
}

export function parseArbitration(value: unknown): AuthorDecisionRecord | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
  const o = value as Record<string, unknown>
  const Who = o['Who']
  const When = o['When']
  const Version = o['Version']
  const Range = o['Range']
  const Kind = o['Kind']
  const Decide = o['Decide']
  if (typeof Who !== 'string' || Who === '') return null
  if (typeof When !== 'string' || When === '') return null
  if (!(typeof Version === 'string' || typeof Version === 'number')) return null
  if (typeof Range !== 'string' || Range === '') return null
  if (typeof Kind !== 'string' || !isIrreversibleKind(Kind)) return null
  if (Decide !== 'Approved' && Decide !== 'Returned' && Decide !== 'Confirmed') return null
  return { Who, When, Version, Range, Kind, Decide }
}

export function applyArbitrationField(
  fields: Readonly<Record<string, unknown>>,
  record: AuthorDecisionRecord,
): Record<string, unknown> {
  return { ...fields, AuthorSVerdict: serializeArbitration(record) }
}
