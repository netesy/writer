/**
 * Minimal revision(PRD §3.5.6):Only consume standardized discovery items and authorized disposals,Noheavyreadreport.
 */

import * as path from 'node:path'
import {
  composeBody,
  demoteOtherPendingDrafts,
  prepareDraftDemotions,
  findPendingReviewDraft,
  nextDraftFileName,
  splitCandidateFacts,
  DraftFieldOrder,
} from '../repo/drafts'
import { parseDocument, serializeDocument } from '../repo/frontmatter'
import { writeBatchAtomic, writeFileAtomic, type FileOp } from '../repo/atomic'
import { paths } from '../repo/paths'
import { applyVersionFields, bumpVersion, extractVersionFields, initialVersion } from '../provenance'
import { loadReviewRecord, readReviewRecordForUpdate, serializeReviewRecord, reviewRecordHashOf, DispositionStatusList, type ReviewRecord, type DispositionStatus } from '../evidence/record'
import type { ChapterKey } from '../derive/scan'
import { lineDiff, type DiffLine } from './diff'
import { followupReport, type FollowupReport } from './followup'
import { bookWriter } from '../repo/atomic'
import { loadProposal } from './proposal'

/** Discoveryinfluencetrue sourcetimeofunifyreturnnewspaper(refer tooutNext stepTools). */
/** DisposevalueillegaltimeofReport an error:pointnameDiscovery,Columnoutlegal valueandCorrection method. */
function illegalDisposition(id: string, value: string): string {
  return `Discovery ${id}:Disposal status is illegal"${value}"; Legal value:${DispositionStatusList.join(',')};Correction method: Change "Disposal" to one of the legal values`
}

const UPSTREAM_REASON = 'Reportable to upstream:thisitems foundinfluencetrue sourceSetplan,NocaninRevise the manuscriptinfallreal.pleaseuse novel_record_proposal Register proposal.Againuse novel_resolve_proposal Report author\'s decision'

export interface RevisionPatch {
  readonly old: string
  readonly new: string
}

export interface ApplyRevisionInput {
  readonly DiscoveryNumber: string
  readonly Dispose: DispositionStatus
  readonly Patch?: RevisionPatch
  readonly Range?: string
  readonly ChangeDescription?: string
  readonly ProposalNumber?: string
  readonly AuditRecordHash?: string
  /** Default Revise the manuscript;A substitute biography dictated by the author Author's hand modification(M1 design §3,Included in the same revision agreement). */
  readonly GenerateModule?: string
}

export type ApplyRevisionResult =
  | {
      readonly ok: true
      readonly relPath?: string
      readonly AuditRecordHash: string
      /** When producing a new manuscript:phaseYesparent versionofrow leveldifference. */
      readonly diff?: readonly DiffLine[]
      /** Follow-up scope report(M1:Returns after writing twice,No automatic polishing/review). */
      readonly followup?: FollowupReport
    }
  | { readonly ok: false; readonly reason: string }

const TRUE_SOURCE = ['world book', 'outline', 'work contract', 'Conception', 'ledger', 'book memory'] as const

function checkRecord(record: ReviewRecord, actualHash: string, expectedHash?: string): string | undefined {
  if (expectedHash !== undefined && !/^[a-f0-9]{64}$/.test(expectedHash)) return 'Audit record hash format is invalid'
  if (expectedHash !== undefined && expectedHash !== actualHash) return 'The audit record has changed. Please query the status again and read the record before processing.'
  const seen = new Set<string>()
  for (const finding of record.Question) {
    if (!finding.DiscoveryNumber.trim()) return 'Audit records contain empty discovery item numbers'
    if (seen.has(finding.DiscoveryNumber)) return `Audit records contain duplicate discovery item numbers:${finding.DiscoveryNumber}`
    seen.add(finding.DiscoveryNumber)
  }
  return undefined
}

function upstreamAllowed(disposition: DispositionStatus, changesDraft: boolean): boolean {
  return !changesDraft && ['Pending', 'Author reserved', 'Dismissed', 'Unable to judge', 'Proposal forwarded'].includes(disposition)
}

/**
 * 「Proposal forwarded"Only used to affect the true sourceofDiscovery:Change descriptionMustQuoteoneportionPassedofproposal(「proposal NNNN").
 * Return undefined expressYestorememberenter.
 */
