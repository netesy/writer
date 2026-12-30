/**
 * Checklist-driven finalization and archiving(Format specification §11.2 / invariant 2):originalsonwrite+Single git Submit.
 * If the health check fails, it will not be written or submitted.;retcon: goindependentcompensationentrance.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { writeBatchAtomic, type FileOp } from '../repo/atomic'
import { MACHINE_SCHEMA_VERSION, parseMachineJson } from '../repo/schema'
import { checkGitHealth } from './health'
import { formatCommitMessage } from './message'
import { checkCommitPath } from './paths'
import { planSettlement, type SettlementApproval } from '../settlement'
import { commitWithIsolatedIndex, runGit } from './git'
import {
  archiveFile, archiveReceiptCommitted, archiveReceiptOp, archiveScope, contentHash,
  makeArchiveReceipt, readArchiveReceipt, verifyArchiveOutputs, verifyArchiveBeforeCommit,
  archivePathIdentity, listArchiveReceipts, retconPackageInputs, retconRequestScope, receiptRelative, stableJson, type ArchiveReceipt,
} from './receipt'
import { updateOperationTargets, withBookLock } from '../repo/lock'
import { recoverTransactions, type OperationProvenance } from '../repo/transaction'
import { PackageOfSevenPiecesToBeFinalized } from '../prepare/pack'
import { parseDocument } from '../repo/frontmatter'
import { assertDraftRetentionBinding, parseDraftRetention, verifyDraftRetention, type DraftRetentionManifest, type DraftRetentionVerification } from '../repo/draft-retention'
import { paths } from '../repo/paths'
import type { ChapterKey } from '../derive/scan'

export interface ManifestEntry {
  readonly Source_3?: string
  readonly Target: string
  readonly Content?: string
  readonly sha256?: string
}

export interface ArchiveOptions {
  readonly bookRoot: string
  /** Pending package catalog(relative or absolute);for reading list.json withsourceFile. */
  readonly packageDir?: string
  readonly files?: readonly ManifestEntry[]
  readonly summary: string
  readonly lines?: readonly string[]
  /** Frozen preparation evidence; never collected or enlarged during archive. */
  readonly retention?: DraftRetentionManifest
  /** packageinsaveinNot emptyPrecipitation candidatetime,MustmentionsupplyAuthor approval. */
  readonly settlement?: SettlementApproval
  /**
   * ArchiveitselfproduceoutofattachedaddSubmission path(Final decision 1:Such asAlreadymark「Consumed"ofrecent window--Marked by the archiving process
   * incallbeforewrite,thisinsideonly responsibleFollow `ch:` oneandSubmit).Going through the path whitelist one by one.
   */
  readonly extraPaths?: readonly string[]
  readonly provenance?: OperationProvenance
}

export type ArchiveResult =
  | {
      readonly ok: true
      readonly message: string
      readonly dests: readonly string[]
      /** Trusted receipts and Git historyproveThis timeRequestAlreadybyComplete,Not yetRepeatprecipitationorSubmit. */
      readonly alreadyCommitted?: boolean
    }
  | { readonly ok: false; readonly reason: string; readonly next?: string; /** F7:File has been placed on disk,WaitSubmit(commit/add stage failed). */ readonly written?: true }

function resolvePackageDir(bookRoot: string, packageDir: string): string {
  return path.isAbsolute(packageDir) ? packageDir : path.join(bookRoot, packageDir)
}

