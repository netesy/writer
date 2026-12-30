/**
 * Audit arrangement assistance:Plan leaves traces + RegisterCheckexecute.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import {
  MACHINE_SCHEMA_VERSION,
  countPendingReviewDrafts,
  countProseText,
  chapterLengthIdentity,
  checkChapterLength,
  readChapterLength,
  emptyReviewRecord,
  findPendingReviewDraft,
  loadReviewRecord,
  paths,
  planReviewRecord,
  writeReviewRecord,
  normalizeFinding,
  draftHashOf,
  reviewInputFingerprintOf,
  loadMaterialPackage,
  type LoadedMaterialPackage,
  type DraftFile,
  type ChapterKey,
  type Finding,
  type ModuleRunState,
  type ReviewPlan,
  type ReviewRecord,
  type ReviewDisposition,
  type ProseTextCounts,
  type ChapterLengthPolicy,
  type ChapterLengthCheck,
} from '@webnovel/core'
import { AuthorOpinionModuleName, findingId, registerDefaultChecks } from './checks'
import { getCheck, listChecks } from './registry'
import { bookWriter } from '@webnovel/core'

export interface ReviewKey {
  readonly Volume: number
  readonly Chapter: number
  readonly ChapterName: string
}

export interface RunReviewResult {
  readonly ok: boolean
  readonly reason?: string
  readonly record: ReviewRecord | null
  readonly MaterialSection?: Readonly<Record<string, string>>
  readonly TextStatistics?: ReviewProseStats
  readonly LengthCheck?: ChapterLengthCheck
}

export interface ReviewProseStats extends ProseTextCounts {
  readonly Manuscript: string
  readonly Version: number | null
  readonly ReviewHash: string
  readonly ReadingFingerprints: string
  readonly StatisticalCaliber: string
}

function readText(root: string, rel: string): string | null {
  try {
    return fs.readFileSync(path.join(root, rel), 'utf-8')
  } catch {
    return null
  }
}

function reviewId(key: ReviewKey): string {
  return `trial-${String(key.Volume).padStart(2, '0')}-${String(key.Chapter).padStart(4, '0')}`
}

function reviewInput(bookRoot: string, key: ReviewKey, plan: ReviewPlan | undefined): { pending: DraftFile; outline: string; bodyHash: string; fingerprint: string; materials: LoadedMaterialPackage; length: ChapterLengthPolicy } | null {
  const pending = findPendingReviewDraft(bookRoot, key)
  if (pending === null) return null
  const outline = readText(bookRoot, paths.ConfirmDetails(key.Volume, key.Chapter, key.ChapterName)) ?? ''
  const materials = loadMaterialPackage(bookRoot, key)
  const length = readChapterLength(bookRoot)
  return {
    pending,
    outline,
    bodyHash: draftHashOf(pending.body),
    fingerprint: reviewInputFingerprintOf({ Text_2: pending.body, DetailedOutline: outline, MaterialList: materials.ReviewMaterialIdentification, Plan: plan, ChapterLength: chapterLengthIdentity(length) }),
    materials,
    length,
  }
}

/** Identity triple separator:unitdelimiterNoWillappearinDiscoverytextinside. */
const FINDING_KEY_SEP = '\u001F'

/**
 * Discovery item identity:The discovery item number is generated based on the serial number within the round.(The sequence number will shift after the previous item is solved.),
 * Therefore, only semantic triples can be used to recognize relatives across turns.,OtherwisewillDisposebringGive to anotheronequestion.
 */
function findingIdentity(finding: Pick<Finding, 'ModuleName' | 'EvidenceLocation' | 'ProblemStatement'>): string {
  return [finding.ModuleName, finding.EvidenceLocation, finding.ProblemStatement].join(FINDING_KEY_SEP)
}

function dispositionMap(record: ReviewRecord): Map<string, ReviewDisposition> {
  const result = new Map<string, ReviewDisposition>()
  for (const item of [...(record.ToBeInherited ?? []), ...record.Question]) {
    if (item.DispositionStatus === 'Pending') continue
    const { ModuleName, EvidenceLocation, ProblemStatement, DispositionStatus, DisposalInstructions, ForwardProposal } = item
    result.set(findingIdentity(item), { ModuleName, EvidenceLocation, ProblemStatement, DispositionStatus,
      ...(ForwardProposal === undefined ? {} : { ForwardProposal }),
      ...(DisposalInstructions === undefined ? {} : { DisposalInstructions }) })
  }
  return result
}

