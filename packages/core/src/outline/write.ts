/**
 * Writing and confirming the articles of association(Format specification §3.3 / Plug-in specifications §5):
 * Candidate draft area;Confirmthresholdpassedcloseaftermove inTrue source area.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { parseWindow, type ChapterKey } from '../derive/scan'
import { isWindowEntryReady } from '../derive/states'
import { applyVersionFields, bumpVersion, initialVersion } from '../provenance'
import { writeBatchAtomic, writeFileAtomic } from '../repo/atomic'
import { assertWritableTargets } from '../repo/transaction'
import { removeSync } from '../repo/remove'
import { parseDocument, serializeDocument } from '../repo/frontmatter'
import { assertSegment, paths } from '../repo/paths'
import { parseSourceRef, type SourceRef } from '../repo/sourceRef'
import { parseOutline } from './parse'
import { LocateSectionSection, UnitField } from './template'
import { emptyCandidateBody } from './template'
import { bookWriter } from '../repo/atomic'

export interface WriteCandidateInput {
  readonly Volume: number
  readonly Chapter?: number
  readonly ChapterName: string
  readonly body?: string
  readonly SourceCited?: readonly string[]
}

export type Confirmable =
  | { readonly ok: true; readonly Broadcast?: readonly string[] }
  | { readonly ok: false; readonly gaps: readonly string[]; readonly Broadcast?: readonly string[] }

export interface ConfirmOutlineInput {
  readonly Volume: number
  readonly Chapter: number
  readonly ChapterName: string
}

function readText(root: string, rel: string): string | null {
  try {
    return fs.readFileSync(path.join(root, rel), 'utf-8')
  } catch {
    return null
  }
}

function asRefLine(raw: string): string {
  const t = raw.trim()
  return /^(?:Source|Source_2)[::]/.test(t) ? t : `Source:${t}`
}

function normalizeRefs(raw: readonly string[] | undefined): string[] {
  if (raw === undefined) return []
  return raw.map(asRefLine).filter((s) => s !== 'Source:')
}

function labeledStateOf(text: string): string | null {
  const r = parseDocument(text)
  if (!r.ok) return null
  const v = r.data.fields['Status']
  return typeof v === 'string' ? v : null
}

function readyWindowNames(bookRoot: string, Volume: number): string[] {
  const WindowText = readText(bookRoot, paths.RecentWindow(Volume))
  if (WindowText === null) return []
  return parseWindow(WindowText).filter((e) => isWindowEntryReady(e.state)).map((e) => e.name)
}

function windowHasChapter(bookRoot: string, Volume: number, ChapterName: string): boolean {
  return readyWindowNames(bookRoot, Volume).includes(ChapterName)
}

/**
 * Reconfirm the judgment(F-001,Task19):true sourceAlreadyStatus「Confirmed"ofSame nameConfirm detailstime,
 * candidate→Confirm that the detailed outline is changed and re-entered(version+1),No more requestswindowsavein「Confirmed"entry.
 * first confirmation(Unconfirmed details of true origin)not affected,windowthreshold photoold.
 */
function hasConfirmedOutline(bookRoot: string, key: Pick<ChapterKey, 'Volume' | 'ChapterName'> & { readonly Chapter?: number }): boolean {
  if (key.Chapter === undefined || !Number.isInteger(key.Chapter) || key.Chapter < 1) return false
  const text = readText(bookRoot, paths.ConfirmDetails(key.Volume, key.Chapter, key.ChapterName))
  return text !== null && labeledStateOf(text) === 'Confirmed'
}

function resolveInsideBook(bookRoot: string, rel: string): string | null {
  if (rel.includes('..') || /^[a-zA-Z]:/.test(rel) || rel.startsWith('/') || rel.startsWith('\\')) {
    return null
  }
  const abs = path.resolve(bookRoot, rel)
  const rootAbs = path.resolve(bookRoot)
  const prefix = rootAbs.endsWith(path.sep) ? rootAbs : rootAbs + path.sep
  if (abs !== rootAbs && !abs.startsWith(prefix)) return null
  return abs
}

