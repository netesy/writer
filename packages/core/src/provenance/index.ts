/**
 * Source and version(PRD §4.3 / Plug-in specifications §7):The query returns six-element source annotations;B4 distinguishno datawithQuery failed.
 */

import { parseDocument, type Frontmatter, type ReadResult } from '../repo/frontmatter'

export interface SourceAnnotation {
  readonly Entry: string
  readonly Fragment: string
  readonly Source_2: string
  readonly Version: string | number
  readonly Status: string
  readonly Integrity: string
}

export function annotate(a: SourceAnnotation): SourceAnnotation {
  return {
    Entry: a.Entry,
    Fragment: a.Fragment,
    Source_2: a.Source_2,
    Version: a.Version,
    Status: a.Status,
    Integrity: a.Integrity,
  }
}

export type QueryOutcome<T> =
  | { readonly ok: true; readonly data: T; readonly SourceAnnotation: SourceAnnotation }
  | { readonly ok: false; readonly reason: 'missing' | 'parse-error'; readonly detail: string; readonly SourceAnnotation: SourceAnnotation }

export function withProvenance<T>(
  r: ReadResult<T>,
  base: Pick<SourceAnnotation, 'Entry' | 'Fragment' | 'Source_2'> & Partial<Pick<SourceAnnotation, 'Version' | 'Status' | 'Integrity'>>,
): QueryOutcome<T> {
  const Integrity = base.Integrity ?? (r.ok ? 'complete' : r.reason === 'missing' ? 'None' : 'incomplete')
  const SourceAnnotation = annotate({
    Entry: base.Entry,
    Fragment: base.Fragment,
    Source_2: base.Source_2,
    Version: base.Version ?? '',
    Status: base.Status ?? '',
    Integrity,
  })
  if (r.ok) return { ok: true, data: r.data, SourceAnnotation }
  return { ok: false, reason: r.reason, detail: r.detail, SourceAnnotation }
}

export interface VersionProtocol {
  readonly Version: number
  readonly ParentVersion: number | null
  readonly GenerateModule: string
  readonly SourceSnapshot: unknown
}

export function extractVersionFields(fields: Readonly<Record<string, unknown>>): {
  readonly Version: number | null
  readonly ParentVersion: number | null
  readonly GenerateModule: string | null
  readonly SourceSnapshot: unknown
} {
  return {
    Version: typeof fields['Version'] === 'number' ? fields['Version'] : null,
    ParentVersion: typeof fields['ParentVersion'] === 'number' ? fields['ParentVersion'] : null,
    GenerateModule: typeof fields['GenerateModule'] === 'string' ? fields['GenerateModule'] : null,
    SourceSnapshot: fields['SourceSnapshot'] ?? null,
  }
}

export function applyVersionFields(
  fields: Readonly<Record<string, unknown>>,
  v: VersionProtocol,
): Record<string, unknown> {
  return {
    ...fields,
    Version: v.Version,
    ParentVersion: v.ParentVersion,
    GenerateModule: v.GenerateModule,
    SourceSnapshot: v.SourceSnapshot,
  }
}

export function versionFieldsFromDocument(text: string): ReadResult<ReturnType<typeof extractVersionFields>> {
  const r = parseDocument(text)
  if (!r.ok) return r
  return { ok: true, data: extractVersionFields(r.data.fields) }
}

export function initialVersion(GenerateModule: string, SourceSnapshot: unknown = null): VersionProtocol {
  return { Version: 1, ParentVersion: null, GenerateModule, SourceSnapshot }
}

/** new version = parent version + 1,andRecord parent version.NomentionsupplyAlreadyproduceoutartifactofheavywritemouth. */
export function bumpVersion(parentVersion: number, GenerateModule: string, SourceSnapshot: unknown = null): VersionProtocol {
  return { Version: parentVersion + 1, ParentVersion: parentVersion, GenerateModule, SourceSnapshot }
}

export function queryFrontmatter(
  text: string | null,
  base: Pick<SourceAnnotation, 'Entry' | 'Fragment' | 'Source_2'>,
): QueryOutcome<Frontmatter> {
  if (text === null) {
    return withProvenance({ ok: false, reason: 'missing', detail: 'no data' }, base)
  }
  return withProvenance(parseDocument(text), base)
}
