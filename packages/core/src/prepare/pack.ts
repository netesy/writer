/**
 * Final preparation(Format specification §9.3):Assemble seven pieces + Checklist,Volume reconciliation reporting deviation,Checklist/volume reconciliationNoFile.
 */

import { createHash } from 'node:crypto'
import * as fs from 'node:fs'
import * as path from 'node:path'
import type { ChapterKey } from '../derive/scan'
import { writeBatchAtomic, type FileOp } from '../repo/atomic'
import { sealedChapterReason } from '../repo/chapter-seal'
import { parseDocument, serializeDocument } from '../repo/frontmatter'
import { paths } from '../repo/paths'
import { MACHINE_SCHEMA_VERSION, serializeMachineJson } from '../repo/schema'
import { countPendingReviewDrafts, countProseText, findPendingReviewDraft, splitCandidateFacts } from '../repo/drafts'
import { captureDraftRetention, draftRetentionDigest, verifyDraftRetention, type DraftRetentionManifest } from '../repo/draft-retention'
import { createReadonlyBookSnapshot } from '../maintenance/snapshot'
import { applyVersionFields, extractVersionFields, initialVersion } from '../provenance'
import { parseOutline } from '../outline/parse'
import { reconcileLedger } from '../ledger'
import {
  checkLedgerSectionFields,
  checkMemorySectionFields,
  memoryUpdateBaselines,
  parseFactSections,
  parseLedgerSections,
  parseMemorySections,
  parseTimelineSections,
} from '../settlement'
import { bookWriter } from '../repo/atomic'

export const PackageOfSevenPiecesToBeFinalized = [
  'Text.md',
  'change of facts.md',
  'Timeline changes.md',
  'Ledger changes.md',
  'Chapter summary.md',
  'volume reconciliation.md',
  'Book layer memory candidate.md',
] as const

/** Precipitation candidate(Precipitation subagent reconciliation output,Lord Agent by novel_prepare_pack incoming):chasesegmentPre-verificationafterwriteseven pieces. */
export interface PrecipitationCandidate {
  readonly TimelineChanges?: string
  readonly LedgerChanges?: string
  readonly MemoryCandidate?: string
  readonly RememberTheOriginalText?: Readonly<Record<string, string>>
  readonly ChapterSummary?: string
  readonly ChangeOfFacts?: string
}

export interface PreparePackResult {
  readonly ok: boolean
  readonly dir: string
  readonly reason?: string
  readonly files: readonly string[]
}

function sha256Of(content: string): string {
  return createHash('sha256').update(content, 'utf-8').digest('hex')
}

function readText(root: string, rel: string): string | null {
  try {
    return fs.readFileSync(path.join(root, rel), 'utf-8')
  } catch {
    return null
  }
}

/**
 * Precipitation candidate pre-verification:Only parse but not write,Failure throws parser original words,callSquareAs isReturnandNowriteanyFile.
 * Only verify incoming segments;Placeholder segment(No candidate)Reserved for actual filing planSettlement Judgment.
 */
function validateCandidates(candidates: PrecipitationCandidate): void {
  if (candidates.TimelineChanges !== undefined && candidates.TimelineChanges.trim() !== '') parseTimelineSections(candidates.TimelineChanges)
  if (candidates.LedgerChanges !== undefined && candidates.LedgerChanges.trim() !== '') {
    for (const section of parseLedgerSections(candidates.LedgerChanges)) checkLedgerSectionFields(section)
  }
  if (candidates.MemoryCandidate !== undefined && candidates.MemoryCandidate.trim() !== '') {
    for (const section of parseMemorySections(candidates.MemoryCandidate)) checkMemorySectionFields(section)
  }
  if (candidates.ChangeOfFacts !== undefined && candidates.ChangeOfFacts.trim() !== '') parseFactSections(candidates.ChangeOfFacts)
  if (candidates.ChapterSummary !== undefined && candidates.ChapterSummary.trim() === '') throw new Error('Chapter summary candidate is empty')
}

