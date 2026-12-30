import fs from 'node:fs'
import path from 'node:path'
import { validateJsonSchemaValue, type JsonSchemaNode } from '@deepseek-ai/dsh-tools'
import {
  askAuthor, previewDraftRetention, confirmDraftRetention, parseDraftRetention, verifyDraftRetention,
  assertDraftRetentionBinding, inspectPendingSettlementRetention, authorDocumentPath, parseMachineJson, MACHINE_SCHEMA_VERSION, paths, validateSegment,
  type ChapterKey, type DraftRetentionManifest, type DraftRetentionPreview, type DraftRetentionResult, type OperationProvenance,
} from '@webnovel/core'
import type { NovelToolDefinition, NovelToolsDeps, ToolExecContext } from './novel-tools'
import { failureFrom, toolFailure } from './tool-failure'
import { DRAFT_RETENTION_PREVIEW_PARAMETERS, DRAFT_RETENTION_CONFIRM_PARAMETERS, DRAFT_RETENTION_PREVIEW_OUTPUT, DRAFT_RETENTION_CONFIRM_OUTPUT } from './draft-retention-output'

const marker = { maintenance: 'draft-retention' as const }
const cancelled = () => ({ ...marker, ...toolFailure('author-cancelled', 'This draft filing confirmation has been cancelled, and writing will not continue.') })
const stale = () => ({ ...marker, ...toolFailure('approval-stale', 'The chapter attribution or archive preview has changed, and the original fingerprint cannot be used for this confirmation.', 'Recall novel_preview_draft_retention Checkcurrentevidence,AgainreportAuthor.') })
const physicalIdentity = (root: string): string => {
  const real = fs.realpathSync.native(root), stat = fs.lstatSync(root)
  return `${process.platform === 'win32' ? path.resolve(real).toLowerCase() : path.resolve(real)}:${stat.dev}:${stat.ino}`
}