function readManifest(packageAbs: string): { readonly ok: true; readonly files: readonly ManifestEntry[]; readonly retention?: DraftRetentionManifest } | { readonly ok: false; readonly reason: string } {
  const p = path.join(packageAbs, 'Checklist.json')
  let text: string
  try {
    text = fs.readFileSync(p, 'utf-8')
  } catch {
    return { ok: false, reason: 'List of missing items to be finalized.json,Refuse to file' }
  }
  const parsed = parseMachineJson(text, MACHINE_SCHEMA_VERSION)
  if (!parsed.ok) return { ok: false, reason: `Manifest parsing failed:${parsed.detail}` }
  const raw = parsed.data['File']
  if (!Array.isArray(raw)) return { ok: false, reason: 'The list is missing the "document" array and is refused to be entered.' }
  const files: ManifestEntry[] = []
  for (const item of raw) {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, reason: 'Manifest item must be an object' }
    }
    const o = item as Record<string, unknown>
    const Target = o['Target']
    if (typeof Target !== 'string' || Target === '') return { ok: false, reason: 'Manifest file item missing target path' }
    files.push({
      Source_3: typeof o['Source_3'] === 'string' ? o['Source_3'] : undefined,
      Target,
      Content: typeof o['Content'] === 'string' ? o['Content'] : undefined,
      sha256: typeof o['sha256'] === 'string' ? o['sha256'] : undefined,
    })
  }
  try {
    const retention = Object.hasOwn(parsed.data, 'SaveDraft') ? parseDraftRetention(parsed.data['SaveDraft']) : undefined
    return { ok: true, files, ...(retention === undefined ? {} : { retention }) }
  } catch (error) {
    return { ok: false, reason: `The preparation package archive list is invalid:${error instanceof Error ? error.message : String(error)}` }
  }
}

function loadOps(
  bookRoot: string,
  packageAbs: string | null,
  files: readonly ManifestEntry[],
): { readonly ok: true; readonly ops: readonly FileOp[] } | { readonly ok: false; readonly reason: string } {
  const ops: FileOp[] = []
  for (const f of files) {
    const destCheck = checkCommitPath(bookRoot, f.Target)
    if (!destCheck.ok) return destCheck
    let content = f.Content
    if (content === undefined) {
      if (!f.Source_3 || packageAbs === null) return { ok: false, reason: `List item${f.Target}"Passive files and no content` }
      if (path.isAbsolute(f.Source_3) || f.Source_3.split(/[\\/]/).includes('..')) return { ok: false, reason: `The manifest source file path is illegal:${f.Source_3}` }
      const srcAbs = archiveFile(bookRoot, path.relative(bookRoot, path.join(packageAbs, f.Source_3)))
      try {
        content = fs.readFileSync(srcAbs, 'utf-8')
      } catch {
        return { ok: false, reason: `Manifest source file does not exist:${f.Source_3}` }
      }
    }
    if (f.sha256 !== undefined && contentHash(content) !== f.sha256) {
      return { ok: false, reason: `Manifest verification failed: "${f.Target}"sha256 no match` }
    }
    const relPath = path.posix.normalize(destCheck.relPath)
    archiveFile(bookRoot, relPath)
    ops.push({ relPath, content })
  }
  if (ops.length === 0) return { ok: false, reason: 'The manifest file list is empty and the file is rejected.' }
  return { ok: true, ops }
}

function requestFingerprint(opts: ArchiveOptions, packageAbs: string | null, ops: readonly FileOp[], extras: readonly string[], mode: 'ch' | 'retcon', retention?: DraftRetentionManifest): string {
  const inputs: Record<string, string | null> = {}
  if (packageAbs !== null) {
    for (const name of [...PackageOfSevenPiecesToBeFinalized, 'Checklist.json']) {
      const file = archiveFile(opts.bookRoot, path.relative(opts.bookRoot, path.join(packageAbs, name)))
      try {
        const bytes = fs.readFileSync(file)
        if (name === 'Checklist.json') {
          const parsed = parseMachineJson(bytes.toString('utf8'), MACHINE_SCHEMA_VERSION)
          if (!parsed.ok) throw new Error(`Manifest parsing failed:${parsed.detail}`)
          // The tool's trusted decision write is not a new business request.
          inputs[name] = contentHash(stableJson(Object.fromEntries(Object.entries(parsed.data).filter(([key]) => key !== 'Ruling'))))
        } else inputs[name] = contentHash(bytes)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
        inputs[name] = null
      }
    }
  }
  return contentHash(stableJson({
    mode, inputs, ops, extras,
    ...(retention === undefined ? {} : { retention }),
    approval: opts.settlement === undefined ? null : { Chapter_2: opts.settlement.Chapter_2, Approve: opts.settlement.Approve },
  }))
}