function reconciliationSections(bookRoot: string, volume: number): { readonly Actual: string; readonly Deviate: string; readonly Reported: boolean } {
  const result = reconcileLedger(bookRoot, volume)
  if (!result.ok) {
    return {
      Actual: `(Factual timeline${result.kind === 'missing' ? 'not initialized' : 'ParsingFailed'})`,
      Deviate: `Unable to reconcile:${result.reason}`,
      Reported: false,
    }
  }
  const actual = result.report.Facts.length === 0
    ? '(No timeline of settled facts)'
    : result.report.Facts.map((item) => `- ${item.Name_2}(${item.Source_2})`).join('\n')
  const Uncategorized = result.report.UncategorizedScheduleLine.map((item) => `- Uncategorized schedule line:${item.Name_2}(${item.Source_2})`)
  // Chapter level plan to be verified(Task21, B1):Report only,Any event in the same chapter does not mean the content is fulfilled;Not emptytimeNot allowedwrite「No deviation"
  const LinesToBeChecked = result.report.ChapterLevelToBeVerified.map((p) =>
    `- Chapter level plan to be verified:${p.PlanItem.Name_2}(No.${p.ChapterNumber}Chapter; Facts of this chapter:${p.ChapterFacts.length === 0 ? 'None' : p.ChapterFacts.map((f) => f.Name_2).join(',')}; Basis: The chapter numbers in the book are associated with the facts in the same chapter for verification. Any event in the same chapter does not mean the fulfillment of the plan.)`)
  LinesToBeChecked.push(...(result.report.SuspectedSpaceOccupancyAwaitsVerification ?? []).map(item => `- Suspected template placeholder needs to be checked:${item.Name_2}(${item.Source_2}); completely consistent with the historical placeholder template, please verify the plan, the original text is not automatically deleted`))
  const deviation = result.report.Status === 'No deviation'
    ? ['No deviation', ...Uncategorized].join('\n')
    : result.report.Status === 'ToBeVerified'
      ? ['ToBeVerified', ...LinesToBeChecked, ...Uncategorized].join('\n')
      : [
          'There is a deviation',
          ...result.report.ThePlanDidNotMaterialize.map((item) => `- The plan did not materialize:${item.Name_2}`),
          ...result.report.TheFactIsNotPlanned.map((item) => `- The fact is not planned:${item.Name_2}`),
          ...LinesToBeChecked,
          ...Uncategorized,
        ].join('\n')
  return { Actual: actual, Deviate: deviation, Reported: true }
}

