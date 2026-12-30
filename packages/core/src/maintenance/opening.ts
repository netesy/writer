import { createHash } from 'node:crypto'
import type { ChapterKey } from '../derive/scan'
import { normalizeChapterName } from '../derive/scan'
import { receiptRelative, type ArchiveReceipt } from '../commit/receipt'
import { parseDocument } from '../repo/frontmatter'
import { draftLengthTarget } from '../repo/draft-length'
import { splitCandidateFacts } from '../repo/drafts'
import { assertDraftRetentionBinding, draftRetentionDigest, parseDraftRetention, verifyDraftRetention, type DraftRetentionManifest } from '../repo/draft-retention'
import { addDraftRetentionAnchor } from '../repo/retention-anchor'
import { paths, validateSegment } from '../repo/paths'
import { parseMachineJson, MACHINE_SCHEMA_VERSION } from '../repo/schema'
import { createReadonlyBookSnapshot, type ReadonlyBookSnapshot } from './snapshot'
import type { MaintenanceIssue, MaintenanceSnapshot } from './types'
import { uniqueMaintenanceIssues } from './types'
import { OpeningCommitProof, openingDirtyPaths, readOpeningGitState } from './opening-git'
import { inspectOpeningMaterials } from './opening-materials'
import { missingRetentionNotices, readArchiveReceiptsSnapshot, retentionReceiptAbsent, retentionReceiptAbsentNotice, trustedDraftRetention, verifyRetentionOrigin } from './retention-history'

export interface ChapterOpeningInspection {
  readonly Status: 'Boundaries checked' | 'Need to restore' | 'Unable to verify'
  readonly RuleVersion: 1
  readonly Question: readonly MaintenanceIssue[]
  readonly Tips?: readonly MaintenanceIssue[]
  readonly ItemsInTransit: readonly { readonly Path: string; readonly Kind: string; readonly Description_2: string }[]
  readonly PreviousChapter?: ChapterKey
  readonly Snapshot: MaintenanceSnapshot
}

interface FinalizedChapter {
  readonly key: ChapterKey
  readonly relative: string
  readonly text: string
  readonly fields: Readonly<Record<string, unknown>>
  readonly summary: string
  readonly sourceDraft?: string
  readonly strictIdentity: boolean
  closed: boolean
  receipts: ArchiveReceipt[]
  sourceVerified: boolean
  retention?: DraftRetentionManifest
  currentConfirmation?: boolean
}

const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)
const digest = (value: string): string => createHash('sha256').update(value).digest('hex')
const scope = (volume: number, name: string): string => `${volume}/${normalizeChapterName(name)}`
const positive = (value: number): boolean => Number.isSafeInteger(value) && value > 0

function issue(reader: ReadonlyBookSnapshot, code: string, relative: string, detail: string): void {
  reader.issues.push({ Code: code, Path: relative, Description_2: detail })
}

function inspectRuntime(reader: ReadonlyBookSnapshot, pending: ChapterOpeningInspection['ItemsInTransit'][number][]): void {
  for (const entry of reader.listDirectory('.webnovel') ?? []) {
    const relative = `.webnovel/${entry.name}`
    if (['book.lock', 'acquire.lock', 'writer.lock'].includes(entry.name) || /^\.writer-.+\.stage$/.test(entry.name)) {
      if (entry.kind === 'directory') reader.listDirectory(relative)
      else reader.readFile(relative)
      pending.push({ Path: relative, Kind: 'write lock or residual lock', Description_2: 'There are traces of write lock or interruption in the book warehouse, please check the ownership first; there is no recycling or recovery this time' })
    } else if (entry.name === 'transactions' || entry.name === 'quarantine') {
      for (const child of reader.listDirectory(relative) ?? []) {
        const target = `${relative}/${child.name}`
        if (child.kind === 'directory') reader.listDirectory(target)
        else reader.readFile(target)
        pending.push({ Path: target, Kind: entry.name === 'transactions' ? 'Transaction pending' : 'Isolated for verification', Description_2: 'There is evidence of uncleaned transactions and no recovery or deletion was performed' })
      }
    }
  }
}