function commitArchive(root: string, dests: readonly string[], message: string, receipt?: ArchiveReceipt): ArchiveResult {
  if (receipt?.schema === 3) {
    try { verifyArchiveBeforeCommit(root, receipt) }
    catch (error) { return { ok: false, written: true, reason: `File was written but could not be resubmitted:${error instanceof Error ? error.message : String(error)}` } }
  }
  const commit = commitWithIsolatedIndex(root, dests, message)
  if (commit.status !== 0 || commit.noChanges) {
    return { ok: false, written: true, reason: `The file was written but the commit failed and no commit was formed:${commit.stderr.trim() || 'git commit failed'}` }
  }
  return { ok: true, message, dests }
}

export interface PendingRetentionRecovery {
  readonly reason: string
  readonly next: string
}

function missingRetentionRecovery(root: string, receipt: ArchiveReceipt, retained: DraftRetentionVerification): PendingRetentionRecovery | undefined {
  if (receipt.schema !== 3 || receipt.kind !== 'archive' || retained.issues.length === 0
    || !retained.issues.every(item => item.Code === 'DRAFT_RETENTION_MISSING' && item.Path !== receipt.retention.sourceDraft)) return undefined
  // A split batch or changed before-state cannot be repaired by another manual commit.
  verifyArchiveBeforeCommit(root, receipt)
  return {
    reason: `Archive evidence conflict: non-source archives are missing, original output has not been submitted; documents and receipts have been retained. Missing:${JSON.stringify(retained.issues.map(item => item.Path))}`,
    next: `pleaseAuthorfrombackupAs isrestoremissingmanuscriptafterTry again.IfNonelawrestore,pleaseAuthorCheck ${receiptRelative(receipt.scope)} of outputs,AgainOne-time manual submissionBelowAllpath:${JSON.stringify(receipt.outputs.map(output => output.relPath))}.onlySubmittheseoutput,Reserveirrelevanttemporary storage,NoSubmitdraftorreceiveAccording to,alsoDon'tin batches;Do not execute the model Git write.After completioncall novel_begin_chapter Check.`,
  }
}

/** Read-only advice for the public pre-approval check; this does not approve or resume a write. */
export function inspectPendingSettlementRetention(root: string, chapter: ChapterKey): PendingRetentionRecovery | undefined {
  const packageAbs = resolvePackageDir(root, paths.PendingPackageCatalog(chapter.Volume, chapter.ChapterName))
  const manifest = readManifest(packageAbs)
  if (!manifest.ok || manifest.retention === undefined || stableJson(manifest.retention.chapter) !== stableJson(chapter)) return undefined
  const loaded = loadOps(root, packageAbs, manifest.files)
  if (!loaded.ok) return undefined
  const scope = archiveScope(root, packageAbs, 'ch', loaded.ops.map(op => op.relPath))
  const receipt = readArchiveReceipt(root, scope)
  if (receipt?.schema !== 3 || receipt.kind !== 'archive' || stableJson(receipt.retention) !== stableJson(manifest.retention)) return undefined
  // Approval time/text are intentionally absent from the existing business request identity.
  const request = requestFingerprint({ bookRoot: root, summary: '', settlement: { Chapter_2: chapter, Approve: true, RecordOfDecision: '' } },
    packageAbs, loaded.ops, [], 'ch', manifest.retention)
  if (receipt.request !== request) return undefined
  verifyArchiveOutputs(root, receipt)
  if (archiveReceiptCommitted(root, receipt)) return undefined
  return missingRetentionRecovery(root, receipt, verifyDraftRetention(root, receipt.retention))
}

function resumeArchive(root: string, receipt: ArchiveReceipt, provenance?: OperationProvenance): ArchiveResult {
  if (receipt.schema === 2 && stableJson(retconPackageInputs(root, receipt.retcon.packageDir)) !== stableJson(receipt.retcon.inputs)) {
    return { ok: false, reason: 'ArchivereceiveAccording toYoharacompensationpackagecandidateconflict,receiveAccording toAlreadyReserve,This timeNowrite.pleaseputconflict reportingAuthor,andCheck Draft area/.archive-receipts/ receipt in' }
  }
  verifyArchiveOutputs(root, receipt)
  const health = checkGitHealth(root)
  if (!health.ok) return health
  const dests = receipt.outputs.map(output => output.relPath)
  updateOperationTargets(root, provenance, dests)
  const committed = archiveReceiptCommitted(root, receipt)
  if (receipt.schema === 3) {
    const retained = verifyDraftRetention(root, receipt.retention, { allowMissingRetained: committed })
    if (!retained.ok) {
      const recovery = committed ? undefined : missingRetentionRecovery(root, receipt, retained)
      return recovery === undefined
        ? { ok: false, reason: `The archived evidence has changed, keep the original receipt:${retained.issues.map(item => item.Description_2).join(';')}` }
        : { ok: false, written: true, ...recovery }
    }
  }
  if (committed) return { ok: true, message: receipt.message, dests, alreadyCommitted: true }
  return commitArchive(root, dests, receipt.message, receipt)
}

