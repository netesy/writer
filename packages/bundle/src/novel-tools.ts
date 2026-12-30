import { validateJsonSchemaValue, type JsonSchemaNode, type ToolCallParent, type ToolExecutionToken, type ToolHostTarget } from '@deepseek-ai/dsh-tools'
import type { HostToolStep } from './host-tools'
import { createReferenceTools } from './reference/tools'
import type { ReferenceHost } from './reference/host'
/**
 * Lord Agent dedicated Tools(Plan A:core Capability structured packaging is Tool).
 *
 * for supervisor Agent explicitcall,strictgridguaranteeinvariant,pathparsewithStatusjump:
 * - novel_create_book: Jianshustanditem(bringcompleteness of conceptionVerify N2)
 * - novel_update_contract: safeUpdate work contractbranch(guard against N1 Erase);branch「Confirmed"timeFollowConfirmproduce design: Submit
 * - novel_seed_min_design: test/For walk-through only(DefaultNoRegister,see NOVEL_TEST_TOOL_NAMES):Injectplaceholder designskeleton;successafterwhole batch at once design: Submit
 * - novel_get_story_status: Get the full book/Chaptertrue sourceDerivationStatus(N4)
 * - novel_check_book / novel_begin_chapter: Active read-only check / new chapterbooklevelborderCheck,NowriteorMigrate
 * - novel_select_book: Explicitly switch the book being written in the current session
 * - novel_prepare_pack: Assembling the draft packageseven pieces(Final preparation,submitAuthor's verdictbefore)
 * - novel_settle_chapter: Author approvalafterFinalizeAtomic precipitation(ch: Single Git Submit,invariant 1/6)
 * - novel_new_outline_draft / novel_confirm_outline: Candidate outlines are dropped into the draft area / ConfirmTrue source(design(chNNNN): wholebatchSubmit)
 * - novel_update_skeleton / novel_update_volume_layout: Story skeleton / Volume layoutupdate(design: wholebatchSubmit)
 * - novel_confirm_worldbook_entry / novel_confirm_volume_outline: world book entry / outlinewithPlan timeline confirmation(design: wholebatchSubmit)
 * - novel_roll_window: Add entries to the recent window / markConsumed(design: Submit)
 * - novel_assemble_materials: Assembly material package(Idempotentrebuild;readiness broadcast)
 * - novel_apply_revision: Authormouthdescribeofoneatsmallchange(Revise the manuscriptsmallBuild a fast road,with patchProduce new manuscript,WithoutonlyrememberDispose)
 * - novel_apply_revision_batch: Disposal batch implementation(Revise the manuscriptLordroad:Write a new draft at once and write it all back)
 * - novel_import_draft: Author manuscript import(Author's handwriting/Author's hand modification,with AI manuscripts have the same status)
 * - novel_record_review_findings: Isolator Agent Found item writeback(blockempty trialPass;「Author's opinion"moduleSameThis passTao)
 * - novel_record_memory: press scope saveAuthor/book memory,explicitNew/updatewithIndexsync
 * - novel_record_proposal / novel_resolve_proposal: proposalRegister(acquisition)withdecision write back(S4)
 * - novel_apply_retcon: Compensation for eating booksexecute(emission,mustpassedAuthor's verdict;retcon: Submit+compensating eventstaytrace,S4)
 * - novel_editor_suggest: returncomplexStudy Editor Request,onlyputresulthand backEditor,NowriteFile
 *
 * Submitpointdiscipline(Final decision 1/7):SubmitbyWriterservice(Trustedcode)execute,modelNotouch git;
 * Finalized and archivedwithCompensation for eating booksalongoriginalruling;historical draft retention binds a precise plan and asks the author to confirm.
 */

import { captureApprovalFiles } from './approval-snapshot'
import { readStoryStatus } from './story-status'
import { MAINTENANCE_OUTPUT, MAINTENANCE_PARAMETERS } from './maintenance-output'
import { createDraftRetentionTools, preparedDraftRetention, retentionReviewJson } from './draft-retention-tools'
import { failureFrom, expectedFailure, FAILURE_FIELDS, normalizeFailure, toolFailure } from './tool-failure'
import { omitUndefinedFields } from './tool-json'
import * as fs from 'node:fs'
import * as nodePath from 'node:path'
import type { ToolOutputDefinition } from '@deepseek-ai/dsh-tools'
import type { Session } from '@deepseek-ai/dsh-session'
import { DESIGN_COMMIT_FIELDS, NATIVE_DESIGN_TOOLS, designCommitResult, type DesignCommitResult } from './design-commit-result'
import { acceptEditorSuggestion, type EditorRequestHub } from './study/editor-requests'
import {
  activeChapterLine,
  assertWritableTargets,
  applyVersionFields,
  archiveRetconRequest,
  bumpVersion,
  applyRevision,
  applyRevisionBatch,
  assembleMaterials,
  commitConfirmed,
  confirmOutline,
  createBook,
  inspectBookDocuments,
  inspectChapterOpening,
  type BookInspection,
  type ChapterOpeningInspection,
  listAuthorMemory,
  listBookMemoryEntries,
  writeBookMemory,
  authorMemoryWriteRoot,
  parseWindow,
  paths,
  preparePack,
  scanChapter,
  archiveChapter,
  reconcileLedger,
  renderBookProgress,
  reportDraftReadiness,
  scanDesignDetail,
  selectCurrentVolume,
  searchFinalized,
  type EmbeddingProvider,
  type IndexAction,
  indexFailure,
  writePending,
  seedMinDesign,
  prepareSkeleton,
  prepareVolumeLayout,
  writeAuthorMemory,
  writeCandidate,
  prepareContract,
  prepareEntry,
  WORLDBOOK_INPUT_FIELDS,
  WORLDBOOK_NATURES,
  WORLDBOOK_STATES,
  type WorldbookEntryInput,
  ensureModulesDeclared,
  preparePlanTimeline,
  prepareRecentWindow,
  prepareVolumeOutline,
  prepareVolumeSummary,
  volumeOutlineGaps,
  withBookWrite,
  withBookWriteAsync,
  updateOperationTargets,
  type FileOp,
  countProseText,
  extractVersionFields,
  initialVersion,
  parseDocument,
  serializeDocument,
  serializeReviewRecord,
  reviewRecordHashOf,
  type ChapterKey,
  type Concept,
  type ContractParts,
  type ContractPartState,
  type DispositionStatus,
  askAuthor,
  verifyDraftRetention,
  type AskFn,
} from '@webnovel/core'
import { writeSettlementDecision } from '@webnovel/core'
import { ingestAuthorRevision, planSettlement, registerProposal, resolveProposal, retconEventOps } from '@webnovel/core'
import { importAuthorDraft } from '@webnovel/drafting'
import { ingestFindings } from '@webnovel/review'
import { lastCommitOf, type LastCommitResult } from '@webnovel/core'
import type { OperationProvenance } from '@webnovel/core'
import type { NativeWrite } from './native-write'
import { scanBooks } from './bookshelf'
import { bookMemoryCatalogText, progressLineOf, renderCurrentBook } from './status-context'
import type { IndexView } from './indexing/manager'
import { computeMaterials, type SupplementEdit } from '@webnovel/core'

/** Visible within the narrow tool execution Agent sonset(avoidfull amountDepend on dsh-agent). */
export interface AgentLike {
  readonly id: string
  readonly ctx?: unknown
  readonly session?: {
    readonly requestHeader?: Session['requestHeader']
    readonly seq?: number
    readonly eventAt?: Session['eventAt']
    readonly header?: {
      readonly id?: string
      readonly origin?: string
      readonly parentSession?: string
      /** sessionAttachedworkspacepath(D10:web Muchworkspacedownpresssessionparsebook warehousewithaccess controlroot). */
      readonly cwd?: string
    }
  }
}

/**
 * Toolsexecuteondowntext(dsh Align batches at runtime):dsh `ToolRunContext` ofnarrowprojection.
 * Register wrapper fullFieldpass-through(signal/callId/rootCallId/token/parent/deferContext/
 * concludeTurn),ToolspressNeedconsumption;Fieldchaseonecontrol dsh-tools Type,compilerVerifyshapestatus.
 */
export interface ToolExecContext {
  readonly toolStep?: HostToolStep
  readonly agent?: AgentLike
  readonly name?: string
  readonly arguments?: unknown
  readonly callId?: string
  readonly rootCallId?: string
  readonly token?: ToolExecutionToken
  readonly parent?: ToolCallParent
  readonly host?: ToolHostTarget
  readonly signal?: AbortSignal
  deferContext?(context: unknown): void
  concludeTurn?(): void
}

export interface NovelToolDefinition {
  readonly name: string
  readonly description: string
  readonly parameters: Record<string, unknown>
  readonly output: ToolOutputDefinition
  readonly execute: (args: Record<string, unknown>, sessionContext?: ToolExecContext) => Promise<unknown> | unknown
}

export interface NovelToolsDeps {
  readonly referenceHost?: Pick<ReferenceHost, 'runner' | 'readFile'>
  readonly nativeWrite?: NativeWrite
  /** Resolve on every query, including after network waits, to respect service reloads. */
  readonly embeddingProvider?: (agent?: AgentLike) => EmbeddingProvider | undefined
  readonly rerankingProvider?: (agent?: AgentLike) => import('@webnovel/core').RerankingProvider | undefined
  readonly indexManage?: (bookId: string, action: IndexAction | 'status', agent: AgentLike, chapter?: number) => Promise<IndexView>
  readonly workspaceRoot: (agent?: AgentLike) => string | undefined
  /** presssessionparsebook warehouse(D10):agent conversation cwd Priority,overall situationclaimKeep everything in mind. */
  readonly bookRootOfBookId: (bookId: string, agent?: AgentLike) => string | undefined
  readonly askFn?: AskFn
  /** Register for testing/Walkthrough special tools(NOVEL_TEST_TOOL_NAMES);AuthorenvironmentNoopen,Default false. */
  readonly testTools?: boolean
  /** Study Editor Request.absenttime novel_editor_suggest rejecthand back,NoRead and writebook warehouse. */
  readonly editorRequests?: EditorRequestHub
}

function provenanceOf(ctx: ToolExecContext | undefined, targets?: readonly string[]): OperationProvenance | undefined {
  const operationId = ctx?.callId === undefined ? undefined : `tool-${ctx.callId}`
  const p: OperationProvenance = {
    ...(operationId === undefined ? {} : { operationId }),
    ...(ctx?.agent?.session?.header?.id === undefined ? {} : { sessionId: ctx.agent.session.header.id }),
    ...(ctx?.agent?.id === undefined ? {} : { agentId: ctx.agent.id }),
    ...(ctx?.name === undefined ? {} : { toolName: ctx.name }),
    ...(ctx?.callId === undefined ? {} : { callId: ctx.callId }),
    ...(targets === undefined ? {} : { targets }),
  }
  return Object.keys(p).length === 0 ? undefined : p
}

/** Business-only list, exactly matching createNovelTools. Complete inventory lives in tool-catalog. */
export { NOVEL_TOOL_NAMES } from './tool-catalog'

/**
 * test/Walkthrough special tools:only in `deps.testTools` forTruetimeRegister,Noenter NOVEL_TOOL_NAMES.
 * seed Write only placeholder confirmation state(eachdepartmentonly「Confirmed" markNote,NoText),Not allowedasAuthorofopenwritemouth.
 */
export const NOVEL_TEST_TOOL_NAMES: readonly string[] = ['novel_seed_min_design']