function finalizedChapters(reader: ReadonlyBookSnapshot): FinalizedChapter[] {
  const chapters: FinalizedChapter[] = []
  const numbers = new Set<number>()
  const scopes = new Set<string>()
  for (const volume of reader.listDirectory('Finalize') ?? []) {
    const volumePath = `Finalize/${volume.name}`
    if (volume.name === '.gitkeep' && volume.kind === 'file') { reader.readFile(volumePath); continue }
    const volumeMatch = /^volume(\d+)$/.exec(volume.name)
    if (volume.kind !== 'directory' || volumeMatch === null || !positive(Number(volumeMatch[1]))) {
      issue(reader, 'OPENING_FINAL_PATH', volumePath, 'Volume identity of final catalog cannot be verified')
      continue
    }
    for (const file of reader.listDirectory(volumePath) ?? []) {
      const relative = `${volumePath}/${file.name}`
      if (file.name === '.gitkeep' && file.kind === 'file') { reader.readFile(relative); continue }
      if (file.name === 'Compensation' && file.kind === 'directory') {
        for (const entry of reader.listDirectory(relative) ?? []) {
          const eventPath = `${relative}/${entry.name}`
          if (entry.name === '.gitkeep' && entry.kind === 'file') { reader.readFile(eventPath); continue }
          const eventMatch = /^compensation-(\d{4,})\.md$/.exec(entry.name)
          if (entry.kind !== 'file' || eventMatch === null || !positive(Number(eventMatch[1]))) {
            issue(reader, 'OPENING_FINAL_PATH', eventPath, 'The file path or type in the final compensation directory cannot be verified')
            continue
          }
          reader.readFile(eventPath)
        }
        continue
      }
      const match = /^(\d{4,})-(.+)\.md$/.exec(file.name)
      if (file.kind !== 'file' || match === null || !positive(Number(match[1])) || validateSegment(match[2]!).length > 0) {
        issue(reader, 'OPENING_FINAL_PATH', relative, 'The identity of chapters in the final document cannot be verified')
        continue
      }
      const key = { Volume: Number(volumeMatch[1]), Chapter: Number(match[1]), ChapterName: match[2]! }
      const identity = scope(key.Volume, key.ChapterName)
      if (numbers.has(key.Chapter) || scopes.has(identity)) issue(reader, 'OPENING_CHAPTER_CONFLICT', relative, 'Ambiguity in finalized chapter numbers or names')
      numbers.add(key.Chapter)
      scopes.add(identity)
      const text = reader.readFile(relative)
      if (text === undefined) continue
      const parsed = parseDocument(text)
      if (!parsed.ok || parsed.data.body.trim() === '') {
        issue(reader, 'OPENING_FINAL_INVALID', relative, 'The final document cannot be parsed or the body is empty')
        continue
      }
      const fields = parsed.data.fields
      const named = fields['Identity']
      const strictIdentity = record(named) && named['Volume'] === key.Volume && named['Chapter'] === key.Chapter && named['ChapterName'] === key.ChapterName
      if ((named !== undefined && !strictIdentity) || (fields['ChapterNumber'] !== undefined && fields['ChapterNumber'] !== key.Chapter)
        || (fields['Status'] !== undefined && fields['Status'] !== 'Finalized')) {
        issue(reader, 'OPENING_FINAL_IDENTITY', relative, 'Finalization metadata is inconsistent with path identity or finalization status')
      }
      const recovery = fields['RecoveryInformation']
      const origin = fields['SourceSnapshot']
      const source = record(recovery) ? recovery['SourceDraft'] : record(origin) ? origin['SourceDraft'] : undefined
      const sourceMatch = typeof source === 'string' ? /^Draft area\/draft\/volume(\d+)-([^/]+)\/manuscript\d+\.md$/.exec(source) : null
      const sourceDraft = typeof source === 'string' && draftLengthTarget(source)?.TextStage === 'draft document'
        && sourceMatch !== null && scope(Number(sourceMatch[1]), sourceMatch[2]!) === scope(key.Volume, key.ChapterName) ? source : undefined
      if (source !== undefined && sourceDraft === undefined) issue(reader, 'OPENING_DRAFT_SOURCE', relative, 'The source draft path of the finalized record cannot be safely verified')
      const summary = paths.ChapterSummary(key.Volume, key.Chapter, key.ChapterName)
      const summaryText = reader.readFile(summary)
      const parsedSummary = summaryText === undefined ? undefined : parseDocument(summaryText)
      if (parsedSummary === undefined || !parsedSummary.ok || parsedSummary.data.body.trim() === '') issue(reader, 'OPENING_SUMMARY_MISSING', summary, 'Lack of a readable chapter summary that does not prove that the entire chapter has been concluded')
      chapters.push({ key, relative, text, fields, summary, strictIdentity, sourceDraft, closed: false, receipts: [], sourceVerified: false })
    }
  }
  return chapters.sort((left, right) => left.key.Chapter - right.key.Chapter)
}