function forwardedNumber(explicit: string | undefined, note: string | undefined): string | undefined {
  if (explicit !== undefined) return /^\d{4}$/.test(explicit) ? explicit : undefined
  const mentions = [...(note ?? '').matchAll(/proposal\s*(\d+)/g)]
  return mentions.length === 1 && /^\d{4}$/.test(mentions[0]![1]!) ? mentions[0]![1] : undefined
}

function checkForwarded(bookRoot: string, key: Pick<ChapterKey, 'Volume' | 'Chapter' | 'ChapterName'>, id: string, scope: string | undefined, number: string | undefined): string | undefined {
  if (!touchesTrueSource(scope)) return `Discovery ${id}: "Redirected Proposal" is only used for discovery items that affect the true source; Correction method: Change to Accepted Modification, Resolved, etc.`
  if (number === undefined) return `Discovery ${id}: The proposal number is missing or the number is illegal; correction method: pass the four-digit proposal number`
  const loaded = loadProposal(bookRoot, number)
  if (!loaded.ok) return `Discovery ${id}:${loaded.reason};Correction method:Use first novel_record_proposal Register proposal`
  const doc = parseDocument(loaded.text)
  const status = doc.ok ? doc.data.fields['Status'] : undefined
  if (status !== 'Passed') return `Discovery ${id}:proposal ${number} Statusfor「${String(status ?? 'Unable to read')}",No「Passed";Correction method:Use first novel_resolve_proposal Report author's decision,PassafterAgainremember「Proposal forwarded"`
  const links = doc.ok ? doc.data.fields['RelatedFindings'] : undefined
  if (!Array.isArray(links) || !links.some(link => link !== null && typeof link === 'object'
    && link.Volume === key.Volume && link.Chapter === key.Chapter && link.ChapterName === key.ChapterName && link.DiscoveryNumber === id)) {
    return `Discovery ${id}:proposal ${number} Not associatedthis chapterthisitems found;Correction method:Register proposaltimefill inRelated findings,andpleaseAuthor's verdicttheproposal`
  }
  return undefined
}

function touchesTrueSource(scope: string | undefined): boolean {
  if (scope === undefined || scope.trim() === '') return false
  return TRUE_SOURCE.some((s) => scope.includes(s))
}

function uniqueReplace(haystack: string, oldText: string, newText: string):
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly reason: string } {
  if (oldText === '') return { ok: false, reason: 'The old patch text is empty' }
  const parts = haystack.split(oldText)
  if (parts.length === 1) return { ok: false, reason: 'Patch old article missed and awaits review' }
  if (parts.length > 2) return { ok: false, reason: 'Patch old article hit is not unique' }
  return { ok: true, text: parts.join(newText) }
}

