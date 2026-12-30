import type { JsonSchemaNode, ToolOutputDefinition } from '@deepseek-ai/dsh-tools'

const text = { type: 'string' } as const
const texts: JsonSchemaNode = { type: 'array', items: text }
const chapterProperties = {
  // The DSH schema subset has no `minimum`; the tool rejects non-positive numbers before reading the book.
  Volume: { type: 'integer', description: 'The volume number of the finalized chapter (positive integer)' },
  Chapter: { type: 'integer', description: 'Consecutive chapter numbers (positive integers) of the book that have finalized chapters' },
  ChapterName: { type: 'string', description: 'The complete chapter title of the finalized chapter is available' },
} satisfies Record<string, JsonSchemaNode>
const chapter: JsonSchemaNode = { type: 'object', additionalProperties: false, properties: chapterProperties, required: ['Volume', 'Chapter', 'ChapterName'] }
const issue: JsonSchemaNode = {
  type: 'object', additionalProperties: false,
  properties: { Code: text, Path: text, Description_2: text, Field: text, OK: { type: 'integer' }, SourceForm: text },
  required: ['Code', 'Path', 'Description_2'],
}
const manifest: JsonSchemaNode = {
  type: 'object', additionalProperties: false,
  properties: {
    schema: { type: 'integer', const: 1 }, bookId: text, chapter, directory: text, sourceDraft: text, sourceProseSha256: text,
    files: { type: 'array', items: {
      type: 'object', additionalProperties: false,
      properties: { relPath: text, kind: { type: 'string', enum: ['draft', 'staging'] }, sha256: text },
      required: ['relPath', 'kind', 'sha256'],
    } },
  },
  required: ['schema', 'bookId', 'chapter', 'directory', 'sourceDraft', 'sourceProseSha256', 'files'],
}
const parameters = { bookId: { type: 'string', description: 'Non-empty books within the current work scopeid' }, ...chapterProperties } satisfies Record<string, JsonSchemaNode>
export const DRAFT_RETENTION_PREVIEW_PARAMETERS = {
  type: 'object', additionalProperties: false, properties: parameters, required: ['bookId', 'Volume', 'Chapter', 'ChapterName'],
} satisfies JsonSchemaNode
export const DRAFT_RETENTION_CONFIRM_PARAMETERS = {
  type: 'object', additionalProperties: false,
  properties: { ...parameters, fingerprint: { type: 'string', description: 'This read-only preview returns64BitlowercasetenSixbasefingerprint,As isincoming' } },
  required: ['bookId', 'Volume', 'Chapter', 'ChapterName', 'fingerprint'],
} satisfies JsonSchemaNode
const properties = {
  ok: { type: 'boolean' }, maintenance: { type: 'string', const: 'draft-retention' }, bookId: text, chapter,
  state: text, action: { type: 'string', enum: ['confirm', 'resume'] }, fingerprint: text, operationId: text, baseHead: text, commit: text,
  manifest, change: { type: 'object', additionalProperties: false, properties: { relPath: text, before: text, after: text }, required: ['relPath', 'before', 'after'] },
  issues: { type: 'array', items: issue }, notices: { type: 'array', items: issue }, paths: texts,
  message: text, reason: text, code: text, next: text,
} satisfies Record<string, JsonSchemaNode>
const render: ToolOutputDefinition['render'] = (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }]

export const DRAFT_RETENTION_PREVIEW_OUTPUT = {
  schema: { oneOf: [
    { type: 'object', additionalProperties: false, properties: { ...properties, ok: { type: 'boolean', const: true }, state: { type: 'string', enum: ['ready', 'unchanged'] } }, required: ['ok', 'state', 'maintenance', 'chapter', 'issues', 'notices'] },
    { type: 'object', additionalProperties: false, properties: { ...properties, ok: { type: 'boolean', const: false }, state: { type: 'string', const: 'blocked' } }, required: ['ok', 'reason'] },
  ] }, render,
} satisfies ToolOutputDefinition
export const DRAFT_RETENTION_CONFIRM_OUTPUT = {
  schema: { oneOf: [
    { type: 'object', additionalProperties: false, properties: { ...properties, ok: { type: 'boolean', const: true }, state: { type: 'string', enum: ['committed', 'already-committed'] } }, required: ['ok', 'state', 'maintenance'] },
    { type: 'object', additionalProperties: false, properties: { ...properties, ok: { type: 'boolean', const: false }, state: { type: 'string', enum: ['written-pending-commit', 'blocked'] } }, required: ['ok', 'reason'] },
  ] }, render,
} satisfies ToolOutputDefinition
