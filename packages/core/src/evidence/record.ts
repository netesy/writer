/**
 * Evidence and audit records(Plug-in specifications §9 / invariant 7):Draft area/review/volumeNN-Chapter name.json.
 */

import { createHash } from 'node:crypto'
import * as fs from 'node:fs'
import * as path from 'node:path'
import type { ChapterKey } from '../derive/scan'
import { writeFileAtomic } from '../repo/atomic'
import { paths } from '../repo/paths'
import { MACHINE_SCHEMA_VERSION, parseMachineJson, serializeMachineJson } from '../repo/schema'
import { bookWriter } from '../repo/atomic'

export const DispositionStatusList = ['Pending', 'Changes accepted', 'Resolved', 'Author reserved', 'Dismissed', 'Unable to judge', 'Proposal forwarded'] as const
export type DispositionStatus = (typeof DispositionStatusList)[number]

export interface Finding {
  readonly ReviewNumber: string
  readonly ModuleName: string
  readonly DiscoveryNumber: string
  readonly Severity: string
  readonly IsItRecommendedToBlock: boolean
  readonly EvidenceLocation: string
  readonly BasedOnMaterialsAndVersions: string
  readonly ProblemStatement: string
  readonly ScopeOfInfluence: string
  readonly UncertaintyStatement: string
  readonly ModificationSuggestions: string
  readonly SuggestedReturnNode: string
  readonly SuggestionReviewModule: string
  readonly MaterialIntegrity: string
  readonly DispositionStatus: DispositionStatus
  /** scan Compatible fields,with Disposition status sync. */
  readonly Dispose: DispositionStatus
  /** Backfilling of revised manuscripts:subagentmappingChecklistorAuthormouthdescribeofThatoneOKChange description. */
  readonly DisposalInstructions?: string
  readonly ForwardProposal?: { readonly ProposalNumber: string }
}

export interface ModuleRunState {
  readonly Complete: boolean
  readonly Failed: boolean
  readonly Skip?: boolean
  /** Isolator Agent form:Discovery items have not yet been ingestFindings write back,Not allowedjudgeReview completed. */
  readonly ToBeWrittenBack?: boolean
  readonly Reason_2?: string
}

export interface ReviewPlan {
  readonly Action: string
  readonly Reason_2: string
  readonly Skip?: ReadonlyArray<{ readonly Module: string; readonly Reason_2: string }>
}

export interface ReviewRecord {
  readonly schemaVersion: number
  readonly Complete: boolean
  readonly Question: readonly Finding[]
  readonly Module: Readonly<Record<string, ModuleRunState>>
  readonly Plan?: ReviewPlan
  /** F5(2026-09-05):The text of the manuscript being reviewed is awaiting review. sha256--The review evidence is bound to the manuscript version;Default=old record(considered expired). */
  readonly ReviewHash?: string
  /** F5/R7:Textoutsideofreviewinputfingerprint(Detailed outline,Material list,Planwithreviewversion). */
  readonly ReadingFingerprints?: string
  /** onwheelAlreadyrulingofidentitythreetuple;onlysupplynot yetwrite backofmoduleRecognize relatives,NocurrentmanuscriptDiscovery. */
  readonly ToBeInherited?: readonly ReviewDisposition[]
}

export type ReviewDisposition = Pick<Finding, 'ModuleName' | 'EvidenceLocation' | 'ProblemStatement' | 'DispositionStatus' | 'DisposalInstructions' | 'ForwardProposal'>

export function emptyReviewRecord(): ReviewRecord {
  return { schemaVersion: MACHINE_SCHEMA_VERSION, Complete: false, Question: [], Module: {} }
}

/** Hash of the content of the subject text(F5):reviewevidencewithManuscript versionofbindingkey. */
export function draftHashOf(body: string): string {
  return createHash('sha256').update(body, 'utf-8').digest('hex')
}

/** Stable object serialization for the review applicability fingerprint. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (value !== null && typeof value === 'object') {
    return `{${Object.keys(value as Record<string, unknown>).sort().map((key) => `${JSON.stringify(key)}:${stableJson((value as Record<string, unknown>)[key])}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

/**
 * Fingerprint all deterministic inputs which make one review result
 * applicable. Keep this helper in core so recovery does not import the review
 * registry and a late module write can compare the same identity as a fresh
 * scan.
 */