function inheritDisposition(finding: Finding, previous: Map<string, ReviewDisposition>): Finding {
  const old = previous.get(findingIdentity(finding))
  return old === undefined ? finding : { ...finding, Dispose: old.DispositionStatus, DispositionStatus: old.DispositionStatus,
    ...(old.ForwardProposal === undefined ? {} : { ForwardProposal: old.ForwardProposal }),
    ...(old.DisposalInstructions === undefined ? {} : { DisposalInstructions: old.DisposalInstructions }) }
}

function remainingDispositions(record: ReviewRecord, resetting: boolean, processed: ReadonlySet<string>): ReviewDisposition[] {
  const active = new Set(listChecks().filter(c => c.ExecutionForm !== 'Author').map(c => c.Name_2))
  const prior = resetting ? [...dispositionMap(record).values()] : record.ToBeInherited ?? []
  return prior.filter(item => active.has(item.ModuleName) && !processed.has(item.ModuleName))
}

function planReviewLocked(bookRoot: string, key: ReviewKey, plan: ReviewPlan): ReviewRecord {
  registerDefaultChecks()
  return planReviewRecord(bookRoot, key, plan)
}

export const planReview = bookWriter(planReviewLocked)

export function computeReview(bookRoot: string, key: ReviewKey): RunReviewResult {
  registerDefaultChecks()
  const pendingCount = countPendingReviewDrafts(bookRoot, key)
  if (pendingCount === 0) {
    return { ok: false, reason: 'No manuscripts awaiting review', record: null }
  }
  if (pendingCount > 1) {
    return { ok: false, reason: `The manuscript to be reviewed is not unique:${pendingCount}portion`, record: null }
  }

  const existing = loadReviewRecord(bookRoot, key) ?? emptyReviewRecord()
  const plan = existing.Plan
  const skips = new Map<string, string>()
  for (const item of plan?.Skip ?? []) {
    if (item.Reason_2.trim() !== '') skips.set(item.Module, item.Reason_2)
  }

  // F5(2026-09-05):The audit evidence is bound to the audited text hash.Changemanuscript(Hash mismatch)→New reading round:modulestatus reset,
  // Items found in old manuscripts are not retained(Except for author opinion items--Author's instructions are valid across manuscripts),oldCompletestateNoPretend againcurrentmanuscriptAlreadytrial.
  const inputIdentity = reviewInput(bookRoot, key, plan)
  if (inputIdentity === null) return { ok: false, reason: 'The manuscript to be reviewed disappears or is no longer unique during the review process', record: null }
  if (inputIdentity.materials.Question.length > 0) {
    return { ok: false, reason: `Materials need to be checked:${inputIdentity.materials.Question.join(';')}`, record: null }
  }
  const ReviewHash = inputIdentity.bodyHash
  const ReadingFingerprints = inputIdentity.fingerprint
  const stale = existing.ReadingFingerprints !== ReadingFingerprints
  const ReviewNumber = reviewId(key)
  // CheckwithfingerprintconsumptionsameportionreadenterSnapshot,readroomAuthor changesNocanputoldresultbindingArrivenewinput.
  const pending = inputIdentity.pending
  const counts = countProseText(pending.body)
  const LengthCheck = checkChapterLength(inputIdentity.length, counts.NumberOfEnglishCharacters)
  const MaterialVersion = pending.Version
  const input = {
    bookRoot,
    key: key as ChapterKey,
    ManuscriptToBeReviewed: pending.body,
    DetailedOutline: inputIdentity.outline,
    ReviewNumber,
    MaterialVersion: MaterialVersion === null ? pending.relPath : `${pending.relPath}@${MaterialVersion}`,
    MaterialSection: inputIdentity.materials.Segment,
    LengthCheck,
  }

  // Keep removed/legacy module keys as audit history, but never reuse their
  // completion state for the current input when the fingerprint is stale.
  const Module: Record<string, ModuleRunState> = { ...existing.Module }
  const OldDisposal = dispositionMap(existing)
  const checks = listChecks().filter((c) => c.ExecutionForm !== 'Author')
  const names = checks.map((c) => c.Name_2)
  // Deterministic moduleevery timerunAll will be recalculated;Isolator Agent Modules are discovered by ingestFindings
  // produce,MustacrosspassedThis timescriptrunReserve,OtherwisescriptwithSemanticswrite backofsuccessivelyThe order will bechangechangerecordcontent.
  const deterministicNames = new Set(checks.filter((c) => c.run !== undefined).map((c) => c.Name_2))
  const Question: Finding[] = stale
    ? existing.Question.filter((finding) => finding.ModuleName === AuthorOpinionModuleName)
    : existing.Question.filter((finding) => !deterministicNames.has(finding.ModuleName))

  for (const name of names) {
    const skipReason = skips.get(name)
    if (skipReason !== undefined) {
      Module[name] = { Complete: true, Failed: false, Skip: true, Reason_2: skipReason }
      continue
    }
    const mod = getCheck(name)
    if (mod === undefined) {
      Module[name] = { Complete: false, Failed: true, Reason_2: 'Not registered' }
      continue
    }
    try {
      if (mod.run === undefined) {
        // Isolator Agent form:Lord Agent Arrange and distribute(§9),This deterministic implementation is not adjustable run.
        // Discovery items required ingestFindings It's not complete until you write it back--Air review no longer automatically passes(Final decision:empty trial fail-closed).
        const previous = stale ? undefined : Module[name]
        Module[name] = previous?.Complete === true && previous.ToBeWrittenBack !== true
          ? previous
          : { Complete: false, Failed: false, ToBeWrittenBack: true, Reason_2: 'Isolator Agent Arrange' }
        continue
      }
      for (const finding of mod.run(input)) {
        Question.push(inheritDisposition(finding, OldDisposal))
      }
      Module[name] = { Complete: true, Failed: false }
    } catch (err) {
      Module[name] = { Complete: false, Failed: true, Reason_2: String(err) }
    }
  }

  /**
   * `module` mergehistorykeyonlyforstaytrace;`Complete` Only look at this roundProcesspassedofmodule.
   *
   * If we take the combined complete set every,oneoncebyfailed,ofafterBetake offorChange nameofmoduleWill be suppressed forever `Complete`,
   * The chapter is stuck in revision and cannot be cured by re-running it.--Audit records can only be modified manually JSON.
   */
  const Complete = names.every((name) => Module[name]?.Complete === true)
  const record: ReviewRecord = {
    schemaVersion: MACHINE_SCHEMA_VERSION,
    Complete,
    Question,
    Module,
    Plan: plan,
    ReviewHash,
    ReadingFingerprints,
    ToBeInherited: remainingDispositions(existing, stale, new Set([...deterministicNames, ...skips.keys()])),
  }
  const TextStatistics: ReviewProseStats = {
    Manuscript: pending.relPath,
    Version: pending.Version,
    ReviewHash,
    ReadingFingerprints,
    StatisticalCaliber: 'TextContainsChapter title,Does not contain frontmatter and draft candidate facts.ChangeOKunifyfor LF,gostart and endemptywhite;Number of characterspress Unicode code pointplan,Containsmarkpoint,Markdown markandinternalemptywhite;Number of non-whitespace charactersonlyCullemptywhite;Number of English charactersonlyplan Unicode Han character.',
    ...counts,
  }
  return { ok: true, record, MaterialSection: inputIdentity.materials.Segment, TextStatistics, LengthCheck }
}