function inspectOrphanSummaries(reader: ReadonlyBookSnapshot, chapters: readonly FinalizedChapter[]): void {
  for (const volume of reader.listDirectory('outline/Volume planning') ?? []) {
    const volumeMatch = /^volume(\d+)$/.exec(volume.name)
    if (volumeMatch === null) continue
    const directory = `outline/Volume planning/${volume.name}/Chapter summary`
    for (const entry of reader.listDirectory(directory) ?? []) {
      if (entry.name === '.gitkeep' && entry.kind === 'file') continue
      const relative = `${directory}/${entry.name}`
      const match = /^(\d{4,})-(.+)\.md$/.exec(entry.name)
      if (entry.kind !== 'file' || match === null) {
        issue(reader, 'OPENING_SUMMARY_IDENTITY', relative, 'Chapter summary identity or document type cannot be verified')
        continue
      }
      reader.readFile(relative)
      if (!chapters.some(chapter => chapter.key.Volume === Number(volumeMatch[1]) && chapter.key.Chapter === Number(match[1]) && chapter.key.ChapterName === match[2])) {
        issue(reader, 'OPENING_ORPHAN_SUMMARY', relative, 'The chapter summary does not have a corresponding verifiable final version and cannot be treated as a short position in Chapter 1.')
      }
    }
  }
}

function inspectReceipts(reader: ReadonlyBookSnapshot, proof: OpeningCommitProof | undefined, pending: ChapterOpeningInspection['ItemsInTransit'][number][], uncommitted: Set<string>, all: ArchiveReceipt[] = []): ArchiveReceipt[] {
  const committed: ArchiveReceipt[] = []
  const receipts = readArchiveReceiptsSnapshot(reader, 'OPENING_RECEIPT_INVALID')
  all.push(...receipts)
  for (const receipt of receipts) {
    const relative = receiptRelative(receipt.scope)
    try {
      for (const output of receipt.outputs) reader.readFile(output.relPath)
      if (proof === undefined) continue
      const commit = proof.receiptCommit(receipt)
      if (commit !== undefined) {
        if (receipt.schema === 3 && !verifyRetentionOrigin(proof, receipt, receipts, commit)) throw new Error('The relationship between the previous filing completion and source cannot be verified when old chapters are retained and confirmed.')
        committed.push(receipt)
      }
      else {
        for (const output of receipt.outputs) uncommitted.add(output.relPath)
        pending.push({ Path: relative, Kind: 'The archive has not been submitted yet', Description_2: 'No submission containing the entire batch of accurate output was found, please check the original archive first; there is no supplementary submission this time' })
      }
    } catch (error) {
      issue(reader, 'OPENING_RECEIPT_INVALID', relative, error instanceof Error ? error.message : String(error))
    }
  }
  return committed
}