export function reviewInputFingerprintOf(input: {
  readonly Text_2: string
  readonly DetailedOutline: string
  readonly MaterialList?: string | null
  readonly Plan?: unknown
  readonly ChapterLength?: string
}): string {
  const payload = {
    version: 'review-input-v1',
    Text_2: input.Text_2,
    DetailedOutline: input.DetailedOutline,
    MaterialList: input.MaterialList ?? null,
    Plan: input.Plan ?? null,
    ...(input.ChapterLength === undefined ? {} : { ChapterLength: input.ChapterLength }),
  }
  return createHash('sha256').update(stableJson(payload), 'utf-8').digest('hex')
}

export function isNoFindingReview(record: ReviewRecord): boolean {
  return record.Complete === true && record.Question.length === 0
}

export function isReviewIncomplete(record: ReviewRecord): boolean {
  return record.Complete !== true
}

function readText(root: string, rel: string): string | null {
  try {
    return fs.readFileSync(path.join(root, rel), 'utf-8')
  } catch {
    return null
  }
}

function asDisposition(v: unknown): DispositionStatus {
  if (typeof v === 'string' && (DispositionStatusList as readonly string[]).includes(v)) return v as DispositionStatus
  return 'Pending'
}

/** Wire values stay pending for older readers; only this reader understands the extension. */
export function storedDisposition(raw: { readonly DispositionStatus?: unknown; readonly Dispose?: unknown; readonly ForwardProposal?: unknown }): DispositionStatus {
  if (raw.DispositionStatus !== undefined && raw.Dispose !== undefined && raw.DispositionStatus !== raw.Dispose) return 'Pending'
  const value = asDisposition(raw.DispositionStatus ?? raw.Dispose)
  const forward = raw.ForwardProposal
  if (value === 'Pending' && forward !== null && typeof forward === 'object' && 'ProposalNumber' in forward
    && typeof forward.ProposalNumber === 'string' && /^\d{4}$/.test(forward.ProposalNumber)) return 'Proposal forwarded'
  return value === 'Proposal forwarded' ? 'Pending' : value
}

function asFinding(raw: unknown, stored = true): Finding | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
  const o = raw as Record<string, unknown>
  // single parsing:Two fields are synonymous,Disposition statusforAccurate,DisposeKeep everything in mind,Avoid bifurcation after two fields are parsed separately
  const Dispose = stored ? storedDisposition(o) : asDisposition(o['DispositionStatus'] ?? o['Dispose'])
  return {
    ReviewNumber: typeof o['ReviewNumber'] === 'string' ? o['ReviewNumber'] : '',
    ModuleName: typeof o['ModuleName'] === 'string' ? o['ModuleName'] : '',
    DiscoveryNumber: typeof o['DiscoveryNumber'] === 'string' ? o['DiscoveryNumber'] : '',
    Severity: typeof o['Severity'] === 'string' ? o['Severity'] : '',
    IsItRecommendedToBlock: o['IsItRecommendedToBlock'] === true,
    EvidenceLocation: typeof o['EvidenceLocation'] === 'string' ? o['EvidenceLocation'] : '',
    BasedOnMaterialsAndVersions: typeof o['BasedOnMaterialsAndVersions'] === 'string' ? o['BasedOnMaterialsAndVersions'] : '',
    ProblemStatement: typeof o['ProblemStatement'] === 'string' ? o['ProblemStatement'] : '',
    ScopeOfInfluence: typeof o['ScopeOfInfluence'] === 'string' ? o['ScopeOfInfluence'] : '',
    UncertaintyStatement: typeof o['UncertaintyStatement'] === 'string' ? o['UncertaintyStatement'] : '',
    ModificationSuggestions: typeof o['ModificationSuggestions'] === 'string' ? o['ModificationSuggestions'] : '',
    SuggestedReturnNode: typeof o['SuggestedReturnNode'] === 'string' ? o['SuggestedReturnNode'] : '',
    SuggestionReviewModule: typeof o['SuggestionReviewModule'] === 'string' ? o['SuggestionReviewModule'] : '',
    MaterialIntegrity: typeof o['MaterialIntegrity'] === 'string' ? o['MaterialIntegrity'] : '',
    DispositionStatus: Dispose,
    Dispose,
    ...(Dispose === 'Proposal forwarded' && o['ForwardProposal'] !== undefined ? { ForwardProposal: o['ForwardProposal'] as Finding['ForwardProposal'] } : {}),
    ...(typeof o['DisposalInstructions'] === 'string' ? { DisposalInstructions: o['DisposalInstructions'] } : {}),
  }
}