const FinalChapter = /^Finalize\/volume(\d+)\/(\d{4})-(.+)\.md$/

function targetChapter(targets: readonly string[]): { readonly Volume: number; readonly Chapter: number; readonly ChapterName: string } | undefined {
  for (const target of targets) {
    const match = FinalChapter.exec(target)
    if (match !== null) {
      return { Volume: Number(match[1]), Chapter: Number(match[2]), ChapterName: match[3] ?? '' }
    }
  }
  return undefined
}

/**
 * Chapter numbers are consecutive throughout the book(Format specification §2.2):sameChapter numberNot allowed to appearintwoavolumedown.
 *
 * ledger timeline `Chapter number`,cluesof `embedding point`/`Expected redemption range` allYesbooklevelField,Withoutvolumelimited,
 * Repeating chapter numbers across volumes makes these fields permanently ambiguous,Therefore, at the entry gate fail-closed.
 */
function chapterNumberConflict(bookRoot: string, targets: readonly string[]): string | null {
  const FinalDraft = path.join(bookRoot, 'Finalize')
  for (const target of targets) {
    const match = FinalChapter.exec(target)
    if (match === null) continue
    const VolumeDirectory = `Volume${match[1]}`
    const ChapterNumber = match[2]!
    let VolumeList: string[]
    try {
      VolumeList = fs.readdirSync(FinalDraft)
    } catch {
      continue
    }
    for (const OtherVolumes of VolumeList) {
      if (OtherVolumes === VolumeDirectory || !/^volume\d+$/.test(OtherVolumes)) continue
      let ChapterFile: string[]
      try {
        ChapterFile = fs.readdirSync(path.join(FinalDraft, OtherVolumes))
      } catch {
        continue
      }
      const CollisionNumber = ChapterFile.find((name) => name.startsWith(`${ChapterNumber}-`) && name.endsWith('.md'))
      if (CollisionNumber !== undefined) {
        return `Chapter numbers are consecutive throughout the book,${ChapterNumber} has been Finalize/${OtherVolumes}/${CollisionNumber} occupy(Format specification §2.2)`
      }
    }
  }
  return null
}

interface RetconIdentity {
  readonly scope: string
  readonly request: string
  readonly chapter: string
}

