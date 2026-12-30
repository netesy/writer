/**
 * machine state JSON version discipline(mechanism B8):Must bring schemaVersion,encounterunknownThat isreject.
 */

import type { ReadResult } from './frontmatter'

export const MACHINE_SCHEMA_VERSION = 1
export const KNOWN_SCHEMA_VERSIONS = [MACHINE_SCHEMA_VERSION] as const

export type MachineRecord = Record<string, unknown> & { readonly schemaVersion: number }

export function isKnownSchemaVersion(version: number): boolean {
  return (KNOWN_SCHEMA_VERSIONS as readonly number[]).includes(version)
}

/** Analyze machine state JSON:illegal / Missing version / Unknown or does not match always parse-error,not silentaccept. */
export function parseMachineJson(text: string, expectedVersion: number): ReadResult<MachineRecord> {
  if (!isKnownSchemaVersion(expectedVersion)) {
    return { ok: false, reason: 'parse-error', detail: `unknown schemaVersion:${expectedVersion}. Please upgrade the plug-in before opening this book` }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text) as unknown
  } catch (err) {
    return { ok: false, reason: 'parse-error', detail: `JSON Parsing failed:${err instanceof Error ? err.message : String(err)}` }
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, reason: 'parse-error', detail: 'machine state JSON The top level must be an object' }
  }
  const obj = parsed as Record<string, unknown>
  if (!Object.prototype.hasOwnProperty.call(obj, 'schemaVersion')) {
    return { ok: false, reason: 'parse-error', detail: 'missing schemaVersion' }
  }
  const ver = obj['schemaVersion']
  if (typeof ver !== 'number' || !Number.isInteger(ver)) {
    return { ok: false, reason: 'parse-error', detail: `schemaVersion illegal:${String(ver)}` }
  }
  if (!isKnownSchemaVersion(ver)) {
    return { ok: false, reason: 'parse-error', detail: `unknown schemaVersion:${ver}. Please upgrade the plug-in before opening this book` }
  }
  if (ver !== expectedVersion) {
    return { ok: false, reason: 'parse-error', detail: `schemaVersion no match:Expectation ${expectedVersion},actual ${ver}` }
  }
  return { ok: true, data: obj as MachineRecord }
}

/** serialization:always write schemaVersion. */
export function serializeMachineJson(data: Readonly<Record<string, unknown>>, version: number): string {
  if (!isKnownSchemaVersion(version)) {
    throw new Error(`unknown schemaVersion:${version}. Please upgrade the plug-in before opening this book`)
  }
  const { schemaVersion: _ignored, ...rest } = data
  return JSON.stringify({ schemaVersion: version, ...rest })
}