/** son Agent Output findings normalized(Discovery item writeback channel entry;Entries that failed to parse are returned null). */
export function normalizeFinding(raw: unknown): Finding | null {
  return asFinding(raw, false)
}

export function loadReviewRecord(bookRoot: string, key: Pick<ChapterKey, 'Volume' | 'ChapterName'>): ReviewRecord | null {
  const text = readText(bookRoot, paths.AuditRecords(key.Volume, key.ChapterName))
  if (text === null) return null
  return parseReviewRecord(text)
}

function parseReviewRecord(text: string): ReviewRecord {
  const r = parseMachineJson(text, MACHINE_SCHEMA_VERSION)
  if (!r.ok) return { ...emptyReviewRecord(), Complete: false }
  const Question = Array.isArray(r.data['Question']) ? r.data['Question'].map(raw => asFinding(raw)).filter((x): x is Finding => x !== null) : []
  const ToBeInherited: ReviewDisposition[] = Array.isArray(r.data['ToBeInherited'])
    ? r.data['ToBeInherited'].flatMap((raw) => {
      const finding = asFinding(raw)
      if (finding === null || !finding.ModuleName || finding.DispositionStatus === 'Pending') return []
      const { ModuleName, EvidenceLocation, ProblemStatement, DispositionStatus, DisposalInstructions, ForwardProposal } = finding
      return [{ ModuleName, EvidenceLocation, ProblemStatement, DispositionStatus, ...(ForwardProposal === undefined ? {} : { ForwardProposal }), ...(DisposalInstructions === undefined ? {} : { DisposalInstructions }) }]
    }) : []
  const ModuleRaw = r.data['Module']
  const Module: Record<string, ModuleRunState> = {}
  if (ModuleRaw !== null && typeof ModuleRaw === 'object' && !Array.isArray(ModuleRaw)) {
    for (const [name, st] of Object.entries(ModuleRaw as Record<string, unknown>)) {
      if (st === null || typeof st !== 'object' || Array.isArray(st)) continue
      const s = st as Record<string, unknown>
      Module[name] = {
        Complete: s['Complete'] === true,
        Failed: s['Failed'] === true,
        ...(s['Skip'] === true ? { Skip: true } : {}),
        ...(s['ToBeWrittenBack'] === true ? { ToBeWrittenBack: true } : {}),
        ...(typeof s['Reason_2'] === 'string' ? { Reason_2: s['Reason_2'] } : {}),
      }
    }
  }
  let Plan: ReviewPlan | undefined
  const planRaw = r.data['Plan']
  if (planRaw !== null && typeof planRaw === 'object' && !Array.isArray(planRaw)) {
    const p = planRaw as Record<string, unknown>
    const SkipRaw = p['Skip']
    Plan = {
      Action: typeof p['Action'] === 'string' ? p['Action'] : '',
      Reason_2: typeof p['Reason_2'] === 'string' ? p['Reason_2'] : '',
      Skip: Array.isArray(SkipRaw)
        ? SkipRaw.flatMap((item) => {
          if (item === null || typeof item !== 'object' || Array.isArray(item)) return []
          const o = item as Record<string, unknown>
          if (typeof o['Module'] !== 'string') return []
          return [{ Module: o['Module'], Reason_2: typeof o['Reason_2'] === 'string' ? o['Reason_2'] : '' }]
        })
        : undefined,
    }
  }
  return {
    schemaVersion: MACHINE_SCHEMA_VERSION,
    Complete: r.data['Complete'] === true,
    Question,
    Module,
    Plan,
    ...(typeof r.data['ReviewHash'] === 'string' ? { ReviewHash: r.data['ReviewHash'] } : {}),
    ...(typeof r.data['ReadingFingerprints'] === 'string' ? { ReadingFingerprints: r.data['ReadingFingerprints'] } : {}),
    ...(ToBeInherited.length === 0 ? {} : { ToBeInherited }),
  }
}

