/**
 * single draft writing(Plug-in specifications §5 draft agreement):clean context / Hard constraint reminder / version / candidate facts / integrity.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import {
  applyVersionFields,
  assertSegment,
  bumpVersion,
  composeBody,
  demoteOtherPendingDrafts,
  extractVersionFields,
  initialVersion,
  parseDocument,
  paths,
  scanChapter,
  serializeDocument,
  splitCandidateFacts,
  writeFileAtomic,
  type ChapterKey,
} from '@webnovel/core'
import { bookWriter } from '@webnovel/core'

// Candidate fact segments are assembled from core move in(repo/drafts.ts),Re-export keeps old import Available
export { CANDIDATE_HEADING, composeBody, splitCandidateFacts } from '@webnovel/core'

export interface WriteDraftInput {
  readonly Volume: number
  readonly Chapter: number
  readonly ChapterName: string
  readonly body: string
  readonly Selected?: boolean
  readonly CandidateFacts?: readonly string[]
}

export interface WriteDraftResult {
  readonly ok: boolean
  readonly relPath: string
  readonly gaps: readonly string[]
  /** R1 broadcast:Detailed outline confirmation status and material package status,Not participating in access control. */
  readonly Broadcast?: string
}

export interface DraftInfo {
  readonly file: string
  readonly relPath: string
  readonly Role: string | null
  readonly Selected: boolean
  readonly Version: number | null
}

const DRAFT_KEYS = ['Identity', 'Version', 'ParentVersion', 'GenerateModule', 'SourceSnapshot', 'Role', 'Selected'] as const

function readText(root: string, rel: string): string | null {
  try {
    return fs.readFileSync(path.join(root, rel), 'utf-8')
  } catch {
    return null
  }
}

function draftDir(key: Pick<ChapterKey, 'Volume' | 'ChapterName'>): string {
  return paths.DraftDirectory(key.Volume, key.ChapterName)
}

function listDraftFiles(bookRoot: string, key: Pick<ChapterKey, 'Volume' | 'ChapterName'>): string[] {
  const abs = path.join(bookRoot, draftDir(key))
  if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) return []
  return fs.readdirSync(abs).filter((f) => f.endsWith('.md')).sort((a, b) => a.localeCompare(b, 'zh'))
}

function parseDraftNo(file: string): number {
  const m = /^manuscript(\d+)\.md$/.exec(file)
  return m ? Number(m[1]) : 0
}

function latestVersion(bookRoot: string, key: Pick<ChapterKey, 'Volume' | 'ChapterName'>): number | null {
  let max: number | null = null
  for (const file of listDraftFiles(bookRoot, key)) {
    const text = readText(bookRoot, path.posix.join(draftDir(key), file))
    if (text === null) continue
    const doc = parseDocument(text)
    if (!doc.ok) continue
    const v = extractVersionFields(doc.data.fields).Version
    if (v !== null && (max === null || v > max)) max = v
  }
  return max
}

function nextFileName(bookRoot: string, key: Pick<ChapterKey, 'Volume' | 'ChapterName'>): string {
  const nos = listDraftFiles(bookRoot, key).map(parseDraftNo)
  const next = nos.length === 0 ? 1 : Math.max(...nos) + 1
  return `manuscript${next}.md`
}

/** R1 broadcast(R1 Drop the code 2026-09-05,original gateCanWrite threshold removal):Report details and material package status truthfully,Norejectwrite. */
function readinessBroadcast(bookRoot: string, key: ChapterKey): string {
  const f = scanChapter(bookRoot, key)
  const parts = [f.ConfirmDetails ? 'DetailsConfirmed' : 'Details not confirmed(broadcast,Not blocking)']
  parts.push(f.MaterialPackageStatus === null ? 'Material package is not assembled' : `Material package${f.MaterialPackageStatus}`)
  return parts.join(';')
}

export function listDrafts(bookRoot: string, key: Pick<ChapterKey, 'Volume' | 'ChapterName'>): readonly DraftInfo[] {
  return listDraftFiles(bookRoot, key).map((file) => {
    const relPath = path.posix.join(draftDir(key), file)
    const text = readText(bookRoot, relPath) ?? ''
    const doc = parseDocument(text)
    const fields = doc.ok ? doc.data.fields : {}
    return {
      file,
      relPath,
      Role: typeof fields['Role'] === 'string' ? fields['Role'] : null,
      Selected: fields['Selected'] === true,
      Version: extractVersionFields(fields).Version,
    }
  })
}

function selectDraftLocked(
  bookRoot: string,
  input: Pick<ChapterKey, 'Volume' | 'ChapterName'> & { readonly file: string },
): { readonly ok: boolean; readonly reason?: string } {
  assertSegment(input.ChapterName, 'ChapterName')
  const dir = draftDir(input)
  const target = input.file.endsWith('.md') ? input.file : `${input.file}.md`
  const files = listDraftFiles(bookRoot, input)
  if (!files.includes(target)) return { ok: false, reason: `Draft does not exist:${target}` }
  for (const file of files) {
    const rel = path.posix.join(dir, file)
    const text = readText(bookRoot, rel)
    if (text === null) continue
    const doc = parseDocument(text)
    if (!doc.ok) continue
    const fields = { ...doc.data.fields, Selected: file === target }
    writeFileAtomic(bookRoot, rel, serializeDocument(fields, doc.data.body, DRAFT_KEYS))
  }
  return { ok: true }
}