function archiveLocked(opts: ArchiveOptions, mode: 'ch' | 'retcon', identity?: RetconIdentity): ArchiveResult {
  const packageAbs = opts.packageDir === undefined ? null : resolvePackageDir(opts.bookRoot, opts.packageDir)
  let files = opts.files
  let retention = opts.retention === undefined ? undefined : parseDraftRetention(opts.retention)
  if (files === undefined && packageAbs === null) return { ok: false, reason: 'No manifest or pending package catalog provided' }
  if (packageAbs !== null && (files === undefined || (mode === 'ch' && fs.existsSync(path.join(packageAbs, 'Checklist.json'))))) {
    const man = readManifest(packageAbs)
    if (!man.ok) return man
    if (files === undefined) files = man.files
    if (retention !== undefined && man.retention !== undefined && stableJson(retention) !== stableJson(man.retention)) return { ok: false, reason: 'The archiving parameters are inconsistent with the archive list in the preparation package' }
    if (man.retention !== undefined) retention = man.retention
  }

  const loaded = loadOps(opts.bookRoot, packageAbs, files!)
  if (!loaded.ok) return loaded
  if (mode === 'ch') {
    const marked = loaded.ops.filter(op => {
      if (!op.relPath.startsWith('Finalize/')) return false
      const doc = parseDocument(op.content)
      return doc.ok && Object.hasOwn(doc.data.fields, 'DraftSummary')
    })
    if (retention === undefined && marked.length > 0) return { ok: false, reason: 'The final draft has an archive summary but lacks a complete checklist during preparation, and the old archive format cannot be rolled back.' }
    if (retention !== undefined) {
      const chapterPath = paths.FinalChapter(retention.chapter.Volume, retention.chapter.Chapter, retention.chapter.ChapterName)
      const chapter = loaded.ops.find(op => op.relPath === chapterPath)
      if (!chapter || marked.length !== 1) return { ok: false, reason: 'The preparation checklist is inconsistent with the final summary or chapters' }
      assertDraftRetentionBinding(chapter.content, retention)
    }
  } else if (retention !== undefined) return { ok: false, reason: 'Compensation for book eating is not allowed to re-collect or replace the original finalized archive list.' }
  // There is only one writing path between the ledger and the memory of this book.:precipitationservice.twospeciesmodeallNoXuChecklistfromnext toofdoor in,
  // OtherwiseStatusVocabulary,Plan source,cluesRequiredFieldWaitVerifyBeWrap around the wholepassed(The same goes for eating books).
  if (loaded.ops.some((op) => op.relPath.startsWith('ledger/') || op.relPath.startsWith('book memory/'))) {
    return { ok: false, reason: 'The list must not be written directly into the account book or book memory, bypassing the precipitation service.' }
  }

  const extras: string[] = []
  for (const extra of opts.extraPaths ?? []) {
    const checked = checkCommitPath(opts.bookRoot, extra)
    if (!checked.ok) return checked
    const relative = path.posix.normalize(checked.relPath)
    if (!extras.includes(relative)) extras.push(relative)
  }
  const scope = identity?.scope ?? archiveScope(opts.bookRoot, packageAbs, mode, loaded.ops.map(op => op.relPath))
  const request = identity?.request ?? requestFingerprint(opts, packageAbs, loaded.ops, extras, mode, retention)
  const receipt = readArchiveReceipt(opts.bookRoot, scope)
  if (receipt !== undefined) {
    if (receipt.request === request && receipt.mode === mode) {
      if (retention !== undefined && (receipt.schema !== 3 || receipt.kind !== 'archive'
        || stableJson(receipt.retention) !== stableJson(retention))) {
        return { ok: false, reason: 'The filing receipt is missing or conflicts with the original filing list, and the old filing certificate cannot be rolled back.' }
      }
      return resumeArchive(opts.bookRoot, receipt, opts.provenance)
    }
    if (!archiveReceiptCommitted(opts.bookRoot, receipt)) {
      return { ok: false, reason: 'The archived receipt conflicts with the current request or candidate: there are operations that were written but not committed. Please re-call with the parameters of the original request to resubmit; when the parameters have changed, report the conflict to the author' }
    }
  }
  if (mode === 'ch') {
    const existing = loaded.ops.find(op => fs.existsSync(path.join(opts.bookRoot, op.relPath)))
    if (existing) {
      const different = fs.readFileSync(path.join(opts.bookRoot, existing.relPath), 'utf8') !== existing.content
      return { ok: false, reason: `FinalizeOnly increase but not change:target ${existing.relPath} Already exists${different ? 'And the content is different' : ''}, but there is no matching trusted receipt and nothing is written this time. Please report the conflict to the author, and the author will decide whether to keep the current final version or take away the book for compensation.` }
    }
  } else if (loaded.ops.every(op => fs.existsSync(path.join(opts.bookRoot, op.relPath))
    && fs.readFileSync(path.join(opts.bookRoot, op.relPath), 'utf8') === op.content)) {
    return { ok: false, reason: 'The content of the book-eating target is the same, but there is no matching trusted receipt, and it is impossible to confirm whether the attached deposit has been written. Please report the situation to the author and check whether the ledger, timeline and memory of this book have been updated' }
  }

  let ops = [...loaded.ops]
  if (mode === 'ch') {
    const conflict = chapterNumberConflict(opts.bookRoot, ops.map((op) => op.relPath))
    if (conflict !== null) return { ok: false, reason: conflict }
  }
  if (packageAbs !== null) {
    // Normal finalization:Add new entry,andMustcanfromChecklistrecognizeoutfinal chapter.
    // Compensation for eating books:Correct the entire existing entry,Chapter approved by statement(New finalization targets may not be generated).
    const chapter = mode === 'ch' ? targetChapter(ops.map((op) => op.relPath)) : opts.settlement?.Chapter_2
    if (mode === 'ch' && opts.settlement !== undefined && chapter === undefined) {
      return { ok: false, reason: 'Precipitation Approval Requirements Checklist Contains Final Chapter Objectives' }
    }
    const settlement = planSettlement(
      opts.bookRoot,
      packageAbs,
      opts.settlement,
      chapter,
      mode === 'ch' ? 'Append' : 'Correction',
    )
    if (!settlement.ok) return settlement
    ops = [...ops, ...settlement.ops]
  }
  const destinations = new Set<string>()
  for (const op of ops) {
    if (destinations.has(op.relPath)) return { ok: false, reason: `The list is duplicated with the sedimentation target:${op.relPath}` }
    destinations.add(op.relPath)
  }
  const extraDests: string[] = []
  for (const extra of extras) {
    if (!destinations.has(extra)) {
      destinations.add(extra)
      extraDests.push(extra)
    }
  }

  const health = checkGitHealth(opts.bookRoot)
  if (!health.ok) return health

  const message = formatCommitMessage({
    prefix: mode,
    summary: opts.summary,
    lines: opts.lines,
    kind: mode === 'retcon' ? 'CompensationForEatingBooks' : undefined,
  })
  const dests = [...ops.map((op) => op.relPath), ...extraDests]
  updateOperationTargets(opts.bookRoot, opts.provenance, dests)

  let nextReceipt: ArchiveReceipt, receiptOp: FileOp
  try {
    const baseReceipt = makeArchiveReceipt(opts.bookRoot, { scope, request, mode, message }, ops, extraDests, retention)
    nextReceipt = identity === undefined ? baseReceipt : {
      ...baseReceipt, schema: 2, mode: 'retcon', retcon: {
        chapter: identity.chapter,
        packageDir: opts.packageDir ?? null,
        inputs: retconPackageInputs(opts.bookRoot, opts.packageDir ?? null),
      },
    }
    if (nextReceipt.schema === 3) {
      const retained = verifyDraftRetention(opts.bookRoot, nextReceipt.retention)
      if (!retained.ok) return { ok: false, reason: `The draft archive after preparation has changed, the old approval cannot be used, and it has not been written this time; please prepare and submit again:${retained.issues.map(item => item.Description_2).join(';')}` }
    }
    receiptOp = archiveReceiptOp(nextReceipt)
  } catch (err) {
    return { ok: false, reason: `Verification before archive writing failed, no writing was done this time:${err instanceof Error ? err.message : String(err)}` }
  }
  try {
    writeBatchAtomic(opts.bookRoot, [...ops, receiptOp], opts.provenance === undefined ? {} : { provenance: opts.provenance })
  } catch (err) {
    return { ok: false, reason: `Atomic write failed:${err instanceof Error ? err.message : String(err)}` }
  }

  return commitArchive(opts.bookRoot, dests, message, nextReceipt)
}