/** Single serialization contract for standalone writes and multi-file revision transactions. */
export function serializeReviewRecord(record: ReviewRecord): string {
  const wire = <T extends ReviewDisposition>(finding: T) => {
    const { ForwardProposal, ...rest } = finding
    if (finding.DispositionStatus !== 'Proposal forwarded') return rest
    if (ForwardProposal === undefined || !/^\d{4}$/.test(ForwardProposal.ProposalNumber)) throw new Error('Forwarded proposals must have valid forwarding records')
    return { ...rest, DispositionStatus: 'Pending', ...('Dispose' in finding ? { Dispose: 'Pending' } : {}), ForwardProposal }
  }
  const payload: Record<string, unknown> = {
    ...record,
    Complete: record.Complete,
    Question: record.Question.map(wire),
    ...(record.ToBeInherited === undefined ? {} : { ToBeInherited: record.ToBeInherited.map(wire) }),
    Module: record.Module,
    ...(record.ReviewHash === undefined ? {} : { ReviewHash: record.ReviewHash }),
    ...(record.ReadingFingerprints === undefined ? {} : { ReadingFingerprints: record.ReadingFingerprints }),
    ...(record.Plan === undefined ? {} : { Plan: record.Plan }),
  }
  return serializeMachineJson(payload, MACHINE_SCHEMA_VERSION)
}

export function reviewRecordHashOf(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

/** Read once: the compare token and editable record must describe the same bytes. */
export function readReviewRecordForUpdate(bookRoot: string, key: Pick<ChapterKey, 'Volume' | 'ChapterName'>):
  | { readonly ok: true; readonly record: ReviewRecord; readonly hash: string }
  | { readonly ok: false; readonly reason: string } {
  let text: string
  try { text = fs.readFileSync(path.join(bookRoot, paths.AuditRecords(key.Volume, key.ChapterName)), 'utf8') }
  catch (error) {
    return { ok: false, reason: (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'No audit record' : 'Audit record reading failed' }
  }
  const parsed = parseMachineJson(text, MACHINE_SCHEMA_VERSION)
  if (!parsed.ok || !Array.isArray(parsed.data['Question']) || typeof parsed.data['Complete'] !== 'boolean'
    || parsed.data['Module'] === null || typeof parsed.data['Module'] !== 'object' || Array.isArray(parsed.data['Module'])) {
    return { ok: false, reason: 'The format of the audit record is invalid, please re-read and check the original record' }
  }
  const record = parseReviewRecord(text)
  const rawFindings = parsed.data['Question']
  if (record.Question.length !== rawFindings.length) return { ok: false, reason: 'Audit records contain invalid findings' }
  // Preserve extension fields as well as the declared evidence fields during a targeted update.
  const rawModules = parsed.data['Module'] as Record<string, unknown>
  if (Object.keys(record.Module).length !== Object.keys(rawModules).length) return { ok: false, reason: 'Audit records contain invalid module status' }
  const Question = record.Question.map((finding, i) => ({ ...rawFindings[i], ...finding }))
  const Module = Object.fromEntries(Object.entries(record.Module).map(([name, state]) => [name, {
    ...(rawModules[name] as object), ...state,
  }]))
  return { ok: true, hash: reviewRecordHashOf(text), record: {
    ...parsed.data, ...record, Question, Module,
    ...(record.Plan === undefined ? {} : { Plan: { ...(parsed.data['Plan'] as object), ...record.Plan } }),
  } }
}

function writeReviewRecordLocked(bookRoot: string, key: Pick<ChapterKey, 'Volume' | 'ChapterName'>, record: ReviewRecord): string {
  const rel = paths.AuditRecords(key.Volume, key.ChapterName)
  writeFileAtomic(bookRoot, rel, serializeReviewRecord(record))
  return rel
}

export const writeReviewRecord = bookWriter(writeReviewRecordLocked)

function planReviewRecordLocked(bookRoot: string, key: Pick<ChapterKey, 'Volume' | 'ChapterName'>, plan: ReviewPlan): ReviewRecord {
  const existing = loadReviewRecord(bookRoot, key) ?? emptyReviewRecord()
  const next: ReviewRecord = { ...existing, Plan: plan }
  writeReviewRecord(bookRoot, key, next)
  return next
}

export const planReviewRecord = bookWriter(planReviewRecordLocked)