/** Assembling the draft package(R21 cutting):Pure calculation zero write disk,Returns the exact write disk load;NoneThe only manuscript to be reviewedorVerification failedruleNoproduceFile. */
export function computePack(bookRoot: string, key: ChapterKey, PrecipitationCandidate?: PrecipitationCandidate): ComputedPack {
  const dir = paths.PendingPackageCatalog(key.Volume, key.ChapterName)
  const sealed = sealedChapterReason(bookRoot, [dir])
  if (sealed) return { ok: false, dir, reason: sealed }
  const pendingCount = countPendingReviewDrafts(bookRoot, key)
  const pending = findPendingReviewDraft(bookRoot, key)
  if (pendingCount > 1) return { ok: false, dir, reason: `The manuscript to be reviewed is not unique:${pendingCount}portion` }
  if (pendingCount === 0 || pending === null) return { ok: false, dir, reason: 'No manuscripts awaiting review' }

  const identityReader = createReadonlyBookSnapshot(bookRoot)
  let retention: DraftRetentionManifest | undefined
  let sourceText = pending.text, sourceBody = pending.body
  try {
    const contractText = identityReader.readFile(paths.Contract())
    if (identityReader.issues.length) throw new Error(identityReader.issues.map(item => item.Description_2).join(';'))
    const contract = contractText === undefined ? undefined : parseDocument(contractText)
    if (contract && !contract.ok) throw new Error(`The work contract cannot be parsed:${contract.detail}`)
    // An invalid declared identity must not silently disable the evidence.
    if (contract?.ok && Object.hasOwn(contract.data.fields, 'Bookid')) {
      const bookId = contract.data.fields['Bookid']
      if (typeof bookId !== 'string' || !bookId || bookId.trim() !== bookId || /[\x00-\x1f]/.test(bookId)) throw new Error('Existing book of work contractidInvalid,Nocan prepareLeave a fileevidence')
      const captured = captureDraftRetention(bookRoot, { bookId, chapter: key, sourceDraft: pending.relPath })
      if (captured.pendingDrafts.length !== 1 || captured.pendingDrafts[0] !== pending.relPath) throw new Error('The manuscript to be reviewed has changed or is not unique when the draft was collected, please check again.')
      const source = parseDocument(captured.sourceText)
      if (!source.ok) throw new Error('The archived source manuscript cannot be parsed')
      retention = captured.manifest
      sourceText = captured.sourceText
      sourceBody = source.data.body
    }
  } catch (error) {
    return { ok: false, dir, reason: error instanceof Error ? error.message : String(error) }
  }

  let MemoryUpdateBaseline: Record<string, string> = {}
  if (PrecipitationCandidate !== undefined) {
    try {
      validateCandidates(PrecipitationCandidate)
      MemoryUpdateBaseline = memoryUpdateBaselines(bookRoot, PrecipitationCandidate.MemoryCandidate, PrecipitationCandidate.RememberTheOriginalText)
    } catch (err) {
      return { ok: false, dir, reason: err instanceof Error ? err.message : String(err) }
    }
  }

  const Plan_2 = readText(bookRoot, paths.PlanningTimeline(key.Volume))
  const confirmedOutlineRel = paths.ConfirmDetails(key.Volume, key.Chapter, key.ChapterName)
  const confirmedOutlineText = readText(bookRoot, confirmedOutlineRel)
  const outlineDoc = confirmedOutlineText === null ? null : parseDocument(confirmedOutlineText)
  const outlineVersion = extractVersionFields(outlineDoc?.ok ? outlineDoc.data.fields : {}).Version
  const outlineRefs = outlineDoc?.ok ? parseOutline(confirmedOutlineText!).SourceCited : []
  const rawBody = splitCandidateFacts(sourceBody).prose.replace(/\r\n/g, '\n').replace(/\n+$/, '')
  const { NumberOfCharacters, NumberOfEnglishCharacters } = countProseText(sourceBody)
  const finalizedFields = applyVersionFields({
    Identity: { Volume: key.Volume, Chapter: key.Chapter, ChapterName: key.ChapterName },
    Status: 'Finalized',
    ChapterNumber: key.Chapter,
    WordCount_2: { NumberOfCharacters, NumberOfEnglishCharacters },
    SourceDetailedVersion: outlineVersion === null ? confirmedOutlineRel : `${confirmedOutlineRel}@${outlineVersion}`,
    FactEntryCitationList: [],
    SourceCited: outlineRefs,
    Scope: 'book',
    WriteRange: [paths.FinalChapter(key.Volume, key.Chapter, key.ChapterName)],
    RecoveryInformation: { CanBeRerun: true, SourceDraft: pending.relPath },
    ...(retention === undefined ? {} : { DraftSummary: draftRetentionDigest(retention) }),
  }, initialVersion('FinalizedAndArchived', { SourceDraft: pending.relPath, SourceDetails: confirmedOutlineRel }))
  const Text_2 = serializeDocument(finalizedFields, rawBody)
  const ChangeOfFacts = `# change of facts

${PrecipitationCandidate?.ChangeOfFacts?.trim() || '(no change of facts)'}\n`
  const TimelineChanges = `# Timeline changes

${PrecipitationCandidate?.TimelineChanges?.trim() || '(No timeline changes)'}\n`
  const LedgerChanges = `# Ledger changes

${PrecipitationCandidate?.LedgerChanges?.trim() || '(No changes to the ledger)'}\n`
  const Memory = `# Book layer memory candidate

${PrecipitationCandidate?.MemoryCandidate?.trim() || '(no memory candidate)'}\n`
  const ChapterSummary = `# Chapter summary

${PrecipitationCandidate?.ChapterSummary?.trim() || '(No summary precipitation)'}\n`
  const Reconciliation = reconciliationSections(bookRoot, key.Volume)
  const VolumeReconciliation = [
    '# volume reconciliation',
    '',
    '## plan',
    '',
    Plan_2 === null ? '(no planned timeline)' : Plan_2.trim(),
    '',
    '## actual',
    '',
    Reconciliation.Actual,
    '',
    '## deviate',
    '',
    Reconciliation.Deviate,
    '',
  ].join('\n')

  const pendingDoc = parseDocument(sourceText)
  const SourceVersion = extractVersionFields(pendingDoc.ok ? pendingDoc.data.fields : {}).Version
  const DestText = paths.FinalChapter(key.Volume, key.Chapter, key.ChapterName)
  const DestSummary = paths.ChapterSummary(key.Volume, key.Chapter, key.ChapterName)

  const contents: Record<(typeof PackageOfSevenPiecesToBeFinalized)[number], string> = {
    'Text.md': Text_2,
    'change of facts.md': ChangeOfFacts,
    'Timeline changes.md': TimelineChanges,
    'Ledger changes.md': LedgerChanges,
    'Chapter summary.md': ChapterSummary,
    'volume reconciliation.md': VolumeReconciliation,
    'Book layer memory candidate.md': Memory,
  }

  const File = [
    { Source_3: 'Text.md', Target: DestText, sha256: sha256Of(Text_2), SourceVersion: SourceVersion ?? pending.relPath },
    { Source_3: 'Chapter summary.md', Target: DestSummary, sha256: sha256Of(ChapterSummary), SourceVersion: SourceVersion ?? pending.relPath },
  ]
  const Artifact = PackageOfSevenPiecesToBeFinalized.map((Name) => ({ Name, sha256: sha256Of(contents[Name]) }))
  const Checklist = serializeMachineJson({
    File,
    Artifact,
    ...(retention === undefined ? {} : { SaveDraft: retention }),
    ...(Object.keys(MemoryUpdateBaseline).length ? { MemoryUpdateBaseline } : {}),
    SourceVersion: SourceVersion ?? pending.relPath,
    Verify: 'Pass',
    DeviationReported: Reconciliation.Reported,
  }, MACHINE_SCHEMA_VERSION)

  const ops: FileOp[] = [
    ...PackageOfSevenPiecesToBeFinalized.map((Name) => ({ relPath: path.posix.join(dir, Name), content: contents[Name] })),
    { relPath: path.posix.join(dir, 'Checklist.json'), content: Checklist },
  ]
  const identitySnapshot = identityReader.finish()
  if (!identitySnapshot.Stable) return { ok: false, dir, reason: 'The work contract or the identity of the book has changed during preparation, please prepare again.' }
  if (retention !== undefined) {
    const verified = verifyDraftRetention(bookRoot, retention)
    if (!verified.ok) return { ok: false, dir, reason: `Changes in draft archival evidence during the preparation period:${verified.issues.map(item => item.Description_2).join(';')}` }
  }
  return { ok: true, dir, File: ops, files: ops.map((o) => o.relPath) }
}

/** Pure calculation result(R21 cutting):`File` is the precise write disk load,Provides writer placement and scripts stdout share. */
export interface ComputedPack {
  readonly ok: boolean
  readonly dir: string
  readonly reason?: string
  readonly File?: readonly FileOp[]
  readonly files?: readonly string[]
}

/** Assemble and place finalized package(R21 write side):In-processRecalculation +WriteroriginalsonPlace the order;failedzeroFile. */
function preparePackLocked(bookRoot: string, key: ChapterKey, PrecipitationCandidate?: PrecipitationCandidate): PreparePackResult {
  const c = computePack(bookRoot, key, PrecipitationCandidate)
  if (!c.ok || c.File === undefined) return { ok: false, dir: c.dir, reason: c.reason, files: [] }
  writeBatchAtomic(bookRoot, c.File)
  return { ok: true, dir: c.dir, files: c.files ?? [] }
}

export const preparePack = bookWriter(preparePackLocked)