function archive(opts: ArchiveOptions, mode: 'ch' | 'retcon'): ArchiveResult {
  return withBookLock(opts.bookRoot, () => {
    recoverTransactions(opts.bookRoot)
    try { return archiveLocked(opts, mode) } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : String(error) }
    }
  }, opts.provenance === undefined ? { targets: opts.extraPaths } : { ...opts.provenance, targets: opts.extraPaths })
}

/** Default channel for finalizing and filing documents:ch: prefix,targetmust not be overwrittenBothYesFinalize. */
export function archiveChapter(opts: ArchiveOptions): ArchiveResult {
  return archive(opts, 'ch')
}

/** Eat book compensation channel:retcon: prefix(invariant 4). */
export function archiveRetcon(opts: ArchiveOptions): ArchiveResult {
  return archive(opts, 'retcon')
}

export interface RetconRequestOptions {
  readonly bookRoot: string
  readonly chapter: string
  /** Normalized business parameters from trusted tool code, never a call/session ID. */
  readonly request: Readonly<Record<string, unknown>>
  readonly provenance?: OperationProvenance
}

/** Resolve durable evidence before preparing versions, packages or event numbers. */
export function archiveRetconRequest(
  opts: RetconRequestOptions,
  prepare: (packageDir: string) => ArchiveOptions | Extract<ArchiveResult, { ok: false }>,
): ArchiveResult {
  return withBookLock(opts.bookRoot, () => {
    recoverTransactions(opts.bookRoot)
    try {
      const checked = checkCommitPath(opts.bookRoot, opts.chapter)
      if (!checked.ok || checked.relPath !== opts.chapter || !/^Finalize\/volume\d+\/\d{4,}-.+\.md$/.test(opts.chapter)) {
        return { ok: false, reason: 'Book-eating requests need to specify the finalized chapter path' }
      }
      archiveFile(opts.bookRoot, opts.chapter)
      const chapterIdentity = archivePathIdentity(opts.chapter)
      const request = contentHash(stableJson(opts.request))
      const scope = retconRequestScope(opts.chapter, request)
      const receipts = listArchiveReceipts(opts.bookRoot)
      const receipt = receipts.find(item => item.scope === scope || (item.schema === 2 && item.request === request
        && archivePathIdentity(item.retcon.chapter) === chapterIdentity))
      if (receipt !== undefined) {
        if (receipt.schema !== 2 || receipt.request !== request || archivePathIdentity(receipt.retcon.chapter) !== chapterIdentity) {
          return { ok: false, reason: 'ArchivereceiveAccording towithEat booksRequestconflict,This timeNowrite.pleaseputconflict reportingAuthor,andCheck Draft area/.archive-receipts/ receipt in' }
        }
        return resumeArchive(opts.bookRoot, receipt, opts.provenance)
      }
      for (const previous of receipts) {
        if (previous.outputs.some(output => archivePathIdentity(output.relPath) === chapterIdentity) && !archiveReceiptCommitted(opts.bookRoot, previous)) {
          return { ok: false, reason: 'Archive receipt conflict: There are still operations that have been written but not submitted in this chapter. Please submit the original request or check the old receipt.' }
        }
      }
      const health = checkGitHealth(opts.bookRoot)
      if (!health.ok) return health
      // An old failed tool call may have no receipt at all. Unaccounted-for compensation
      // events are evidence of an uncertain write, never permission to generate another.
      const eventDir = `${path.posix.dirname(opts.chapter)}/compensation/`
      const pending = runGit(opts.bookRoot, ['--literal-pathspecs', 'status', '--porcelain=v1', '-z', '--untracked-files=all', '--', eventDir])
      if (pending.status !== 0) return { ok: false, reason: `Unable to check compensation event submission status:${pending.stderr}` }
      const known = new Set(receipts.flatMap(item => item.outputs.map(output => output.relPath)))
      if (pending.stdout.split('\0').filter(Boolean).some(entry => !known.has(entry.slice(3)))) {
        return { ok: false, reason: 'There is an uncommitted compensation event, but there is no matching trusted receipt, and nothing is written this time. Please report the situation to the author and do not call repeatedly' }
      }
      const packageDir = `Draft area/proposal/retcon-${scope}`
      // Validate the candidate directory before the callback can create it.
      archiveFile(opts.bookRoot, `${packageDir}/change of facts.md`)
      const prepared = prepare(packageDir)
      if ('ok' in prepared) return prepared
      if (prepared.bookRoot !== opts.bookRoot || (prepared.packageDir !== undefined && prepared.packageDir !== packageDir)) {
        return { ok: false, reason: 'The result of eating book preparation is inconsistent with the requested book warehouse or compensation package' }
      }
      if (!prepared.files?.some(file => file.Target === opts.chapter)) return { ok: false, reason: 'Eat Book Preparation Results Missing Requested Chapters' }
      return archiveLocked(prepared, 'retcon', { scope, request, chapter: opts.chapter })
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : String(error) }
    }
  }, opts.provenance)
}
