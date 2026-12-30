/**
 * frontmatter Parsing and serialization(Format specification §7 Common fields;mechanism B3/B4/B5/B9).
 *
 * - B3:Common field order--Writer preserves stable key order,Extension fields sorted by code point
 * - B4:downgrade explicit tag--ReadResult distinguish「no data"with「Read failedincomplete"
 * - B5:Fool-proof analysis--Parsing failure is thrown with details,Do not swallow silently;Title/The content remains original
 * - B9:Fool-proof dialect--Stable key order and unified full-width punctuation style for serialization
 */

import { parse as yamlParse, stringify as yamlStringify } from 'yaml'

export type ReadResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly reason: 'missing' | 'parse-error'; readonly detail: string }

export interface Frontmatter {
  readonly fields: Readonly<Record<string, unknown>>
  readonly body: string
}

const FM_OPEN = '---'
const FM_CLOSE = '---'

/** parse「---\n...\n---\nText"Structure;None frontmatter returns an empty fieldset when(legal). */
export function parseDocument(text: string): ReadResult<Frontmatter> {
  const lineNormalized = text.replace(/\r\n/g, '\n')
  const normalized = lineNormalized.startsWith(`\uFEFF${FM_OPEN}\n`) ? lineNormalized.slice(1) : lineNormalized
  if (!normalized.startsWith(FM_OPEN + '\n')) {
    return { ok: true, data: { fields: {}, body: normalized } }
  }
  const closeIdx = normalized.indexOf(`\n${FM_CLOSE}\n`, FM_OPEN.length)
  if (closeIdx < 0) {
    return { ok: false, reason: 'parse-error', detail: 'frontmatter not closed(missing end ---)' }
  }
  const fmText = normalized.slice(FM_OPEN.length + 1, closeIdx)
  const body = normalized.slice(closeIdx + FM_CLOSE.length + 2)
  let fields: Record<string, unknown>
  try {
    // The only runtime dependency of the core:frontmatter That is YAML(Format specification §7)
    const parsed = yamlParse(fmText) as unknown
    if (parsed === null || parsed === undefined) fields = {}
    else if (typeof parsed === 'object' && !Array.isArray(parsed)) {
      fields = parsed as Record<string, unknown>
    } else {
      return { ok: false, reason: 'parse-error', detail: 'frontmatter The top level must be a key-value map' }
    }
  } catch (err) {
    return { ok: false, reason: 'parse-error', detail: `YAML Parsing failed:${err instanceof Error ? err.message : String(err)}` }
  }
  return { ok: true, data: { fields, body } }
}

/** serialization:Stable bond order(definition order priority)+empty frontmatter Omit(B9 Stable output). */
export function serializeDocument(fields: Readonly<Record<string, unknown>>, body: string, keyOrder?: readonly string[]): string {
  const order = keyOrder ?? COMMON_FIELD_KEYS
  const keys = [...Object.keys(fields)]
  keys.sort((a, b) => {
    const ia = order.indexOf(a)
    const ib = order.indexOf(b)
    if (ia >= 0 && ib >= 0) return ia - ib
    if (ia >= 0) return -1
    if (ib >= 0) return 1
    return a < b ? -1 : a > b ? 1 : 0 // Code point order,certainty(B9)
  })
  const ordered: Record<string, unknown> = {}
  for (const k of keys) ordered[k] = fields[k]
  const fmText = keys.length === 0 ? '' : yamlStringify(ordered).trimEnd()
  const bodyNorm = body.replace(/\r\n/g, '\n').replace(/\n+$/, '')
  return fmText === '' ? `${bodyNorm}\n` : `${FM_OPEN}\n${fmText}\n${FM_CLOSE}\n${bodyNorm}\n`
}

/** Common field keys(Format specification §7.1,12 item)--stableprefaceBottomseat. */
export const COMMON_FIELD_KEYS = [
  'Identity', 'Version', 'ParentVersion', 'GenerateModule', 'SourceSnapshot', 'Scope',
  'Status', 'AuthorSVerdict', 'ScopeOfInfluence', 'WriteRange', 'RecoveryInformation', 'SourceCited',
] as const

/** Reading result assistance:forced distinction missing with parse-error(B4). */
export function unwrap<T>(r: ReadResult<T>, what: string): T {
  if (r.ok) return r.data
  if (r.reason === 'missing') throw new Error(`${what}:File does not exist(no data,NotRead failed)`)
  throw new Error(`${what}:Parsing failed--${r.detail}.FilecontentNocomplete,Not allowedasfactsUse;pleasefirstRepairthisaFileof frontmatter`)
}
