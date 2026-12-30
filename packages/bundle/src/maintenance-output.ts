import type { JsonSchemaNode, ToolOutputDefinition } from '@deepseek-ai/dsh-tools'

const text = { type: 'string' } as const
const texts: JsonSchemaNode = { type: 'array', items: text }
const issue: JsonSchemaNode = {
  type: 'object', additionalProperties: false,
  properties: { Code: text, Path: text, Description_2: text, Field: text, OK: { type: 'integer' }, SourceForm: text },
  required: ['Code', 'Path', 'Description_2'],
}
const snapshot: JsonSchemaNode = {
  type: 'object', additionalProperties: false,
  properties: { StartTime: text, EndTime: text, Fingerprint: text, Stable: { type: 'boolean' }, NumberOfFiles: { type: 'integer' }, NumberOfDirectories: { type: 'integer' }, Change: texts },
  required: ['StartTime', 'EndTime', 'Fingerprint', 'Stable', 'NumberOfFiles', 'NumberOfDirectories', 'Change'],
}
const format: JsonSchemaNode = {
  oneOf: [
    { type: 'object', additionalProperties: false, properties: { ok: { type: 'boolean', const: true }, version: { type: 'integer', const: 1 } }, required: ['ok', 'version'] },
    { type: 'object', additionalProperties: false, properties: { ok: { type: 'boolean', const: false }, kind: { type: 'string', enum: ['unversioned', 'invalid-format', 'unsupported-version', 'missing', 'read-error'] }, reason: text, version: { type: 'integer' } }, required: ['ok', 'kind', 'reason'] },
  ],
}

/** Domain results are complete, or explicitly unavailable; absence is never a healthy result. */
export const BOOK_INSPECTION_OUTPUT_SCHEMA: JsonSchemaNode = {
  oneOf: [
    {
      type: 'object', additionalProperties: false,
      properties: {
        Status: { type: 'string', enum: ['checked', 'partial failure'] },
        Conclusion: { type: 'string', enum: ['No known issues found', 'Need processing', 'Not supported', 'Unable to verify'] },
        BookstoreFormat: format, RuleVersion: { type: 'integer' },
        InspectionScope: { type: 'array', items: { type: 'object', additionalProperties: false, properties: { Path: text, DocumentType: texts, Check: texts, Result: { type: 'string', enum: ['checked', 'Failed', 'partial inspection'] }, Description_2: text }, required: ['Path', 'DocumentType', 'Check', 'Result'] } },
        UncheckedRange: { type: 'array', items: { type: 'object', additionalProperties: false, properties: { Path: text, DocumentType: texts, Reason: text }, required: ['Path', 'DocumentType', 'Reason'] } },
        TypeCoverage: { type: 'array', items: { type: 'object', additionalProperties: false, properties: { No: text, Name_2: text, Ability: { type: 'string', enum: ['structural inspection', 'Partial structural inspection', 'Not supported', 'common grammar'] }, Check: texts, NumberOfFiles: { type: 'integer' } }, required: ['No', 'Name_2', 'Ability', 'Check', 'NumberOfFiles'] } },
        Question: { type: 'array', items: issue }, Tips: { type: 'array', items: issue }, Snapshot: snapshot,
      },
      required: ['Status', 'Conclusion', 'BookstoreFormat', 'RuleVersion', 'InspectionScope', 'UncheckedRange', 'TypeCoverage', 'Question', 'Snapshot'],
    },
    { type: 'object', additionalProperties: false, properties: { Status: { type: 'string', enum: ['Not checked', 'partial failure'] }, Reason: text }, required: ['Status', 'Reason'] },
  ],
}
const opening: JsonSchemaNode = {
  oneOf: [
    {
      type: 'object', additionalProperties: false,
      properties: {
        Status: { type: 'string', enum: ['Boundaries checked', 'Need to restore', 'Unable to verify'] }, RuleVersion: { type: 'integer', const: 1 },
        Question: { type: 'array', items: issue },
        Tips: { type: 'array', items: issue },
        ItemsInTransit: { type: 'array', items: { type: 'object', additionalProperties: false, properties: { Path: text, Kind: text, Description_2: text }, required: ['Path', 'Kind', 'Description_2'] } },
        PreviousChapter: { type: 'object', additionalProperties: false, properties: { Volume: { type: 'integer' }, Chapter: { type: 'integer' }, ChapterName: text }, required: ['Volume', 'Chapter', 'ChapterName'] },
        Snapshot: snapshot,
      },
      required: ['Status', 'RuleVersion', 'Question', 'ItemsInTransit', 'Snapshot'],
    },
    { type: 'object', additionalProperties: false, properties: { Status: { type: 'string', const: 'Unable to verify' }, Reason: text }, required: ['Status', 'Reason'] },
  ],
}

export const MAINTENANCE_PARAMETERS = {
  type: 'object', additionalProperties: false,
  properties: { bookId: { type: 'string', description: 'Books within current scope of workid,onlyCheckthisbook,NoSpecifyorcreatenew chapter' } },
  required: ['bookId'],
} satisfies JsonSchemaNode

export const MAINTENANCE_OUTPUT = {
  schema: {
    type: 'object',
    properties: {
      ok: { type: 'boolean', description: 'Whether or not this read-only result is obtained does not mean that the library is healthy or that the chapter has started.' }, bookId: text,
      StatusReading: { type: 'object', properties: { ok: { type: 'boolean' }, design: { type: 'object' }, chapters: { type: 'array', items: { type: 'object' } }, ShucangDiagnosis: texts, reason: text, code: text, next: text }, required: ['ok'] },
      ChapterOpeningAndVerification: opening, BookWarehouseInspection: BOOK_INSPECTION_OUTPUT_SCHEMA, ToBeVerified: texts,
      message: text, reason: text,
    },
    required: ['ok'],
  },
  render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
} satisfies ToolOutputDefinition