export const selectDraft = bookWriter(selectDraftLocked)

/** writeoneversiondraft.callFang TisupplyText(Not LLM). */
function writeDraftLocked(bookRoot: string, input: WriteDraftInput): WriteDraftResult {
  assertSegment(input.ChapterName, 'ChapterName')
  const key = { Volume: input.Volume, Chapter: input.Chapter, ChapterName: input.ChapterName }
  const Broadcast = readinessBroadcast(bookRoot, key)

  const split = splitCandidateFacts(input.body)
  const facts = [...split.facts, ...(input.CandidateFacts ?? [])].map((s) => s.trim()).filter((s) => s !== '')
  const prose = split.prose.trim()
  const gaps: string[] = []
  if (prose === '') gaps.push('Text is empty')
  if (gaps.length > 0) return { ok: false, relPath: '', gaps }

  const parent = latestVersion(bookRoot, key)
  const ver = parent === null ? initialVersion('writing') : bumpVersion(parent, 'writing')
  const file = nextFileName(bookRoot, key)
  const relPath = path.posix.join(draftDir(key), file)
  const fields = applyVersionFields(
    {
      Identity: { Volume: input.Volume, Chapter: input.Chapter, ChapterName: input.ChapterName },
      Role: 'Draft',
      Selected: input.Selected === true,
    },
    ver,
  )
  writeFileAtomic(bookRoot, relPath, serializeDocument(fields, composeBody(prose, facts), DRAFT_KEYS))

  if (input.Selected === true) {
    const sel = selectDraft(bookRoot, { Volume: input.Volume, ChapterName: input.ChapterName, file })
    if (!sel.ok) return { ok: false, relPath, gaps: [sel.reason ?? 'Selection failed'] }
  }
  return { ok: true, relPath, gaps: [], Broadcast }
}

export const writeDraft = bookWriter(writeDraftLocked)

export interface ImportAuthorDraftInput {
  readonly Volume: number
  readonly Chapter: number
  readonly ChapterName: string
  readonly Text_2: string
  readonly CandidateFacts?: readonly string[]
  /** For writing nodes draft;polish/The revision node is used to post the author's revised version. Manuscript to be reviewed. */
  readonly Role: 'Draft' | 'ManuscriptToBeReviewed'
  /** Self-written whole chapter=Author's handwriting;insomeonemanuscriptBasicsonchange=Author's hand modification. */
  readonly GenerateModule: 'Author\'s handwriting' | 'AuthorSHandModification'
  /** When the author manually edits, he points to the revised manuscript.;DefaulttaketheChapterLatestversion. */
  readonly ParentVersion?: number
}

export type ImportAuthorDraftResult =
  | { readonly ok: true; readonly relPath: string; readonly Broadcast?: string }
  | { readonly ok: false; readonly reason: string }

/**
 * Author manuscript import(writing seam of「Author's handwriting/Author's hand modification"Realize,PRD §3.5.3):Author's manuscript and AI manuscripts have the same status,
 * only in Generate module staytrace.role Manuscript to be reviewed Downgrade first and wait for review before writing.(Same discipline as polishing).
 * R1:Detailed outline/Material package statusonlyDon't refuse to broadcast.
 */
function importAuthorDraftLocked(bookRoot: string, input: ImportAuthorDraftInput): ImportAuthorDraftResult {
  try {
    assertSegment(input.ChapterName, 'ChapterName')
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : String(err) }
  }
  const key = { Volume: input.Volume, Chapter: input.Chapter, ChapterName: input.ChapterName }
  const Broadcast = readinessBroadcast(bookRoot, key)

  const split = splitCandidateFacts(input.Text_2)
  const facts = [...split.facts, ...(input.CandidateFacts ?? [])].map((s) => s.trim()).filter((s) => s !== '')
  const prose = split.prose.trim()
  if (prose === '') return { ok: false, reason: 'Text is empty' }

  const explicitParent = input.ParentVersion ?? latestVersion(bookRoot, key)
  const ver = explicitParent === null ? initialVersion('Author manuscript import') : bumpVersion(explicitParent, 'Author manuscript import')
  const file = nextFileName(bookRoot, key)
  const relPath = path.posix.join(draftDir(key), file)
  if (input.Role === 'ManuscriptToBeReviewed') demoteOtherPendingDrafts(bookRoot, key, relPath)
  const fields = applyVersionFields(
    {
      Identity: { Volume: input.Volume, Chapter: input.Chapter, ChapterName: input.ChapterName },
      Role: input.Role,
      Selected: input.Role === 'ManuscriptToBeReviewed',
    },
    { ...ver, GenerateModule: input.GenerateModule },
  )
  writeFileAtomic(bookRoot, relPath, serializeDocument(fields, composeBody(prose, facts), DRAFT_KEYS))
  return { ok: true, relPath, Broadcast }
}

export const importAuthorDraft = bookWriter(importAuthorDraftLocked)
