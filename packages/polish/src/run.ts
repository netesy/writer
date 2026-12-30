/**
 * Polish the entrance:Read selected/latest draft,write new version;No fidelity risk only Manuscript to be reviewed.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import {
  applyVersionFields,
  assertSegment,
  bumpVersion,
  composeBody,
  demoteOtherPendingDrafts,
  draftFidelityRisks,
  extractVersionFields,
  initialVersion,
  nextDraftFileName,
  parseDocument,
  paths,
  serializeDocument,
  splitCandidateFacts,
  writeFileAtomic,
  DraftFieldOrder,
  type ChapterKey,
} from '@webnovel/core'
import { checkFidelity, type FidelityRisk } from './fidelity'
import { applyPolishRules, type PolishChange } from './rules'
import { bookWriter } from '@webnovel/core'

export interface PolishInput {
  readonly Volume: number
  readonly Chapter: number
  readonly ChapterName: string
}

export interface PolishResult {
  readonly ok: boolean
  readonly relPath: string
  readonly Role: string
  readonly risks: readonly FidelityRisk[]
  readonly changes: readonly PolishChange[]
  readonly reason?: string
}

const DRAFT_KEYS = ['Identity', 'Version', 'ParentVersion', 'GenerateModule', 'SourceSnapshot', 'Role', 'Selected', 'FidelityRisk'] as const

function readText(root: string, rel: string): string | null {
  try {
    return fs.readFileSync(path.join(root, rel), 'utf-8')
  } catch {
    return null
  }
}

function listDraftFiles(bookRoot: string, key: Pick<ChapterKey, 'Volume' | 'ChapterName'>): string[] {
  const abs = path.join(bookRoot, paths.DraftDirectory(key.Volume, key.ChapterName))
  if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) return []
  return fs.readdirSync(abs).filter((f) => f.endsWith('.md')).sort((a, b) => a.localeCompare(b, 'zh'))
}

function parseDraftNo(file: string): number {
  const m = /^manuscript(\d+)\.md$/.exec(file)
  return m ? Number(m[1]) : 0
}

interface DraftView {
  readonly file: string
  readonly rel: string
  readonly text: string
  readonly fields: Record<string, unknown>
  readonly body: string
  readonly no: number
}

function loadDrafts(bookRoot: string, key: Pick<ChapterKey, 'Volume' | 'ChapterName'>): DraftView[] {
  const dir = paths.DraftDirectory(key.Volume, key.ChapterName)
  const views: DraftView[] = []
  for (const file of listDraftFiles(bookRoot, key)) {
    const rel = path.posix.join(dir, file)
    const text = readText(bookRoot, rel)
    if (text === null) continue
    const doc = parseDocument(text)
    if (!doc.ok) continue
    views.push({ file, rel, text, fields: doc.data.fields, body: doc.data.body, no: parseDraftNo(file) })
  }
  return views
}

/**
 * polish source:If there is already a manuscript waiting for review, continue to polish it.(Otherwise, the previous version of the results will be discarded.),
 * Next is the selected draft,mostafterreturnLatestonemanuscript.
 */
function pickSource(drafts: readonly DraftView[]): DraftView | null {
  if (drafts.length === 0) return null
  const pending = drafts.filter((d) => d.fields['Role'] === 'ManuscriptToBeReviewed')
  if (pending.length > 0) return pending.reduce((a, b) => (b.no >= a.no ? b : a))
  const selected = drafts.filter((d) => d.fields['Selected'] === true)
  if (selected.length > 0) return selected[selected.length - 1]!
  return drafts.reduce((a, b) => (b.no >= a.no ? b : a))
}

/** Downgrade old manuscripts for review before generating new manuscripts for review,Guaranteed responsibilityonemomentManuscript to be reviewedonlyone,selectedonlyone. */
function demoteOtherDrafts(bookRoot: string, keepRelPath: string, key: Pick<ChapterKey, 'Volume' | 'ChapterName'>): void {
  demoteOtherPendingDrafts(bookRoot, key, keepRelPath)
}

function polishDraftLocked(bookRoot: string, key: PolishInput): PolishResult {
  assertSegment(key.ChapterName, 'ChapterName')
  const drafts = loadDrafts(bookRoot, key)
  const src = pickSource(drafts)
  if (src === null) {
    return listDraftFiles(bookRoot, key).length === 0
      ? { ok: false, relPath: '', Role: '', risks: [], changes: [], reason: 'No draft' }
      : { ok: false, relPath: '', Role: '', risks: [], changes: [], reason: 'Draft parsing failed' }
  }

  // Candidate fact segment fidelity:Polishing and execution only see the text,The candidate segments are brought to the new draft from the code as is,Without model translation
  const split = splitCandidateFacts(src.body)
  const applied = applyPolishRules(split.prose)
  const outline = readText(bookRoot, paths.ConfirmDetails(key.Volume, key.Chapter, key.ChapterName)) ?? ''
  const detected = checkFidelity({ draft: split.prose, polished: applied.text, outlineText: outline })
  const messages = detected.map(risk => `${risk.kind}:${risk.detail}`)
  const carried = [...new Set(draftFidelityRisks(src.fields))].filter(message => !messages.includes(message))
  const risks: FidelityRisk[] = [...detected, ...carried.map(detail => ({ kind: 'RequiresReview' as const, detail }))]
  const Role = risks.length === 0 ? 'ManuscriptToBeReviewed' : 'Draft'

  const parent = extractVersionFields(src.fields).Version
  const ver = parent === null ? initialVersion('Polish') : bumpVersion(parent, 'Polish')
  const relPath = path.posix.join(paths.DraftDirectory(key.Volume, key.ChapterName), nextDraftFileName(bookRoot, key))
  // Downgrade first and then write a new manuscript:Failed midway and left 0 manuscripts awaiting review(Can be retouched),instead of 2 portion(deadlock)
  if (Role === 'ManuscriptToBeReviewed') demoteOtherDrafts(bookRoot, relPath, key)
  const fields = applyVersionFields(
    {
      ...src.fields,
      Identity: { Volume: key.Volume, Chapter: key.Chapter, ChapterName: key.ChapterName },
      Role,
      Selected: Role === 'ManuscriptToBeReviewed',
      FidelityRisk: [...carried, ...messages],
    },
    ver,
  )
  writeFileAtomic(bookRoot, relPath, serializeDocument(fields, composeBody(applied.text, split.facts), DraftFieldOrder))
  return { ok: true, relPath, Role, risks, changes: applied.changes }
}

export const polishDraft = bookWriter(polishDraftLocked)
