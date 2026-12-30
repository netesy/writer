import { ARCHIVE_RECEIPT_DIR, contentHash, readArchiveReceipt, type ArchiveReceipt, type DraftRetentionReceipt } from '../commit/receipt'
import type { ChapterKey } from '../derive/scan'
import { assertDraftRetentionAnchor, draftRetentionDigest, type DraftRetentionManifest } from '../repo/draft-retention'
import { parseDocument } from '../repo/frontmatter'
import { paths } from '../repo/paths'
import { OpeningCommitProof } from './opening-git'
import type { ReadonlyBookSnapshot } from './snapshot'
import type { MaintenanceIssue } from './types'

const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)
const positive = (value: unknown): boolean => typeof value === 'number' && Number.isSafeInteger(value) && value > 0
const chapterPath = (key: ChapterKey): string => paths.FinalChapter(key.Volume, key.Chapter, key.ChapterName)
const summaryPath = (key: ChapterKey): string => paths.ChapterSummary(key.Volume, key.Chapter, key.ChapterName)

export const SUMMARY_HEADING = /^(?:> [SummaryExpired〕Final textAlreadybyCompensation for eating booksCorrection,This summary will be redone\(Related proposals [^\r\n]+\)\r?\n\r?\n)*# Chapter summary(?:\s|$)/

/** All local receipts enter the caller's read set, including directory membership. */
export function readArchiveReceiptsSnapshot(reader: ReadonlyBookSnapshot, code = 'RECEIPT_INVALID'): ArchiveReceipt[] {
  const receipts: ArchiveReceipt[] = []
  for (const entry of reader.listDirectory(ARCHIVE_RECEIPT_DIR) ?? []) {
    const relative = `${ARCHIVE_RECEIPT_DIR}/${entry.name}`
    try {
      if (entry.kind !== 'file' || !/^[a-f0-9]{64}\.json$/.test(entry.name)) throw new Error('Filed receipt name or document identity cannot be verified')
      if (reader.readFile(relative) === undefined) throw new Error('Archived receipt does not exist or cannot be read')
      const receipt = readArchiveReceipt(reader.root, entry.name.slice(0, -5))
      if (receipt === undefined) throw new Error('Archived receipt disappears during read')
      receipts.push(receipt)
    } catch (error) {
      reader.issues.push({ Code: code, Path: relative, Description_2: error instanceof Error ? error.message : String(error) })
    }
  }
  return receipts
}

export function finalizedSource(fields: Readonly<Record<string, unknown>>): string | undefined {
  const recovery = fields['RecoveryInformation'], snapshot = fields['SourceSnapshot']
  const value = record(recovery) ? recovery['SourceDraft'] : record(snapshot) ? snapshot['SourceDraft'] : undefined
  return typeof value === 'string' ? value : undefined
}

function supportedChapter(key: ChapterKey, finalText: string, summaryText: string): boolean {
  const final = parseDocument(finalText), summary = parseDocument(summaryText)
  if (!final.ok || !summary.ok || final.data.body.trim() === '' || !SUMMARY_HEADING.test(summary.data.body.trim())) return false
  const fields = final.data.fields, identity = fields['Identity']
  return record(identity) && identity['Volume'] === key.Volume && identity['Chapter'] === key.Chapter && identity['ChapterName'] === key.ChapterName
    && (fields['ChapterNumber'] === undefined || fields['ChapterNumber'] === key.Chapter) && fields['Status'] === 'Finalized' && positive(fields['Version'])
    && ['FinalizedAndArchived', 'CompensationForEatingBooks'].includes(String(fields['GenerateModule']))
}

function completedReceipts(proof: OpeningCommitProof, receipts: readonly ArchiveReceipt[]): ArchiveReceipt[] {
  // Local receipt files can be newer than this historical parent; they cannot prove its state.
  const history = new Set(proof.history())
  return receipts.filter(receipt => !(receipt.schema === 3 && receipt.kind === 'retention')
    && (receipt.baseHead === null || history.has(receipt.baseHead)) && proof.committed(receipt))
}

/** Old completion must stand on its own, before a new metadata confirmation exists. */
export function proveChapterBeforeRetention(proof: OpeningCommitProof, key: ChapterKey, receipts: readonly ArchiveReceipt[],
  source: { readonly path: string; readonly proseSha256: string }): boolean {
  const final = chapterPath(key), summary = summaryPath(key)
  const finalBlob = proof.blob(proof.head, final), summaryBlob = proof.blob(proof.head, summary)
  if (!finalBlob || !summaryBlob || !supportedChapter(key, proof.text(finalBlob), proof.text(summaryBlob))) return false
  const supported = (finalText: string, summaryText: string): boolean => supportedChapter(key, finalText, summaryText)
  const sourceMatches = (finalText: string, summaryText: string): boolean => {
    const parsed = parseDocument(finalText)
    return supported(finalText, summaryText) && parsed.ok && finalizedSource(parsed.data.fields) === source.path
      && contentHash(parsed.data.body.replace(/\r\n/g, '\n').replace(/\n+$/, '')) === source.proseSha256
  }
  const completed = completedReceipts(proof, receipts.filter(receipt => receipt.outputs.some(output => output.relPath === final)))
  const closed = completed.some(receipt => proof.currentOutputs(receipt, [final, summary]))
  if (!closed) return false
  const sourceProven = completed.some(receipt => {
    const chapterOutput = receipt.outputs.find(output => output.relPath === final)
    const summaryOutput = receipt.outputs.find(output => output.relPath === summary)
    return chapterOutput !== undefined && summaryOutput !== undefined && sourceMatches(proof.text(chapterOutput.gitBlob), proof.text(summaryOutput.gitBlob))
  })
  return sourceProven
}

export function currentChapterProven(proof: OpeningCommitProof, key: ChapterKey, receipts: readonly ArchiveReceipt[]): boolean {
  const final = chapterPath(key), summary = summaryPath(key)
  return completedReceipts(proof, receipts.filter(receipt => receipt.outputs.some(output => output.relPath === final)))
    .some(receipt => proof.currentOutputs(receipt, [final, summary]))
}

/** This is additional to the generic before/after tree proof, never self-proof by a retention receipt. */
export function verifyRetentionOrigin(proof: OpeningCommitProof, receipt: DraftRetentionReceipt, receipts: readonly ArchiveReceipt[], commit: string): boolean {
  if (receipt.kind === 'archive') return true
  const parent = proof.parents(commit)
  if (parent.length !== 1) return false
  return proveChapterBeforeRetention(proof.atHead(parent[0]!), receipt.retention.chapter, receipts, {
    path: receipt.retention.sourceDraft, proseSha256: receipt.retention.sourceProseSha256,
  })
}

export interface TrustedDraftRetention {
  readonly receipt: DraftRetentionReceipt
  readonly manifest: DraftRetentionManifest
  readonly commit: string
  /** A metadata-only confirmation can account for the current chapter plus its unchanged summary. */
  readonly currentConfirmation: boolean
}

/** Select a manifest only after checking its historical anchor and current chapter identity. */
export function trustedDraftRetention(proof: OpeningCommitProof, key: ChapterKey, text: string, bookId: string,
  receipts: readonly ArchiveReceipt[]): TrustedDraftRetention | undefined {
  const parsed = parseDocument(text)
  if (!parsed.ok) throw new Error('The final version where the archive anchor point is located cannot be parsed')
  const relative = chapterPath(key), marker = parsed.data.fields['DraftSummary']
  const candidates = receipts.filter((receipt): receipt is DraftRetentionReceipt => receipt.schema === 3
    && receipt.outputs.some(output => output.relPath === relative))
  if (marker === undefined && candidates.length === 0) return undefined
  if (typeof marker !== 'string' || !/^[a-f0-9]{64}$/.test(marker)) throw new Error('The final draft lacks a valid draft retention summary, and the old retention judgment cannot be rolled back.')
  for (const receipt of candidates) {
    const manifest = receipt.retention
    if (manifest.bookId !== bookId || draftRetentionDigest(manifest) !== marker) continue
    assertDraftRetentionAnchor(text, manifest)
    if (finalizedSource(parsed.data.fields) !== manifest.sourceDraft) throw new Error('The current final draft source is inconsistent with the original archive list')
    const commit = proof.receiptCommit(receipt)
    if (!commit || !verifyRetentionOrigin(proof, receipt, receipts, commit)) continue
    const currentConfirmation = receipt.kind === 'retention' && proof.currentOutputs(receipt, [relative])
      && proof.blob(proof.head, receipt.origin.summaryPath) === receipt.origin.summaryGitBlob
    return { receipt, manifest, commit, currentConfirmation }
  }
  throw new Error('If the archived abstract does not have a verifiable complete receipt, historical submission of the same batch, or proof of completion of the original chapter, the current manuscript cannot be regarded as archived.')
}

/**
 * The digest is committed with the chapter, but receipts live in the Git-ignored draft area. After a fresh clone or a
 * cleaned draft area no local receipt names the chapter at all; callers then apply the stricter pre-retention rules and
 * report it. Pass every local receipt: a present but untrusted or uncommitted receipt is not absence.
 */
export function retentionReceiptAbsent(relative: string, fields: Readonly<Record<string, unknown>>, receipts: readonly ArchiveReceipt[]): boolean {
  const marker = fields['DraftSummary']
  return typeof marker === 'string' && /^[a-f0-9]{64}$/.test(marker)
    && !receipts.some(receipt => receipt.schema === 3 && receipt.outputs.some(output => output.relPath === relative))
}

export function retentionReceiptAbsentNotice(relative: string): MaintenanceIssue {
  return { Code: 'DRAFT_RETENTION_RECEIPT_ABSENT', Path: relative, Description_2: 'The final draft contains a summary of the draft archive, but there is no corresponding archive receipt locally (this will happen when the machine is cloned or the draft area is cleared); the draft of this chapter is checked according to the rules when no archive is recorded.' }
}

export function missingRetentionNotices(paths: readonly string[], sourceDraft?: string): MaintenanceIssue[] {
  return paths.map(relative => ({ Code: 'DRAFT_RETENTION_ABSENT', Path: relative, Description_2: relative === sourceDraft
    ? 'The source manuscript of this chapter does not currently exist; its main text has been bound to the final draft and submitted, and the original archived evidence is still retained, which does not block the opening of the chapter and will not be automatically reconstructed.'
    : 'This non-source archive artifact currently does not exist; the original archive evidence is still retained, does not block the opening of the seal, and will not be automatically reconstructed.' }))
}