function closeChapters(reader: ReadonlyBookSnapshot, chapters: FinalizedChapter[], receipts: readonly ArchiveReceipt[], proof: OpeningCommitProof | undefined, uncommitted: ReadonlySet<string>, bookId: string, notices: MaintenanceIssue[], allReceipts: readonly ArchiveReceipt[] = receipts): void {
  for (const chapter of chapters) {
    if (proof === undefined) continue
    try {
      chapter.receipts = receipts.filter(receipt => receipt.outputs.some(output => output.relPath === chapter.relative))
      chapter.closed = chapter.receipts.some(receipt => proof.currentOutputs(receipt, [chapter.relative, chapter.summary]))
      const absent = retentionReceiptAbsent(chapter.relative, chapter.fields, allReceipts)
      const retained = absent ? undefined : trustedDraftRetention(proof, chapter.key, chapter.text, bookId, receipts)
      if (retained !== undefined) {
        chapter.retention = retained.manifest
        chapter.currentConfirmation = retained.currentConfirmation
        chapter.closed ||= retained.currentConfirmation
        const verification = verifyDraftRetention(reader.root, retained.manifest, { allowMissingRetained: true, reader })
        reader.issues.push(...verification.issues)
        notices.push(...missingRetentionNotices(verification.missingRetained, retained.manifest.sourceDraft))
        chapter.sourceVerified = verification.ok
      } else if (absent) notices.push(retentionReceiptAbsentNotice(chapter.relative))
      if (!chapter.closed && !uncommitted.has(chapter.relative)) issue(reader, 'OPENING_ARCHIVE_UNPROVEN', chapter.relative, 'There is no evidence of a complete batch of submissions that matches the currently archived product, please check the history; finalized documents or submission titles alone are not enough to prove closure')
      if (chapter.closed && chapter.sourceDraft !== undefined && chapter.retention === undefined) {
        const sourceText = reader.readFile(chapter.sourceDraft)
        const source = sourceText === undefined ? undefined : parseDocument(sourceText)
        if (source?.ok) {
          const prose = splitCandidateFacts(source.data.body).prose
          const receiptBlobs = chapter.receipts.flatMap(receipt => receipt.outputs.filter(output => output.relPath === chapter.relative).map(output => output.gitBlob))
          chapter.sourceVerified = proof.historicalTexts(chapter.relative, receiptBlobs).some(text => {
            const archived = parseDocument(text)
            if (!archived.ok) return false
            const recovery = archived.data.fields['RecoveryInformation']
            const origin = archived.data.fields['SourceSnapshot']
            const sourcePath = record(recovery) ? recovery['SourceDraft'] : record(origin) ? origin['SourceDraft'] : undefined
            return sourcePath === chapter.sourceDraft && archived.data.body.trim() === prose
          })
        }
      }
    } catch (error) {
      issue(reader, 'OPENING_HISTORY_UNAVAILABLE', chapter.relative, error instanceof Error ? error.message : String(error))
    }
  }
}

function chapterScope(name: string, suffix = ''): { volume: number; name: string } | undefined {
  const withoutSuffix = suffix === '' ? name : name.endsWith(suffix) ? name.slice(0, -suffix.length) : ''
  const match = /^volume(\d+)-(.+)$/.exec(withoutSuffix)
  if (match === null || !positive(Number(match[1])) || validateSegment(match[2]!).length > 0) return undefined
  return { volume: Number(match[1]), name: match[2]! }
}