/**
 * In-process write path(R21 write side):computeReview+WriterPlace the order.Skillsscriptonlytune computeReview
 * (The script is just calculated but not written),scriptCalculateoutofDeterministic moduleDiscoveryresident tool novel_record_review_findings
 * (ingestFindings Write back module by module)Place the order--modulestateSetup completed,DiscoveryWhole batch replacement,acrossTake turns to recognize relativesInheritold
 * Dispose,net effectwiththis letternumberwritediskconsistent.
 */
function runReviewLocked(bookRoot: string, key: ReviewKey): RunReviewResult {
  const result = computeReview(bookRoot, key)
  if (result.ok && result.record !== null) writeReviewRecord(bookRoot, key, result.record)
  return result
}

export const runReview = bookWriter(runReviewLocked)

/**
 * Found item writeback(Final decision:Block "empty trialPass"):Isolator Agent produceoutofDiscoverymerge intoAudit records.
 *
 * This module is set to {Complete:true, To be written back:false};merge into reuse runReview Existing cross-wheel recognition
 * (module name+evidence location+Problem Description Triplets retain the old handling),NoAnotherwriteNo.twoConfessing relativesrules.
 * every timeautomaticModule writebackMustcarryactualreviewinputoffingerprint;Author's opinionacrossmanuscriptvalid,Nobrushnewautomaticevidenceidentity.
 * BenmoduleThis roundresultWhole batch replacement,Other modulesstaytraceNomove;AllmoduleCompleteandNoneTo be written backtimerecordCompleteforTrue.
 */
