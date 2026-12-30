/**
 * Lead Machine Field Contract(Format specification §5.2):embedding point,Expected redemption range,abandonedtimeofReason for giving up.
 *
 * Precipitate and write these three items in the candidate starting field area into `### Text` Previous system field area;readsideOnly recognize system area.
 * Lines with the same name in the text belong to the author's original text,neither stripping,alsoNowhenField.
 */

import { CLUE_FIELDS } from '../repo/ledger-field-contract'
import { canonicalFieldName } from '../repo/field-labels'

export { CLUE_FIELDS } from '../repo/ledger-field-contract'

/** ledger field row:Can contain column characters,full widthorhalf sizeriskNo..readsideparsewithcluesBeginningFieldidentifyshare. */
export const FIELD_RE = /^\s*(?:[-*]\s*)?([^::]+)[::]\s*(.*?)\s*$/

export interface LeadingField {
  readonly field: string
  readonly value: string
  /** inincomingOKin arraydownmark. */
  readonly index: number
}

/** Continuous field rows at the beginning:Empty lines do not interrupt,encounterArriveNo.oneOKOtherscontentThat isStop. */
export function leadingFields(lines: readonly string[], fields: readonly string[]): LeadingField[] {
  const found: LeadingField[] = []
  for (const [index, line] of lines.entries()) {
    if (line.trim() === '') continue
    const match = FIELD_RE.exec(line)
    const rawField = match?.[1]?.trim()
    if (match === null || rawField === undefined) break
    const field = canonicalFieldName(rawField)
    if (!fields.includes(field)) break
    found.push({ field, value: match[2]!, index })
  }
  return found
}