function inspectDrafts(reader: ReadonlyBookSnapshot, chapters: readonly FinalizedChapter[], pending: ChapterOpeningInspection['ItemsInTransit'][number][]): void {
  for (const directory of reader.listDirectory('Draft area/draft') ?? []) {
    const relative = `Draft area/draft/${directory.name}`
    const identity = chapterScope(directory.name)
    if (directory.kind !== 'directory' || identity === undefined) {
      issue(reader, 'OPENING_DRAFT_IDENTITY', relative, 'Chapter identity of draft table of contents cannot be verified')
      continue
    }
    const chapter = chapters.find(item => scope(item.key.Volume, item.key.ChapterName) === scope(identity.volume, identity.name))
    if (chapter?.retention !== undefined) {
      // The manifest verifier already checked every byte and member in this exact directory.
      if (relative !== chapter.retention.directory) issue(reader, 'DRAFT_RETENTION_DIRECTORY_ALIAS', relative, 'This draft directory is not in the original archive list of this chapter and cannot be merged into historical archives under a normalized name.')
      continue
    }
    const files = reader.listDirectory(relative) ?? []
    for (const entry of files) {
      const target = `${relative}/${entry.name}`
      const recognized = draftLengthTarget(target)
      if (entry.kind !== 'file' || recognized === undefined) {
        issue(reader, 'OPENING_DRAFT_UNKNOWN', target, 'The draft directory contains files or directories that cannot be attributed and is not treated as a historical archive.')
        continue
      }
      const text = reader.readFile(target)
      if (text === undefined) continue
      const parsed = parseDocument(text)
      if (!parsed.ok) { issue(reader, 'OPENING_DRAFT_INVALID', target, 'Draft or staged document cannot be parsed'); continue }
      const fields = parsed.data.fields
      const named = fields['Identity']
      if (named !== undefined && (!record(named) || named['Volume'] !== identity.volume || typeof named['ChapterName'] !== 'string' || normalizeChapterName(named['ChapterName']) !== normalizeChapterName(identity.name))) {
        issue(reader, 'OPENING_DRAFT_IDENTITY', target, 'Draft metadata is inconsistent with directory identity')
        continue
      }
      if (chapter !== undefined && record(named) && named['Chapter'] !== undefined && named['Chapter'] !== chapter.key.Chapter) {
        issue(reader, 'OPENING_DRAFT_IDENTITY', target, 'The chapter number of the draft is inconsistent with the historical final draft and cannot be included in the archives of this chapter.')
        continue
      }
      if (chapter === undefined || !chapter.closed) {
        pending.push({ Path: target, Kind: recognized.TextStage, Description_2: 'There is no verified archived ending for this chapter. Please continue or restore the original chapter.' })
      } else if (chapter.sourceDraft === undefined) {
        issue(reader, 'OPENING_HISTORICAL_DRAFT_UNKNOWN', target, 'The historical final draft does not record verifiable source manuscripts, and it is impossible to distinguish between archived manuscripts and newly written manuscripts.')
      } else if (!chapter.sourceVerified) {
        issue(reader, 'OPENING_DRAFT_SOURCE_CHANGED', target, 'The archived source text is inconsistent with the historical final text or cannot be read, and it cannot be confirmed that it is only archived.')
      } else {
        const sourceNumber = /\/manuscript(\d+)\.md$/i.exec(chapter.sourceDraft)
        const currentNumber = /\/manuscript(\d+)\./i.exec(target)
        if (sourceNumber === null || currentNumber === null || Number(currentNumber[1]) > Number(sourceNumber[1])) {
          issue(reader, 'OPENING_DRAFT_AFTER_SOURCE', target, 'This manuscript is not within the scope of the archived source manuscript and its preface. Please check whether to start writing again.')
        } else if (recognized.TextStage === 'drafting temporary') {
          const draft = reader.readFile(target.replace(/\.Under drafting\.txt$/i, '.md'))
          const companion = draft === undefined ? undefined : parseDocument(draft)
          if (companion === undefined || !companion.ok || companion.data.body !== parsed.data.body) issue(reader, 'OPENING_STAGING_UNPROVEN', target, 'The temporary save is inconsistent with the corresponding historical draft, and it cannot be confirmed that it is just an archive.')
        }
      }
    }
  }
}