function ingestFindingsLocked(
  bookRoot: string,
  key: ReviewKey,
  ModuleName: string,
  rawFindings: readonly unknown[],
  expectedFingerprint?: string,
  mode: 'Whole batch replacement' | 'Append' = 'Whole batch replacement',
): { readonly ok: boolean; readonly reason?: string; readonly record: ReviewRecord | null; readonly ModuleToBeWrittenBack?: readonly string[]; readonly DiscoveryNumber?: readonly string[] } {
  registerDefaultChecks()
  const check = getCheck(ModuleName)
  if (check === undefined) {
    return { ok: false, reason: `Unregistered review module:${ModuleName}`, record: null }
  }
  const authorOpinion = check.ExecutionForm === 'Author'
  if (mode === 'Append' && !authorOpinion) return { ok: false, reason: 'Only the author\'s opinion is allowed to be added, and automatic modules must still be written back in batches.', record: null }
  if (!authorOpinion && (typeof expectedFingerprint !== 'string' || expectedFingerprint.trim() === '')) {
    return { ok: false, reason: 'The automatic review result must carry the review fingerprint: each module writeback needs to provide the fingerprint of the actual review input, please re-run the review', record: null }
  }
  const previous = loadReviewRecord(bookRoot, key)
  if (mode === 'Append' && !previous) return { ok: false, reason: 'There is no review record and the author\'s comments cannot be added.', record: null }
  const existing = previous ?? emptyReviewRecord()

  const inputIdentity = reviewInput(bookRoot, key, existing.Plan)
  if (inputIdentity === null) return { ok: false, reason: 'There is no unique manuscript waiting for review. Rejection of write-back may be the result of an old manuscript.', record: null }
  if (!authorOpinion && expectedFingerprint !== inputIdentity.fingerprint) {
    return { ok: false, reason: 'The review result has expired: the write-back fingerprint is inconsistent with the current review input, please rerun the review', record: null }
  }
  if (!authorOpinion && inputIdentity.materials.Question.length > 0) {
    return { ok: false, reason: `Materials need to be checked:${inputIdentity.materials.Question.join(';')}`, record: null }
  }
  const hasPriorReviewState = existing.Complete || existing.Question.length > 0 || Object.keys(existing.Module).length > 0
  const stale = (existing.ReadingFingerprints !== undefined && existing.ReadingFingerprints !== inputIdentity.fingerprint)
    || (existing.ReadingFingerprints === undefined && hasPriorReviewState)
  // rerunpassTao(2026-09-18 Real machine defects D-002):recordChenoldtime,callSquarepasswithcurrentinputconsistentof
  // Reading fingerprints(deterministic scriptWhen the birth is rotatedout)That isproveDiscoveryYesnewrunof,press F5 Semantic reset after old rounds
  // receive--oldCompletestatewithold draftDiscoveryNoPretend againcurrentmanuscriptAlreadytrial(Author's opinionentryacrossmanuscriptReserve,Dispose
  // Family identification photoold).This roundFollow-upresultStill chasingArticletestfingerprint;Author's opinionitselfNoCan restart automaticallyreviewwheeltimes.
  const resetting = stale && !authorOpinion

  const OldDisposal = dispositionMap(existing)

  const findings: Finding[] = mode === 'Append' ? existing.Question.filter(item => item.ModuleName === ModuleName) : []
  const identities = new Map(findings.map(item => [findingIdentity(item), item.DiscoveryNumber]))
  const used = new Set(findings.map(item => item.DiscoveryNumber))
  const receivedIds: string[] = []
  let n = 1
  for (const raw of rawFindings) {
    if (raw !== null && typeof raw === 'object') {
      const value = raw as Record<string, unknown>
      if (value['DispositionStatus'] === 'Proposal forwarded' || value['Dispose'] === 'Proposal forwarded' || value['ForwardProposal'] !== undefined) {
        return { ok: false, reason: 'Found item writebackDo not accept transfer for disposal.pleaseuse novel_apply_revision or novel_apply_revision_batch Verify passed association proposals', record: null }
      }
    }
    const f = normalizeFinding(raw)
    if (f === null) continue
    const withModule: Finding = { ...f, ModuleName, ReviewNumber: reviewId(key) }
    const identity = findingIdentity(withModule)
    const priorId = mode === 'Append' ? identities.get(identity) : undefined
    if (priorId !== undefined) { receivedIds.push(priorId); continue }
    let id = findingId(withModule.ReviewNumber, ModuleName, n++)
    while (used.has(id)) id = findingId(withModule.ReviewNumber, ModuleName, n++)
    used.add(id); identities.set(identity, id); receivedIds.push(id)
    const numbered: Finding = { ...withModule, DiscoveryNumber: id }
    findings.push(inheritDisposition(numbered, OldDisposal))
  }

  // reset wheeltimes(resetting):oldCompletestateuniformlyNomakenumber,Each moduleMust presscurrentinputheavynewwrite back;
  // Items found in old manuscripts are not retained(Author's opinionacrossmanuscriptvalid),Recognize relativesDisposeStillpressthreetupleInherit.
  const Basequestion = resetting ? existing.Question.filter((p) => p.ModuleName === AuthorOpinionModuleName) : existing.Question
  const Basemodule = resetting ? {} : existing.Module
  const Question: Finding[] = [...Basequestion.filter((p) => p.ModuleName !== ModuleName), ...findings]
  const Module: Record<string, ModuleRunState> = {
    ...Basemodule,
    [ModuleName]: { Complete: true, Failed: false, ToBeWrittenBack: false },
  }
  const names = listChecks().filter((c) => c.ExecutionForm !== 'Author').map((c) => c.Name_2)
  // To-do and done have the same origin:recordinsideof「module"onlywrite backpassedkey(Both the first round and the reset round do not contain non-write-back modules.),
  // Filtering out the results and waiting for writing back will result in missed reports.;Calculation will always be based on the complete set of registered modules minus those who have completed it,Complete=Waitdois empty.
  const ModuleToBeWrittenBack = names.filter((name) => Module[name]?.Complete !== true || Module[name]?.ToBeWrittenBack === true)
  const Complete = ModuleToBeWrittenBack.length === 0
  const record: ReviewRecord = {
    ...existing,
    Complete,
    Question,
    Module,
    ...(authorOpinion ? {} : { ReviewHash: inputIdentity.bodyHash, ReadingFingerprints: inputIdentity.fingerprint }),
    ToBeInherited: remainingDispositions(existing, resetting, new Set([ModuleName])),
  }
  writeReviewRecord(bookRoot, key, record)
  return { ok: true, record, ModuleToBeWrittenBack, DiscoveryNumber: receivedIds }
}