/** fallrealoneitems foundDispose.true sourcechangeuniformlyreport,Not herethiswrite. */
function applyRevisionLocked(
  bookRoot: string,
  key: Pick<ChapterKey, 'Volume' | 'Chapter' | 'ChapterName'>,
  input: ApplyRevisionInput,
): ApplyRevisionResult {
  if (!(DispositionStatusList as readonly string[]).includes(input.Dispose)) return { ok: false, reason: illegalDisposition(input.DiscoveryNumber, input.Dispose) }
  if (touchesTrueSource(input.Range) && !upstreamAllowed(input.Dispose, input.Patch !== undefined)) return { ok: false, reason: UPSTREAM_REASON }
  if (input.Dispose === 'Pending' && input.Patch !== undefined) {
    return { ok: false, reason: 'Disposefor「Pending"Not allowedwith patch--Give firstexplicitDispose,orChange to「Changes accepted"' }
  }

  const snapshot = readReviewRecordForUpdate(bookRoot, key)
  if (!snapshot.ok) return snapshot
  const { record } = snapshot
  const conflict = checkRecord(record, snapshot.hash, input.AuditRecordHash)
  if (conflict !== undefined) return { ok: false, reason: conflict }
  const idx = record.Question.findIndex((p) => p.DiscoveryNumber === input.DiscoveryNumber)
  if (idx < 0) return { ok: false, reason: `Found item does not exist:${input.DiscoveryNumber}` }

  const finding = record.Question[idx]!
  if ((touchesTrueSource(input.Range) || touchesTrueSource(finding.ScopeOfInfluence)) && !upstreamAllowed(input.Dispose, input.Patch !== undefined)) {
    return { ok: false, reason: UPSTREAM_REASON }
  }
  if (input.Dispose === 'Proposal forwarded') {
    if (input.Patch !== undefined) return { ok: false, reason: UPSTREAM_REASON }
    const bad = checkForwarded(bookRoot, key, input.DiscoveryNumber, finding.ScopeOfInfluence, forwardedNumber(input.ProposalNumber, input.ChangeDescription))
    if (bad !== undefined) return { ok: false, reason: bad }
  }

  let relPath: string | undefined
  let diff: readonly DiffLine[] | undefined
  const ops: FileOp[] = []
  const shouldPatch = (input.Dispose === 'Resolved' || input.Dispose === 'Changes accepted') && input.Patch !== undefined
  if (shouldPatch) {
    const pending = findPendingReviewDraft(bookRoot, key)
    if (pending === null) return { ok: false, reason: 'No manuscripts awaiting review' }
    const doc = parseDocument(pending.text)
    if (!doc.ok) return { ok: false, reason: `Failed to parse the manuscript for review:${doc.detail}` }
    // Patches only match on the body;The candidate fact segment is passed through as is,Improper text modification
    const split = splitCandidateFacts(doc.data.body)
    const replaced = uniqueReplace(split.prose, input.Patch!.old, input.Patch!.new)
    if (!replaced.ok) return replaced
    // Revise the manuscript and produce a new version:Keep the original manuscript as it is,Patches can be retroactive to specific versions(and writing/Polish the same version semantics)
    const parent = extractVersionFields(doc.data.fields).Version
    const baseVer = parent === null ? initialVersion('Revise the manuscript') : bumpVersion(parent, 'Revise the manuscript')
    const ver = { ...baseVer, ...(input.GenerateModule === undefined ? {} : { GenerateModule: input.GenerateModule }) }
    relPath = path.posix.join(paths.DraftDirectory(key.Volume, key.ChapterName), nextDraftFileName(bookRoot, key))
    ops.push(...prepareDraftDemotions(bookRoot, key, relPath))
    const fields = applyVersionFields({ ...doc.data.fields, Role: 'ManuscriptToBeReviewed', Selected: true }, ver)
    ops.push({ relPath, content: serializeDocument(fields, composeBody(replaced.text, split.facts), DraftFieldOrder) })
    diff = lineDiff(split.prose, replaced.text)
  }

  const Question = record.Question.map((p, i) => (
    i === idx ? { ...p, Dispose: input.Dispose, DispositionStatus: input.Dispose, ...(input.Dispose === 'Proposal forwarded' ? { ForwardProposal: { ProposalNumber: forwardedNumber(input.ProposalNumber, input.ChangeDescription)! } } : {}), ...(input.ChangeDescription === undefined ? {} : { DisposalInstructions: input.ChangeDescription }) } : p
  ))
  const content = serializeReviewRecord({ ...record, Question })
  ops.push({ relPath: paths.AuditRecords(key.Volume, key.ChapterName), content })
  writeBatchAtomic(bookRoot, ops)
  const AuditRecordHash = reviewRecordHashOf(content)

  // Follow-up scope report(M1:Both writes return,The same goes for just changing the disposal)--Calculate the text of the current manuscript to be reviewed,No automatic polishing/review
  const pending = findPendingReviewDraft(bookRoot, key)
  const pendingDoc = pending === null ? null : parseDocument(pending.text)
  const NewText = pendingDoc !== null && pendingDoc.ok ? pendingDoc.data.body : ''
  const followup = followupReport(bookRoot, key, NewText, loadReviewRecord(bookRoot, key))
  return relPath === undefined ? { ok: true, followup, AuditRecordHash } : { ok: true, relPath, diff, followup, AuditRecordHash }
}

export const applyRevision = bookWriter(applyRevisionLocked)

export interface RevisionBatchDisposition {
  readonly DiscoveryNumber: string
  readonly Dispose: DispositionStatus
  /** subagentmappingChecklistorAuthormouthdescribeofThatoneOKChange description. */
  readonly ChangeDescription?: string
  readonly ProposalNumber?: string
}

