import * as fs from 'node:fs'
import * as path from 'node:path'
import { DOCUMENT_FIELDS, isDocumentFieldValue } from './document-fields'
import { parseDocument } from './frontmatter'
import { paths } from './paths'

export const BOOK_FORMAT_VERSION_FIELD = DOCUMENT_FIELDS.bookFormatVersion.name
export const CURRENT_BOOK_FORMAT_VERSION = 1

export type BookFormatVersionResult =
  | { readonly ok: true; readonly version: typeof CURRENT_BOOK_FORMAT_VERSION }
  | { readonly ok: false; readonly kind: 'unversioned' | 'invalid-format' | 'unsupported-version' | 'missing' | 'read-error'; readonly reason: string; readonly version?: number }

/** Identifies only the format marker; success is not a whole-book health check. */
export function parseBookFormatVersion(text: string): BookFormatVersionResult {
  const parsed = parseDocument(text)
  if (!parsed.ok) return { ok: false, kind: 'invalid-format', reason: `The work contract cannot be parsed:${parsed.detail}` }
  if (!Object.hasOwn(parsed.data.fields, BOOK_FORMAT_VERSION_FIELD)) {
    return { ok: false, kind: 'unversioned', reason: 'The work contract does not indicate the bookstore format version, and maintenance inspection is required to identify the source format.' }
  }
  const version = parsed.data.fields[BOOK_FORMAT_VERSION_FIELD]
  if (typeof version !== 'number' || !isDocumentFieldValue(DOCUMENT_FIELDS.bookFormatVersion, version)) {
    return { ok: false, kind: 'invalid-format', reason: 'The bookstore format version must be a positive safe integer and does not accept strings, null values or default inferences.' }
  }
  if (version !== CURRENT_BOOK_FORMAT_VERSION) {
    return { ok: false, kind: 'unsupported-version', version, reason: `The current plug-in does not support the book warehouse format version ${String(version)};Please use a plugin that supports this format or explicit migration rules` }
  }
  return { ok: true, version }
}

export function readBookFormatVersion(bookRoot: string): BookFormatVersionResult {
  try {
    return parseBookFormatVersion(fs.readFileSync(path.join(bookRoot, paths.Contract()), 'utf8'))
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT'
      ? { ok: false, kind: 'missing', reason: 'The work contract does not exist and the book warehouse format cannot be recognized.' }
      : { ok: false, kind: 'read-error', reason: `Failed to read work contract:${error instanceof Error ? error.message : String(error)}` }
  }
}