function inspectWorkArtifacts(reader: ReadonlyBookSnapshot, chapters: readonly FinalizedChapter[], pending: ChapterOpeningInspection['ItemsInTransit'][number][]): void {
  for (const kind of ['Material package', 'Review', 'Final preparation'] as const) {
    const base = `Draft area/${kind}`
    for (const entry of reader.listDirectory(base) ?? []) {
      const relative = `${base}/${entry.name}`
      const identity = chapterScope(entry.name, kind === 'Review' ? '.json' : '')
      if (identity === undefined || entry.kind !== (kind === 'Review' ? 'file' : 'directory')) {
        issue(reader, 'OPENING_ARTIFACT_UNKNOWN', relative, 'The process artifact\'s chapter identity or file type cannot be verified')
        continue
      }
      const chapter = chapters.find(item => scope(item.key.Volume, item.key.ChapterName) === scope(identity.volume, identity.name))
      const children = kind === 'Review' ? undefined : reader.listDirectory(relative)
      if (children !== undefined && children.length === 0) continue
      for (const child of children ?? []) {
        const target = `${relative}/${child.name}`
        if (kind === 'Material package' && child.name === 'Supplement' && child.kind === 'directory') continue
        if (child.kind !== 'file') issue(reader, 'OPENING_ARTIFACT_UNKNOWN', target, 'Process artifact contains unverifiable nested directories or links')
        else reader.readFile(target)
      }
      const manifest = kind === 'Review' ? relative : `${relative}/${kind === 'Material package' ? 'Material list.json' : 'Checklist.json'}`
      const text = reader.readFile(manifest)
      const parsed = text === undefined ? undefined : parseMachineJson(text, MACHINE_SCHEMA_VERSION)
      if (parsed === undefined || !parsed.ok) {
        issue(reader, 'OPENING_ARTIFACT_INVALID', manifest, 'The process artifact is missing a readable manifest or the protocol is not supported')
        continue
      }
      if (kind === 'Material package') inspectOpeningMaterials(reader, relative, text!, identity.volume, chapter?.key.Chapter)
      if (chapter === undefined || !chapter.closed) {
        pending.push({ Path: relative, Kind: kind, Description_2: 'There are process artifacts in this chapter that have not yet been verified. Please restore or verify them first.' })
        continue
      }
      if (kind === 'Final preparation') {
        const body = reader.readFile(`${relative}/Text.md`)
        const summary = reader.readFile(`${relative}/Chapter summary.md`)
        const files = parsed.data['File']
        if (!Array.isArray(files) || !files.some(item => record(item) && item['Target'] === chapter.relative)
          || !files.some(item => record(item) && item['Target'] === chapter.summary) || body === undefined || summary === undefined) {
          issue(reader, 'OPENING_PACKAGE_IDENTITY', relative, 'The package to be finalized does not match the historical archiving target and cannot be used as an archive.')
          continue
        }
        const prepared = parseDocument(body)
        if (Object.hasOwn(parsed.data, 'SaveDraft') || (prepared.ok && Object.hasOwn(prepared.data.fields, 'DraftSummary'))) {
          try { assertDraftRetentionBinding(body, parseDraftRetention(parsed.data['SaveDraft'])) }
          catch (error) { issue(reader, 'OPENING_PACKAGE_RETENTION', relative, error instanceof Error ? error.message : String(error)) }
        }
        const matches = chapter.receipts.some(receipt => receipt.outputs.some(output => output.relPath === chapter.relative && output.sha256 === digest(body))
          && receipt.outputs.some(output => output.relPath === chapter.summary && output.sha256 === digest(summary)))
        let confirmedOriginal = false
        if (!matches && chapter.currentConfirmation && chapter.retention !== undefined) {
          try { confirmedOriginal = addDraftRetentionAnchor(body, draftRetentionDigest(chapter.retention)) === chapter.text && summary === reader.readFile(chapter.summary) }
          catch { /* A different prepared package cannot be justified by the metadata-only confirmation. */ }
        }
        if (!matches && !confirmedOriginal && (body !== chapter.text || summary !== reader.readFile(chapter.summary))) issue(reader, 'OPENING_PACKAGE_CHANGED', relative, 'The text or abstract of the package to be finalized is inconsistent with the verifiable archive. Please check the original chapter.')
      }
    }
  }
}

function inspectRetconPackages(reader: ReadonlyBookSnapshot, receipts: readonly ArchiveReceipt[], pending: ChapterOpeningInspection['ItemsInTransit'][number][]): void {
  for (const entry of reader.listDirectory('Draft area/proposal') ?? []) {
    if (!entry.name.startsWith('retcon-')) continue
    const relative = `Draft area/proposal/${entry.name}`
    if (entry.kind !== 'directory' || !/^retcon-[a-f0-9]{64}$/.test(entry.name)) {
      issue(reader, 'OPENING_RETCON_UNKNOWN', relative, 'Compensation preparation directory identity cannot be verified')
      continue
    }
    const files = reader.listDirectory(relative) ?? []
    if (files.length === 0) continue
    const receipt = receipts.find(item => item.schema === 2 && item.retcon.packageDir === relative)
    if (receipt === undefined || receipt.schema !== 2) {
      pending.push({ Path: relative, Kind: 'Compensation preparation to be verified', Description_2: 'Compensation preparation artifact exists without trusted submitted receipt' })
      continue
    }
    for (const file of files) {
      if (file.kind !== 'file' || !Object.hasOwn(receipt.retcon.inputs, file.name)) issue(reader, 'OPENING_RETCON_UNKNOWN', `${relative}/${file.name}`, 'Compensation artifact is not in the input collection of submitted receipts')
    }
    for (const [name, expected] of Object.entries(receipt.retcon.inputs)) {
      const text = reader.readFile(`${relative}/${name}`)
      if ((text === undefined ? null : digest(text)) !== expected) issue(reader, 'OPENING_RETCON_CHANGED', `${relative}/${name}`, 'The compensation preparation workpiece is inconsistent with the original receipt input, please check whether there is a new request')
    }
  }
  for (const entry of reader.listDirectory('Draft area/batch') ?? []) issue(reader, 'OPENING_BATCH_UNSUPPORTED', `Draft area/batch/${entry.name}`, 'There are currently unsupported batch artifacts, and it is impossible to verify whether they have been completed.')
}