/** A fence longer than any author text preserves the exact review data. */
export function retentionReviewJson(value: unknown): string {
  const json = JSON.stringify(value, null, 2)
  const fence = '`'.repeat((json.match(/`+/g) ?? []).reduce((length, run) => Math.max(length, run.length), 2) + 1)
  return `${fence}json\n${json}\n${fence}`
}

/** The public settlement entrypoint requires a prepared, bound inventory for an identified book. */
export function preparedDraftRetention(root: string, bookId: string, chapter: ChapterKey): { ok: true; manifest: DraftRetentionManifest } | ReturnType<typeof toolFailure> {
  try {
    const directory = paths.PendingPackageCatalog(chapter.Volume, chapter.ChapterName)
    const read = (relative: string): string => {
      const target = authorDocumentPath(root, relative), stat = fs.lstatSync(target)
      if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) throw new Error('The package to be finalized must be an independent ordinary document')
      return fs.readFileSync(target, 'utf8')
    }
    const parsed = parseMachineJson(read(`${directory}/Checklist.json`), MACHINE_SCHEMA_VERSION)
    if (!parsed.ok || !Object.hasOwn(parsed.data, 'SaveDraft')) throw new Error('Pending package is missing a supported draft archive')
    const manifest = parseDraftRetention(parsed.data['SaveDraft'])
    if (manifest.bookId !== bookId || manifest.chapter.Volume !== chapter.Volume || manifest.chapter.Chapter !== chapter.Chapter || manifest.chapter.ChapterName !== chapter.ChapterName) throw new Error('The list of files to be finalized is inconsistent with this book and chapter.')
    assertDraftRetentionBinding(read(`${directory}/Text.md`), manifest)
    const verified = verifyDraftRetention(root, manifest)
    if (!verified.ok) {
      try {
        const recovery = inspectPendingSettlementRetention(root, chapter)
        if (recovery !== undefined) return toolFailure('source-conflict', recovery.reason, recovery.next)
      } catch (error) {
        return toolFailure('source-conflict', `Original final receipt or output cannot be verified:${error instanceof Error ? error.message : String(error)}`,
          'Keep the original draft package, output, and receipts, and report conflicts to the author; do not prepare again, manually modify the list, or directly resubmit.')
      }
      throw new Error(verified.issues.map(issue => `${issue.Path}:${issue.Description_2}`).join(';'))
    }
    return { ok: true, manifest }
  } catch (error) {
    return toolFailure('source-conflict', `The draft cannot be verified and kept on file before finalization:${error instanceof Error ? error.message : String(error)}`, 'Call after checking the source manuscript and table of contents novel_prepare_pack heavynewPrepare,AgainComplete reportAuthor;Don\'thandchangeChecklistorSummary.')
  }
}

function provenance(exec?: ToolExecContext): OperationProvenance | undefined {
  return exec === undefined ? undefined : {
    ...(exec.callId === undefined ? {} : { operationId: `tool-${exec.callId}`, callId: exec.callId }),
    ...(exec.name === undefined ? {} : { toolName: exec.name }),
    ...(exec.agent?.id === undefined ? {} : { agentId: exec.agent.id }),
    ...(exec.agent?.session?.header?.id === undefined ? {} : { sessionId: exec.agent.session.header.id }),
  }
}

function previewMessage(preview: DraftRetentionPreview): string {
  if (preview.state === 'unchanged') return 'This chapter already has verifiable archival evidence, and no new submissions have been made or submitted this time.'
  if (preview.state === 'blocked') return 'The current evidence is insufficient to confirm that the draft of this chapter is retained, please check the specific issues first.'
  return preview.action === 'resume'
    ? 'The original file confirmation has been written but has not yet been submitted. The original list has been checked, and only this batch of documents will be processed for renewal.'
    : 'The current archive list and proposed metadata for this chapter have been listed. Acknowledgment indicates that the author now believes that these artifacts are for historical archival purposes only.'
}

function approvalDetail(preview: DraftRetentionPreview): string {
  return retentionReviewJson({
    ThisAction: preview.action === 'resume' ? 'The original draft of the renewal application will be kept for confirmation. Only the original submission will be supplemented and the list will not be expanded.' : 'It is clearly confirmed that these artifacts are currently only used for historical records of this chapter.',
    PlanFingerprint: preview.fingerprint, OperationNumber: preview.operationId, BaselineSubmission: preview.baseHead,
    Chapter_2: preview.chapter, SourceManuscript: preview.manifest?.sourceDraft, FileList: preview.manifest,
    FileDifferences: preview.change, Tips: preview.notices,
    ConfirmScope: 'This is a clear confirmation of the current listing and not a revision of past author approvals. The final text of the manuscript will be retained, and new or modified manuscripts after confirmation still need to be checked. Please suspend writing this chapter until this is completed.',
  })
}

function writeResult(bookId: string, chapter: ChapterKey, result: DraftRetentionResult) {
  const messages: Record<DraftRetentionResult['state'], string> = {
    committed: 'The draft of this chapter has been kept on file to confirm that it has been submitted, and the original list and finalized metadata have been checked against the results of the same batch.',
    'already-committed': 'It has been verified that this chapter was originally filed and submitted, and there are no duplicate entries or new submissions this time.',
    'written-pending-commit': 'The draft retention confirmation has been written, but the submission has not yet been completed. Please keep the original evidence and re-preview this chapter to continue.',
    blocked: 'This draft filing confirmation has not been completed, please check the reason first.',
  }
  return { ...marker, bookId, chapter, ...result, message: messages[result.state],
    ...(!result.ok ? { reason: result.reason ?? messages[result.state], next: result.state === 'written-pending-commit'
      ? 'ProcessSubmission failedReasonafter,Recall novel_preview_draft_retention;pressreturnednewfingerprintcall novel_confirm_draft_retention ReneworiginalOperation,NoheavynewPrepareorexpandBigFile list.'
      : 'Keep the original textpieceswithreceiveAccording to,CheckReasonafterRecall novel_preview_draft_retention.' } : {}),
  }
}

/** No write lock spans an author question. Core verifies the approved preview under its lock. */
export function createDraftRetentionTools(deps: NovelToolsDeps): NovelToolDefinition[] {
  const resolve = (args: Record<string, unknown>, schema: JsonSchemaNode, exec?: ToolExecContext) => {
    if (exec?.signal?.aborted) return cancelled()
    if (validateJsonSchemaValue(schema, args).length || typeof args.bookId !== 'string' || !args.bookId.trim()
      || !Number.isSafeInteger(args['Volume']) || !Number.isSafeInteger(args['Chapter']) || Number(args['Volume']) < 1 || Number(args['Chapter']) < 1
      || typeof args['ChapterName'] !== 'string' || validateSegment(args['ChapterName']).length
      || (Object.hasOwn(args, 'fingerprint') && (typeof args.fingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(args.fingerprint)))) {
      return { ...marker, ...toolFailure('invalid-argument', 'The retention tool only accepts lettersid,clearChapterandConfirmtimeofPreviewfingerprint,Noacceptpath,content,Checklistorapprovelogo.') }
    }
    const bookId = args.bookId.trim(), chapter = { Volume: args['Volume'] as number, Chapter: args['Chapter'] as number, ChapterName: args['ChapterName'] }
    try {
      const root = deps.bookRootOfBookId(bookId, exec?.agent)
      if (root === undefined) return { ...marker, ...toolFailure('book-not-found', 'bookiddoes not exist or is not unique,pleasefirstCheckcurrentScope of work.') }
      const before = physicalIdentity(root)
      return { ok: true as const, bookId, chapter, root, validateIdentity: () => {
        const current = deps.bookRootOfBookId(bookId, exec?.agent)
        return current !== undefined && physicalIdentity(current) === before
      } }
    } catch (error) { return { ...marker, ...failureFrom(error, 'The identity of the book warehouse cannot be verified:') } }
  }
  const sameBook = (book: { validateIdentity: () => boolean }, preview: DraftRetentionPreview, bookId: string): boolean => {
    try { return book.validateIdentity() && (preview.bookId === undefined || preview.bookId === bookId) } catch { return false }
  }
  return [
    {
      name: 'novel_preview_draft_retention',
      description: 'Read-only review of draft files that have finalized chapters, listing the current source draft, complete artifact list, and metadata of the proposed final draft. If the old chapter lacks archival evidence, the current confirmation plan will be returned; if the original confirmation has been written but not submitted, the accurate renewal plan will be returned. Preview does not write files and does not confirm past approvals.',
      parameters: DRAFT_RETENTION_PREVIEW_PARAMETERS, output: DRAFT_RETENTION_PREVIEW_OUTPUT,
      execute: (args, exec) => {
        const book = resolve(args, DRAFT_RETENTION_PREVIEW_PARAMETERS, exec)
        if (!book.ok) return book
        const preview = previewDraftRetention(book.root, book.chapter)
        if (exec?.signal?.aborted) return cancelled()
        if (!sameBook(book, preview, book.bookId)) return stale()
        return { ...marker, ...preview, message: previewMessage(preview), ...(!preview.ok ? {
          reason: preview.issues.map(issue => `${issue.Path}:${issue.Description_2}`).join(';') || previewMessage(preview),
          code: 'source-conflict', next: 'Keep this chapter document with the original receipt to check questions and source evidence; do not bypass inspections by writing a handwritten checklist.',
        } : {}) }
      },
    },
    {
      name: 'novel_confirm_draft_retention',
      description: 'Press this chapter to preview the originalfingerprintRequestAuthorclearConfirmcurrentFile list.ToolsRetestandreportOriginal textdifference,approveafterinlockwithinChecksameevidence,AgainwriteFinalizemetadatawithLeave a filereceiveAccording toandSubmit.Renewal is only for make-uporiginalOperation;AlreadyYesletterevidenceruleread onlyReturn,NoheavynewSealafterComeappearorchangeofManuscript.',
      parameters: DRAFT_RETENTION_CONFIRM_PARAMETERS, output: DRAFT_RETENTION_CONFIRM_OUTPUT,
      execute: async (args, exec) => {
        const book = resolve(args, DRAFT_RETENTION_CONFIRM_PARAMETERS, exec)
        if (!book.ok) return book
        const fingerprint = args.fingerprint as string
        const preview = previewDraftRetention(book.root, book.chapter)
        if (exec?.signal?.aborted) return cancelled()
        if (!sameBook(book, preview, book.bookId) || preview.bookId !== book.bookId) return stale()
        if (preview.state === 'unchanged' && preview.ok) return writeResult(book.bookId, book.chapter, {
          ok: true, state: 'already-committed', operationId: preview.operationId, commit: preview.commit, notices: preview.notices,
        })
        if (!preview.ok || preview.state !== 'ready') return { ...marker, bookId: book.bookId, chapter: book.chapter, state: 'blocked', issues: preview.issues, notices: preview.notices,
          ...toolFailure('source-conflict', previewMessage(preview), 'Recall novel_preview_draft_retention Checkspecificquestion;NoexecutepartLeave a file for confirmation.') }
        if (!preview.fingerprint || preview.fingerprint !== fingerprint || !preview.manifest || !preview.action) return stale()
        if (!deps.askFn) return { ...marker, ...toolFailure('host-unavailable', 'The author\'s decision channel is unavailable, and there is no confirmation file this time.') }
        const decision = await askAuthor(deps.askFn, 'KeepDraftForConfirmation', { Range: `bookid:${book.bookId}`, Summary: approvalDetail(preview) }, { agent: exec?.agent, signal: exec?.signal })
        if (exec?.signal?.aborted) return cancelled()
        if (!decision.ok || decision.Decide !== 'Approved') return { ...marker, ...toolFailure('author-declined', decision.ok ? 'The author returned this draft for file confirmation and did not continue writing.' : decision.reason) }
        if (!sameBook(book, preview, book.bookId)) return stale()
        return writeResult(book.bookId, book.chapter, confirmDraftRetention(book.root, {
          bookId: book.bookId, chapter: book.chapter, fingerprint, signal: exec?.signal, provenance: provenance(exec), validateIdentity: book.validateIdentity,
        }))
      },
    },
  ]
}
