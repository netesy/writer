/**
 * Author level inspiration pool(PRD §3.1 / D46):Hang author layer memory·Inspiration,Automatically enter the pool with your notes,YesseeYesdelete.
 * fall within the scope of work `study room/inspiration pool/`(Final decision 6,2026-08-29 authority point),Not entering the bookstore;acrosssessionJust rely onFilerestore.
 * The caller starts with the working scope root as authorRoot.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { parseDocument, serializeDocument } from '../repo/frontmatter'
import { assertSegment } from '../repo/paths'
import { removeSync } from '../repo/remove'
import { createHash } from 'node:crypto'
import { withBookWrite, writeFileAtomic } from '../repo/atomic'

export const InspirationPoolRelativeDirectory = 'study room/inspiration pool'

export interface InspirationNote {
  readonly id: string
  readonly body: string
  readonly createdAt: string
  readonly schemaVersion?: number
  readonly type?: string
  readonly tags?: readonly string[]
  readonly references?: readonly InspirationReference[]
  readonly fields?: Readonly<Record<string, unknown>>
  readonly issues?: readonly string[]
}

export interface InspirationReference { ReferenceBooks: string; OriginalVersion: string; Mechanism: string; MechanismVersion: number }
export interface InspirationMetadata {
  type?: string
  tags?: readonly string[]
  references?: readonly InspirationReference[]
  fields?: Readonly<Record<string, unknown>>
  operationId?: string
}
export function validInspirationReference(value: unknown): value is InspirationReference {
  if (!value || typeof value !== 'object') return false
  const ref = value as InspirationReference
  return /^ref-[a-f0-9]{20,64}$/.test(ref.ReferenceBooks) && /^[a-f0-9]{64}$/.test(ref.OriginalVersion) && /^m-[a-f0-9]{20,64}$/.test(ref.Mechanism) && Number.isSafeInteger(ref.MechanismVersion) && ref.MechanismVersion > 0
}

export function poolDir(authorRoot: string): string {
  return path.join(authorRoot, ...InspirationPoolRelativeDirectory.split('/'))
}

export function ingestNote(authorRoot: string, note: string, metadata?: InspirationMetadata): string {
  if (metadata?.references && !metadata.references.every(validInspirationReference)) throw new Error('Inspiration reference format is invalid')
  if (metadata?.tags && !metadata.tags.every(tag => typeof tag === 'string' && tag.trim())) throw new Error('Inspiration tag must be a non-empty string')
  const hash = (text: string) => createHash('sha256').update(text).digest('hex')
  const id = metadata?.operationId ? `n-${hash(metadata.operationId).slice(0, 32)}` : nextNoteId()
  assertSegment(id, 'inspirationid')
  const dir = poolDir(authorRoot)
  const reserved = ['Status', 'Identity', 'SourceSnapshot', 'SaveFingerprint']
  const extra = Object.fromEntries(Object.entries(metadata?.fields ?? {}).filter(([key]) => !reserved.includes(key)))
  const fields = { ...extra, ...(metadata ? { schemaVersion: 1 } : {}), ...(metadata?.type ? { Type: metadata.type } : {}), ...(metadata?.tags ? { Label: metadata.tags } : {}), ...(metadata?.references ? { ReferenceBasis: metadata.references } : {}) }
  const fingerprint = hash(serializeDocument(fields, note))
  return withBookWrite(dir, () => {
    const target = path.join(dir, `${id}.md`)
    if (metadata?.operationId && fs.existsSync(target)) {
      const previous = parseDocument(fs.readFileSync(target, 'utf8'))
      const previousFields = previous.ok ? Object.fromEntries(Object.entries(previous.data.fields).filter(([key]) => !reserved.includes(key))) : {}
      if (!previous.ok || previous.data.fields['SaveFingerprint'] !== fingerprint || hash(serializeDocument(previousFields, previous.data.body)) !== fingerprint) throw new Error('The content saved at the same time has changed. Please use a new operating identity.')
      return id
    }
    const createdAt = new Date().toISOString()
    const text = serializeDocument({ ...fields, Status: 'Candidate', Identity: id, SourceSnapshot: createdAt, ...(metadata?.operationId ? { SaveFingerprint: fingerprint } : {}) }, note)
    writeFileAtomic(dir, `${id}.md`, text)
    return id
  })
}

export function listNotes(authorRoot: string): readonly InspirationNote[] {
  const dir = poolDir(authorRoot)
  let names: string[]
  try {
    names = fs.readdirSync(dir)
  } catch {
    return []
  }
  const out: InspirationNote[] = []
  for (const name of names) {
    if (!name.endsWith('.md')) continue
    const id = name.slice(0, -3)
    const abs = path.join(dir, name)
    let text: string
    try {
      text = fs.readFileSync(abs, 'utf-8')
    } catch {
      continue
    }
    const r = parseDocument(text)
    const body = (r.ok ? r.data.body : text).replace(/\r\n/g, '\n').replace(/\n+$/, '')
    const createdAt = r.ok && typeof r.data.fields['SourceSnapshot'] === 'string'
      ? r.data.fields['SourceSnapshot']
      : ''
    const fields = r.ok ? r.data.fields : {}
    const issues: string[] = []
    const schemaVersion = fields['schemaVersion']
    if (schemaVersion !== undefined && schemaVersion !== 1) issues.push('schemaVersion Not supported')
    const type = fields['Type'], tags = fields['Label'], references = fields['ReferenceBasis']
    if (type !== undefined && typeof type !== 'string') issues.push('Type should be text')
    if (tags !== undefined && (!Array.isArray(tags) || !tags.every(tag => typeof tag === 'string'))) issues.push('Labels should be an array of strings')
    if (references !== undefined && (!Array.isArray(references) || !references.every(validInspirationReference))) issues.push('The reference format is invalid and cannot be drilled down as a trusted reference.')
    out.push({ id, body, createdAt, ...(Object.keys(fields).length ? { fields } : {}),
      ...(schemaVersion === 1 ? { schemaVersion } : {}), ...(typeof type === 'string' ? { type } : {}),
      ...(Array.isArray(tags) && tags.every(tag => typeof tag === 'string') ? { tags: tags as string[] } : {}),
      ...(!issues.length && Array.isArray(references) ? { references: references as InspirationReference[] } : {}), ...(issues.length ? { issues } : {}) })
  }
  return out.sort((a, b) => a.id.localeCompare(b.id))
}

export function deleteNote(authorRoot: string, id: string): boolean {
  assertSegment(id, 'inspirationid')
  const abs = path.join(poolDir(authorRoot), `${id}.md`)
  if (!fs.existsSync(abs)) return false
  removeSync(abs)
  return true
}

export function searchNotes(authorRoot: string, query: string, filter?: { type?: string; tags?: readonly string[] }): readonly InspirationNote[] {
  return listNotes(authorRoot).filter(n => (!filter?.type || n.type === filter.type) && (!filter?.tags || filter.tags.every(tag => n.tags?.includes(tag)))
    && [n.body, n.id, n.type ?? '', ...(n.tags ?? [])].some(value => value.includes(query)))
}

function nextNoteId(): string {
  const t = Date.now().toString(36)
  const r = Math.random().toString(36).slice(2, 6)
  return `n${t}${r}`
}