export interface ApplyRevisionBatchInput {
  readonly AuditRecordHash?: string
  readonly Volume: number
  readonly Chapter: number
  readonly ChapterName: string
  /** entire manuscript prose(Change manuscript agency output);Not passed on= onlywrite backDispose,Noproducenew manuscript. */
  readonly NewManuscriptText?: string
  /** Not passed on=Inheritsourcemanuscriptcandidate factssegment. */
  readonly CandidateFacts?: readonly string[]
  /** Default Manuscript editing agent;The author's hand-written biography Author's hand modification(D7). */
  readonly GenerateModule?: string
  readonly Dispose: readonly RevisionBatchDisposition[]
}

export type ApplyRevisionBatchResult =
  | { readonly ok: true; readonly relPath?: string; readonly NumberOfUpdates: number; readonly AuditRecordHash: string }
  | { readonly ok: false; readonly reason: string }

/**
 * Disposal batch implementation(R9/design §5.1):Write a new draft at once and write it all back,RenonestepVerification failedDon't write the whole batch.
 * New manuscript only moves prose;Candidate facts follow the original manuscript,Unless explicitly passed candidate facts Cover.
 */
function applyRevisionBatchLocked(
  bookRoot: string,
  input: ApplyRevisionBatchInput,
): ApplyRevisionBatchResult {
  const key = { Volume: input.Volume, Chapter: input.Chapter, ChapterName: input.ChapterName }
  const snapshot = readReviewRecordForUpdate(bookRoot, key)
  if (!snapshot.ok) return snapshot
  const { record } = snapshot
  const conflict = checkRecord(record, snapshot.hash, input.AuditRecordHash)
  if (conflict !== undefined) return { ok: false, reason: conflict }
  if (input.Dispose.length === 0) return { ok: false, reason: 'Disposal list is empty' }
  const byId = new Map(record.Question.map((p) => [p.DiscoveryNumber, p]))
  const seen = new Set<string>()
  for (const d of input.Dispose) {
    if (seen.has(d.DiscoveryNumber)) return { ok: false, reason: `Duplicate disposition number:${d.DiscoveryNumber}` }
    seen.add(d.DiscoveryNumber)
    if (!(DispositionStatusList as readonly string[]).includes(d.Dispose)) {
      return { ok: false, reason: illegalDisposition(d.DiscoveryNumber, d.Dispose) }
    }
    const finding = byId.get(d.DiscoveryNumber)
    if (finding === undefined) return { ok: false, reason: `Found item does not exist:${d.DiscoveryNumber}` }
    if (touchesTrueSource(finding.ScopeOfInfluence) && !upstreamAllowed(d.Dispose, input.NewManuscriptText !== undefined || input.CandidateFacts !== undefined)) {
      return { ok: false, reason: `Discovery ${d.DiscoveryNumber}:${UPSTREAM_REASON}. Correction method: Move this item out of this batch and use a pure processing batch without new manuscripts and patches. Can be recorded as reserved by the author, rejected, unable to judge, or forwarded to the proposal` }
    }
    if (d.Dispose === 'Proposal forwarded') {
      if (input.NewManuscriptText !== undefined || input.CandidateFacts !== undefined) return { ok: false, reason: `Discovery ${d.DiscoveryNumber}:${UPSTREAM_REASON}` }
      const bad = checkForwarded(bookRoot, input, d.DiscoveryNumber, finding.ScopeOfInfluence, forwardedNumber(d.ProposalNumber, d.ChangeDescription))
      if (bad !== undefined) return { ok: false, reason: bad }
    }
  }

  const ops: FileOp[] = []
  let relPath: string | undefined
  if (input.NewManuscriptText !== undefined) {
    const pending = findPendingReviewDraft(bookRoot, key)
    if (pending === null) return { ok: false, reason: 'No manuscripts awaiting review' }
    const doc = parseDocument(pending.text)
    if (!doc.ok) return { ok: false, reason: `Failed to parse the manuscript for review:${doc.detail}` }
    const split = splitCandidateFacts(doc.data.body)
    const facts = input.CandidateFacts ?? split.facts
    const parent = extractVersionFields(doc.data.fields).Version
    const baseVer = parent === null ? initialVersion('Revise the manuscript') : bumpVersion(parent, 'Revise the manuscript')
    const ver = {
      ...baseVer,
      ...(input.GenerateModule === undefined ? {} : { GenerateModule: input.GenerateModule }),
      SourceSnapshot: { DisposalNumber: input.Dispose.map((d) => d.DiscoveryNumber) },
    }
    relPath = path.posix.join(paths.DraftDirectory(key.Volume, key.ChapterName), nextDraftFileName(bookRoot, key))
    ops.push(...prepareDraftDemotions(bookRoot, key, relPath))
    const fields = applyVersionFields({
      ...doc.data.fields,
      Role: 'ManuscriptToBeReviewed',
      Selected: true,
    }, ver)
    ops.push({ relPath, content: serializeDocument(fields, composeBody(input.NewManuscriptText, facts), DraftFieldOrder) })
  }

  const Question = record.Question.map((p) => {
    const d = input.Dispose.find((x) => x.DiscoveryNumber === p.DiscoveryNumber)
    if (d === undefined) return p
    return { ...p, Dispose: d.Dispose, DispositionStatus: d.Dispose, ...(d.Dispose === 'Proposal forwarded' ? { ForwardProposal: { ProposalNumber: forwardedNumber(d.ProposalNumber, d.ChangeDescription)! } } : {}), ...(d.ChangeDescription === undefined ? {} : { DisposalInstructions: d.ChangeDescription }) }
  })
  const content = serializeReviewRecord({ ...record, Question })
  ops.push({
    relPath: paths.AuditRecords(key.Volume, key.ChapterName),
    content,
  })
  writeBatchAtomic(bookRoot, ops)
  return { ok: true, relPath, NumberOfUpdates: input.Dispose.length, AuditRecordHash: reviewRecordHashOf(content) }
}

