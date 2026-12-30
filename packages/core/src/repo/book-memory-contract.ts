import { MEMORY_KINDS, type MemoryKind } from './paths'

export type BookMemoryDocumentShape =
  | { readonly ok: true; readonly memoryKind: MemoryKind }
  | { readonly ok: false; readonly kind: 'invalid-class' | 'missing-class'; readonly reason: string }

export function isMemoryKind(value: unknown): value is MemoryKind {
  return typeof value === 'string' && (MEMORY_KINDS as readonly string[]).includes(value)
}

export function classifyBookMemoryDocument(fields: Readonly<Record<string, unknown>>): BookMemoryDocumentShape {
  if (!Object.hasOwn(fields, 'Class')) {
    return { ok: false, kind: 'missing-class', reason: `This book's memory is missing a class field; legal values:${MEMORY_KINDS.join(',')}` }
  }
  if (isMemoryKind(fields['Class'])) return { ok: true, memoryKind: fields['Class'] }
  return { ok: false, kind: 'invalid-class', reason: `This book's memory class is invalid; legal values:${MEMORY_KINDS.join(',')}` }
}

export function currentBookMemoryDocument(fields: Readonly<Record<string, unknown>>): BookMemoryDocumentShape {
  return classifyBookMemoryDocument(fields)
}