function targetIsBlankSetting(bookRoot: string, rel: string): boolean {
  const abs = resolveInsideBook(bookRoot, rel)
  if (abs === null) return false
  let text: string
  try {
    text = fs.readFileSync(abs, 'utf-8')
  } catch {
    return false
  }
  const r = parseDocument(text)
  if (!r.ok) return false
  return r.data.fields['Status'] === 'LeaveBlank'
}

/** Write candidate details in the draft area(Status:candidate). */
function writeCandidateLocked(bookRoot: string, input: WriteCandidateInput): string {
  assertSegment(input.ChapterName, 'ChapterName')
  const body = input.body ?? emptyCandidateBody()
  const refs = normalizeRefs(input.SourceCited)
  const fields: Record<string, unknown> = applyVersionFields(
    {
      Status: 'Candidate',
      Identity: { Volume: input.Volume, Chapter: input.Chapter ?? 0, ChapterName: input.ChapterName },
      ...(refs.length > 0 ? { SourceCited: refs } : {}),
    },
    initialVersion('Chapter details'),
  )
  const rel = paths.CandidateOutline(input.Volume, input.ChapterName)
  writeFileAtomic(bookRoot, rel, serializeDocument(fields, body))
  return rel
}

export const writeCandidate = bookWriter(writeCandidateLocked)

export function checkConfirmable(bookRoot: string, key: Pick<ChapterKey, 'Volume' | 'ChapterName'> & { readonly Chapter?: number }): Confirmable {
  const gaps: string[] = []
  const Broadcast: string[] = []
  assertSegment(key.ChapterName, 'ChapterName')

  const candidateRel = paths.CandidateOutline(key.Volume, key.ChapterName)
  try { assertWritableTargets(bookRoot, [candidateRel]) } catch (error) {
    return { ok: false, gaps: [error instanceof Error ? error.message : String(error)] }
  }
  const candidateText = readText(bookRoot, candidateRel)
  if (candidateText === null) gaps.push('Candidate detail does not exist')

  if (!windowHasChapter(bookRoot, key.Volume, key.ChapterName) && !hasConfirmedOutline(bookRoot, key)) {
    // Bring entry name:The chapter name must have the same name as one of the articles,The caller can match it once,No need to retry the window
    const ready = readyWindowNames(bookRoot, key.Volume)
    gaps.push(`Window is not ready or has no matching confirmed fields (the chapter name must match an accessible entry in the recent window; ${ready.length === 0 ? 'There are no entries in the current window' : `Currently accessible: ${ready.join(', ')}`})`)
  }

  const refLines = candidateText === null ? [] : parseOutline(candidateText).SourceCited
  if (refLines.length === 0) gaps.push('Source citation is missing or invalid')

  if (candidateText !== null) {
    const parsed = parseOutline(candidateText)
    const MissingPositioning = LocateSectionSection.filter((name) => {
      const value = parsed.Positioning[name]
      return value === undefined || value.trim() === ''
    })
    if (MissingPositioning.length > 0) gaps.push(`Positioning segment is incomplete:${MissingPositioning.join(',')}`)

    if (parsed.units.length === 0) {
      gaps.push('The detailed paragraph lacks narrative units')
    } else {
      parsed.units.forEach((unit, index) => {
        const missingFields = UnitField.filter((field) => {
          const value = unit.fields[field]
          return value === undefined || value.trim() === ''
        })
        if (missingFields.length > 0) gaps.push(`narrative unit${index + 1}Field is incomplete:${missingFields.join(',')}`)
      })
    }

    if (parsed.constraints.length === 0) gaps.push('Missing constraint hierarchy:TexttolessoneOKbringOKwithinmark[Hard〕/[soft〕/[freedom〕(Chapter functionorunitOK,NoindependentSection)')
    const precondition = parsed.Positioning['Precondition check results']
    if (precondition === undefined || precondition.trim() === '') gaps.push('Precondition check result is missing')
  }

  for (const line of refLines) {
    const ref = parseSourceRef(asRefLine(line))
    if (ref === null) {
      gaps.push(`Invalid source citation:${line}(legalform:Source:<Relative path within the warehouse>@<version>,Such as outline/Volume planning/volume01/outline.md@1;or Source:Author customized / Source:Dialogue and co-creation;anchor point,Line number,absolute pathaverageillegal)`)
      continue
    }
    const result = checkRef(bookRoot, ref, line)
    if (result.gap !== undefined) gaps.push(result.gap)
    if (result.Broadcast !== undefined) Broadcast.push(result.Broadcast)
  }

  if (gaps.length > 0) return Broadcast.length > 0 ? { ok: false, gaps, Broadcast } : { ok: false, gaps }
  return Broadcast.length > 0 ? { ok: true, Broadcast } : { ok: true }
}