export const ingestFindings = bookWriter(ingestFindingsLocked)

/**
 * Author's opinionwrite back(M1 design §3):Author"Just mentionopinion,NochangeText"time,opinionentercurrentwheelAudit records,
 * asDiscovery(module name=Author's opinion,Dispose=Pending,Suggested return node=Revise the manuscript),Draft bytes unchanged.
 * **Reject if there is no audit record**--NoByopinionByemptybuildrecord(OtherwiseDerivationwillChapterdirectjudgeArriveRevise the manuscript,skipCheckitemLibrary).
 * 「Author's opinion"moduleExecution form=「Author"(checks.ts):Noenter names.every CompleteJudgment,rerunNolose,
 * NotPendingDisposeInherit(withitsitDiscoverysameRecognize relativesrules).
 */
function recordAuthorFindingLocked(
  bookRoot: string,
  key: ReviewKey,
  input: { readonly ProblemStatement: string; readonly EvidenceLocation?: string; readonly ModificationSuggestions?: string },
): { readonly ok: true } | { readonly ok: false; readonly reason: string } {
  registerDefaultChecks()
  const existing = loadReviewRecord(bookRoot, key)
  if (existing === null) return { ok: false, reason: 'No audit record--firstCompleteonewheelreview(ContainsDeterministic checkwithSemanticswrite back),Author\'s opinionTalentYesYesattachofrecord' }
  const raw = {
    ModuleName: AuthorOpinionModuleName,
    ProblemStatement: input.ProblemStatement,
    ...(input.EvidenceLocation === undefined ? {} : { EvidenceLocation: input.EvidenceLocation }),
    ...(input.ModificationSuggestions === undefined ? {} : { ModificationSuggestions: input.ModificationSuggestions }),
    SuggestedReturnNode: 'Revise the manuscript',
  }
  const r = ingestFindingsLocked(bookRoot, key, AuthorOpinionModuleName, [raw], undefined, 'Append')
  if (!r.ok) return { ok: false, reason: r.reason ?? 'Author comment reply failed' }
  return { ok: true }
}

export const recordAuthorFinding = bookWriter(recordAuthorFindingLocked)