export const applyRevisionBatch = bookWriter(applyRevisionBatchLocked)

export interface IngestAuthorRevisionResult {
  readonly ok: true
  readonly relPath: string
  readonly diff: readonly DiffLine[]
  readonly followup: FollowupReport
}
export type IngestAuthorRevisionFailure = { readonly ok: false; readonly reason: string }

/**
 * Ingest the full text edited by the author(M1 design §3):The entire chapter text posted by the author**Place the order as it is**(only \r\n→\n and ending
 * Empty lines normalized,Line breaks and punctuation in the text remain unchanged),version+1,DowngradeoldManuscript to be reviewed,`Generate module=Author's hand modification`.
 * The discovery items will not be dealt with at all;ReturnFollow-up scope reportwithphaseYesparent versionofrow leveldifference.
 * Lord Agent Not allowedput「onesegmentopinion"or「onesegmentreplace"Send it here API--Then go separately recordAuthorFinding
 * with patched applyRevision.
 */
function ingestAuthorRevisionLocked(
  bookRoot: string,
  key: Pick<ChapterKey, 'Volume' | 'Chapter' | 'ChapterName'>,
  body: string,
): IngestAuthorRevisionResult | IngestAuthorRevisionFailure {
  if (body.trim() === '') return { ok: false, reason: 'The author\'s full text is empty' }
  const pending = findPendingReviewDraft(bookRoot, key)
  if (pending === null) return { ok: false, reason: 'No manuscripts awaiting review' }
  const doc = parseDocument(pending.text)
  if (!doc.ok) return { ok: false, reason: `Failed to parse the manuscript for review:${doc.detail}` }

  const parentBody = doc.data.body
  const parent = extractVersionFields(doc.data.fields).Version
  const baseVer = parent === null ? initialVersion('AuthorSHandModification') : bumpVersion(parent, 'AuthorSHandModification')
  const ver = { ...baseVer, GenerateModule: 'AuthorSHandModification' }
  const relPath = path.posix.join(paths.DraftDirectory(key.Volume, key.ChapterName), nextDraftFileName(bookRoot, key))
  demoteOtherPendingDrafts(bookRoot, key, relPath)
  const fields = applyVersionFields(
    { ...doc.data.fields, Role: 'ManuscriptToBeReviewed', Selected: true },
    ver,
  )
  writeFileAtomic(bookRoot, relPath, serializeDocument(fields, body, DraftFieldOrder))

  const record = loadReviewRecord(bookRoot, key)
  const followup = followupReport(bookRoot, key, body, record)
  const diff = lineDiff(parentBody, body)
  return { ok: true, relPath, diff, followup }
}

export const ingestAuthorRevision = bookWriter(ingestAuthorRevisionLocked)