function checkRef(bookRoot: string, ref: SourceRef, line: string): { readonly gap?: string; readonly Broadcast?: string } {
  if (ref.kind === 'AuthorCustomized' || ref.kind === 'Dialogue and co-creation' || ref.kind === 'knowledge base') return {}
  const abs = resolveInsideBook(bookRoot, ref.path)
  if (abs === null) return { gap: `Source path escape:${line}` }
  if (!fs.existsSync(abs)) return { gap: `The reference target in the warehouse does not exist:${ref.path}` }
  if (targetIsBlankSetting(bookRoot, ref.path)) return { Broadcast: `Reference white space setting:${ref.path}` }
  return {}
}

/** ConfirmthresholdpassedcloseafterwriteTrue source areaandDeletecandidate.Chapter numberMust ≥ 1. */
function confirmOutlineLocked(bookRoot: string, key: ConfirmOutlineInput): Confirmable & { readonly replayed?: boolean } {
  assertSegment(key.ChapterName, 'ChapterName')
  if (!Number.isInteger(key.Chapter) || key.Chapter < 1) {
    return { ok: false, gaps: ['Confirm detailed outline requirements chapter number ≥ 1'] }
  }
  const confirmedRel = paths.ConfirmDetails(key.Volume, key.Chapter, key.ChapterName)
  const candidateRel = paths.CandidateOutline(key.Volume, key.ChapterName)
  const candidateText = readText(bookRoot, candidateRel)

  // Idempotent and replayable(Final decision 2):true sourceAlreadyfallBit,candidateAlreadydelete--rerunConfirm=putOK,Complemented by tool layer design: Submit,Do not rewrite files
  if (candidateText === null) {
    const confirmedText = readText(bookRoot, confirmedRel)
    if (confirmedText !== null && labeledStateOf(confirmedText) === 'Confirmed') {
      return { ok: true, replayed: true }
    }
    return { ok: false, gaps: ['Candidate detail does not exist'] }
  }

  const gate = checkConfirmable(bookRoot, key)
  if (!gate.ok) return gate

  const doc = parseDocument(candidateText)
  if (!doc.ok) return { ok: false, gaps: [`Candidate detail analysis failed:${doc.detail}`] }

  const fields: Record<string, unknown> = {
    ...doc.data.fields,
    Status: 'Confirmed',
    Identity: { Volume: key.Volume, Chapter: key.Chapter, ChapterName: key.ChapterName },
  }
  // The details have been confirmed and then confirmed again(Change detailed outline and re-enter):version +1,Inherit provenance version agreement(Default)
  const existingText = readText(bookRoot, confirmedRel)
  if (existingText === null) {
    Object.assign(fields, applyVersionFields(fields, initialVersion('Detailed outline confirmation', null)))
  } else {
    const prev = parseDocument(existingText)
    const prevVersion = prev.ok && typeof prev.data.fields['Version'] === 'number' ? prev.data.fields['Version'] : 1
    Object.assign(fields, applyVersionFields(fields, bumpVersion(prevVersion, 'Detailed outline confirmation', null)))
  }
  writeBatchAtomic(bookRoot, [{ relPath: confirmedRel, content: serializeDocument(fields, doc.data.body) }])

  const candidateAbs = path.join(bookRoot, candidateRel)
  try { removeSync(candidateAbs) } catch { /* Just confirm that the files are in place */ }

  return { ok: true }
}

export const confirmOutline = bookWriter(confirmOutlineLocked)

export function isOutlineConfirmed(bookRoot: string, key: ConfirmOutlineInput): boolean {
  const text = readText(bookRoot, paths.ConfirmDetails(key.Volume, key.Chapter, key.ChapterName))
  return text !== null && labeledStateOf(text) === 'Confirmed'
}