export function createNovelTools(deps: NovelToolsDeps): NovelToolDefinition[] {
  async function writeNative(root: string, op: FileOp, exec?: ToolExecContext): Promise<void> {
    if (deps.nativeWrite === undefined) throw new Error('DSH Native write Not available,rejectNo version protectionofwrite')
    updateOperationTargets(root, undefined, [op.relPath])
    assertWritableTargets(root, [op.relPath])
    await deps.nativeWrite(root, op, exec)
  }
  type BookResolved =
    | { readonly ok: true; readonly bookRoot: string }
    | { readonly ok: false; readonly reason: string }

  const resolveBook = (args: Record<string, unknown>, sessionContext?: ToolExecContext): BookResolved => {
    const bookId = args['bookId'] ? String(args['bookId']).trim() : undefined
    if (!bookId) return toolFailure('book-not-found', 'unspecified bookId parameters(Required)')
    const bookRoot = deps.bookRootOfBookId(bookId, sessionContext?.agent)
    if (!bookRoot) return { ok: false, reason: `bookiddoes not exist or is not unique,failedPositioningBook warehouse path(bookId: ${bookId})--IfinworkbenchMuchworkspaceenvironment,pleaseConfirmsessionAlreadyattachedonbookplaceinofScope of work` }
    return { ok: true, bookRoot }
  }

  const resolveInspectionBook = (args: Record<string, unknown>, sessionContext?: ToolExecContext) => {
    if (sessionContext?.signal?.aborted) return cancelledInspection()
    const errors = validateJsonSchemaValue(MAINTENANCE_PARAMETERS, args)
    if (errors.length > 0 || typeof args['bookId'] !== 'string' || args['bookId'].trim() === '') {
      return toolFailure('invalid-argument', 'Check only accepts non-empty bookId,Noacceptpath,Chapter number,approveorMigrateparameters.')
    }
    try { return resolveBook(args, sessionContext) } catch (error) { return failureFrom(error, 'The identity of the book warehouse cannot be verified:') }
  }

  /** ChapterkeyparametersVerify(Real machine D-004:missed pass volume time NaN pathputErrorReport success "No manuscripts awaiting review"). */
  const chapterKeyOf = (args: Record<string, unknown>): { readonly ok: true; readonly key: ChapterKey } | { readonly ok: false; readonly reason: string } => {
    const Volume = Number(args['Volume'])
    const Chapter = Number(args['Chapter'])
    const ChapterName = String(args['ChapterName'] ?? '').trim()
    if (!Number.isSafeInteger(Volume) || Volume < 1) return { ok: false, reason: `The volume must be from 1 starting positive integer.pleaseCheck volume parameters(receiveArrive:${String(args['Volume'] ?? 'Not passed on')})` }
    if (!Number.isSafeInteger(Chapter) || Chapter < 1) return { ok: false, reason: `ChapterMust be a positive integer(The whole book is continuous,1 from)--Please confirm that it has been passed in Chapter parameters(receiveArrive:${String(args['Chapter'] ?? 'Not passed on')})` }
    if (ChapterName === '') return { ok: false, reason: 'Chapter name cannot be empty (must be word-for-word consistent with recent window entries)' }
    return { ok: true, key: { Volume, Chapter, ChapterName } }
  }

  /** AuthorNoapprove:distinguishClosewindowwithclearDismiss,allDon'tTry again. */
  const notApproved = (reason: string) => /Cancel|abort/i.test(reason)
    ? toolFailure('author-cancelled', `Author Ruling Canceled, No Decision Made (${reason}), not written this time`)
    : toolFailure('author-declined', `Not approved by the author:${reason}`)

  const memoryProperties: Record<string, JsonSchemaNode> = {
    Name_2: { type: 'string', description: 'One thing, one thing; the same thing continues to use the existing name' },
    Description: { type: 'string', description: 'A sentence describing when this memory will be needed in the future' },
    Class: { type: 'string', enum: ['style of writing', 'decision making', 'dialogue', 'inspiration'] },
    Label: { type: 'array', items: { type: 'string' }, description: 'Optional targeting tags, which do not determine author or book attribution' },
    Source_2: { type: 'string', description: 'Source of original decision or final draft' },
    Text_2: { type: 'string', description: 'A brief conclusion that is currently valid, retaining the necessary conditions and reasons, without additional discussion.' },
  }
  const memoryValidation: JsonSchemaNode = {
    oneOf: (['book', 'author'] as const).flatMap(scope => (['New', 'update'] as const).map(operation => ({
      type: 'object', additionalProperties: false,
      properties: {
        ...memoryProperties, scope: { type: 'string', enum: [scope] }, Operation: { type: 'string', enum: [operation] },
        ...(scope === 'book' ? { bookId: { type: 'string' } } : {}),
        ...(operation === 'update' ? { OriginalText: { type: 'string', description: 'original read,AgainAs ismentionsupplyContains frontmatter Complete old entries for' } } : {}),
      },
      required: ['scope', 'Operation', 'Name_2', 'Description', 'Class', 'Source_2', 'Text_2', ...(scope === 'book' ? ['bookId'] : []), ...(operation === 'update' ? ['OriginalText'] : [])],
    } satisfies JsonSchemaNode))),
  }
  const memoryParameters = {
    type: 'object', additionalProperties: false,
    properties: { ...memoryProperties, scope: { type: 'string', enum: ['book', 'author'] },
      Operation: { type: 'string', enum: ['New', 'update'] },
      bookId: { type: 'string', description: 'scope=book Required;scope=author Not passed on' },
      OriginalText: { type: 'string', description: 'onlyupdateRequired,mentionsupplyNative read readArriveComplete old entries for,Contains frontmatter' } },
    required: ['scope', 'Operation', 'Name_2', 'Description', 'Class', 'Source_2', 'Text_2'],
  }
  const tools: NovelToolDefinition[] = [
    ...createReferenceTools(deps),
    {
      name: 'novel_select_book',
      description: 'CheckAuthorindialogueinSpecifyofsmallsay,Returnbookid,book title,book warehouseCurrent situationwiththebookmemory directorySnapshot,supplyFollow-upcallUse.first timeclearchoosebookandAuthorcutbooktimecall.',
      parameters: {
        type: 'object',
        properties: {
          bookId: { type: 'string', description: 'book warehouseofonlyonelogo(Such as b-123abc)orbook title' },
        },
        required: ['bookId'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            ok: { type: 'boolean' },
            bookId: { type: 'string' },
            bookName: { type: 'string' },
            CurrentSituation: { type: 'string' },
            MemoryDirectory: { type: 'string', description: 'A snapshot of the book memory directory when selecting the book (name, one-sentence description, file location; text not included)' },
            message: { type: 'string' },
            reason: { type: 'string' },
          },
          required: ['ok'],
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: (args, sessionContext) => {
        const root = deps.workspaceRoot(sessionContext?.agent)
        if (root === undefined) return toolFailure('host-unavailable', 'Workscope not ready: The workbench has not loaded the workspace yet')
        const books = scanBooks(root)
        const target = String(args['bookId']).trim()
        const matches = books.filter((b) => b.bookId === target || b.name === target)
        const matched = matches[0]
        if (matches.length > 1 || matched?.bookId && books.filter(b => b.bookId === matched.bookId).length > 1) {
          return { ok: false, reason: `bibliography or bookidNot unique:${target},pleasefirstCheckDuplicate bookwarehouse;NoWill automaticallyChooseorrewritebookid` }
        }
        if (!matched || !matched.bookId) {
          return {
            ok: false,
            reason: `No matching titles found:${target}. Currently available titles:${books.map((b) => `《${b.name}》(${b.bookId})`).join(', ') || 'None'}`,
          }
        }
        const CurrentSituation = progressLineOf(matched.root)
        return {
          ok: true,
          bookId: matched.bookId,
          bookName: matched.name,
          CurrentSituation,
          MemoryDirectory: bookMemoryCatalogText(matched.root),
          message: renderCurrentBook(matched.name, matched.bookId, CurrentSituation),
        }
      },
    },
    {
      name: 'novel_create_book',
      description: 'Create a new novel and initialize the standard bookstore. Prerequisites: The seven idea fields are complete, the core ideas and subject matter are clear to the target readers, the rest can be left blank; the author has confirmed the project.',
      parameters: {
        type: 'object',
        properties: {
          bookName: { type: 'string', description: 'Novel title (cannot contain path characters and reserved words)' },
          concept: {
            type: 'object',
            description: 'Seven elements of work conception (status must be confirmed)',
            properties: {
              Status: { type: 'string', enum: ['Confirmed'], description: 'Must be confirmed' },
              CoreIdeas: { type: 'string' },
              SubjectMatterAndTargetReaders: { type: 'string' },
              ProtagonistSCoreDesires: { type: 'string' },
              MainConflict: { type: 'string' },
              CoreHighlights: { type: 'string' },
              DifferentiationDirection: { type: 'string' },
              MakeItClearWhatYouDonTWant: { type: 'string' },
            },
            required: ['Status', 'CoreIdeas', 'SubjectMatterAndTargetReaders', 'ProtagonistSCoreDesires', 'MainConflict', 'CoreHighlights', 'DifferentiationDirection', 'MakeItClearWhatYouDonTWant'],
          },
        },
        required: ['bookName', 'concept'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            ok: { type: 'boolean', description: 'Is it successful?' },
            bookId: { type: 'string', description: 'Books in the new libraryid' },
            bookRoot: { type: 'string', description: 'Book warehouse absolute path' },
            commit: { type: 'string', description: 'First commit hash when creating a book' },
            reason: { type: 'string', description: 'Reason for failure' },
          },
          required: ['ok'],
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: (args, sessionContext) => {
        const root = deps.workspaceRoot(sessionContext?.agent)
        if (root === undefined) return toolFailure('host-unavailable', 'Workscope not ready: The workbench has not loaded the workspace yet')
        const bookName = String(args['bookName']).trim()
        const concept = args['concept'] as Concept
        const res = createBook({ workspaceRoot: root, BookTitle: bookName, concept })
        // ruling 12:JianshuafterNoAutomatically cutbook,bymodelexplicittune novel_select_book
        return res
      },
    },
    {
      name: 'novel_update_contract',
      description: 'updatecurrentsmallsayofwork contractbranch(Such asSubject matter and reader positioning,Core Aspects and DifferentiationWait).Will automaticallyReservebookidwithNot yetModifybranch.branchsetfor「Confirmed"That isAuthor confirmed,FollowConfirmproduce design: Submit;Tentative/Leave blankNo submission is generated.',
      parameters: {
        type: 'object',
        properties: {
          bookId: { type: 'string', description: 'bookid(Required)' },
          partName: {
            type: 'string',
            enum: [
              'SubjectMatterAndReaderPositioning',
              'CoreAspectsAndDifferentiation',
              'ReadingExperienceAndEmotionalCommitment',
              'ProtagonistPrincipleAndRelationshipBoundaries',
              'NarrativeStyleAndWritingStyle',
              'CreativeForbiddenAreasAndNonNegotiableItems',
            ],
            description: 'Contract branch name',
          },
          state: { type: 'string', enum: ['Confirmed', 'Tentative', 'LeaveBlank'], description: 'Branch confirmation status' },
          content: { type: 'string', description: 'thebranchofDetailedsettingstext.Reading experience and emotional commitmentYesContainsLevel 3 headings「Chapter length",itsdownonlywritethree itemslist:Target number of English characters,Minimum number of English characters,Maximum number of English characters;positive integerandlower limit≤target≤upper limit.' },
          summary: { type: 'string', description: 'SubmitSummary(Optional,Such as「contract·Core highlights";Defaultusebranchname)' },
        },
        required: ['bookId', 'partName', 'state', 'content'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            ...DESIGN_COMMIT_FIELDS,
            ok: { type: 'boolean', description: 'Is it successful?' },
            message: { type: 'string', description: 'Result explanation' },
            reason: { type: 'string', description: 'Reason for failure' },
          },
          required: ['ok'],
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: async (args, sessionContext) => {
        const book = resolveBook(args, sessionContext)
        if (!book.ok) return book
        const bookRoot = book.bookRoot
        const bookId = String(args['bookId']).trim()
        const partName = args['partName'] as any
        const state = args['state'] as ContractPartState
        const content = String(args['content'])
        const parts: ContractParts = {
          [partName]: { state, body: content },
        }
        try {
          await writeNative(bookRoot, prepareContract(bookRoot, parts), sessionContext)
        } catch (err) {
          return failureFrom(err, `Failed to update contract:`)
        }
        // Follow the author to confirm the submission point(Final decision 1):onlyConfirmedState generation design: Submit;Tentative/Leave blankonlywriteFile.
        if (state !== 'Confirmed') {
          return { ok: true, commitState: 'not-required', retryable: false, message: `Completed${bookId}>Contract[${partName}]Updated, the status is [${state}〕, no need to submit, do not call repeatedly for supplementary submission.` }
        }
        const summary = args['summary'] !== undefined ? String(args['summary']).trim() : `contract·${partName}`
        const commit = commitConfirmed({
          bookRoot,
          paths: [paths.Contract()],
          prefix: 'design',
          summary,
          provenance: provenanceOf(sessionContext, [paths.Contract()]),
        })
        return designCommitResult(commit, `contract[${partName}】`, args, sessionContext)
      },
    },
    {
      name: 'novel_seed_min_design',
      description: '[test/For walk-through only]fortest bookonekeywriteplaceholder design(eachdepartmentonly「Confirmed" markNote,NoText),used forVerifyemptycontentwithTemplateTo be verifiedTips,NorepresentReady to write;Not allowedused forAuthorofbook.successafterwhole batch at once design: Submit;Rerun idempotent(SubmittedpassedruleNo changes,NoRepeatSubmit).',
      parameters: {
        type: 'object',
        properties: {
          bookId: { type: 'string', description: 'bookid(Required)' },
        },
        required: ['bookId'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            ok: { type: 'boolean', description: 'Is it successful?' },
            message: { type: 'string', description: 'Result explanation' },
            reason: { type: 'string', description: 'Reason for failure' },
          },
          required: ['ok'],
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: (args, sessionContext) => {
        const book = resolveBook(args, sessionContext)
        if (!book.ok) return book
        const bookRoot = book.bookRoot
        // resolveBook Verified bookId Not empty.
        const bookId = String(args['bookId']).trim()
        try {
          seedMinDesign(bookRoot)
        } catch (err) {
          return failureFrom(err, `Failed to initialize minimal design:`)
        }
        // whole batch at onceSubmit(Final decision 7):seed All written design-side workpieces will be incorporated with this confirmation. git.
        const Volume = 1
        const seedPaths = [
          paths.Contract(),
          'world book/module declaration.md',
          'world book/Profile/Protagonist.md',
          'world book/world rules/basic rules.md',
          'outline/Story skeleton.md',
          'outline/Volume layout.md',
          paths.Outline(Volume),
          paths.PlanningTimeline(Volume),
          paths.RecentWindow(Volume),
        ].filter((p) => fs.existsSync(nodePath.join(bookRoot, p)))
        const commit = commitConfirmed({ bookRoot, paths: seedPaths, prefix: 'design', summary: 'Minimal design skeleton', provenance: provenanceOf(sessionContext, seedPaths) })
        if (!commit.ok) {
          return { ok: false, reason: `The minimum design has been written but the submission failed (rerun the tool to resubmit):${commit.reason}` }
        }
        return {
          ok: true,
          message: commit.noChanges === true
            ? 'The test placeholder design already exists (no changes were made this time, and no new submissions were generated); the actual design content is still needed, and the readiness for writing cannot be judged based on this.'
            : `The test placeholder design has been written; the actual design content is still needed, and the readiness for writing cannot be judged based on this. (${commit.message})`,
        }
      },
    },
    {
      name: 'novel_get_story_status',
      description: 'readsmallsayoftrueadvanceStatuswithYesrestoreChapter(from Git With book warehousetrue sourceDerivation,Lossless recovery from broken updates).',
      parameters: {
        type: 'object',
        properties: {
          bookId: { type: 'string', description: 'bookid(Required)' },
        },
        required: ['bookId'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            ok: { type: 'boolean', description: 'Is it successful?' },
            bookId: { type: 'string', description: 'Bookid' },
            design: { type: 'object', description: 'Design fact list and suggestions (suggestions are for reference only); "Content issues" affect readiness suggestions, "Confirmed no content" retains all confirmed empty division prompts, and legal futures are left blank without blocking' },
            chapters: { type: 'array', description: 'Chapter fact sheet list (each chapter contains line-by-line fact items and recommendations)' },
            ShucangDiagnosis: { type: 'array', items: { type: 'string' }, description: 'Problems with the book warehouse running directory (residual locks, isolated transactions); no return if there are no problems' },
            reason: { type: 'string', description: 'Reason for failure' },
          },
          required: ['ok'],
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: (args, sessionContext) => {
        const book = resolveBook(args, sessionContext)
        if (!book.ok) return book
        const bookRoot = book.bookRoot
        // resolveBook Verified bookId Not empty.
        const bookId = String(args['bookId']).trim()
        try {
          return { ok: true, bookId, ...readStoryStatus(bookRoot) }
        } catch (err) {
          return failureFrom(err, `Derivation status failed:`)
        }
      },
    },
    {
      name: 'novel_check_book',
      description: 'Read-only check the specified book warehouse, return the format, problem location and actual checked and unchecked range. It can be used for active verification and does not require starting a new chapter; it does not modify files, restore transactions, or generate migration plans.',
      parameters: MAINTENANCE_PARAMETERS,
      output: MAINTENANCE_OUTPUT,
      execute: (args, sessionContext) => {
        const book = resolveInspectionBook(args, sessionContext)
        if (!book.ok) return book
        if (sessionContext?.signal?.aborted) return cancelledInspection()
        const bookId = String(args['bookId']).trim()
        const BookWarehouseInspection = readBookInspection(book.bookRoot)
        if (sessionContext?.signal?.aborted) return { ...cancelledInspection(), bookId, BookWarehouseInspection }
        return { ok: true, bookId, BookWarehouseInspection, ToBeVerified: inspectionNotes(BookWarehouseInspection), message: 'Read-only check returned. The bookstore has not been modified, and no migration plan has been generated.' }
      },
    },
    {
      name: 'novel_begin_chapter',
      description: 'Authorclearstartnew chaptertime,Replace original status query,NoAgainaddtuneStatusTools.onceReturnStatuswithbooklevelChapter opening and verification;borderVerifyafterTalentCheck the library.Not yetreceivetailorUnable to verifytimeturnrestoreCheck,NoexecutefullwarehouseCheck.NoSpecifyorcreateChapter,NowriteFile,alsoNoapproveopenwrite.restore,Revise the manuscriptandOrdinaryQueryStilluse novel_get_story_status.',
      parameters: MAINTENANCE_PARAMETERS,
      output: MAINTENANCE_OUTPUT,
      execute: (args, sessionContext) => {
        const book = resolveInspectionBook(args, sessionContext)
        if (!book.ok) return book
        if (sessionContext?.signal?.aborted) return cancelledInspection()
        const bookId = String(args['bookId']).trim()
        let ChapterOpeningAndVerification = readOpeningInspection(book.bookRoot)
        if (sessionContext?.signal?.aborted) return { ...cancelledInspection(), bookId, ChapterOpeningAndVerification }
        const StatusReading = readStoryStatusSafely(book.bookRoot)
        if (sessionContext?.signal?.aborted) return { ...cancelledInspection(), bookId, ChapterOpeningAndVerification, StatusReading }
        const BookWarehouseInspection: BookInspection | InspectionUnavailable = ChapterOpeningAndVerification.Status === 'Boundaries checked'
          ? readBookInspection(book.bookRoot)
          : { Status: 'Not checked', Reason: 'Open chapterborderNot verified yet,Not yetexecutefullwarehouseCheck.firstrestoreorCheckAlreadyManuscript;LordDynamic investigationFormatAvailable novel_check_book.' }
        if (sessionContext?.signal?.aborted) return { ...cancelledInspection(), bookId, ChapterOpeningAndVerification, StatusReading, BookWarehouseInspection }
        // Both scans must refer to unchanged opening evidence, not two unrelated stable snapshots.
        if (ChapterOpeningAndVerification.Status === 'Boundaries checked') {
          const latest = readOpeningInspection(book.bookRoot)
          if (latest.Status !== 'Boundaries checked') ChapterOpeningAndVerification = latest
          else if (!ChapterOpeningAndVerification.Snapshot.Stable || !latest.Snapshot.Stable || ChapterOpeningAndVerification.Snapshot.Fingerprint !== latest.Snapshot.Fingerprint) {
            ChapterOpeningAndVerification = {
              ...latest, Status: 'Unable to verify',
              Question: [...latest.Question, { Code: 'opening-snapshot-changed', Path: '', Description_2: 'The evidence related to seal opening changes during the inspection, please check again.' }],
              Snapshot: { ...latest.Snapshot, Stable: false },
            }
          } else ChapterOpeningAndVerification = latest
        }
        if (sessionContext?.signal?.aborted) return { ...cancelledInspection(), bookId, ChapterOpeningAndVerification, StatusReading, BookWarehouseInspection }
        const ToBeVerified = [
          ...(StatusReading.ok ? [] : [StatusReading.reason]),
          ...('Reason' in ChapterOpeningAndVerification ? [ChapterOpeningAndVerification.Reason] : ChapterOpeningAndVerification.Question.map(issue => issue.Description_2)),
          ...(ChapterOpeningAndVerification.Status === 'Boundaries checked' ? [] : [ChapterOpeningAndVerification.Status]),
          ...inspectionNotes(BookWarehouseInspection),
        ]
        return { ok: true, bookId, StatusReading, ChapterOpeningAndVerification, BookWarehouseInspection, ToBeVerified: [...new Set(ToBeVerified)], message: 'Read-only opening chapter verification has returned. It does not constitute the start of a chapter, nor does it substitute for author approval.' }
      },
    },
    ...createDraftRetentionTools(deps),
    {
      name: 'novel_search_finalized',
      description: 'SearchSpecifybookofFinalizedText.keywordswithAlreadystartuseEmbed servicesFusion callreturn;ReturnChapter,path,Line number,versionandHash.resultonlysupplyPositioning,MustNative read Check the original textafterTalentQuote;NoneProviderorpick upmouthfailedtimeclearReturnkeywordsmode.',
      parameters: {
        type: 'object',
        properties: {
          bookId: { type: 'string', description: 'Books within current scope of workid(Required)' },
          query: { type: 'string', description: 'WaitFindofwordsorplotDescription,1-256 character;keywordspresscompletewordnoodlesmatch' },
          mode: { type: 'string', enum: ['hybrid', 'keyword'], description: 'DefaultHybrid search;precise wordsYesSpecify keyword Skip query model' },
          rerank: { type: 'boolean', description: 'DefaultUseAlreadystartuseofreordering service;false Skip reflow' },
          limit: { type: 'integer', description: 'Return at most 1-50 Article,Default 10' },
        },
        required: ['bookId', 'query'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            ok: { type: 'boolean' },
            bookId: { type: 'string' },
            mode: { type: 'string', enum: ['hybrid', 'keyword'] },
            status: { type: 'string', enum: ['matches', 'no-matches', 'no-finalized', 'partial'] },
            query: { type: 'string' },
            hits: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  relativePath: { type: 'string' }, absolutePath: { type: 'string' },
                  volume: { type: 'integer' }, chapter: { type: 'integer' }, title: { type: 'string' },
                  startLine: { type: 'integer' }, endLine: { type: 'integer' }, snippet: { type: 'string' },
                  scene: { type: 'object', description: 'The identification of the scene and the starting and ending line numbers of the original text' },
                  version: { oneOf: [{ type: 'string' }, { type: 'number' }] }, hash: { type: 'string', description: 'original file bytes SHA-256' },
                  matchedBy: { type: 'array', items: { type: 'string', enum: ['keyword', 'semantic'] } },
                  SourceAnnotation: {
                    type: 'object',
                    properties: {
                      Entry: { type: 'string' }, Fragment: { type: 'string' }, Source_2: { type: 'string' },
                      Version: { oneOf: [{ type: 'string' }, { type: 'number' }] }, Status: { type: 'string' }, Integrity: { type: 'string' },
                    },
                    required: ['Entry', 'Fragment', 'Source_2', 'Version', 'Status', 'Integrity'],
                  },
                },
                required: ['relativePath', 'absolutePath', 'volume', 'chapter', 'title', 'startLine', 'endLine', 'snippet', 'version', 'hash', 'matchedBy', 'SourceAnnotation'],
              },
            },
            limited: { type: 'boolean' },
            issues: {
              type: 'array', description: 'failedSearchofSource,NoYeswill partial Interpret as full search',
              items: { type: 'object', properties: { path: { type: 'string' }, code: { type: 'string' }, message: { type: 'string' } }, required: ['path', 'code', 'message'] },
            },
            degraded: { type: 'string' },
            reranking: { type: 'object', description: 'Whether to perform model rearrangement, number of candidates and reasons for downgrade' },
            index: {
              type: 'object',
              properties: {
                state: { type: 'string', enum: ['created', 'ready', 'rebuilt'] }, chapters: { type: 'integer' }, chunks: { type: 'integer' },
                embedded: { type: 'integer' }, reused: { type: 'integer' },
              },
              required: ['state', 'chapters', 'chunks', 'embedded', 'reused'],
            },
            message: { type: 'string' },
            code: { type: 'string' },
            reason: { type: 'string' },
          },
          required: ['ok'],
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: async (args, sessionContext) => {
        const book = resolveBook(args, sessionContext)
        if (!book.ok) return { ...book, code: 'book-not-found' }
        const result = await searchFinalized(book.bookRoot, {
          query: args['query'] as string,
          limit: args['limit'] as number | undefined,
          getProvider: () => deps.embeddingProvider?.(sessionContext?.agent),
          getReranker: () => deps.rerankingProvider?.(sessionContext?.agent),
          mode: args['mode'] as 'hybrid' | 'keyword' | undefined,
          rerank: args['rerank'] as boolean | undefined,
          signal: sessionContext?.signal,
        })
        return { ...result, bookId: String(args['bookId']).trim() }
      },
    },
    {
      name: 'novel_index_manage',
      description: 'View the background index status of a specified book, or delegate program updates, pauses, resumes, and rebuilds. Normal maintenance runs automatically. Check the status first when receiving an index error; full reconstruction is only used when explicitly requested by the author, and does not operate the database or retry infinitely.',
      parameters: {
        type: 'object',
        properties: {
          bookId: { type: 'string', description: 'Books within current scope of workid' },
          action: { type: 'string', enum: ['status', 'enable', 'disable', 'update', 'pause', 'resume', 'retry', 'rebuild', 'rescan-scenes'], description: 'Default status;update increasequantityupdate,rebuild onlyReconstruction vector;rescan-scenes Re-identify the scene as explicitly requested by the author' },
          chapter: { type: 'integer', minimum: 1, description: 'rescan-scenes YesSpecifyoneChapter;Omitexpresswhole book' },
        },
        required: ['bookId'],
      },
      output: {
        schema: { type: 'object', properties: { ok: { type: 'boolean' }, index: { type: 'object' }, code: { type: 'string' }, reason: { type: 'string' } }, required: ['ok'] },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: async (args, sessionContext) => {
        if (!sessionContext?.agent) return { ok: false, code: 'agent-required', reason: 'Index management requires the current master' }
        if (!deps.indexManage) return { ok: false, code: 'unavailable', reason: 'The background indexing service is not ready yet' }
        const action = args['action'] ?? 'status'
        if (typeof action !== 'string' || !['status', 'enable', 'disable', 'update', 'pause', 'resume', 'retry', 'rebuild', 'rescan-scenes'].includes(action)) return { ok: false, code: 'invalid-action', reason: 'Unknown index operation' }
        const book = resolveBook(args, sessionContext)
        if (!book.ok) return { ...book, code: 'book-not-found' }
        try { return { ok: true, index: await deps.indexManage(String(args['bookId']).trim(), action as IndexAction | 'status', sessionContext.agent, args['chapter'] as number | undefined) } }
        catch (error) { const failure = indexFailure(error); return { ok: false, code: failure.code, reason: failure.message } }
      },
    },
    {
      name: 'novel_prepare_pack',
      description: 'Assemblethis chapterPackage of seven pieces to be finalized(Text/change of facts/Timeline changes/Ledger changes/Chapter summary/volume reconciliation/memory candidate)ArriveDraft areaFinal preparationDirectory,supplyReport author\'s decision.passPrecipitation candidate(Precipitation subagent reconciliation output)rulewriteseven piecesandchasesegmentPre-verification,failedReturnparsedeviceoriginalwordsandNowriteanyFile;Not passed onruleCorresponding partsforPlaceholder.prefix:saveinThe only manuscript to be reviewed.',
      parameters: {
        type: 'object',
        properties: {
          bookId: { type: 'string', description: 'bookid(Required)' },
          Volume: { type: 'number', description: 'roll number(Such as 1)' },
          Chapter: { type: 'number', description: 'Chapter number(The whole book is continuous,Such as 1)' },
          ChapterName: { type: 'string', description: 'Chapter name(Such as Chapter 1)' },
          TimelineChanges: { type: 'string', description: 'Precipitation candidate: full text of timeline changes (optional)' },
          LedgerChanges: { type: 'string', description: 'Candidate for precipitation: full text of ledger changes (optional)' },
          MemoryCandidate: { type: 'string', description: 'A small number of long-term conclusions, which can be empty; the entry operation is to add or update' },
          RememberTheOriginalText: { type: 'object', additionalProperties: { type: 'string' }, description: 'Update candidates only require: mapping of names to read complete old entries' },
          ChapterSummary: { type: 'string', description: 'Precipitation candidate: Full text of chapter abstract (optional)' },
          ChangeOfFacts: { type: 'string', description: 'Candidate for precipitation: full text of change of fact (optional)' },
        },
        required: ['bookId', 'Volume', 'Chapter', 'ChapterName'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            ok: { type: 'boolean', description: 'Is it successful?' },
            dir: { type: 'string', description: 'To-be-finalized package directory (relative path in the book warehouse)' },
            files: { type: 'array', description: 'seven-piece list' },
            message: { type: 'string', description: 'Result explanation' },
            reason: { type: 'string', description: 'Reason for failure' },
          },
          required: ['ok'],
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: (args, sessionContext) => {
        const book = resolveBook(args, sessionContext)
        if (!book.ok) return book
        const bookRoot = book.bookRoot
        const keyResult = chapterKeyOf(args)
        if (!keyResult.ok) return keyResult
        const key = keyResult.key
        const textArg = (name: string): string | undefined => {
          const raw = args[name]
          if (raw === undefined || raw === null) return undefined
          const s = String(raw)
          return s.trim() === '' ? undefined : s
        }
        const memoryOriginals = args['RememberTheOriginalText']
        if (memoryOriginals !== undefined && (memoryOriginals === null || typeof memoryOriginals !== 'object' || Array.isArray(memoryOriginals) || Object.values(memoryOriginals).some(value => typeof value !== 'string'))) {
          return toolFailure('invalid-argument', 'The original text of memory must be the mapping of the entry name to the complete original text.')
        }
        const PrecipitationCandidate = {
          ...(memoryOriginals === undefined ? {} : { RememberTheOriginalText: memoryOriginals as Record<string, string> }),
          ...(textArg('TimelineChanges') === undefined ? {} : { TimelineChanges: textArg('TimelineChanges') }),
          ...(textArg('LedgerChanges') === undefined ? {} : { LedgerChanges: textArg('LedgerChanges') }),
          ...(textArg('MemoryCandidate') === undefined ? {} : { MemoryCandidate: textArg('MemoryCandidate') }),
          ...(textArg('Chapter summary') === undefined ? {} : { ChapterSummary: textArg('Chapter summary') }),
          ...(textArg('ChangeOfFacts') === undefined ? {} : { ChangeOfFacts: textArg('ChangeOfFacts') }),
        }
        try {
          const res = preparePack(bookRoot, key, PrecipitationCandidate)
          if (!res.ok) return { ok: false, reason: res.reason }
          return {
            ok: true,
            dir: res.dir,
            files: res.files,
            message: `The package to be finalized has been assembled to ${res.dir},pleasepiece by piecetrialreadafterReport author's decision;Author approvalafterAgaincall novel_settle_chapter precipitation.`,
          }
        } catch (err) {
          return failureFrom(err, `Failed to assemble pending package:`)
        }
      },
    },
    {
      name: 'novel_settle_chapter',
      description: 'Complete reportthis chapterafterRequestfinalize ruling.ToolsfirstCheckPending packageandSource manuscript,File list,insametimesAuthorQ&AinConfirm;approveafterRetestoriginalcontent,originalsonwriteanddoSingle Git Submit(ch:).Leave a fileinhalfmanuscriptandNot yetchoosemanuscriptkeepAs is,afterComeNeworchangeofManuscriptStillMustCheck.',
      parameters: {
        type: 'object',
        properties: {
          bookId: { type: 'string', description: 'bookid(Required)' },
          Volume: { type: 'number', description: 'roll number(Such as 1)' },
          Chapter: { type: 'number', description: 'Chapter number(The whole book is continuous,Such as 1)' },
          ChapterName: { type: 'string', description: 'Chapter name(Such as Chapter 1)' },
          summary: { type: 'string', description: 'SubmitSummary(Such as Chapter 1 board the ship)' },
        },
        required: ['bookId', 'Volume', 'Chapter', 'ChapterName', 'summary'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            ok: { type: 'boolean', description: 'Is it successful?' },
            message: { type: 'string', description: 'Result description (including archive destination)' },
            reason: { type: 'string', description: 'Reason for failure' },
          },
          required: ['ok'],
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: async (args, sessionContext) => {
        if (!deps.askFn) return toolFailure('host-unavailable', 'The ruling channel is unavailable: the author ruling window cannot pop up in the current environment, and there is no writing this time.')
        const book = resolveBook(args, sessionContext)
        if (!book.ok) return book
        const bookRoot = book.bookRoot
        const keyResult = chapterKeyOf(args)
        if (!keyResult.ok) return keyResult
        const key = keyResult.key
        args = structuredClone(args)
        if (sessionContext?.signal?.aborted) return toolFailure('author-cancelled', 'This finalized ruling has been canceled and will not be written further.')
        const approvalFiles = [paths.PendingPackageCatalog(key.Volume, key.ChapterName), paths.Contract()]
        const before = captureApprovalFiles(bookRoot, approvalFiles, args)
        if (!before.ok) return before
        const retention = preparedDraftRetention(bookRoot, String(args['bookId']).trim(), key)
        if (!retention.ok) return retention
        const captured = captureApprovalFiles(bookRoot, approvalFiles, args)
        if (!captured.ok || captured.fingerprint !== before.fingerprint) return toolFailure('approval-stale', 'The package to be finalized has changed while reading the content of the final ruling. Please prepare and submit it again.')
        const decision = await askAuthor(deps.askFn, 'FinalizedAndArchived', {
          Range: `Volume${key.Volume.toString().padStart(2, '0')}/${key.ChapterName}`,
          Summary: retentionReviewJson({
            Chapter_2: key, SourceManuscript: retention.manifest.sourceDraft, SaveDraft: retention.manifest.files,
            SameConfirmation: 'This final approval also confirms that the drafts and drafting interims listed are only for the historical record of this chapter. They remain intact; new or revised manuscripts after confirmation must still be checked.',
          }),
        }, { agent: sessionContext?.agent, signal: sessionContext?.signal })
        if (!decision.ok) return notApproved(decision.reason)
        if (sessionContext?.signal?.aborted) return toolFailure('author-cancelled', 'Author ruling canceled (session aborted), no decision made, no writing this time')
        // decision.ok Only means the answer is valid;Return is also a valid answer,Must press decide judge.
        const Ruling = decision.Decide === 'Approved' ? 'Approved' : 'Returned'
        return withBookWrite(bookRoot, () => {
          if (sessionContext?.signal?.aborted) return toolFailure('author-cancelled', 'Author ruling canceled (session aborted), no decision made, no writing this time')
          const currentBook = resolveBook(args, sessionContext)
          if (!currentBook.ok || currentBook.bookRoot !== bookRoot) return toolFailure('approval-stale', 'Waiting period for author\'s decisionidorBelongchanged,This timeNowrite', 'call novel_select_book ChecklistHead,AgainnewreportAuthor.')
          const current = captureApprovalFiles(bookRoot, approvalFiles, args)
          if (!current.ok || current.fingerprint !== before.fingerprint) return toolFailure('approval-stale', 'Pending manuscript packages have changed while awaiting author approval and old approvals cannot be used')
          if (Ruling === 'Approved') {
            // Only an approval relies on the frozen draft set; a rejection is still recorded if drafts moved meanwhile.
            const retained = verifyDraftRetention(bookRoot, retention.manifest)
            if (!retained.ok) return toolFailure('approval-stale', `The draft archive has changed while awaiting the author's approval, and the old approval cannot be used:${retained.issues.map(item => `${item.Path}:${item.Description_2}`).join(';')}`, 'Prepare and submit again after checking the source manuscript and table of contents; do not rewrite the original list to use the old approval.')
          }
          const decisionWrite = writeSettlementDecision(bookRoot, key, Ruling)
          if (Ruling !== 'Approved') {
            // The rejection itself must retain its original semantics;Unable to issue a ruling if the list is missing,But the author cannot be determined
            // False positivebecome the basisSetShiError.IfChecklistsavein,onnoodlesofwrite backWill still get throughreturnpathway.
            return toolFailure('author-declined', `Not approved by author: author${decision.Decide}, this chapter is not archived`)
          }
          if (!decisionWrite.ok) return { ok: false, reason: decisionWrite.reason }
          try {
            const res = archiveChapter({
              bookRoot,
              packageDir: paths.PendingPackageCatalog(key.Volume, key.ChapterName),
              summary: String(args['summary']).trim(),
              settlement: { Chapter_2: key, Approve: true, RecordOfDecision: `Author at ${new Date().toISOString()} approveFinalized and archived(kind=${decision.kind}, decide=${decision.Decide})` },
              provenance: provenanceOf(sessionContext),
            })
            if (!res.ok) return { ok: false, reason: res.reason, ...(res.next === undefined ? {} : { next: res.next }) }
            return { ok: true, message: `The final draft is completed (${res.message}), file:${res.dests.join(',')}` }
          } catch (err) {
            return failureFrom(err, `Finalization failed:`)
          }
        }, provenanceOf(sessionContext))
      },
    },
    {
      name: 'novel_new_outline_draft',
      description: 'inDraft areafalloneportionCandidate outline(Empty templateorbringTextwithSource cited).candidategenusDraft areascatteredtextartifact,YesRepeatedlywrite;ConfirmTrue sourceMustgo novel_confirm_outline.Empty templateDoes not containConstraint Hierarchymark,ConfirmbeforeTextMustBring your owntolessoneOK[Hard〕/[soft〕/[freedom〕OKwithinmark.',
      parameters: {
        type: 'object',
        properties: {
          bookId: { type: 'string', description: 'bookid(Required)' },
          Volume: { type: 'number', description: 'roll number(Such as 1)' },
          ChapterName: { type: 'string', description: 'Chapter name(Such as Chapter 1)' },
          Text_2: { type: 'string', description: 'Detailed outline text (optional, default failure template)' },
          SourceCited: { type: 'array', items: { type: 'string' }, description: 'Source citedOK(Optional).legalform:Source:<Relative path within the warehouse>@<version>(Such as outline/Volume planning/volume01/outline.md@1),Source:Author customized,Source:Dialogue and co-creation;anchor point/Line number/Absolute path is invalid' },
        },
        required: ['bookId', 'Volume', 'ChapterName'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            ok: { type: 'boolean', description: 'Is it successful?' },
            relPath: { type: 'string', description: 'Candidate detail relative path' },
            message: { type: 'string', description: 'Result explanation' },
            reason: { type: 'string', description: 'Reason for failure' },
          },
          required: ['ok'],
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: (args, sessionContext) => {
        const book = resolveBook(args, sessionContext)
        if (!book.ok) return book
        const Volume = Number(args['Volume'])
        const ChapterName = String(args['ChapterName'] ?? '').trim()
        if (!Number.isSafeInteger(Volume) || Volume < 1) return toolFailure('invalid-argument', `The volume must be from 1 starting positive integer.pleaseCheck volume parameters(receiveArrive:${String(args['Volume'] ?? 'Not passed on')})`)
        if (ChapterName === '') return { ok: false, reason: 'Chapter name cannot be empty (must be word-for-word consistent with recent window entries)' }
        try {
          const rel = writeCandidate(book.bookRoot, {
            Volume,
            ChapterName,
            body: args['Text_2'] === undefined ? undefined : String(args['Text_2']),
            SourceCited: Array.isArray(args['SourceCited']) ? (args['SourceCited'] as unknown[]).map(String) : undefined,
          })
          return { ok: true, relPath: rel, message: `The candidate outline has been dropped into the draft area:${rel}.After completiontune novel_confirm_outline Confirm.` }
        } catch (err) {
          return failureFrom(err, `Failed to apply for details:`)
        }
      },
    },
    {
      name: 'novel_confirm_outline',
      description: 'Confirm the terms and conditionsTrue source(ContainsBothYesthresholdVerify;The details have been confirmed and then confirmed again=version+1;true sourceAlreadyfallBit,candidateAlreadydeletetimererun=IdempotentsupplementSubmit).FollowConfirmproduce design(chNNNN): Submit,proposalbatchwholebatchFileby「batch file"onemerge intoSubmit.',
      parameters: {
        type: 'object',
        properties: {
          bookId: { type: 'string', description: 'bookid(Required)' },
          Volume: { type: 'number', description: 'roll number(Such as 1)' },
          Chapter: { type: 'number', description: 'Chapter number(The whole book is continuous,Such as 1)' },
          ChapterName: { type: 'string', description: 'Chapter name(Such as Chapter 1)' },
          summary: { type: 'string', description: 'SubmitSummary(Optional,Such as「Confirm details·first meeting")' },
          BatchFile: { type: 'array', items: { type: 'string' }, description: 'Affected and unfinalized downstream documents rectified in the same batch (confirmation of the entire proposal batch)' },
        },
        required: ['bookId', 'Volume', 'Chapter', 'ChapterName'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            ok: { type: 'boolean', description: 'Is it successful?' },
            relPath: { type: 'string', description: 'Confirm the relative path of the detailed source' },
            message: { type: 'string', description: 'Result explanation' },
            reason: { type: 'string', description: 'Reason for failure' },
          },
          required: ['ok'],
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: (args, sessionContext) => {
        const book = resolveBook(args, sessionContext)
        if (!book.ok) return book
        const keyResult = chapterKeyOf(args)
        if (!keyResult.ok) return keyResult
        const { Volume, Chapter, ChapterName } = keyResult.key
        try {
          const r = confirmOutline(book.bookRoot, { Volume, Chapter, ChapterName })
          if (!r.ok) return { ok: false, reason: r.gaps.join(';'), ...(r.Broadcast === undefined ? {} : { message: r.Broadcast.join(';') }) }
          const batch = Array.isArray(args['BatchFile']) ? (args['BatchFile'] as unknown[]).map((v) => String(v).trim()).filter((v) => v !== '') : []
          const commit = commitConfirmed({
            bookRoot: book.bookRoot,
            paths: [paths.ConfirmDetails(Volume, Chapter, ChapterName), ...batch],
            prefix: 'design',
            summary: args['summary'] !== undefined ? String(args['summary']).trim() : `Confirm details·${ChapterName}`,
            chapterScope: Chapter,
            provenance: provenanceOf(sessionContext, [paths.ConfirmDetails(Volume, Chapter, ChapterName), ...batch]),
          })
          if (!commit.ok) {
            return { ok: false, reason: `The detailed outline has been confirmed to be placed but the submission failed (it has been placed but not submitted, you can re-submit by running this tool again):${commit.reason}` }
          }
          return {
            ok: true,
            relPath: paths.ConfirmDetails(Volume, Chapter, ChapterName),
            message: commit.noChanges === true
              ? `Detailed Outline${ChapterName}>Previously confirmed (idempotent replay, no changes and no new submissions)`
              : `Detailed Outline${ChapterName}>The source of the truth has been confirmed (${commit.message})${r.Broadcast && r.Broadcast.length > 0 ? `;Broadcast:${r.Broadcast.join(';')}` : ''}`,
          }
        } catch (err) {
          return failureFrom(err, `Failed to confirm details:`)
        }
      },
    },
    {
      name: 'novel_update_skeleton',
      description: 'Update story skeleton(true source,Coveredwrite,Confirm againversion+1).FollowConfirmproduce design: Submit;proposalbatchwholebatchFileby「batch file"onemerge intoSubmit.influencenoodlesfirstbyimpact analysisreport,Author\'s verdictafterSamebatchwholechangeReorganizebatchConfirm.',
      parameters: {
        type: 'object',
        properties: {
          bookId: { type: 'string', description: 'bookid(Required)' },
          Text_2: { type: 'string', description: 'skeletonninedepartmentcompletestructureandStatusmarkNote;beforetwodepartmentConfirmcurrentpursuewithresistance,The restYesTentative/Leave blank,NoForced ending;emptyofConfirmedpartStillReport vacancycontent' },
          summary: { type: 'string', description: 'Submit abstract (optional)' },
          BatchFile: { type: 'array', items: { type: 'string' }, description: 'Affected and unfinalized downstream documents rectified in the same batch' },
        },
        required: ['bookId', 'Text_2'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            ...DESIGN_COMMIT_FIELDS,
            ok: { type: 'boolean', description: 'Is it successful?' },
            relPath: { type: 'string', description: 'true source relative path' },
            message: { type: 'string', description: 'Result explanation' },
            reason: { type: 'string', description: 'Reason for failure' },
          },
          required: ['ok'],
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: async (args, sessionContext) => {
        const book = resolveBook(args, sessionContext)
        if (!book.ok) return book
        try {
          const w = prepareSkeleton(book.bookRoot, String(args['Text_2']))
          await writeNative(book.bookRoot, w, sessionContext)
          return finishDesignCommit(book.bookRoot, [w.relPath], args, 'StorySkeleton', null, sessionContext)
        } catch (err) {
          return failureFrom(err, `Failed to update story skeleton:`)
        }
      },
    },
    {
      name: 'novel_update_volume_layout',
      description: 'Update volume layout(true source,Coveredwrite,Confirm againversion+1).FollowConfirmproduce design: Submit;proposalbatchwholebatchFileby「batch file"onemerge intoSubmit.',
      parameters: {
        type: 'object',
        properties: {
          bookId: { type: 'string', description: 'bookid(Required)' },
          Text_2: { type: 'string', description: 'Volume layoutfull text(Markdown)' },
          summary: { type: 'string', description: 'Submit abstract (optional)' },
          BatchFile: { type: 'array', items: { type: 'string' }, description: 'Affected and unfinalized downstream documents rectified in the same batch' },
        },
        required: ['bookId', 'Text_2'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            ...DESIGN_COMMIT_FIELDS,
            ok: { type: 'boolean', description: 'Is it successful?' },
            relPath: { type: 'string', description: 'true source relative path' },
            message: { type: 'string', description: 'Result explanation' },
            reason: { type: 'string', description: 'Reason for failure' },
          },
          required: ['ok'],
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: async (args, sessionContext) => {
        const book = resolveBook(args, sessionContext)
        if (!book.ok) return book
        try {
          const w = prepareVolumeLayout(book.bookRoot, String(args['Text_2']))
          await writeNative(book.bookRoot, w, sessionContext)
          return finishDesignCommit(book.bookRoot, [w.relPath], args, 'VolumeLayout', null, sessionContext)
        } catch (err) {
          return failureFrom(err, `Failed to update volume layout:`)
        }
      },
    },
    {
      name: 'novel_roll_window',
      description: 'recent windowscroll(true source):Add new entry(StatusDefault「Confirmed")orputExisting entriesmark「Consumed".FollowConfirmproduce design: Submit.',
      parameters: {
        type: 'object',
        properties: {
          bookId: { type: 'string', description: 'bookid(Required)' },
          Volume: { type: 'number', description: 'roll number(Such as 1)' },
          action: { type: 'string', enum: ['Append', 'Mark has been consumed'], description: 'Add new entry / Mark existing items as consumed' },
          Name_2: { type: 'string', description: 'Window entry name' },
          Status: { type: 'string', description: 'Status when adding (optional, default "Confirmed")' },
          summary: { type: 'string', description: 'Submit abstract (optional)' },
          BatchFile: { type: 'array', items: { type: 'string' }, description: 'Affected and unfinalized downstream documents rectified in the same batch' },
        },
        required: ['bookId', 'Volume', 'action', 'Name_2'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            ...DESIGN_COMMIT_FIELDS,
            ok: { type: 'boolean', description: 'Is it successful?' },
            relPath: { type: 'string', description: 'true source relative path' },
            message: { type: 'string', description: 'Result explanation' },
            reason: { type: 'string', description: 'Reason for failure' },
          },
          required: ['ok'],
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: async (args, sessionContext) => {
        const book = resolveBook(args, sessionContext)
        if (!book.ok) return book
        const Volume = Number(args['Volume'])
        if (!Number.isSafeInteger(Volume) || Volume < 1) return toolFailure('invalid-argument', `The volume must be from 1 starting positive integer.pleaseCheck volume parameters(receiveArrive:${String(args['Volume'] ?? 'Not passed on')})`)
        const Name_2 = String(args['Name_2']).trim()
        const action = String(args['action'])
        try {
          const rel = paths.RecentWindow(Volume)
          let text = ''
          try { text = fs.readFileSync(nodePath.join(book.bookRoot, rel), 'utf-8') } catch { text = '' }
          const items = parseWindow(text).map((e) => ({ Name_2: e.name, Status: e.state }))
          if (action === 'Append') {
            if (items.some((i) => i.Name_2 === Name_2)) return { ok: false, reason: `The window already has an entry with the same name:${Name_2}` }
            items.push({ Name_2, Status: args['Status'] !== undefined ? String(args['Status']).trim() : 'Confirmed' })
          } else {
            const hit = items.find((i) => i.Name_2 === Name_2)
            if (hit === undefined) return { ok: false, reason: `Window has no entries"${Name_2}", cannot mark as consumed` }
            for (const i of items) if (i.Name_2 === Name_2) i.Status = 'Consumed'
          }
          await writeNative(book.bookRoot, prepareRecentWindow(Volume, items), sessionContext)
          return finishDesignCommit(book.bookRoot, [rel], args, `recent window·${action}`, null, sessionContext)
        } catch (err) {
          return failureFrom(err, `Window scrolling failed:`)
        }
      },
    },
    {
      name: 'novel_confirm_worldbook_entry',
      description: 'New/confirm world bookplanentry(true source),orupdateitsplanfirst paragraphwithclearField;OmitReserveoldvalueandAppendfacts.factsbyFinalized and archivedwrite,ModifygoCorrection/Eat books.FollowConfirmproduce design: Submit;proposalbatchwholebatchFileby「batch file"onemerge intoSubmit.',
      parameters: {
        type: 'object',
        properties: {
          bookId: { type: 'string', description: 'bookid(Required)' },
          Module: { type: 'string', description: 'World book module name(Such as Profile)' },
          Name_2: { type: 'string', description: 'Item name(Such as Protagonist)' },
          Type: { type: 'string', description: WORLDBOOK_INPUT_FIELDS.Type.description },
          Nature: { type: 'string', enum: [...WORLDBOOK_NATURES], description: WORLDBOOK_INPUT_FIELDS.Nature.description },
          Status: { type: 'string', enum: [...WORLDBOOK_STATES], description: WORLDBOOK_INPUT_FIELDS.Status.description },
          Source_2: { type: 'string', description: WORLDBOOK_INPUT_FIELDS.Source_2.description },
          Alias: { type: 'string', description: WORLDBOOK_INPUT_FIELDS.Alias.description },
          Text_2: { type: 'string', description: WORLDBOOK_INPUT_FIELDS.Text_2.description },
          summary: { type: 'string', description: 'Submit abstract (optional)' },
          BatchFile: { type: 'array', items: { type: 'string' }, description: 'Affected and unfinalized downstream documents rectified in the same batch' },
        },
        required: ['bookId', 'Module', 'Name_2'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            ...DESIGN_COMMIT_FIELDS,
            ok: { type: 'boolean', description: 'Is it successful?' },
            relPath: { type: 'string', description: 'Entry true source relative path' },
            message: { type: 'string', description: 'Result explanation' },
            reason: { type: 'string', description: 'Reason for failure' },
          },
          required: ['ok'],
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: async (args, sessionContext) => {
        const book = resolveBook(args, sessionContext)
        if (!book.ok) return book
        const Module = String(args['Module']).trim()
        const Name_2 = String(args['Name_2']).trim()
        try {
          // Core validates raw JSON values; do not turn null, arrays or omissions into text.
          const fields = Object.fromEntries(Object.keys(WORLDBOOK_INPUT_FIELDS)
            .filter(key => Object.hasOwn(args, key)).map(key => [key, args[key]])) as WorldbookEntryInput
          const op = prepareEntry(book.bookRoot, Module, Name_2, fields)
          await writeNative(book.bookRoot, op, sessionContext)
          ensureModulesDeclared(book.bookRoot, [Module])
          return finishDesignCommit(book.bookRoot, [op.relPath, 'world book/module declaration.md'], args, `world book entry·${Name_2}`, null, sessionContext)
        } catch (err) {
          return failureFrom(err, `Failed to write world book entry:`)
        }
      },
    },
    {
      name: 'novel_confirm_volume_outline',
      description: 'ConfirmCurrent volume plan(outlineorplanning timeline,true source)orVolume summary(end of volumecomplexdiskafterbycandidateConfirm order,true source).FollowConfirmproduce design: Submit;proposalbatchwholebatchFileby「batch file"onemerge intoSubmit.Volume summaryInheritversion agreement:first time v1,Textchange +1,Rerun the reused version as is.',
      parameters: {
        type: 'object',
        properties: {
          bookId: { type: 'string', description: 'bookid(Required)' },
          Volume: { type: 'number', description: 'roll number(Such as 1)' },
          Target: { type: 'string', enum: ['Outline', 'PlanningTimeline', 'VolumeSummary'], description: 'Which one to write' },
          Text_2: { type: 'string', description: 'full text(Markdown)' },
          summary: { type: 'string', description: 'Submit abstract (optional)' },
          BatchFile: { type: 'array', items: { type: 'string' }, description: 'Affected and unfinalized downstream documents rectified in the same batch' },
        },
        required: ['bookId', 'Volume', 'Target', 'Text_2'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            ...DESIGN_COMMIT_FIELDS,
            ok: { type: 'boolean', description: 'Is it successful?' },
            relPath: { type: 'string', description: 'Volume Outline True Source Relative Path' },
            gaps: { type: 'array', description: 'Outline paragraph gap' },
            message: { type: 'string', description: 'Result explanation' },
            reason: { type: 'string', description: 'Reason for failure' },
          },
          required: ['ok'],
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: async (args, sessionContext) => {
        const book = resolveBook(args, sessionContext)
        if (!book.ok) return book
        const Volume = Number(args['Volume'])
        if (!Number.isSafeInteger(Volume) || Volume < 1) return toolFailure('invalid-argument', `The volume must be from 1 starting positive integer.pleaseCheck volume parameters(receiveArrive:${String(args['Volume'] ?? 'Not passed on')})`)
        const Target = String(args['Target'])
        try {
          const rel = Target === 'Outline' ? paths.Outline(Volume) : Target === 'VolumeSummary' ? paths.VolumeSummary(Volume) : paths.PlanningTimeline(Volume)
          if (Target === 'Outline') {
            const Text_2 = String(args['Text_2'])
            const gaps = volumeOutlineGaps(Text_2)
            if (gaps.length > 0) return { ok: false, reason: gaps.join(';'), gaps }
            await writeNative(book.bookRoot, prepareVolumeOutline(book.bookRoot, Volume, Text_2), sessionContext)
          }
          else if (Target === 'VolumeSummary') await writeNative(book.bookRoot, prepareVolumeSummary(book.bookRoot, Volume, String(args['Text_2'])), sessionContext)
          else await writeNative(book.bookRoot, preparePlanTimeline(book.bookRoot, Volume, String(args['Text_2'])), sessionContext)
          return finishDesignCommit(book.bookRoot, [rel], args, `${Target}·volume${String(Volume).padStart(2, '0')}`, null, sessionContext)
        } catch (err) {
          return failureFrom(err, `Confirm${Target}Failure:`)
        }
      },
    },
    {
      name: 'novel_assemble_materials',
      description: 'Assemblethis chapterten sectionsBasicsMaterialandReserveRegistered supplement.ok expressOperation completed,MaterialYesmissingoroldSourceExpiredStillReport truthfully.Outline Referenceincandidateonlysupplychoosematerial,NoAutomatically enterAlreadychooseMaterial;master controlCheckaftertoPurpose=References to this chapter\'s outlineRegisterOriginal text.supplementUse firstmode=PreviewtakeGotOriginal text,SourceRead hashwithbill of materials hash,Againusemode=saveSubmitreturnedOperation.Sourcelimitedcurrent bookorSameScope of workstudy roomOriginal text,IndexNoevidence.SourcechangeReserveoldexcerptandmarkExpired.YesNoopenwriteby the Lordcontroljudge.',
      parameters: {
        type: 'object',
        properties: {
          bookId: { type: 'string', description: 'bookid(Required)' },
          Volume: { type: 'number', description: 'roll number(Such as 1)' },
          Chapter: { type: 'number', description: 'Chapter number(The whole book is continuous,Such as 1)' },
          ChapterName: { type: 'string', description: 'Chapter name(Such as Chapter 1)' },
          Mode: { type: 'string', enum: ['Preview', 'save'], description: 'Preview is read-only; save according to the reference after verification; save by default' },
          BillOfMaterialsHash: { type: 'string', description: 'Preview the current list returnedSHA-256;emptystringmeans thisbeforeNoneChecklist,settings/Passed in when removing' },
          SupplementaryOperations: {
            type: 'array', description: 'Explicitly sets or removes supplements; retains existing supplements when omitted',
            items: {
              type: 'object', required: ['Operation', 'No'], properties: {
                Operation: { type: 'string', enum: ['settings', 'Remove'] },
                No: { type: 'string', description: 'stableNo.,Such as memory-1,wordmothernumbersshorthorizontal linedownUnderline,mostlong64Bit' },
                Title: { type: 'string', description: 'Required when setting, free title' },
                Reason_2: { type: 'string', description: 'Required when setting. Why is this original text needed in this chapter?' },
                Nature: { type: 'string', enum: ['OriginalText', 'Suggestions'], description: 'Required when setting, it is recommended not to enter the facts' },
                Purpose: { type: 'string', enum: ['References to this chapter\'s outline'], description: 'Fill in when selecting the basis for the outline of this chapter; the current outline of this book must be quoted and the nature is the original text, general supplements are omitted' },
                Source_2: {
                  type: 'object', required: ['Domain', 'Path'], properties: {
                    Domain: { type: 'string', enum: ['book', 'study room'] },
                    Path: { type: 'string', description: 'CorresponddomainwithinphaseYesOriginal textpath;study roomExample author memory/decision making.md;NocanQuoteIndex' },
                    SetOff: { type: 'integer', minimum: 1, description: 'from1start,OmitfromfirstOKread' },
                    FinalTrip: { type: 'integer', minimum: 1, description: 'Include this line; omit and read to last line' },
                    ReadHash: { type: 'string', description: 'The preview returns automatically; it is brought back as it is when saving, rejecting source drift.' },
                  },
                },
              },
            },
          },
        },
        required: ['bookId', 'Volume', 'Chapter', 'ChapterName'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            ok: { type: 'boolean', description: 'Whether this calculation or saving is complete; it does not mean that the materials are complete or that writing is allowed.' },
            dir: { type: 'string', description: 'MaterialPackageCatalog' },
            Status: { type: 'string', description: 'Material package complete status' },
            gaps: { type: 'array', description: 'Gap list' },
            readiness: { type: 'object', description: 'Start writing a readiness report' },
            BillOfMaterialsHash: { type: 'string', description: 'The current list hash when previewing, and the post-write hash when saving.' },
            TotalWordCount: { type: 'number', description: 'Total word count of basic and supplementary materials' },
            SupplementaryPreview: { type: 'array', description: 'Check the operation of reading the hash with the original text and the source; only the return operation is required when saving, no need to transcribe the original text' },
            OutlineReference: { type: 'object', description: 'Automatic positioningresult,Offer to the LordcontrolCheckofcandidateOriginal text/Sourcerange,currentCalculatePlanofRegisteredReferenceandvalidsex;Previewnot yetPlace the order' },
            message: { type: 'string', description: 'Result explanation' },
            reason: { type: 'string', description: 'Reason for failure' },
          },
          required: ['ok'],
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: (args, sessionContext) => {
        const book = resolveBook(args, sessionContext)
        if (!book.ok) return book
        const keyResult = chapterKeyOf(args)
        if (!keyResult.ok) return keyResult
        const { Volume, Chapter, ChapterName } = keyResult.key
        try {
          const input = { Volume, Chapter, ChapterName,
            ...(Array.isArray(args['SupplementaryOperations']) ? { SupplementaryOperations: args['SupplementaryOperations'] as SupplementEdit[] } : {}),
            ...(typeof args['BillOfMaterialsHash'] === 'string' ? { BillOfMaterialsHash: args['BillOfMaterialsHash'] } : {}),
          }
          if (args['Mode'] === 'Preview') {
            const result = computeMaterials(book.bookRoot, { ...input, PreviewOnly: true })
            // failedoremptysupplementtimeOptionalFieldabsent;ToolsReturnvalueMustYesNoneloss JSON,undefine WillBehostrejectreceive.
            return { ok: result.ok, dir: result.dir, Status: result.Status, gaps: result.gaps,
              BillOfMaterialsHash: result.AlreadyHasAManifestHash ?? '', TotalWordCount: result.TotalWordCount ?? 0, SupplementaryPreview: result.SupplementaryPreview ?? [],
              ...(result.OutlineReference === undefined ? {} : { OutlineReference: result.OutlineReference }),
              message: result.ok ? `Material preview calculated (status:${result.Status}), not placed. After checking the original text, save it with the returned operation (including read hash) and material list hash.` : `Material preview is not complete:${result.gaps.join(';')}`,
            }
          }
          const res = assembleMaterials(book.bookRoot, input)
          if (!res.ok) return { ok: false, dir: res.dir, Status: res.Status, gaps: res.gaps, BillOfMaterialsHash: res.BillOfMaterialsHash ?? '', reason: `Material package not saved:${res.gaps.join(';')}` }
          const readiness = reportDraftReadiness(book.bookRoot, `Draft area/draft/volume${String(Volume).padStart(2, '0')}-${ChapterName}/`)
          return {
            ok: true,
            dir: res.dir,
            Status: res.Status,
            gaps: res.gaps,
            readiness,
            BillOfMaterialsHash: res.BillOfMaterialsHash, TotalWordCount: res.TotalWordCount,
            ...(res.OutlineReference === undefined ? {} : { OutlineReference: res.OutlineReference }),
            message: `Material package has been saved to ${res.dir}(Status:${res.Status}${res.gaps.length > 0 ? `;missing:${res.gaps.join(',')}` : ''}).${readiness?.Description_2 ?? ''}`,
          }
        } catch (err) {
          return failureFrom(err, `Failed to assemble material package:`)
        }
      },
    },
    {
      name: 'novel_apply_revision',
      description: 'fallrealoneitems foundDispose.with patchandDisposeforResolved/Changes acceptedtimeproduceoutnewManuscript to be reviewed;WithoutpatchonlyrememberDispose.YesrecordontravelentryofAuthor reserved/Dismissed/Unable to judge;Related proposalsPassedPostscript「Proposal forwarded"andpassProposal number.actualtrue sourceModifyonlygoproposal.The new patch text can only be the modification of the original text given by the author.(chasewordnewsentenceorclearDelete),thistimepass Generate module: Author\'s hand modification;The author only gives directiontime,Dispatch manuscript editing agent.firstfrom novel_get_story_status takeGotthis chapterAudit record hashandincoming,avoidCoverold record;Muchitemgo novel_apply_revision_batch.',
      parameters: {
        type: 'object',
        properties: {
          bookId: { type: 'string', description: 'bookid(Required)' },
          Volume: { type: 'number', description: 'roll number(Such as 1)' },
          Chapter: { type: 'number', description: 'Chapter number(The whole book is continuous,Such as 1)' },
          ChapterName: { type: 'string', description: 'Chapter name(Such as Chapter 1)' },
          DiscoveryNumber: { type: 'string', description: 'Finding number in audit record' },
          AuditRecordHash: { type: 'string', description: 'Records returned by status query or last disposition SHA-256;inconsistenttimerejectwrite' },
          ChangeDescription: { type: 'string', description: 'Disposal instructions for this article (optional, omit and retain existing instructions)' },
          ProposalNumber: { type: 'string', pattern: '^\\d{4}$', description: 'When a proposal has been forwarded, the four-digit proposal number that has been passed and is associated with this discovery item is passed.' },
          GenerateModule: { type: 'string', description: 'A minor biography given verbatim by the author Author\'s hand modification' },
          Dispose: { type: 'string', enum: ['Pending', 'Changes accepted', 'Resolved', 'Author reserved', 'Dismissed', 'Unable to judge', 'Proposal forwarded'], description: 'Disposition status. Forwarded proposal: The discovery item that affects the true source has been registered and approved by the author. The four-digit proposal number must be passed. The proposal must be related to the discovery item in this chapter.' },
          PatchOldArticle: { type: 'string', description: 'patch old(Optional;withNew patch articlein pairs)' },
          NewPatchArticle: { type: 'string', description: 'patch new(Optional)' },
        },
        required: ['bookId', 'Volume', 'Chapter', 'ChapterName', 'DiscoveryNumber', 'Dispose'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            ok: { type: 'boolean', description: 'Is it successful?' },
            relPath: { type: 'string', description: 'The relative path of the new version of the manuscript to be reviewed (absent when there is no patch)' },
            AuditRecordHash: { type: 'string', description: 'Record after writing SHA-256,supplydownonceDisposeUse' },
            message: { type: 'string', description: 'Result explanation' },
            reason: { type: 'string', description: 'Reason for failure' },
          },
          required: ['ok'],
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: (args, sessionContext) => {
        const book = resolveBook(args, sessionContext)
        if (!book.ok) return book
        const keyResult = chapterKeyOf(args)
        if (!keyResult.ok) return keyResult
        const key = keyResult.key
        try {
          if ((args['PatchOldArticle'] === undefined) !== (args['NewPatchArticle'] === undefined)) return { ok: false, reason: 'The old patch text and the new patch text must be provided in pairs' }
          const hasPatch = args['PatchOldArticle'] !== undefined && args['NewPatchArticle'] !== undefined
          const res = applyRevision(book.bookRoot, key, {
            DiscoveryNumber: String(args['DiscoveryNumber']).trim(),
            Dispose: String(args['Dispose']) as DispositionStatus,
            ...(args['AuditRecordHash'] === undefined ? {} : { AuditRecordHash: String(args['AuditRecordHash']) }),
            ...(args['ChangeDescription'] === undefined ? {} : { ChangeDescription: String(args['ChangeDescription']) }),
            ...(args['ProposalNumber'] === undefined ? {} : { ProposalNumber: String(args['ProposalNumber']) }),
            ...(args['GenerateModule'] === undefined ? {} : { GenerateModule: String(args['GenerateModule']) }),
            ...(hasPatch ? { Patch: { old: String(args['PatchOldArticle']), new: String(args['NewPatchArticle']) } } : {}),
          })
          if (!res.ok) return { ok: false, reason: res.reason }
          return { ok: true, relPath: res.relPath, AuditRecordHash: res.AuditRecordHash, message: res.relPath === undefined ? 'The disposal has been recorded in the audit record (no patch, no new draft will be generated)' : `A new version of the manuscript for review has been produced:${res.relPath}` }
        } catch (err) {
          return failureFrom(err, `Implementation and disposal failed:`)
        }
      },
    },
    {
      name: 'novel_apply_revision_batch',
      description: 'Disposal batch implementation:new manuscriptwithAllDisposeSamebatchPlace the order;Not passed onNew manuscript textonlywrite backselectedDispose,ReserveThe restFieldandreviewevidence.incomingStatusQueryorontimesDisposereturnedAudit record hash;old record,RepeatorUnknown numberwholebatchreject.ontravelentryofReserve/Dismiss/Unable to judgeusepureDisposebatchrecord,actualModifyStillgoproposal,NowithTextModifymixbatch.Authormanuscriptuse novel_import_draft.',
      parameters: {
        type: 'object',
        properties: {
          bookId: { type: 'string', description: 'bookid(Required)' },
          Volume: { type: 'number', description: 'roll number(Such as 1)' },
          Chapter: { type: 'number', description: 'Chapter number(The whole book is continuous,Such as 1)' },
          ChapterName: { type: 'string', description: 'Chapter name(Such as Chapter 1)' },
          NewManuscriptText: { type: 'string', description: 'The entire text of the manuscript returned by the manuscript editing agent (optional; do not transmit = only write back for processing)' },
          AuditRecordHash: { type: 'string', description: 'Records returned by status query or last disposition SHA-256;inconsistenttimewholebatchreject' },
          CandidateFacts: { type: 'array', items: { type: 'string' }, description: 'Overwrite the candidate fact segment (optional; do not pass the source)' },
          GenerateModule: { type: 'string', description: 'staytraceuse(Optional;Default Revise the manuscript,The author\'s hand-written biography Author\'s hand modification)' },
          Dispose: {
            type: 'array',
            description: 'Disposal list (items corresponding to audit record findings)',
            items: {
              type: 'object',
              properties: {
                DiscoveryNumber: { type: 'string', description: 'Finding number in audit record' },
                Dispose: { type: 'string', enum: ['Pending', 'Changes accepted', 'Resolved', 'Author reserved', 'Dismissed', 'Unable to judge', 'Proposal forwarded'], description: 'Disposition status. Forwarded proposal: The discovery item that affects the true source has been registered and approved by the author. The four-digit proposal number must be passed. The proposal must be related to the discovery item in this chapter.' },
                ChangeDescription: { type: 'string', description: 'Description of changes corresponding to this article (optional)' },
                ProposalNumber: { type: 'string', pattern: '^\\d{4}$', description: 'When a proposal has been forwarded, the four-digit proposal number that has been passed and is associated with this discovery item is passed.' },
              },
              required: ['DiscoveryNumber', 'Dispose'],
            },
          },
        },
        required: ['bookId', 'Volume', 'Chapter', 'ChapterName', 'Dispose'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            ok: { type: 'boolean', description: 'Is it successful?' },
            relPath: { type: 'string', description: 'Relative path of the new version of the manuscript to be reviewed (only absent when writing back for processing)' },
            NumberOfUpdates: { type: 'number', description: 'Number of disposition items written back' },
            AuditRecordHash: { type: 'string', description: 'Record after writing SHA-256,supplynext batchDisposeUse' },
            message: { type: 'string', description: 'Result explanation' },
            reason: { type: 'string', description: 'Reason for failure' },
          },
          required: ['ok'],
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: (args, sessionContext) => {
        const book = resolveBook(args, sessionContext)
        if (!book.ok) return book
        const RawDispose = args['Dispose']
        if (!Array.isArray(RawDispose) || RawDispose.length === 0) return { ok: false, reason: 'Disposal list is empty' }
        const Dispose = RawDispose.map((item) => {
          const o = (item ?? {}) as Record<string, unknown>
          const ChangeDescription = typeof o['ChangeDescription'] === 'string' && o['ChangeDescription'].trim() !== '' ? String(o['ChangeDescription']) : undefined
          return {
            DiscoveryNumber: String(o['DiscoveryNumber'] ?? '').trim(),
            Dispose: String(o['Dispose'] ?? '') as DispositionStatus,
            ...(o['ProposalNumber'] === undefined ? {} : { ProposalNumber: String(o['ProposalNumber']) }),
            ...(ChangeDescription === undefined ? {} : { ChangeDescription }),
          }
        })
        const keyResult = chapterKeyOf(args)
        if (!keyResult.ok) return keyResult
        try {
          const res = applyRevisionBatch(book.bookRoot, {
            ...keyResult.key,
            ...(args['NewManuscriptText'] === undefined ? {} : { NewManuscriptText: String(args['NewManuscriptText']) }),
            ...(args['AuditRecordHash'] === undefined ? {} : { AuditRecordHash: String(args['AuditRecordHash']) }),
            ...(Array.isArray(args['CandidateFacts']) ? { CandidateFacts: (args['CandidateFacts'] as unknown[]).map(String) } : {}),
            ...(args['GenerateModule'] === undefined ? {} : { GenerateModule: String(args['GenerateModule']) }),
            Dispose,
          })
          if (!res.ok) return { ok: false, reason: res.reason }
          return {
            ok: true,
            ...(res.relPath === undefined ? {} : { relPath: res.relPath }),
            NumberOfUpdates: res.NumberOfUpdates,
            AuditRecordHash: res.AuditRecordHash,
            message: res.relPath === undefined
              ? `Written back ${res.NumberOfUpdates} article disposal(Nonenew manuscript)`
              : `New manuscript has been written ${res.relPath},andwrite back ${res.NumberOfUpdates} article disposal`,
          }
        } catch (err) {
          return failureFrom(err, `Disposal of batch commit failure:`)
        }
      },
    },
    {
      name: 'novel_import_draft',
      description: 'Author manuscript import:putAuthorWith your own handswriteofwholeChapterorchangepassedofversionfallforDraft areanewonemanuscript,with AI manuscripts have the same status(Generate modulestaytrace Author\'s handwriting/Author\'s hand modification).Not yetrequestpolishofAuthormanuscriptexplicitpass role: Manuscript to be reviewed;AuthorrequestpolishTalentpass role: draft.polish,The revision node is used to post the author\'s revised version. role: Manuscript to be reviewed(oldManuscript to be reviewedAutomatic downgrade,parent versionpoint toBechangeofmanuscript).',
      parameters: {
        type: 'object',
        properties: {
          bookId: { type: 'string', description: 'bookid(Required)' },
          Volume: { type: 'number', description: 'roll number(Such as 1)' },
          Chapter: { type: 'number', description: 'Chapter number(The whole book is continuous,Such as 1)' },
          ChapterName: { type: 'string', description: 'Chapter name(Such as Chapter 1)' },
          Text_2: { type: 'string', description: 'AuthormanuscriptFull text(Yesbring「## draft candidate facts"segment)' },
          CandidateFacts: { type: 'array', items: { type: 'string' }, description: 'Candidate facts (optional, itemized)' },
          Role: { type: 'string', enum: ['Draft', 'ManuscriptToBeReviewed'], description: 'draft=writingnodeimport;Manuscript to be reviewed=polish/Revision node replaces import' },
          GenerateModule: { type: 'string', enum: ['Author\'s handwriting', 'AuthorSHandModification'], description: 'The entire chapter is self-written = the author\'s handwriting; modified on the basis of a certain draft = the author\'s handwriting' },
          ParentVersion: { type: 'number', description: 'When the author manually edits, point to the revised version (optional; defaults to the latest version of the chapter)' },
        },
        required: ['bookId', 'Volume', 'Chapter', 'ChapterName', 'Text_2', 'Role', 'GenerateModule'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            ok: { type: 'boolean', description: 'Is it successful?' },
            relPath: { type: 'string', description: 'New manuscript relative path' },
            diff: { type: 'array', description: 'When the author makes manual changes: line-level differences relative to the parent version' },
            followup: { type: 'object', description: 'Author\'s hand modificationtime:Follow-up scope report(Hard constraint review/still pending/Recommended to run again)' },
            message: { type: 'string', description: 'Result explanation' },
            reason: { type: 'string', description: 'Reason for failure' },
          },
          required: ['ok'],
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: (args, sessionContext) => {
        const book = resolveBook(args, sessionContext)
        if (!book.ok) return book
        const keyResult = chapterKeyOf(args)
        if (!keyResult.ok) return keyResult
        const key = keyResult.key
        const Role = String(args['Role']) === 'ManuscriptToBeReviewed' ? 'ManuscriptToBeReviewed' : 'Draft'
        const GenerateModule = String(args['GenerateModule']) === 'AuthorSHandModification' ? 'AuthorSHandModification' : 'Author\'s handwriting'
        try {
          // M1:Author's hand modification(Manuscript to be reviewedsubstitute)go ingestAuthorRevision--TextPlace the order as it is+Follow-up scope report+diff
          if (Role === 'ManuscriptToBeReviewed' && GenerateModule === 'AuthorSHandModification') {
            const r = ingestAuthorRevision(book.bookRoot, key, String(args['Text_2'] ?? ''))
            if (!r.ok) return { ok: false, reason: r.reason }
            return {
              ok: true,
              relPath: r.relPath,
              diff: r.diff,
              followup: r.followup,
              message: `The author's hand modifications have been included:${r.relPath}(Generate module Author's hand modification,Place the order as it is).Follow-up scope report:Hard constraint review failed ${r.followup.HardConstraintReviewFailed.length} item;still pending ${r.followup.StillPending.length} item${r.followup.RecommendedToRunAgain.length > 0 ? `;Recommended to run again ${r.followup.RecommendedToRunAgain.join(',')}` : ''}. It is up to you to decide whether to rerun, this tool does not start running automatically.`,
            }
          }
          const res = importAuthorDraft(book.bookRoot, {
            ...key,
            Text_2: String(args['Text_2'] ?? ''),
            ...(Array.isArray(args['CandidateFacts']) ? { CandidateFacts: (args['CandidateFacts'] as unknown[]).map(String) } : {}),
            Role,
            GenerateModule,
            ...(args['ParentVersion'] === undefined ? {} : { ParentVersion: Number(args['ParentVersion']) }),
          })
          if (!res.ok) return { ok: false, reason: res.reason }
          return {
            ok: true,
            relPath: res.relPath,
            ...(res.Broadcast === undefined ? {} : { Broadcast: res.Broadcast }),
            message: `Author's manuscript has been imported:${res.relPath}(Generate module ${GenerateModule},role ${Role}).wantskippolishJustpass「role: Manuscript to be reviewed".`,
          }
        } catch (err) {
          return failureFrom(err, `Author's manuscript import failed:`)
        }
      },
    },
    {
      name: 'novel_record_review_findings',
      description: 'Write the review findings back into the review record. By default, this module is replaced in batches; append is used when supplementing the author\'s opinions in batches. Return the discovery item number and audit record hash, and use them as they are for subsequent processing without abbreviating or splicing the numbers. Recognize relatives across turns by module name, evidence location, and question description. Writing back from all modules only means that the report is complete; the evidence must be applicable to the current draft and the findings must be dealt with effectively before the report can be approved.',
      parameters: {
        type: 'object',
        properties: {
          bookId: { type: 'string', description: 'bookid(Required)' },
          Volume: { type: 'number', description: 'roll number(Such as 1)' },
          Chapter: { type: 'number', description: 'Chapter number(The whole book is continuous,Such as 1)' },
          ChapterName: { type: 'string', description: 'Chapter name(Such as Chapter 1)' },
          ModuleName: { type: 'string', description: 'reviewmodule name(Such as Chapter structure review)' },
          WriteBackMode: { type: 'string', enum: ['Whole batch replacement', 'Append'], description: 'The default is to replace the whole batch; to supplement the author\'s opinions in batches, use append, and the existing opinions and their disposition remain unchanged.' },
          Discovery: {
            type: 'array',
            description: 'Discoverynumbergroup(everyArticleContains evidence location/Problem statement Wait;No problempassemptynumbergroup)',
            items: { type: 'object' },
          },
          ReadingFingerprints: { type: 'string', description: 'The automatic module must be filled in every time: use the audit input fingerprint when the module is distributed, and cannot be omitted or replaced with a value obtained later; the author\'s opinion does not need to be provided' },
        },
        required: ['bookId', 'Volume', 'Chapter', 'ChapterName', 'ModuleName', 'Discovery'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            ok: { type: 'boolean', description: 'Is it successful?' },
            Complete: { type: 'boolean', description: 'Whether all review modules (deterministic + semantic) have been written back' },
            Approved: { type: 'boolean', description: 'Current evidence is valid and all findings have been resolved' },
            NumberToBeDisposed: { type: 'number', description: 'Number of findings that remain unresolved' },
            ModuleToBeWrittenBack: { type: 'array', description: 'The name of the module that has not yet been written back (same origin as "completion": empty means completion)' },
            NumberOfDisposalsToBeInherited: { type: 'number', description: 'The number of items temporarily stored for inheritance that have been processed in the previous round' },
            DiscoveryNumber: { type: 'array', description: 'The specification number of the actual placement of this module is returned in the order of received discovery items; it is used as it is when disposing.', items: { type: 'string' } },
            AuditRecordHash: { type: 'string', description: 'The record of this write-back SHA-256,supplyFollow-upDisposeUse;Other moduleswrite backafterUseLatestHash' },
            message: { type: 'string', description: 'Result explanation' },
            reason: { type: 'string', description: 'Reason for failure' },
          },
          required: ['ok'],
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: (args, sessionContext) => {
        const book = resolveBook(args, sessionContext)
        if (!book.ok) return book
        const keyResult = chapterKeyOf(args)
        if (!keyResult.ok) return keyResult
        try {
          const mode = args['WriteBackMode'] ?? 'Whole batch replacement'
          if (mode !== 'Whole batch replacement' && mode !== 'Append') return { ok: false, reason: 'The write-back method must be batch replacement or append.' }
          const r = ingestFindings(book.bookRoot, keyResult.key, String(args['ModuleName']).trim(), Array.isArray(args['Discovery']) ? (args['Discovery'] as unknown[]) : [],
            typeof args['ReadingFingerprints'] === 'string' ? args['ReadingFingerprints'] : undefined, mode)
          if (!r.ok || r.record === null) return { ok: false, reason: r.reason ?? 'Item writeback was found not completed' }
          const Complete = r.record?.Complete === true
          const Approved = scanChapter(book.bookRoot, keyResult.key).ReviewCompleted
          const NumberToBeDisposed = r.record?.Question.filter(item => !item.DispositionStatus || item.DispositionStatus === 'Pending').length ?? 0
          const pending = r.ModuleToBeWrittenBack ?? []
          const NumberOfDisposalsToBeInherited = r.record?.ToBeInherited?.length ?? 0
          return {
            ok: true,
            Complete,
            Approved,
            NumberToBeDisposed,
            ModuleToBeWrittenBack: pending,
            NumberOfDisposalsToBeInherited,
            DiscoveryNumber: r.DiscoveryNumber ?? [],
            AuditRecordHash: reviewRecordHashOf(serializeReviewRecord(r.record)),
            message: Approved
              ? 'The discovery items have been written back, all modules have been completed, and the review has passed.'
              : Complete ? `AllmoduleWritten back,ButThe review has not been passed yet;StillYes ${NumberToBeDisposed} itemWaitDispose,pleaseCheckcurrentevidenceandCompleteDispose.`
              : `The item was found to have been written back. Pending write-back module:${pending.join(',')}(The review will be completed only after all responses have been written back).${inheritNote(NumberOfDisposalsToBeInherited)}`,
          }
        } catch (err) {
          return failureFrom(err, `Found item writeback failed:`)
        }
      },
    },
    {
      name: 'novel_record_proposal',
      description: 'RegistercontentModifyproposal(RegisteritselfNorepresentapproveexecute):Authorrequestchangesomeoneat,orreview/ReconciliationsendnownotchdrifttimeRegister,Run firstimpact analysisscriptAdd "impact analysis"content,submitAuthor\'s verdict.proposalFilefall Draft area/proposal/,AuthorreadableYeschange.',
      parameters: {
        type: 'object',
        properties: {
          bookId: { type: 'string', description: 'bookid(Required)' },
          Domain: { type: 'string', enum: ['Content revision', 'CompensationForEatingBooks'], description: 'Content revision=changeplan/settingsWaittrue source;Compensation for eating books=involvingFinalizedcontent' },
          Type: { type: 'string', enum: ['Supplementary design', 'Modify plan', 'fact correction', 'Eat books'], description: 'ProposalType' },
          Content: { type: 'string', description: 'Proposal text: What to change, why, summary of impact' },
          Source_2: { type: 'string', description: 'proposalSource(Such as「No.3Chapter audit findings 2 Article""Author dialogue instructions")' },
          ImpactAnalysis: { type: 'string', description: 'Summary of impact analysis script output (can be registered later)' },
          RelatedFindings: { type: 'array', description: 'Proposals transferred from review must register the identity of the original discovery project', items: { type: 'object', properties: {
            Volume: { type: 'integer', minimum: 1 }, Chapter: { type: 'integer', minimum: 1 }, ChapterName: { type: 'string' }, DiscoveryNumber: { type: 'string' },
          }, required: ['Volume', 'Chapter', 'ChapterName', 'DiscoveryNumber'] } },
        },
        required: ['bookId', 'Domain', 'Type', 'Content', 'Source_2'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            ok: { type: 'boolean', description: 'Is it successful?' },
            No: { type: 'string', description: 'Proposal number(4 Bitpreface)' },
            relPath: { type: 'string', description: 'Proposal file relative path' },
            reason: { type: 'string', description: 'Reason for failure' },
          },
          required: ['ok'],
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: (args, sessionContext) => {
        const book = resolveBook(args, sessionContext)
        if (!book.ok) return book
        try {
          const r = registerProposal(book.bookRoot, {
            Domain: String(args['Domain']) === 'CompensationForEatingBooks' ? 'CompensationForEatingBooks' : 'Content revision',
            Type: (['Supplementary design', 'Modify plan', 'fact correction', 'Eat books'] as const).includes(args['Type'] as never) ? (args['Type'] as 'Supplementary design' | 'Modify plan' | 'fact correction' | 'Eat books') : 'Modify plan',
            Content: String(args['Content'] ?? ''),
            Source_2: String(args['Source_2'] ?? 'Author dialogue instructions'),
            ...(args['RelatedFindings'] === undefined ? {} : { RelatedFindings: args['RelatedFindings'] as NonNullable<Parameters<typeof registerProposal>[1]['RelatedFindings']> }),
            ...(args['ImpactAnalysis'] === undefined ? {} : { ImpactAnalysis: String(args['ImpactAnalysis']) }),
          })
          return { ...r, message: `proposal ${r.No} Registered:${r.relPath}.Run firstimpact analysisscriptSupplementimpact analysis",Submit againAuthor's verdict(novel_resolve_proposal).` }
        } catch (err) {
          return failureFrom(err, `Proposal registration failed:`)
        }
      },
    },
    {
      name: 'novel_resolve_proposal',
      description: 'write backproposalofAuthor\'s verdict(Pass/Dismiss+record of decision).AuthorindialogueorworkbenchofTake a standThat isdecide(instructionsThat isapprove);AlreadyrulingofproposalNoRepeatwrite back.Passafter:Not yetFinalizedowntravelbyConfirmclassTools「batch file” wholebatch design: Submit;Finalizeddowntravelgo novel_apply_retcon.',
      parameters: {
        type: 'object',
        properties: {
          bookId: { type: 'string', description: 'bookid(Required)' },
          ProposalNumber: { type: 'string', description: 'Proposal number(4 Bitpreface,Such as 0001)' },
          Decide: { type: 'string', enum: ['Pass', 'Dismiss'], description: 'Author decides' },
          RecordOfDecision: { type: 'string', description: 'One-sentence reason for the author\'s decision (required, leave a mark)' },
        },
        required: ['bookId', 'ProposalNumber', 'Decide', 'RecordOfDecision'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            ok: { type: 'boolean', description: 'Is it successful?' },
            reason: { type: 'string', description: 'Reason for failure' },
          },
          required: ['ok'],
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: (args, sessionContext) => {
        const book = resolveBook(args, sessionContext)
        if (!book.ok) return book
        return resolveProposal(book.bookRoot, String(args['ProposalNumber']).trim(), String(args['Decide']) === 'Dismiss' ? 'Dismiss' : 'Pass', String(args['RecordOfDecision'] ?? ''))
      },
    },
    {
      name: 'novel_apply_retcon',
      description: 'Compensation for eating booksexecute(mustpassedAuthor\'s verdict):putaffectedfinal chapterpressCorrected textheavywrite,OptionalPrecipitation candidategowholeArticleCorrection(world book/ledger/memory),generateCompensation event recordandSingle retcon: Submit.prefix:impact analysisReported,AuthorAlreadyindialogueinapprove.NoCancel--historybycompensating eventstaytrace.',
      parameters: {
        type: 'object',
        properties: {
          bookId: { type: 'string', description: 'bookid(Required)' },
          Volume: { type: 'number', description: 'Affected final chapter volume number' },
          Chapter: { type: 'number', description: 'Affected final chapter number' },
          ChapterName: { type: 'string', description: 'Affected chapter names in the final draft' },
          CorrectedText: { type: 'string', description: 'The full text of the corrected final chapter (as is)' },
          ProposalNumber: { type: 'string', description: 'Associated proposal number (optional)' },
          Summary: { type: 'string', description: 'compensating eventSummary(retcon: Submission instructions)' },
          ChangeOfFacts: { type: 'string', description: 'Candidate for precipitation: full text of factual change (optional, correct the entire article)' },
          TimelineChanges: { type: 'string', description: 'Precipitation candidate: full text of timeline changes (optional)' },
          LedgerChanges: { type: 'string', description: 'Precipitation candidate: Full text of ledger changes (optional, correct existing entries)' },
          MemoryCandidate: { type: 'string', description: 'Precipitation candidate: full text of this book\'s layer memory candidate (optional)' },
          CorrectedChapterSummary: { type: 'string', description: 'The corrected full text of the chapter abstract (optional; if not uploaded, the existing chapter abstract will be marked as invalid and submitted together)' },
        },
        required: ['bookId', 'Volume', 'Chapter', 'ChapterName', 'CorrectedText', 'Summary'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            ok: { type: 'boolean', description: 'Is it successful?' },
            dests: { type: 'array', description: 'retcon Submit covered files' },
            CompensatingEvent: { type: 'string', description: 'Compensation event record relative path' },
            reason: { type: 'string', description: 'Reason for failure' },
          },
          required: ['ok'],
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: async (args, sessionContext) => {
        if (!deps.askFn) return toolFailure('host-unavailable', 'The ruling channel is unavailable: the author ruling window cannot pop up in the current environment, and there is no writing this time.')
        const book = resolveBook(args, sessionContext)
        if (!book.ok) return book
        const bookRoot = book.bookRoot
        const keyResult = chapterKeyOf(args)
        if (!keyResult.ok) return keyResult
        const key = keyResult.key
        args = structuredClone(args)
        // Normalize exactly what the writer consumes before any version/event is generated.
        let CorrectTextInput = String(args['CorrectedText'] ?? '')
        const passthrough = parseDocument(CorrectTextInput)
        if (passthrough.ok && (passthrough.data.fields['Identity'] !== undefined || passthrough.data.fields['Role'] !== undefined)) {
          CorrectTextInput = passthrough.data.body
        }
        CorrectTextInput = serializeDocument({}, CorrectTextInput)
        const CandidateFields = ['ChangeOfFacts', 'TimelineChanges', 'LedgerChanges', 'MemoryCandidate'] as const
        const optionalText = (field: string) => String(args[field] ?? '').trim() ? String(args[field]) : null
        const request = {
          CorrectedText: CorrectTextInput,
          CorrectedChapterSummary: optionalText('CorrectedChapterSummary'),
          ProposalNumber: args['ProposalNumber'] === undefined ? null : String(args['ProposalNumber']),
          Summary: String(args['Summary'] ?? 'CompensationForEatingBooks').trim(),
          ...Object.fromEntries(CandidateFields.map(field => [field, optionalText(field)])),
        }
        const approvalFiles = [paths.FinalChapter(key.Volume, key.Chapter, key.ChapterName), paths.ChapterSummary(key.Volume, key.Chapter, key.ChapterName), paths.Contract(),
          ...(CandidateFields.some(field => optionalText(field) !== null) ? ['world book', 'ledger', 'book memory'] : [])]
        const before = captureApprovalFiles(bookRoot, approvalFiles, args)
        if (!before.ok) return before
        const decision = await askAuthor(deps.askFn, 'CompensationForEatingBooks', { Range: `Finalize/volume${key.Volume.toString().padStart(2, '0')}/${key.ChapterName}` }, { agent: sessionContext?.agent, signal: sessionContext?.signal })
        if (!decision.ok) return notApproved(decision.reason)
        if (sessionContext?.signal?.aborted) return toolFailure('author-cancelled', 'Author ruling canceled (session aborted), no decision made, no writing this time')
        if (decision.Decide !== 'Approved') return toolFailure('author-declined', `Not approved by author: author${decision.Decide}, no book-eating compensation is implemented`)

        return withBookWrite(bookRoot, () => {
        if (sessionContext?.signal?.aborted) return toolFailure('author-cancelled', 'Author ruling canceled (session aborted), no decision made, no writing this time')
        const currentBook = resolveBook(args, sessionContext)
        if (!currentBook.ok || currentBook.bookRoot !== bookRoot) return toolFailure('approval-stale', 'Waiting period for author\'s decisionidorBelongchanged,This timeNowrite', 'call novel_select_book ChecklistHead,AgainnewreportAuthor.')
        const current = captureApprovalFiles(bookRoot, approvalFiles, args)
        if (!current.ok || current.fingerprint !== before.fingerprint) return toolFailure('approval-stale', 'The content to be compensated has changed while awaiting the author\'s decision, and the old approval cannot be used.')
        const RelativeToFinalization = paths.FinalChapter(key.Volume, key.Chapter, key.ChapterName)
        const res = archiveRetconRequest({ bookRoot, chapter: RelativeToFinalization, request, provenance: provenanceOf(sessionContext) }, plannedPackageDir => {
        let CorrectedFullText: string
        try {
          const src = fs.readFileSync(nodePath.join(bookRoot, RelativeToFinalization), 'utf-8')
          const doc = parseDocument(src)
          if (!doc.ok) return { ok: false, reason: `Failed to parse the final chapter:${doc.detail}` }
          const parent = extractVersionFields(doc.data.fields).Version
          const previous = doc.data.fields['SourceSnapshot']
          const snapshot = args['ProposalNumber'] === undefined ? previous : {
            ...(previous && typeof previous === 'object' && !Array.isArray(previous) ? previous : previous == null ? {} : { OriginalSourceSnapshot: previous }),
            Compensation: String(args['ProposalNumber']),
          }
          const fields = applyVersionFields(doc.data.fields, parent === null ? initialVersion('CompensationForEatingBooks', snapshot) : bumpVersion(parent, 'CompensationForEatingBooks', snapshot))
          delete fields['Selected']
          if (Object.hasOwn(fields, 'WordCount_2')) {
            const { NumberOfCharacters, NumberOfEnglishCharacters, NumberOfNonWhitespaceCharacters } = countProseText(CorrectTextInput)
            const old = fields['WordCount_2']
            fields['WordCount_2'] = { ...(old && typeof old === 'object' && !Array.isArray(old) ? old : {}), NumberOfCharacters, NumberOfEnglishCharacters,
              ...(old && typeof old === 'object' && Object.hasOwn(old, 'NumberOfNonWhitespaceCharacters') ? { NumberOfNonWhitespaceCharacters } : {}) }
          }
          CorrectedFullText = serializeDocument(fields, CorrectTextInput)
        } catch (err) {
          return failureFrom(err, `Failed to read the final chapter:`)
        }

        // Precipitation candidate(Optional):writecompensationpackage directory,go planSettlement Correct the entire existing entry
        let packageDir: string | undefined
        const Hascandidate = CandidateFields.some(f => optionalText(f) !== null)
        if (Hascandidate) {
          const PackageRelative = plannedPackageDir
          const Absolutely = nodePath.join(bookRoot, PackageRelative)
          const CandidateFiles: Record<string, string> = {
            ChangeOfFacts: 'change of facts.md', TimelineChanges: 'Timeline changes.md', LedgerChanges: 'Ledger changes.md', MemoryCandidate: 'Book layer memory candidate.md',
          }
          const contents = new Map(CandidateFields.flatMap(f => {
            const value = optionalText(f)
            return value === null ? [] : [[CandidateFiles[f]!, value] as const]
          }))
          // A failed pre-write attempt may have prepared this package. Reuse only exact
          // ordinary files; never overwrite an unknown or author-edited candidate.
          if (fs.existsSync(Absolutely)) {
            for (const name of fs.readdirSync(Absolutely)) {
              const file = nodePath.join(Absolutely, name)
              const stat = fs.lstatSync(file)
              if (!contents.has(name) || !stat.isFile() || stat.isSymbolicLink() || fs.readFileSync(file, 'utf8') !== contents.get(name)) {
                return { ok: false, reason: 'Compensation package candidate conflict, reserved, please check and deal with it' }
              }
            }
          }
          fs.mkdirSync(Absolutely, { recursive: true })
          for (const [name, value] of contents) {
            const file = nodePath.join(Absolutely, name)
            if (!fs.existsSync(file)) fs.writeFileSync(file, value, { encoding: 'utf8', flag: 'wx' })
          }
          packageDir = PackageRelative
        }

        try {
          // F3:Compensation event record and this time retcon same commit(Don't write it again after submitting it.)
          const event = retconEventOps(bookRoot, {
            ...(args['ProposalNumber'] === undefined ? {} : { ProposalNumber: String(args['ProposalNumber']) }),
            AffectedArtifacts: [RelativeToFinalization],
            Volume: key.Volume,
            LedgerTraces: `Compensation for eating books:${request.Summary}`,
            Summary: request.Summary,
          })
          const retconFiles: Array<{ Target: string; Content: string }> = [
            { Target: RelativeToFinalization, Content: CorrectedFullText },
            { Target: event.relPath, Content: event.content },
          ]
          // F3:Chapter summary accompanies retcon Same submission--Submit the corrected summary and the entire article will be updated.,If not transmitted, an invalid mark will be added.(Don't pretend to be updated)
          const SummaryRelative = paths.ChapterSummary(key.Volume, key.Chapter, key.ChapterName)
          if (request.CorrectedChapterSummary !== null) {
            retconFiles.push({ Target: SummaryRelative, Content: request.CorrectedChapterSummary })
          } else {
            try {
              const AbstractCurrentText = fs.readFileSync(nodePath.join(bookRoot, SummaryRelative), 'utf-8')
              retconFiles.push({
                Target: SummaryRelative,
                Content: `> [SummaryExpired〕Final textAlreadybyCompensation for eating booksCorrection,This summary will be redone(Related proposals ${String(args['ProposalNumber'] ?? '(not registered)')})

${AbstractCurrentText}`,
              })
            } catch { /* There is no invalidation action for a summary file without a chapter. */ }
          }
          return {
            bookRoot,
            ...(packageDir === undefined ? {} : { packageDir }),
            files: retconFiles,
            summary: request.Summary,
            settlement: { Chapter_2: key, Approve: true, RecordOfDecision: `Author at ${new Date().toISOString()} approveCompensation for eating books(kind=${decision.kind}, decide=${decision.Decide})` },
            provenance: provenanceOf(sessionContext),
          }
        } catch (err) {
          return failureFrom(err, `Failed to compensate for eating books:`)
        }
        })
        if (!res.ok) return res
        return {
          ok: true,
          dests: res.dests,
          CompensatingEvent: res.dests.find(dest => dest.includes('/compensation/')) ?? '(Follow retcon: Submit a trace)',
          message: `Compensation for eating books is completed (${res.message}).Compensation event recordFollowThis time retcon: Submit a trace.Not affectedFinalizedowntravelMustSamebatchwholechange(ConfirmclassTools「batch file").`,
        }
        }, provenanceOf(sessionContext))
      },
    },
    {
      name: 'novel_record_memory',
      description: 'cautiousrecordlongperiodmemory.scope=book onlyremembercurrent book,MustYes bookId;scope=author onlyrememberclearacrossbookofPreference,Not passed on bookId.DefaultNowrite;onlysaveThe author explicitly requestsrememberlive,orConfirmedandtoaftercontinueYesuse,Nonelawfromtrue sourcerestoreofConclusion.writebeforereadIndexandRelatedentry;NonewinformationNowrite,samemattersupdateoriginalentry.OperationforNewtimeNot covered;updateMustmentionsupplyComplete original textwithmergeafterofJaneshortText.temporarydiscuss,Chapterretellandtrue sourceAlreadycontentNoremember;Author\'s hand modificationcontentonlypressclearAuthorizeupdate.',
      parameters: memoryParameters,
      output: {
        schema: {
          type: 'object',
          properties: {
            ok: { type: 'boolean' },
            scope: { type: 'string', enum: ['book', 'author'], description: 'actual memory attribution' },
            bookId: { type: 'string' },
            relPath: { type: 'string', description: 'The actual path relative to the author\'s working scope or the root directory of the book' },
            updated: { type: 'boolean' }, changed: { type: 'boolean' }, duplicate: { type: 'boolean' },
            reason: { type: 'string' }, message: { type: 'string' }, ...DESIGN_COMMIT_FIELDS,
          },
          required: ['ok'],
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: (args, sessionContext) => {
        if (validateJsonSchemaValue(memoryValidation, args).length) return toolFailure('invalid-argument', 'pleaseclearmemoryrangeandNew/updateOperation.bookrangeNeed bookId,AuthorrangeNot passed on bookId;updateStillNeedComplete original text.')
        const scope = args['scope'] as 'book' | 'author'
        const workspace = deps.workspaceRoot(sessionContext?.agent)
        if (workspace === undefined) return toolFailure('host-unavailable', 'The working range is not ready and the memory cannot be recorded')
        const resolved = scope === 'book' ? resolveBook(args, sessionContext) : { ok: true as const, bookRoot: workspace }
        if (!resolved.ok) return resolved
        const root = resolved.bookRoot
        const input = {
          Name_2: String(args['Name_2']), Description: String(args['Description']),
          Class: args['Class'] as 'style of writing' | 'decision making' | 'dialogue' | 'inspiration',
          Source_2: String(args['Source_2']), Text_2: String(args['Text_2']),
          Operation: args['Operation'] as 'New' | 'update',
          ...(args['OriginalText'] === undefined ? {} : { OriginalText: String(args['OriginalText']) }),
          ...(args['Label'] === undefined ? {} : { Label: args['Label'] as string[] }),
        }
        const directory = scope === 'book' ? 'book memory' : 'author memory'
        try {
          const writeRoot = scope === 'book' ? root : authorMemoryWriteRoot(root)
          return withBookWrite(writeRoot, () => {
            sessionContext?.signal?.throwIfAborted()
            const targets = [`${directory}/${input.Name_2.trim()}.md`, `${directory}/Index.md`]
            assertWritableTargets(writeRoot, targets)
            const result = scope === 'book'
              ? writeBookMemory(root, { ...input, RecordOfDecision: 'Confirmed memories in conversation' })
              : writeAuthorMemory(root, input)
            if (!result.ok) {
              if (result.reason.includes('The original text has changed')) {
                return toolFailure('source-conflict', result.reason, 'Read the latest index and entries, check them before calling them; do not rename and add new ones to avoid conflicts.')
              }
              if (result.reason.includes('ParsingFailed')) {
                return toolFailure('parse-error', result.reason, 'Check the original text, then call again after fixing the cause.')
              }
              return toolFailure('invalid-argument', result.reason, 'Read the latest index and entries, check them before calling them; do not rename and add new ones to avoid conflicts.')
            }
            const value = { ...result, scope, ...(scope === 'book' ? { bookId: String(args['bookId']) } : {}) }
            if (scope === 'author' || result.duplicate) return {
              ...value, commitState: 'not-required', retryable: false,
              message: result.changed ? 'Author memory saved.' : 'The same conclusion has been reached, but it was not written this time.',
            }
            const commit = commitConfirmed({ bookRoot: root, paths: [result.relPath, paths.BookMemoryIndex()],
              prefix: 'design', summary: `Memory:${input.Name_2}`, provenance: provenanceOf(sessionContext) })
            return { ...value, ...designCommitResult(commit, 'This book memory has been saved', args, sessionContext) }
          }, provenanceOf(sessionContext))
        } catch (error) { return failureFrom(error, 'Memory saving failed:') }
      },
    },
    {
      name: 'novel_note_pending',
      description: 'write/clear「Notes to be filled"(true sourceartifactSectioningwithinof To be replenished: OK--onlyOnly those that cannot be calculated will be placed.).textDefaultis empty=ClearsectionNotes.writeafterFollow design: Submit.',
      parameters: {
        type: 'object',
        properties: {
          bookId: { type: 'string', description: 'bookid(Required)' },
          relPath: { type: 'string', description: 'In the book warehousetrue sourceartifactrelative path(Such as outline/Story skeleton.md)' },
          SectionName: { type: 'string', description: 'Sectioning/Item name(Such as Clues, suspense and foreshadowing)' },
          Text: { type: 'string', description: 'Notescontent(Default/empty=ClearsectionNotes)' },
          summary: { type: 'string', description: 'Submit abstract (optional)' },
        },
        required: ['bookId', 'relPath', 'SectionName'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            ok: { type: 'boolean', description: 'Is it successful?' },
            relPath: { type: 'string', description: 'The true source relative path of the drop note' },
            message: { type: 'string', description: 'Result explanation' },
            reason: { type: 'string', description: 'Reason for failure' },
          },
          required: ['ok'],
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: (args, sessionContext) => {
        const book = resolveBook(args, sessionContext)
        if (!book.ok) return book
        const relPath = String(args['relPath']).trim().replace(/\\/g, '/')
        const SectionName = String(args['SectionName']).trim()
        const Text = args['Text'] === undefined || String(args['Text']).trim() === '' ? null : String(args['Text']).trim()
        try {
          const r = writePending(book.bookRoot, relPath, SectionName, Text)
          if (!r.ok) return { ok: false, reason: r.reason }
          const commit = commitConfirmed({
            bookRoot: book.bookRoot,
            paths: [relPath],
            prefix: 'design',
            summary: args['summary'] !== undefined ? String(args['summary']).trim() : `Notes to be filled·${SectionName}`,
            provenance: provenanceOf(sessionContext, [relPath]),
          })
          if (!commit.ok) {
            return { ok: false, reason: `The note has been written but the submission failed (it has been placed but not submitted, you can re-submit by re-running this tool):${commit.reason}` }
          }
          return { ok: true, relPath, message: Text === null ? `Cleared "${SectionName}" Notes to be added` : `Notes have been recorded to be filled in (${SectionName}):${Text}` }
        } catch (err) {
          return failureFrom(err, `The note to be filled failed:`)
        }
      },
    },
    {
      name: 'novel_get_book_progress',
      description: 'CheckbooklevelProgresscard(Current calculation,Noenter context):SetplanartifactStatuswithNotes to be filled,ontimesChange chapterNo.,world bookcount,Chapter progress,Recent window margin,Benvolumepending deviation.chooseFinishedbookafter,moveSetplansidenodebeforeShould check.',
      parameters: {
        type: 'object',
        properties: {
          bookId: { type: 'string', description: 'bookid(Required)' },
          Volume: { type: 'number', description: 'Volume number (optional, defaults to current volume)' },
        },
        required: ['bookId'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            ok: { type: 'boolean', description: 'Is it successful?' },
            Rendering: { type: 'string', description: 'Book-level progress card rendering text' },
            PendingDeviation: { type: 'array', description: 'Deviations not handled by the author' },
            ToBeVerified: { type: 'array', description: 'Chapter level plan to be verified (optional; associate facts in the same chapter by chapter number for verification, any event in the same chapter does not mean the content is fulfilled)' },
            Volume: { type: 'number', description: 'Current roll number' },
            PlanningVolume: { type: 'number', description: 'Planning target volume (optional; given when the current volume has been certified and has no confirmed window entries)' },
            reason: { type: 'string', description: 'Reason for failure' },
          },
          required: ['ok'],
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: (args, sessionContext) => {
        const book = resolveBook(args, sessionContext)
        if (!book.ok) return book
        try {
          // The default reconciliation volume is of the same caliber as the selector(Task21, B3):active take the volume;planning Keep completed volumes and submit planning goals;empty Default1
          const selection = selectCurrentVolume(book.bookRoot)
          const Volume = args['Volume'] !== undefined
            ? Number(args['Volume'])
            : selection.kind === 'active'
              ? selection.Volume
              : selection.kind === 'planning'
                ? (selection.CompletedVolume ?? selection.PlanningVolume)
                : 1
          const detail = scanDesignDetail(book.bookRoot, Volume)
          const docPaths = [
            detail.Contract.Path, detail.Skeleton.Path, detail.DivideIntoVolumes.Path,
            ...detail.VolumePlanning.flatMap((v) => [paths.Outline(v.RollNumber), paths.PlanningTimeline(v.RollNumber), paths.RecentWindow(v.RollNumber)]),
          ]
          const history: Record<string, LastCommitResult> = {}
          for (const p of docPaths) {
            if (history[p] === undefined) history[p] = lastCommitOf(book.bookRoot, p)
          }
          // bookcurrentdecision makingPriority;onlyCompatibleclearmarkbookofOld author entries.
          let PendingDeviation: string[] = []
          let ToBeVerified: { Name_2: string; ChapterNumber: number; ChapterFacts: string[] }[] = []
          let SuspectedSpaceOccupancyAwaitsVerification: { Name_2: string; Source_2: string }[] = []
          const recon = reconcileLedger(book.bookRoot, Volume)
          if (recon.ok) {
            const Deviate = [...recon.report.ThePlanDidNotMaterialize, ...recon.report.TheFactIsNotPlanned].map((item) => item.Name_2)
            const ws = deps.workspaceRoot(sessionContext?.agent)
            const BookTitle = nodePath.basename(book.bookRoot)
            const BookEntry = listBookMemoryEntries(book.bookRoot)
            const BookTitle_2 = new Set(BookEntry.map(entry => entry.Name_2))
            const OldAuthorEntries = ws === undefined ? [] : listAuthorMemory(ws).filter(entry =>
              entry.ScopeOfApplication === undefined && !BookTitle_2.has(entry.Name_2)
              && entry.Label.some(tag => tag === BookTitle || tag === String(args['bookId'] ?? '')))
            const DispositionText = [...BookEntry, ...OldAuthorEntries].filter(entry => entry.Class === 'decision making')
              .map(entry => `${entry.Name_2} ${entry.Description ?? ''} ${entry.Text_2}`)
            PendingDeviation = Deviate.filter((Name) => !DispositionText.some((text) => text.includes(Name)))
            // Separate counting and reporting at chapter level to be verified(Task21, B1):No progress, undecided deviation;No deviation shall be reported if it is not empty
            ToBeVerified = recon.report.ChapterLevelToBeVerified.map((p) => ({ Name_2: p.PlanItem.Name_2, ChapterNumber: p.ChapterNumber, ChapterFacts: p.ChapterFacts.map((f) => f.Name_2) }))
            SuspectedSpaceOccupancyAwaitsVerification = [...(recon.report.SuspectedSpaceOccupancyAwaitsVerification ?? [])]
          }
          const Rendering = renderBookProgress(detail, history, PendingDeviation, ToBeVerified.length, SuspectedSpaceOccupancyAwaitsVerification)
          return {
            ok: true,
            Rendering,
            PendingDeviation,
            ...(ToBeVerified.length > 0 ? { ToBeVerified } : {}),
            ...(SuspectedSpaceOccupancyAwaitsVerification.length > 0 ? { SuspectedSpaceOccupancyAwaitsVerification } : {}),
            ContentIssues: detail.ContentIssues ?? [],
            Volume,
            ...(selection.kind === 'planning' ? { PlanningVolume: selection.PlanningVolume } : {}),
          }
        } catch (err) {
          return failureFrom(err, `Progress card query failed:`)
        }
      },
    },
    {
      name: 'novel_editor_suggest',
      description: 'putStudy Editor Requestofresulthand backEditor,byAuthor decidesYesNopickuse.Only useatreturncomplexto「[Study editorutensilBeginningofRequest;MustcallBenToolshand back,Do not rewrite the file directly,alsodon\'t putthistimesRequestasadvanceChapterofAuthorize.polish,Expand,Streamline,Change as requireduse replace;Continue writinguse insert;reviewuse comments;NoYeshand backofModifytimeuse none.polishNot allowedNewactionwho,stance,actionorfacts.reviewOnly markoutquestion,comments of each quote Must be taken verbatim from the original request.BenToolsNoRead and writebook warehouse.',
      parameters: {
        type: 'object',
        properties: {
          requestId: { type: 'string', description: 'number in study editor request' },
          kind: { type: 'string', enum: ['replace', 'insert', 'comments', 'none'], description: 'replace replaceOriginal text,insert inInsertpointContinue writing,comments Only markquestion,none Indicates no need to modify' },
          text: { type: 'string', description: 'replace or insert the text of' },
          comments: {
            type: 'array',
            description: 'Review comments,1 Arrive 12 Article;everyArticle quote Must be taken verbatim from the original request',
            items: {
              type: 'object',
              properties: {
                quote: { type: 'string', description: 'Verbatim quotation from the original text of the request' },
                note: { type: 'string', description: 'thisArticlecitationofProblem statement,no more than 300 word' },
              },
              required: ['quote', 'note'],
            },
          },
          note: { type: 'string', description: 'giveAuthorofa wordDescription,no more than 200 word' },
        },
        required: ['requestId', 'kind'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            ok: { type: 'boolean', description: 'Has the editor been returned?' },
            requestId: { type: 'string' },
            delivered: { type: 'boolean', description: 'When successful, it is true,expressresultSent to editor' },
            message: { type: 'string' },
            reason: { type: 'string', description: 'Reason for failure to return' },
          },
          required: ['ok'],
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: (args, sessionContext) => acceptEditorSuggestion(deps.editorRequests, sessionContext?.agent, args),
    },
  ]

  // Tool calls are the product write boundary. Keep the read-modify-write
  // portion of synchronous mutations under the same book lock that protects
  // the final atomic file replacement. Approval tools remain async and take
  // their lock in the final write services after the author decision.
  const locked = new Set([
    'novel_new_outline_draft', 'novel_prepare_pack',
    'novel_update_contract', 'novel_seed_min_design', 'novel_confirm_outline',
    'novel_update_skeleton', 'novel_update_volume_layout', 'novel_roll_window',
    'novel_confirm_worldbook_entry', 'novel_confirm_volume_outline',
    'novel_assemble_materials', 'novel_apply_revision', 'novel_apply_revision_batch',
    'novel_import_draft', 'novel_record_review_findings', 'novel_record_proposal',
    'novel_resolve_proposal', 'novel_note_pending',
  ])
  const nativeTools = NATIVE_DESIGN_TOOLS
  const registered = deps.testTools === true ? tools : tools.filter((tool) => !NOVEL_TEST_TOOL_NAMES.includes(tool.name))
  const guarded = registered.map((tool) => {
    if (!locked.has(tool.name)) return tool
    return {
      ...tool,
      execute: (args: Record<string, unknown>, sessionContext?: ToolExecContext) => {
        const bookId = args['bookId'] === undefined ? '' : String(args['bookId']).trim()
        const root = bookId === '' ? undefined : deps.bookRootOfBookId(bookId, sessionContext?.agent)
        if (root === undefined) return tool.execute(args, sessionContext)
        try {
          if (nativeTools.has(tool.name)) {
            return withBookWriteAsync(root, async () => tool.execute(args, sessionContext), provenanceOf(sessionContext))
              .catch((error: unknown) => failureFrom(error))
          }
          return withBookWrite(root, () => tool.execute(args, sessionContext), provenanceOf(sessionContext))
        } catch (error) {
          return failureFrom(error)
        }
      },
    }
  })
  // Every failure carries code and next so the main Agent can choose its next step.
  // Results also leave without undefined-valued keys, which the host rejects as non-lossless JSON.
  const finish = (result: unknown) => omitUndefinedFields(normalizeFailure(result))
  return guarded.map((tool) => ({
    ...tool,
    output: withFailureFields(tool.output),
    execute: (args: Record<string, unknown>, sessionContext?: ToolExecContext) => {
      const failed = (error: unknown) => {
        const result = expectedFailure(error)
        if (result !== undefined) return result
        throw error // Unexpected host failures retain isError/cancellation semantics.
      }
      try {
        const result = tool.execute(args, sessionContext)
        if (result !== null && typeof result === 'object' && typeof (result as PromiseLike<unknown>).then === 'function') {
          return Promise.resolve(result).then(finish, failed)
        }
        return finish(result)
      } catch (error) { return failed(error) }
    },
  }))
}

type InspectionUnavailable = { readonly Status: 'Not checked' | 'partial failure'; readonly Reason: string }
type OpeningUnavailable = { readonly Status: 'Unable to verify'; readonly Reason: string }

function cancelledInspection() {
  return toolFailure('author-cancelled', 'This check has been cancelled, and the book warehouse will not be read anymore.', 'If you still need to check, please re-initiate this request.')
}

function readStoryStatusSafely(root: string) {
  try { return { ok: true as const, ...readStoryStatus(root) } } catch (error) { return failureFrom(error, 'Derivation status failed:') }
}

function readOpeningInspection(root: string): ChapterOpeningInspection | OpeningUnavailable {
  try { return inspectChapterOpening(root) } catch (error) { return { Status: 'Unable to verify', Reason: failureFrom(error, 'Chapter opening verification failed:').reason } }
}

function readBookInspection(root: string): BookInspection | InspectionUnavailable {
  try { return inspectBookDocuments(root) } catch (error) { return { Status: 'partial failure', Reason: failureFrom(error, 'Bookstore check failed:').reason } }
}

function inspectionNotes(result: BookInspection | InspectionUnavailable): string[] {
  if ('Reason' in result) return [result.Reason]
  return [...new Set([
    ...result.Question.map(issue => issue.Description_2),
    ...result.UncheckedRange.map(item => `${item.Path}:${item.Reason}`),
    ...(result.Conclusion === 'No known issues found' && result.Status === 'checked' && result.Snapshot.Stable ? [] : [result.Conclusion]),
  ])]
}

function withFailureFields(output: ToolOutputDefinition): ToolOutputDefinition {
  const schema = (output as { schema?: { properties?: Record<string, unknown> } }).schema
  if (schema?.properties === undefined) return output
  return { ...output, schema: { ...schema, properties: { ...schema.properties, ...FAILURE_FIELDS } } } as ToolOutputDefinition
}

/** Reset the previous round disposition of the round buffer:Express number and inheritance rules,lestcallSquaretoforononewheelConclusionByemptydisappear. */
function inheritNote(n: number): string {
  return n === 0 ? '' : `Disposed of in the last round ${n} Articles are temporarily stored to be inherited:Correspondmoduleheavynewwrite backtime,module name,evidence location,Problem statementconsistentofDiscoveryInheritoriginalDispose,The restvoid.`
}

/** Public closeout of design-side validation tools:whole batch at once design: Submit(Final decision 7),failedReturn「Placed but not submitted". */
function finishDesignCommit(
  bookRoot: string,
  writtenPaths: readonly string[],
  args: Record<string, unknown>,
  defaultSummary: string,
  chapterScope: number | null,
  sessionContext?: ToolExecContext,
): DesignCommitResult {
  const batch = Array.isArray(args['BatchFile']) ? (args['BatchFile'] as unknown[]).map((v) => String(v).trim()).filter((v) => v !== '') : []
  const commit = commitConfirmed({
    bookRoot,
    paths: [...writtenPaths, ...batch],
    prefix: 'design',
    summary: args['summary'] !== undefined ? String(args['summary']).trim() : defaultSummary,
    ...(chapterScope === null ? {} : { chapterScope }),
    provenance: provenanceOf(sessionContext, [...writtenPaths, ...batch]),
  })
  return designCommitResult(commit, defaultSummary, args, sessionContext)
}