/** Inspect visible evidence only; never starts a chapter or restores a transaction. */
export function inspectChapterOpening(bookRoot: string): ChapterOpeningInspection {
  return inspectChapterOpeningSnapshot(createReadonlyBookSnapshot(bookRoot))
}

/** Internal composition keeps the same checks when the caller owns the write lock. */
export function inspectChapterOpeningSnapshot(reader: ReadonlyBookSnapshot): ChapterOpeningInspection {
  const pending: ChapterOpeningInspection['ItemsInTransit'][number][] = []
  const notices: MaintenanceIssue[] = []
  const contract = reader.readFile(paths.Contract())
  const parsed = contract === undefined ? undefined : parseDocument(contract)
  if (parsed === undefined || !parsed.ok || typeof parsed.data.fields['Bookid'] !== 'string' || parsed.data.fields['Bookid'].trim() === '') {
    issue(reader, 'OPENING_BOOK_IDENTITY', paths.Contract(), 'The identity of the book in the work contract cannot be verified')
  }
  const before = readOpeningGitState(reader)
  if (before?.pending !== undefined) pending.push({ Path: '.git', Kind: 'Repository pending', Description_2: before.pending })
  for (const relative of before === undefined ? [] : openingDirtyPaths(before)) pending.push({ Path: relative, Kind: 'The true source has not been submitted yet', Description_2: 'There are uncommitted changes in the relevant true source, and the existence of the file cannot be regarded as the end.' })
  inspectRuntime(reader, pending)
  const chapters = finalizedChapters(reader)
  inspectOrphanSummaries(reader, chapters)
  const proof = before?.head === undefined ? undefined : new OpeningCommitProof(reader.root, before.head)
  const uncommitted = new Set<string>()
  const allReceipts: ArchiveReceipt[] = []
  const receipts = inspectReceipts(reader, proof, pending, uncommitted, allReceipts)
  closeChapters(reader, chapters, receipts, proof, uncommitted, parsed?.ok && typeof parsed.data.fields['Bookid'] === 'string' ? parsed.data.fields['Bookid'] : '', notices, allReceipts)
  inspectDrafts(reader, chapters, pending)
  inspectWorkArtifacts(reader, chapters, pending)
  inspectRetconPackages(reader, receipts, pending)
  const after = before === undefined ? undefined : readOpeningGitState(reader)
  const gitChanged = JSON.stringify(before) !== JSON.stringify(after)
  if (gitChanged) issue(reader, 'OPENING_GIT_CHANGED', '.git', 'The status of the repository changed during the check, please check again.')
  const observed = reader.finish()
  const snapshot: MaintenanceSnapshot = { ...observed, Stable: observed.Stable && !gitChanged, Fingerprint: digest(JSON.stringify({ files: observed.Fingerprint, git: before })) }
  const previous = chapters.at(-1)?.key
  return {
    Status: !snapshot.Stable || reader.issues.length > 0 ? 'Unable to verify' : pending.length > 0 ? 'Need to restore' : 'Boundaries checked',
    RuleVersion: 1,
    Question: uniqueMaintenanceIssues(reader.issues),
    ...(notices.length ? { Tips: uniqueMaintenanceIssues(notices) } : {}),
    ItemsInTransit: pending,
    ...(previous === undefined ? {} : { PreviousChapter: previous }),
    Snapshot: snapshot,
  }
}
