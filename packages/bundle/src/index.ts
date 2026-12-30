/**
 * workbench bundle(Wiringentrance).
 *
 * OKforregulationsgrid:README.md(Products),docs/book-format.md(Format),docs/development.md(Engineering).
 *
 * coreFunction:
 * - Installation:Scope of work registration + Study scaffolding(workspace)
 * - bookshelf scan(bookshelf)
 * - Bookshelf overviewInject,choosebookToolsreturncomplexbook warehouseCurrent situation(status-context,N4 true sourceDerivation)
 * - Current book path analysis(paths)
 * - File access control(gates,N5 Take back gateWriteDraft,N10 ask Strategy)
 * - Lord Agent persona hangload(N6: Only install the master Agent,passedfilter subagent)
 *
 * Depend onhostnoodles(All scripturesnarrow statementconsumption,guard againstStoplockdead rowhim dsh checkout):
 *   systemPrompt(scoped context/section),workspaceRegistry,agents,agent/created,
 *   tools/pre-execute.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { ToolCallParent, ToolExecutionToken, ToolHostTarget, ToolRuntime } from '@deepseek-ai/dsh-tools'
import z from '@deepseek-ai/schemastery'
import { attachFileGateToAgent } from './gates'
import { attachDraftLengthFeedbackToAgent } from './draft-length-feedback'
import { attachWorkerPolicyToAgent } from './worker-policy'
import { acceptWritingTask, attachWritingDelegationToAgent, discardWritingTask, installingWritingRole, noteWritingCreation } from './writing-delegation'
import { isMainAgent, isWritingAgent, writingCapabilityOf, type WritingCapability } from './agent-mode'
import { uniqueBookRoot, scanBooks } from './bookshelf'
import { attachStatusToAgent, type SystemPromptLike } from './status-context'
import { canonicalizePath, isFullyQualifiedPath, isInsidePath } from '@webnovel/core'
import { attachPersonaToAgent, type AgentCtxLike } from './persona'
import { createNovelTools, type NovelToolDefinition, type ToolExecContext, type AgentLike } from './novel-tools'
import type { AskFn, EmbeddingProvider } from '@webnovel/core'
import { EditorRequestHub } from './study/editor-requests'
import { attachStudyWeb, notifySaved } from './study/web'
import { sessionWorkspaceDirectory } from './session-workspace'
import { StudyService } from './study/service'
import { createNativeWriteBridge, nativeToolRuntime, trustedWriteRuntime } from './native-write'
export { nativeToolRuntime } from './native-write'
export { mountWritingPtcRoot } from './host-tools'
import type { HostToolStep } from './host-tools'
import { BookIndexManager } from './indexing/manager'
import type { SceneProvider, RerankingProvider } from '@webnovel/core'
import { indexFailureMessage } from './indexing/notifications'
import { ReferenceHost } from './reference/host'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type { LlmRuntime } from '@deepseek-ai/dsh-llm'
import type { SettingsForms } from '@deepseek-ai/dsh-settings'
import { createIndexAutoPreference } from './preferences-host'
import {
  DEFAULT_WEBNOVEL_PREFERENCES,
  GRAPH_PERSPECTIVES,
  VISUAL_MODES,
  WEBNOVEL_SETTINGS_NAMESPACE,
  hasExplicitAutoIndex,
  normalizeWebnovelPreferences,
  validateWebnovelPreferences,
  type WebnovelPreferencesInput,
} from './preferences'

export const name = 'webnovel-bundle'
export { NOVEL_TOOL_NAMES, NOVEL_CONDITIONAL_TOOL_NAMES, NOVEL_PRODUCTION_TOOL_NAMES } from './tool-catalog'
export {
  WEBNOVEL_SETTINGS_NAMESPACE,
  DEFAULT_WEBNOVEL_PREFERENCES,
  normalizeWebnovelPreferences,
  hasExplicitAutoIndex,
  type WebnovelPreferences,
  type WebnovelPreferencesInput,
  type VisualMode,
  type GraphPerspective,
} from './preferences'

export const PreferenceSchema: z<WebnovelPreferencesInput> = z.object({
  autoIndexOnCommit: z.boolean().description('Search · Automatically update finalized index after submission'),
  showVisualTab: z.boolean().default(DEFAULT_WEBNOVEL_PREFERENCES.showVisualTab).description('Visualization · Conversation area label'),
  showLayoutSwap: z.boolean().default(DEFAULT_WEBNOVEL_PREFERENCES.showLayoutSwap).description('workbench · Layout swap buttons'),
  showIndexGuideCard: z.boolean().default(DEFAULT_WEBNOVEL_PREFERENCES.showIndexGuideCard).description('Search index · Boot page card'),
  defaultVisualMode: z.union([...VISUAL_MODES]).default(DEFAULT_WEBNOVEL_PREFERENCES.defaultVisualMode).description('Visualization · Default subview'),
  defaultGraphPerspective: z.union([...GRAPH_PERSPECTIVES]).default(DEFAULT_WEBNOVEL_PREFERENCES.defaultGraphPerspective).description('Character relationship · Default perspective'),
  defaultGraphShowUnknown: z.boolean().default(DEFAULT_WEBNOVEL_PREFERENCES.defaultGraphShowUnknown).description('Character relationship · Display time is not marked'),
  defaultGraphShowPlans: z.boolean().default(DEFAULT_WEBNOVEL_PREFERENCES.defaultGraphShowPlans).description('Character relationship · include plans'),
})
export const Config = PreferenceSchema.volatile()

/**
 * Keep existing Host ExportofCompatibility;Skillsscriptfromindependent lib/cli.js LoadSamerealize.
 */
export { runChecksCli } from './scripts/deterministic-checks'
export { draftLengthCli } from './scripts/draft-length-cli'
/** impact analysis/Material preparation/Finalization and preparation/Minimal export script CLI Ability(R21 cutting):Just count but don't write,thinentranceby lib call. */
export { analyzeImpactCli } from './scripts/impact-cli'
export { materialsCli } from './scripts/materials-cli'
export { packCli } from './scripts/pack-cli'
export { exportCli } from './scripts/export-cli'
/** volume summary candidate script CLI Ability(Task21, Piece one):Just count but don't write,thinentranceby lib call. */
export { volumeSummaryCli } from './scripts/volume-summary-cli'
export { threadSnapshotCli } from './scripts/thread-snapshot-cli'

/**
 * work scope root(Installationafterby workspace.ts save);Not installedfor undefined.
 *
 * audit B5:thisportionStatusoriginalfirstYestwoanakedmodulelevel variable,onlyincreaseNominus -- apply recognizeArriveofafteracrossUninstallsurvive,
 * UninstallAgainReinstallWillinheritanceononewheelofvalue,hostChangeGot itScope of workalsorecognizeNoArrivenewof;and `root` with `isFallback`
 * ofconsistentsexDamncallpointofStatement ordermaintain.nowinreceiveintooneStatusobjectaddonegroupexplicitOperation:writeonly
 * registerWorkspaceRoot / registerFallbackRoot,Clearonly resetWorkspaceRoot,
 * Uninstalled by apply of effect hand back(releaseWorkspaceRoot).
 *
 * isFallback markofPurpose:headless The bottom line cwd must be able to be workspaceRegistry The truth value coverage of --
 * registry If later than apply ready(web profile Download it depends on storageDomain / sessionPersistence),
 * First to occupy a seat cwd NocanputScope of workpermanently crucified.
 */
interface WorkspaceRootState {
  root: string | undefined
  /** without realpath Expandoforiginalworkspaceroot(supplyPhysicsDirectoryVerifyinStandardizeofbeforeIdentify redirects). */
  rawRoot: string | undefined
  /** Is the current value just headless Keep everything in mind(process cwd),can be registry TruevalueCover. */
  isFallback: boolean
  /** realtimeworkspaceRegistertableQuote:saveintime buttonNeedreadcurrentLordDirectory,FollowworkspaceDelete/rearrangeThat istimeTake effect. */
  registry: WorkspaceRegistryLike | undefined
}

const workspaceRootState: WorkspaceRootState = { root: undefined, rawRoot: undefined, isFallback: false, registry: undefined }

export function currentWorkspaceRoot(): string | undefined {
  if (workspaceRootState.registry !== undefined) {
    const live = liveWorkspaceMainDirectory(workspaceRootState.registry)
    if (live !== undefined) {
      workspaceRootState.root = undefined
      workspaceRootState.rawRoot = undefined
      workspaceRootState.isFallback = false
      return canonicalizePath(live)
    }
    if (!workspaceRootState.isFallback) return undefined
  }
  return workspaceRootState.root
}

/** claimScope of workTruevalue(explicitpath);CoverKeep everything in mindvalueandLift the realitytimeRegistertable binding. */
export function registerWorkspaceRoot(root: string): void {
  workspaceRootState.registry = undefined
  workspaceRootState.rawRoot = root
  workspaceRootState.root = canonicalizePath(root)
  workspaceRootState.isFallback = false
}

/** claim headless Keep everything in mindvalue(process cwd);markforcan beTruevalueCover. */
function registerFallbackRoot(root: string): void {
  workspaceRootState.rawRoot = root
  workspaceRootState.root = canonicalizePath(root)
  workspaceRootState.isFallback = true
}

/** clearEmpty working range(Uninstallwithtestshareofonlyoneresetentrance). */
export function resetWorkspaceRoot(): void {
  workspaceRootState.registry = undefined
  workspaceRootState.root = undefined
  workspaceRootState.rawRoot = undefined
  workspaceRootState.isFallback = false
}

/** hand backScope of work(only ifstillThis round of recognitionArriveofThatoneportion,avoid stepping onhimpeopleafterwriteofvalue). */
function releaseWorkspaceRoot(claimed: string | undefined): void {
  if (claimed !== undefined && workspaceRootState.root === claimed) {
    workspaceRootState.root = undefined
    workspaceRootState.rawRoot = undefined
    workspaceRootState.isFallback = false
  }
}

/** LiftcurrentbindingofrealtimeworkspaceRegistertableQuote(only ifstillBinding this roundofrealExample). */
function releaseWorkspaceRegistry(registry: WorkspaceRegistryLike | undefined): void {
  if (registry !== undefined && workspaceRootState.registry === registry) {
    workspaceRootState.registry = undefined
  }
}

/**
 * narrowtakehostDynamicservice.
 *
 * twotakeAll laws are requiredgo:cordis mix services into ctx onofPropertiesaccessor(`ctx.tools`),
 * And `ctx.get(name)` Yes reflect provided"Go aroundpassed inject request"ofreadlaw
 * (cordis reflect.d.ts:115).inject callback received scope Yes Context,Propertiesreadlaw
 * onedeterminedAvailable;`get` ruleinparthostsurfaceabsent.RenoneArticletakeArriveThat isCalculatetakeArrive,twoallNonerule fail-open.
 */
function ctxGet<T>(ctx: Context, name: string): T | undefined {
  const read = (ctx as { get?: (n: string) => unknown }).get
  if (typeof read === 'function') {
    try {
      const value = read.call(ctx, name) as T | undefined
      if (value !== undefined) return value
    } catch { /* Not injectedofserviceNocanusePropertiesvisit,OtherwiseCan throw without inject. */ }
  }
  try {
    const direct = (ctx as unknown as Record<string, unknown>)[name]
    return direct === undefined ? undefined : direct as T
  } catch { return undefined }
}

/** narrow host noodles:onlyconsumption on(eventSubscribe),avoid cordis Yes keyof Events ofTypeconstraint. */
interface NarrowHost {
  on?: (event: string, listener: (...args: never[]) => unknown) => unknown
}

/**
 * Depend on reactivitynoodles(audit B6).
 *
 * `ctx.get()` in apply momentTake onlyonceSnapshot:`workspaceRegistry` in its necessary dependencies
 * (storageDomain / sessionPersistence)Not readytimekeep pending,ThatonecarvetakeArrive undefined
 * convenientforeverNoTry again.`ctx.inject(deps, setup)` is a continuing contract--Run as soon as dependencies appear setup,disappearThat is
 * goactivate,RightYesthisinsidewantofSemantics(cordis registry.d.ts:185).
 */
interface ReactiveHost {
  inject?: (deps: readonly string[], setup: (scope: unknown) => void) => unknown
  effect?: (execute: () => unknown, label?: string) => unknown
}

/**
 * Declare dependencies and run when they are ready setup;None inject return when surface `ctx.get` Snapshot(fail-open).
 * reactive=YesNogoreactionpath(inject The surface existence is true,That isconvenientDepend onNot ready yet--
 * at this momentSnapshotKeep everything in mindNot allowedRun again,OtherwisewillReactionpathAlreadyclaimofvaluewash away);fiber=inject of
 * Fiber handle(dsh Align batches at runtime:saveandInclusionin step of effect disposer--Uninstall
 * Withdraw firstitselfproduct,Again dispose Inject fiber,explicitDisconnectcontinuing contract).fake host inject Yes
 * Return undefined,thistime reactive still true,fiber for undefined.
 */
interface FiberLike {
  dispose?(): unknown | Promise<unknown>
}

function withServices(
  ctx: Context,
  deps: readonly string[],
  setup: (scope: Context) => void,
): { reactive: boolean; fiber?: FiberLike } {
  const host = ctx as unknown as ReactiveHost
  if (typeof host.inject !== 'function') return { reactive: false }
  try {
    const fiber = host.inject(deps, (scope) => { setup((scope ?? ctx) as Context) })
    return {
      reactive: true,
      fiber: typeof fiber === 'object' && fiber !== null ? (fiber as FiberLike) : undefined,
    }
  } catch {
    return { reactive: false }
  }
}

/** Register one-step installation as rollable effect;None effect Surface timedirectexecute(fail-open). */
function step(ctx: Context, label: string, execute: () => void | (() => void)): void {
  const host = ctx as unknown as ReactiveHost
  if (typeof host.effect !== 'function') {
    execute()
    return
  }
  host.effect(() => {
    const undo = execute()
    return typeof undo === 'function' ? undo : () => {}
  }, label)
}

/** explicit bookid → shucanggen(Nonesessionondowntextofoverall situationKeep everything in mind). */
export function bookRootOfBookId(bookId: string): string | undefined {
  const root = currentWorkspaceRoot()
  if (root === undefined) return undefined
  return uniqueBookRoot(root, bookId)
}

/**
 * sessionAttachedworkspaceofroot(D10 Correction,2026-09-05):web hostRegistertableYesYesMuchArticle(AuthorofOthersworkspace),
 * overall situationclaim「RegistertableNo.oneArticle"WillwithhostsessionAttachedworkspacedecoupling--ToolsparseNoArrivebook,access controlBe wrongroot.
 */
export function agentWorkspaceRoot(agent: AgentLike | undefined): string | undefined {
  const cwd = sessionWorkspaceDirectory(agent)
  // dsh Align batches at runtime(2026-09-06):session cwd canonical ization--Alias path/Drive letter case/
  // `\\?\` formwithFollow-upaccess control,bookshelf scansharesamecompareform.
  if (typeof cwd === 'string' && cwd !== '') {
    return isFullyQualifiedPath(cwd) ? canonicalizePath(cwd) : undefined
  }
  return currentWorkspaceRoot()
}

/** session root → book warehouse(presssessionparse;Nonesessiongooverall situationKeep everything in mind). */
export function bookRootOfBookIdFor(bookId: string, agent: AgentLike | undefined): string | undefined {
  const root = agentWorkspaceRoot(agent)
  if (root === undefined) return undefined
  return uniqueBookRoot(root, bookId)
}

/** Sub-path determination(dsh Align batches at runtime:canonical Compare after transformation,junction/The drive letter case alias is no longer misjudged). */
function inside(root: string, target: string): boolean {
  return isInsidePath(root, target)
}

interface WorkspaceEnvironmentResourceLike { readonly kind: string; readonly path: string }
interface WorkspaceEnvironmentLike { readonly resources: ReadonlyArray<WorkspaceEnvironmentResourceLike> }
interface WorkspaceLike { readonly defaultEnvironmentId: string }
interface WorkspaceRegistryLike {
  readonly list: () => ReadonlyArray<WorkspaceLike>
  readonly environments?: {
    readonly mainDirectory?: (id: string) => string
    readonly get?: (id: string) => WorkspaceEnvironmentLike | undefined
  }
}

/** read DSH 0.4 workspaceDefaultenvironmentofLordDirectory(onlygo environments.mainDirectory,NosinceOKinferred informationsourceorder). */
function workspaceMainDirectory(
  registry: WorkspaceRegistryLike | undefined,
  workspace: WorkspaceLike | undefined,
): string | undefined {
  const envId = workspace?.defaultEnvironmentId
  if (typeof envId !== 'string' || envId === '') return undefined
  const envs = registry?.environments
  if (typeof envs?.mainDirectory !== 'function') return undefined
  try {
    const dir = envs.mainDirectory(envId)
    return typeof dir === 'string' && dir !== '' ? dir : undefined
  } catch {
    return undefined
  }
}

/** Press current workspaceRegistry realtimereadfirstAvailableworkspaceofLordDirectory. */
function liveWorkspaceMainDirectory(registry: WorkspaceRegistryLike | undefined): string | undefined {
  if (typeof registry?.list !== 'function') return undefined
  let existing: ReadonlyArray<WorkspaceLike> = []
  try {
    existing = registry.list()
  } catch {
    return undefined
  }
  for (const workspace of existing) {
    const dir = workspaceMainDirectory(registry, workspace)
    if (dir !== undefined) return dir
  }
  return undefined
}

/** VerifyDirectoryYesNoforNot yetBeheavypoint tooftruePhysicsDirectory(Alignment DSH session-environment/src/directories.ts). */
function isDirectPhysicalDirectory(target: string): boolean {
  if (!path.isAbsolute(target)) return false
  try {
    const resolved = path.resolve(target)
    const stat = fs.lstatSync(resolved)
    if (!stat.isDirectory() || stat.isSymbolicLink()) return false
    const real = fs.realpathSync.native(resolved)
    if (process.platform !== 'win32') return real === resolved
    if (real.toLowerCase() === resolved.toLowerCase()) return true
    // Windows 8.3 shortpath(Such as CI temporary directory RUNNER~1)Noheavypoint to;layer by layerConfirmNonesymbolNo.link/junction andNot yetacross volumesorchangelayer depth.
    const resolvedRoot = path.parse(resolved).root
    const realRoot = path.parse(real).root
    if (resolvedRoot.toLowerCase() !== realRoot.toLowerCase()) return false
    const resolvedParts = resolved.slice(resolvedRoot.length).split(path.sep).filter(Boolean)
    const realParts = real.slice(realRoot.length).split(path.sep).filter(Boolean)
    if (resolvedParts.length !== realParts.length) return false
    let current = resolved
    while (current.length > resolvedRoot.length) {
      if (fs.lstatSync(current).isSymbolicLink()) return false
      const parent = path.dirname(current)
      if (parent === current) break
      current = parent
    }
    return true
  } catch {
    return false
  }
}

/** collect DSH 0.4 placeYesAlreadyRegisterworkspaceDefaultenvironmentinAlllocalDirectoryCapitalsource(CoverMuchDirectoryworkspace). */
function workspaceDirectories(registry: WorkspaceRegistryLike | undefined, options?: { readonly physicalOnly?: boolean }): string[] {
  if (typeof registry?.list !== 'function') return []
  let workspaces: ReadonlyArray<WorkspaceLike> = []
  try {
    workspaces = registry.list()
  } catch {
    return []
  }
  const dirs = new Set<string>()
  const accept = (dir: string): void => {
    if (options?.physicalOnly && !isDirectPhysicalDirectory(dir)) return
    dirs.add(dir)
  }
  for (const workspace of workspaces) {
    const envId = workspace?.defaultEnvironmentId
    if (typeof envId !== 'string' || envId === '') continue
    const main = workspaceMainDirectory(registry, workspace)
    if (main !== undefined) accept(main)
    try {
      const env = registry.environments?.get?.(envId)
      if (env && Array.isArray(env.resources)) {
        for (const resource of env.resources) {
          if (resource?.kind === 'dir' && typeof resource.path === 'string' && resource.path !== '') {
            accept(resource.path)
          }
        }
      }
    } catch { /* fall through */ }
  }
  return [...dirs]
}

/**
 * binding realtimeworkspaceRegistertable(onlyoneSourceYes workspaceRegistry -- Do not cacheinitialLordDirectory).
 * Yesreentrant:Dependency arrives latertimebinding realtimeQuoteandCover headless cwd Keep everything in mind.
 */
function bindWorkspaceRegistry(
  registry: WorkspaceRegistryLike | undefined,
): WorkspaceRegistryLike | undefined {
  if (registry === undefined) return undefined
  if (workspaceRootState.registry !== undefined && workspaceRootState.registry !== registry) return undefined
  if (workspaceRootState.registry === undefined && workspaceRootState.root !== undefined && !workspaceRootState.isFallback) return undefined
  workspaceRootState.registry = registry
  if (liveWorkspaceMainDirectory(registry) !== undefined) {
    workspaceRootState.root = undefined
    workspaceRootState.rawRoot = undefined
    workspaceRootState.isFallback = false
  }
  return registry
}

/**
 * returnprocess workDirectoryasScope of work(headless Keep everything in mind).
 *
 * only in workspaceRegistry absentused when:theserviceonly dsh-host-apiproxy / dsh-web-app Depend on,
 * headless profile don't install it.takeArriveDirectoryThat isclaim,with registry Path sharing releaseWorkspaceRoot hand back.
 */
function claimProcessCwd(): string | undefined {
  if (currentWorkspaceRoot() !== undefined) return undefined
  let cwd: string
  try {
    cwd = process.cwd()
  } catch {
    return undefined
  }
  if (cwd === '') return undefined
  registerFallbackRoot(cwd)
  return currentWorkspaceRoot()
}

/** Visible within tool execution agent ctx narrowreadnoodles:opportunistic readgo `ctx.get`(B6;Propertiesvisitin
 *  Not declared inject of ctx onCan throw「cannot get property without inject"). */
function agentCtxGet<T>(agent: AgentLike | undefined, name: string): T | undefined {
  const agentCtx = agent?.ctx as unknown as Record<string, unknown> | undefined
  if (agentCtx === undefined) return undefined
  const get = agentCtx['get']
  if (typeof get === 'function') {
    try { return get.call(agentCtx, name) as T } catch { return undefined }
  }
  const direct = agentCtx[name]
  return direct === undefined ? undefined : direct as T
}

/** dsh ToolRunContext to narrow projection ToolExecContext offullFieldpass-through(Align batches at runtime). */
interface DshToolExec {
  readonly toolStep?: HostToolStep
  readonly agent?: unknown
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

function toExecContext(exec: DshToolExec): ToolExecContext {
  return {
    ...(exec.toolStep === undefined ? {} : { toolStep: exec.toolStep }),
    agent: exec.agent as unknown as AgentLike | undefined,
    name: exec.name,
    arguments: exec.arguments,
    callId: exec.callId,
    rootCallId: exec.rootCallId,
    token: exec.token,
    parent: exec.parent,
    ...(exec.host === undefined ? {} : { host: exec.host }),
    signal: exec.signal,
    deferContext: exec.deferContext?.bind(exec),
    concludeTurn: exec.concludeTurn?.bind(exec),
  }
}

export function apply(ctx: Context, entry?: ReturnType<typeof Config> | WebnovelPreferencesInput) {
  ctx.logger.info('workbenchplug-inAlreadyLoad(webnovel bundle)')
  // DefaultinquarantineondowntextinsideRestart,eventArriveNoGot ithost;byhostserviceonof refresh RecalculateAlreadysession.
  let refreshInstalledAgents = async (): Promise<void> => {}
  const writingHost = {
    active: true as const,
    refresh(): Promise<void> { return refreshInstalledAgents() },
  }
  if (typeof ctx.provide === 'function') ctx.provide('webnovelHost', writingHost)
  // per session agent InstallationStatuswithToolsRegisterproduct(effect Yesreturnroll:undo clearempty).
  const installedAgents = new Map<string, AgentLike>()
  const installedModes = new Map<string, WritingCapability | undefined>()
  const installedRoles = new Map<string, ReturnType<typeof installingWritingRole>>()
  const agentToolOffs = new Map<string, Array<() => void>>()
  const agentRestrictOffs = new Map<string, () => void>()
  let toolKit: { defs: NovelToolDefinition[]; askFn: AskFn | undefined } | undefined
  let nativeBridge: ReturnType<typeof createNativeWriteBridge> | undefined
  const referenceHost = new ReferenceHost({
    fs: agent => agentCtxGet<FileSystem>(agent, 'fs'),
    llm: agent => agentCtxGet<LlmRuntime>(agent, 'llm'),
    settings: agent => agentCtxGet<SettingsForms>(agent, 'settings'),
  })
  step(ctx, 'webnovel:reference', () => {
    const off = typeof ctx.on === 'function' ? ctx.on('llm/adapters-updated', () => referenceHost.changed()) : undefined
    return () => { if (typeof off === 'function') off(); referenceHost.close() }
  })
  const readRawPreferences = (): unknown => {
    if (entry && typeof (entry as { get?: unknown }).get === 'function') {
      try {
        const current = (entry as { get(): unknown }).get()
        if (hasExplicitAutoIndex(current)) return current
      } catch { /* fall through */ }
    } else if (hasExplicitAutoIndex(entry)) {
      return entry
    }
    return undefined
  }
  const autoPreference = createIndexAutoPreference(() => ctxGet<SettingsForms>(ctx, 'settings'), readRawPreferences)
  const indexing = new BookIndexManager({
    getProvider: () => {
      const service = typeof ctx.get === 'function' ? ctx.get('embeddings') as { current(): EmbeddingProvider | undefined } | undefined : undefined
      return service?.current()
    },
    getSceneProvider: () => (typeof ctx.get === 'function' ? ctx.get('sceneSegmentation') as { current(): SceneProvider | undefined } | undefined : undefined)?.current(),
    getGraphProvider: () => (typeof ctx.get === 'function' ? ctx.get('graphExtraction') as { current(): import('@webnovel/core').GraphModelProvider | undefined } | undefined : undefined)?.current(),
    autoPreference,
    workspaces: () => {
      const registry = ctxGet<WorkspaceRegistryLike>(ctx, 'workspaceRegistry')
      return [...new Set([
        ...workspaceDirectories(registry, { physicalOnly: true }),
        ...[...installedAgents.values()]
          .filter(agent => isMainAgent(agent) && isWritingAgent(agent))
          .flatMap(agent => {
            const raw = sessionWorkspaceDirectory(agent)
            if (typeof raw === 'string' && raw !== '') {
              return isDirectPhysicalDirectory(raw) ? [canonicalizePath(raw)] : []
            }
            const rawFallback = workspaceRootState.registry !== undefined
              ? liveWorkspaceMainDirectory(workspaceRootState.registry)
              : workspaceRootState.rawRoot
            return rawFallback && isDirectPhysicalDirectory(rawFallback) ? [canonicalizePath(rawFallback)] : []
          }),
      ])]
    },
    notify: (book, notice) => {
      const registry = typeof ctx.get === 'function' ? ctx.get('agents') as { get(id: string): AgentLike | undefined } | undefined : undefined
      const agent = notice.sessionId === undefined ? undefined : registry?.get(notice.sessionId)
      if (!agent || !isMainAgent(agent) || !isWritingAgent(agent) || !agent.session?.header || typeof (agent as { followup?: unknown }).followup !== 'function') return false
      if (bookRootOfBookIdFor(book.bookId, agent) !== book.root) return false
      return notifySaved(agent as Parameters<typeof notifySaved>[0], indexFailureMessage(book, notice)).notification === 'delivered'
    },
  })
  step(ctx, 'webnovel:indexing', () => () => indexing.close())
  step(ctx, 'webnovel:preferences', () => {
    const host = ctx as unknown as NarrowHost
    const offs: Array<() => void> = []
    if (typeof host.on === 'function') {
      const offValidate = host.on('internal/config', ((fiber: unknown, next: () => unknown) => {
        const raw = next()
        if (fiber === (ctx as { fiber?: unknown }).fiber) validateWebnovelPreferences(raw)
        return raw
      }) as never)
      if (typeof offValidate === 'function') offs.push(offValidate as () => void)
      const offVolatile = host.on('loader/volatile-update', (() => {
        void indexing.refresh()
      }) as never)
      if (typeof offVolatile === 'function') offs.push(offVolatile as () => void)
      const offDoc = host.on('settings/document-updated', ((ns: unknown) => {
        if (ns === WEBNOVEL_SETTINGS_NAMESPACE) void indexing.refresh()
      }) as never)
      if (typeof offDoc === 'function') offs.push(offDoc as () => void)
    }
    const settingsReg = withServices(ctx, ['settings'], (scope) => {
      const settings = ctxGet<{ configure?: (presentation: { auto: boolean }, owner?: unknown) => () => void }>(scope, 'settings')
      if (typeof settings?.configure !== 'function') return
      step(scope, 'webnovel:settings-presentation', () => {
        try {
          return settings.configure!({ auto: false }, (ctx as { fiber?: unknown }).fiber)
        } catch {
          return undefined
        }
      })
    })
    return () => {
      for (const off of offs.reverse()) off()
      void settingsReg.fiber?.dispose?.()
    }
  })
  const editorRequests = new EditorRequestHub()
  attachStudyWeb(ctx, indexing, editorRequests)

  /** readytimebuildonceToolsset(Judgment channeltakesincehost userQuestions;missingrule askFn undefined,
   *  precipitation fail-closed--ruling 14).Depend onappearby inject Reactiondrive. */
  function ensureToolKit(scope: Context): void {
    if (toolKit !== undefined) return
    const questions = ctxGet<{ readonly ask?: AskFn }>(scope, 'userQuestions')
    const askFn = typeof questions?.ask === 'function' ? questions.ask.bind(questions) : undefined
    const runtime = ctxGet<ToolRuntime>(scope, 'tools')
    let bridgeRef: ReturnType<typeof createNativeWriteBridge> | undefined
    nativeBridge = runtime !== undefined && typeof runtime.execute === 'function'
      ? (bridgeRef = createNativeWriteBridge(trustedWriteRuntime(scope, input =>
          bridgeRef?.allows(input) === true && input.agent !== undefined
          && isMainAgent(input.agent as AgentLike) && isWritingAgent(input.agent as AgentLike))))
      : undefined
    const bridge = nativeBridge
    step(scope, 'native-write', () => () => { bridge?.dispose() })
    toolKit = {
      askFn,
      defs: createNovelTools({
        referenceHost,
        workspaceRoot: (agent) => agentWorkspaceRoot(agent),
        bookRootOfBookId: (bookId, agent) => bookRootOfBookIdFor(bookId, agent),
        askFn,
        nativeWrite: bridge?.write,
        // test/Walkthrough special tools(seed placeholder design)Only register when explicitly enabled,The author environment cannot be seen
        testTools: process.env['WEBNOVEL_TEST_TOOLS'] === '1',
        editorRequests,
        embeddingProvider: agent => agent === undefined ? undefined : agentCtxGet<{ current(): EmbeddingProvider | undefined }>(agent, 'embeddings')?.current(),
        rerankingProvider: agent => agent === undefined ? undefined : agentCtxGet<{ current(): RerankingProvider | undefined }>(agent, 'reranking')?.current(),
        indexManage: (bookId, action, agent, chapter) => {
          const workspace = agentWorkspaceRoot(agent)
          if (!workspace) throw new Error('The current main session has no valid working scope')
          const book = new StudyService(workspace).indexBook('book:' + bookId)
          return action === 'status' ? indexing.status(book) : indexing.control(book, action, agent.session?.header?.id ?? agent.id, chapter)
        },
      }),
    }
  }

  /** Lord Agent scoped Register(E1/E2 Drop the code):by agent of scope layerRegister,Yesthe agent
   *  withitsafterGenerationYessee,brother agent invisible;off take in agentToolOffs Followplug-inUninstallCancel. */
  function registerToolsInto(agent: AgentLike): boolean {
    if (!isWritingAgent(agent)) return false
    if (toolKit === undefined) return false
    if (agentToolOffs.has(agent.id)) return true
    const registry = agentCtxGet<ToolRuntime>(agent, 'tools')
    if (registry === undefined || typeof registry.register !== 'function') return false
    const offs: Array<() => void> = []
    for (const tool of toolKit.defs) {
      const off = registry.register({
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
        output: tool.output,
        execute: async (args, exec) => tool.execute(args as Record<string, unknown>, toExecContext(exec)),
      })
      if (typeof off === 'function') offs.push(off)
    }
    agentToolOffs.set(agent.id, offs)
    ctx.logger.info(`[webnovel-bundle] Alreadyformaster control(${agent.id})scoped Register ${toolKit.defs.length} business tools${toolKit.askFn === undefined ? '(The ruling channel is missing and the final precipitation is unavailable)' : ''}.`)
    return true
  }

  /** Undo all scoped Register with restrict(Idempotent;Repeat off Yes cordis Yes no-op). */
  function disposeAllAgentTools(): void {
    for (const offs of agentToolOffs.values()) {
      for (const off of offs.reverse()) { try { off() } catch { /* idempotent cleanup */ } }
    }
    agentToolOffs.clear()
    for (const off of agentRestrictOffs.values()) { try { off() } catch { /* idempotent cleanup */ } }
    agentRestrictOffs.clear()
  }

  /** son Agent restrict(E2):deny The list must be Agent currentYesseenoodlesofAlreadyknowname,
   *  When the tool has not yet been registered to the ancestor layer restrict Can throw「unknownname"--Return at this time false,
   *  byNo.threestep reactiondriveinTool surfacereadyafterrehang(registerAllInstalled tail). */
  function restrictNovelToolsInto(agent: AgentLike): boolean {
    if (!isWritingAgent(agent) && installingWritingRole(agent) === undefined) return false
    if (toolKit === undefined) return false
    if (agentRestrictOffs.has(agent.id)) return true
    const tools = agentCtxGet<{ restrict?: (filter: { deny?: readonly string[] }) => () => void }>(agent, 'tools')
    if (typeof tools?.restrict !== 'function') return false
    try {
      // deny Get the actual registration set:Walk through the same pair of test tools that are opened Agent invisible,Unregistered names will not be included in the list
      const offRestrict = tools.restrict({ deny: toolKit.defs.map((tool) => tool.name) })
      if (typeof offRestrict === 'function') agentRestrictOffs.set(agent.id, offRestrict)
      return true
    } catch (err) {
      ctx.logger.warn(`[webnovel-bundle] subagent tools restrict temporarilyNoYeshang(${agent.id}):${err instanceof Error ? err.message : String(err)}`)
      return false
    }
  }

  // first step:claimScope of work.by inject statement rather than apply snapshot of time(audit B6)--
  // workspaceRegistry in its necessary dependencies(storageDomain / sessionPersistence)Not availabletimekeep
  // pending,SnapshotThatonecarvetakeArrive undefined convenientforeverNoTry again,Scope of workJust foreverfarrecognizeNoArrive(dsh
  // workspace.zh.md It is stated clearly that "lastingizationthisoneDepend onNot availabletimeplug-inkeep pending,instead ofputThis kind ofNot available
  // Mistaken foremptyhistory").
  step(ctx, 'webnovel:workspace-root', () => {
    let claimedFallback: string | undefined
    let boundRegistry: WorkspaceRegistryLike | undefined
    const reg = withServices(ctx, ['workspaceRegistry'], (scope) => {
      step(scope, 'webnovel:workspace-generation', () => {
        const generation = bindWorkspaceRegistry(ctxGet(scope, 'workspaceRegistry'))
        if (generation !== undefined) boundRegistry = generation
        return () => { releaseWorkspaceRegistry(generation) }
      })
    })
    if (!reg.reactive) boundRegistry = bindWorkspaceRegistry(ctxGet(ctx, 'workspaceRegistry'))
    // headless Keep everything in mind:workspaceRegistry only dsh-host-apiproxy / dsh-web-app Depend on,
    // Yes web profile aloneYesservice.headless It will never appear,inject of setup never execute,
    // I don't recognize the two above. -- Work scope is always empty,The empty string returned by state injection is filtered by the assembly side,Overview Silent Absence
    // (2026-09-01 Real machine evidence).take photos dsh myself launchEnvironmentOf ofshapestatusreturnprocessDefault.
    if (currentWorkspaceRoot() === undefined) claimedFallback = claimProcessCwd()
    return () => {
      releaseWorkspaceRegistry(boundRegistry)
      releaseWorkspaceRoot(claimedFallback)
      void reg.fiber?.dispose?.()
    }
  })

  // Step 2:agent Install on demand as they appear status context withFile access control(per-agent scoped).
  // each agent All registrations include the cancellation function. attached,FollowThis step effect reverseOperationonefromhand back(audit B2).
  step(ctx, 'webnovel:agent-attach', () => {
    const host = ctx as unknown as NarrowHost
    if (typeof host.on !== 'function') return
    let open = true
    const subscriptions: Array<() => void> = []
    const attachments = new Map<string, Array<() => void | Promise<void>>>()
    const turnManagedRoots = new Map<string, readonly string[]>()
    const agentSessionKey = (agent: AgentLike): string => agent.session?.header?.id ?? agent.id
    const captureTurnRoots = (agent: AgentLike): void => {
      const live = workspaceDirectories(ctxGet<WorkspaceRegistryLike>(ctx, 'workspaceRegistry'))
      turnManagedRoots.set(agentSessionKey(agent), live)
    }
    const offPreStep = host.on('agent/pre-step', (async (payload: { readonly agent?: AgentLike; readonly step?: number }, next: () => Promise<unknown>) => {
      if (payload?.agent !== undefined && (payload.step === 1 || !turnManagedRoots.has(agentSessionKey(payload.agent)))) {
        captureTurnRoots(payload.agent)
      }
      return next()
    }) as never)
    if (typeof offPreStep === 'function') subscriptions.push(offPreStep as () => void)
    const detachJobs = new Set<Promise<void>>()
    const detachAgent = (agent: AgentLike, preserveTurnSnapshot = false): Promise<void> => {
      if (installedAgents.get(agent.id) !== agent) return Promise.resolve()
      installedAgents.delete(agent.id)
      installedModes.delete(agent.id)
      installedRoles.delete(agent.id)
      if (!preserveTurnSnapshot) turnManagedRoots.delete(agentSessionKey(agent))
      const offs = [
        ...(agentToolOffs.get(agent.id) ?? []),
        ...(attachments.get(agent.id) ?? []),
        ...(agentRestrictOffs.has(agent.id) ? [agentRestrictOffs.get(agent.id)!] : []),
      ]
      agentToolOffs.delete(agent.id)
      agentRestrictOffs.delete(agent.id)
      attachments.delete(agent.id)
      const pending: Array<Promise<unknown>> = []
      for (const off of offs.reverse()) {
        try {
          const result = off()
          if (result !== undefined && typeof (result as Promise<unknown>).then === 'function') pending.push(result as Promise<unknown>)
        } catch (err) {
          ctx.logger.warn(`[webnovel-bundle] Agent Uninstallfailed(${agent.id}):${err instanceof Error ? err.message : String(err)}`)
        }
      }
      const job = Promise.all(pending).then(() => undefined, (err: unknown) => {
        ctx.logger.warn(`[webnovel-bundle] Agent Uninstallfailed(${agent.id}):${err instanceof Error ? err.message : String(err)}`)
      })
      detachJobs.add(job)
      void job.finally(() => { detachJobs.delete(job); void indexing.refresh() })
      return job
    }
    const installFor = (agent: AgentLike, disableWriting = false): void => {
      if (!open) return
      const capability = disableWriting ? undefined : writingCapabilityOf(agent)
      const isSubagent = !isMainAgent(agent)
      const role = disableWriting || !isSubagent ? undefined : installingWritingRole(agent)
      const agentId = agent.id
      const agentCtx = agent.ctx as (Context & { readonly systemPrompt?: SystemPromptLike }) | undefined
      if (agentCtx === undefined) return
      // Idempotent:agent/created with agents.list() First time outfitYescanoverlap;UninstallReinstalltime map Alreadyclearempty.
      const previous = installedAgents.get(agentId)
      const previousMode = installedModes.get(agentId)?.mode ?? 'plain'
      const nextMode = capability?.mode ?? 'plain'
      if (previous === agent && previousMode === nextMode && installedRoles.get(agentId) === role) return
      if (previous !== undefined) void detachAgent(previous, previous === agent)
      installedAgents.set(agentId, agent)
      installedModes.set(agentId, capability)
      installedRoles.set(agentId, role)
      const attached: Array<() => void | Promise<void>> = []
      attachments.set(agentId, attached)

      // origin Yesdurableizationhistory;Service buttoncurrentliving bodyBelongdistinguishmaster controlwithbydelegatewho.
      // D10:Ben agent sessionAttachedworkspaceroot(session cwd Priority,overall situationclaimKeep everything in mind).
      const rootOf = (): string | undefined => agentWorkspaceRoot(agent)
      if (capability !== undefined && !isSubagent) {
        void indexing.refresh()
        // Lord Agent persona(lightadapt:scoped shadow deployment:persona-prefix,Nopress dsh Nativeguidelinessegment).
        // per piecehangloadindependentfault tolerance(Align batches at runtime):single piecefailedonly warn,NoinbreakInstallationsequence,Nodrag downTools/access control.
        try {
          const offPersona = attachPersonaToAgent(agentCtx as unknown as AgentCtxLike, undefined, { logger: ctx.logger })
          if (offPersona !== undefined) attached.push(offPersona)
        } catch (err) {
          ctx.logger.warn(`[webnovel-bundle] persona hangloadfailed(${agentId}):${err instanceof Error ? err.message : String(err)}`)
        }
        // Bookshelf overview--by agent.ctx hang scoped systemPrompt.context.
        try {
          const offStatus = attachStatusToAgent(agentCtx, { workspaceRoot: rootOf })
          if (offStatus !== undefined) attached.push(offStatus)
        } catch (err) {
          ctx.logger.warn(`[webnovel-bundle] state injectionhangloadfailed(${agentId}):${err instanceof Error ? err.message : String(err)}`)
        }
        // Lord Agent scoped ToolsRegister(toolKit Not readyWhenNo.threestep reactionreinstall).
        registerToolsInto(agent)
        const offDelegation = attachWritingDelegationToAgent(agent)
        if (offDelegation !== undefined) attached.push(offDelegation)
      } else if (isSubagent && (capability !== undefined || role !== undefined)) {
        // son Agent runtimeFully sealed(E2+R8,Align batches at runtime):
        // ① tools.restrict({deny}) Put it awaysmallsayToolsinheritancenoodles;NativeTool surfacebyDefaultandroleStrategy allocation;
        //    Tool surfaceNot readyWhenNo.threestep reaction complementhang;
        // ② Native subagent indelegatetimeFixedApprovalStrategy;plug-inNoAgainrewritesessionStrategy;
        // ③ userQuestions by dsh Native DELEGATED_CALLER reject,NoneNeedplug-inProcess.
        restrictNovelToolsInto(agent)
        const offWorker = role === undefined ? undefined : attachWorkerPolicyToAgent(agent, role)
        if (offWorker !== undefined) attached.push(offWorker)
      }

      if (!turnManagedRoots.has(agentSessionKey(agent))) captureTurnRoots(agent)

      // File access control(NoneOnLord Agent Still a kid Agent averagehangloadaccess control,ensurewriteborder)
      const offGate = attachFileGateToAgent(agentCtx as unknown as { readonly on?: (event: string, listener: (...args: never[]) => unknown) => unknown }, {
        trustedNativeWrite: (exec) => nativeBridge?.allows(exec) === true,
        bookRootOfId: (bookId) => {
          const root = rootOf()
          if (root === undefined) return undefined
          return uniqueBookRoot(root, bookId)
        },
        bookRootForAbs: (abs) => {
          const root = rootOf()
          if (root === undefined) return undefined
          return scanBooks(root).find((b) => inside(b.root, abs))?.root
        },
        workspaceRoot: rootOf,
        managedWorkspaces: (exec) => {
          const caller = (exec?.agent as AgentLike | undefined) ?? agent
          const roots = new Set<string>(workspaceDirectories(ctxGet<WorkspaceRegistryLike>(ctx, 'workspaceRegistry')))
          const add = (dir: string | undefined): void => {
            if (typeof dir === 'string' && dir !== '') roots.add(dir)
          }
          add(agentWorkspaceRoot(caller))
          for (const dir of turnManagedRoots.get(agentSessionKey(caller)) ?? []) add(dir)
          const parentSession = caller.session?.header?.parentSession
          if (typeof parentSession === 'string' && parentSession !== '') {
            for (const dir of turnManagedRoots.get(parentSession) ?? []) add(dir)
          }
          const policy = agentCtxGet<{ resolve(input: { session?: unknown }): { readonly workspaceRoot?: string; readonly additionalWritableRoots?: readonly string[] } }>(caller, 'sandboxPolicy')
            ?? ctxGet<{ resolve(input: { session?: unknown }): { readonly workspaceRoot?: string; readonly additionalWritableRoots?: readonly string[] } }>(ctx, 'sandboxPolicy')
          if (typeof policy?.resolve === 'function') {
            try {
              const resolved = policy.resolve({ session: caller.session })
              add(resolved.workspaceRoot)
              for (const extra of resolved.additionalWritableRoots ?? []) add(extra)
            } catch { /* illegal session cwd by resolveTarget refuse to write */ }
          }
          return [...roots]
        },
        resolveTarget: async (target, exec) => {
          const caller = exec.agent as AgentLike | undefined
          const filesystem = agentCtxGet<FileSystem>(caller, 'fs')
          if (filesystem === undefined) return undefined
          const policy = filesystem.sandboxMode === undefined ? undefined
            : agentCtxGet<{ resolve(input: { session?: unknown }): { workspaceRoot: string } }>(caller, 'sandboxPolicy')
          if (filesystem.sandboxMode !== undefined && policy === undefined) throw new Error('File sandbox policy is not ready yet')
          const directories = agentCtxGet<{ ensure(agent: unknown, signal?: AbortSignal): Promise<string> }>(caller, 'workingDirectory')
          if (directories === undefined || caller === undefined) throw new Error('DSH The working directory service is not ready yet')
          const cwd = await directories.ensure(caller, exec.signal)
          const resolved = await filesystem.resolve(target, {
            cwd, ...(exec.signal === undefined ? {} : { signal: exec.signal }),
          })
          const processPathFn = (filesystem as { processPath?: (resolvedTarget: unknown) => string }).processPath
          const candidate = typeof processPathFn === 'function'
            ? processPathFn.call(filesystem, resolved)
            : resolved.displayPath
          return isFullyQualifiedPath(candidate) ? canonicalizePath(candidate) : undefined
        },
      })
      if (offGate === undefined) ctx.logger.warn(`[webnovel-bundle] File access controlNot yethangload(${agentId}).`)
      else attached.push(offGate)
      const offLength = capability === undefined && role === undefined ? undefined : attachDraftLengthFeedbackToAgent(agentCtx as unknown as Parameters<typeof attachDraftLengthFeedbackToAgent>[0], {
        agent, workspaceRoot: rootOf, warn: message => ctx.logger.warn(message),
      })
      if (offLength !== undefined) attached.push(offLength)
    }
    refreshInstalledAgents = async () => {
      if (!open) return
      for (const agent of [...installedAgents.values()]) installFor(agent)
      await Promise.all(detachJobs)
    }

    const offCreated = host.on('agent/created', ((payload: { readonly agent?: AgentLike }) => {
      const agent = payload?.agent
      if (agent !== undefined) { noteWritingCreation(agent); installFor(agent) }
    }) as never)
    if (typeof offCreated === 'function') subscriptions.push(offCreated as () => void)
    const offTask = host.on('agent/inbox/inserted', (({ agent, message }: { agent: AgentLike; message: import('@deepseek-ai/dsh-session').UserMessage }) => {
      if (acceptWritingTask(agent, message)) installFor(agent)
    }) as never)
    if (typeof offTask === 'function') subscriptions.push(offTask as () => void)
    const offDiscard = host.on('agent/inbox/discarded', (({ agent, message }: { agent: AgentLike; message: import('@deepseek-ai/dsh-session').UserMessage }) => {
      discardWritingTask(agent, message)
    }) as never)
    if (typeof offDiscard === 'function') subscriptions.push(offDiscard as () => void)
    const offDisposed = host.on('agent/disposed', ((payload: { readonly agent?: AgentLike }) => {
      if (payload?.agent !== undefined) detachAgent(payload.agent)
    }) as never)
    if (typeof offDisposed === 'function') subscriptions.push(offDisposed as () => void)

    // First time outfit:nowYes agents(Samelikeby inject Statement,agents afterArriveAlso ablereinstall).
    const attachExisting = (scope: Context): void => {
      const agents = ctxGet<{ readonly list: () => ReadonlyArray<unknown> }>(scope, 'agents')
      if (agents === undefined) return
      for (const a of agents.list() as ReadonlyArray<AgentLike>) installFor(a)
    }
    const offPreset = host.on('agent-preset/selected', ((sessionId: string) => {
      for (const agent of [...installedAgents.values()]) {
        if (agent.id === sessionId || agent.session?.header?.id === sessionId) installFor(agent)
      }
    }) as never)
    if (typeof offPreset === 'function') subscriptions.push(() => offPreset())
    const presetReg = withServices(ctx, ['agentPresets'], scope => {
      attachExisting(scope)
      step(scope, 'webnovel:preset-generation', () => () => {
        for (const agent of [...installedAgents.values()]) installFor(agent, true)
      })
    })
    const agentsReg = withServices(ctx, ['agents'], attachExisting)
    if (!agentsReg.reactive) attachExisting(ctx)

    return async () => {
      open = false
      refreshInstalledAgents = async () => {}
      for (const off of subscriptions.reverse()) off()
      await Promise.all([...installedAgents.values()].map(agent => detachAgent(agent)))
      await Promise.all(detachJobs)
      disposeAllAgentTools()
      await agentsReg.fiber?.dispose?.()
      await presetReg.fiber?.dispose?.()
    }
  })

  // No.threestep:smallsayToolssetbuild+Lord Agent scoped RegisterofReactiondrive(E1:NoAgainrootRegister).
  // tools/userQuestions Built upon arrival kit And to the installed owner Agent supplementRegister;eachToolsofNotepin
  // take in agentToolOffs,FollowThis step effect reverseOperation(toand agent-attach ofKeep everything in mindclearreason)hand back.
  step(ctx, 'webnovel:tools-register', () => {
    const registerAllInstalled = (scope: Context): void => {
      // Registration falls on Agent scope,MustexplicitreturnGive backThis timeDepend onlife cycle;Depend onRestart and rebuildToolsset.
      step(scope, 'webnovel:tools-generation', () => {
        ensureToolKit(scope)
        refreshInstalledAgents()
        for (const agent of installedAgents.values()) {
          if (isMainAgent(agent)) registerToolsInto(agent)
        }
        // Hang the tool after the tool surface is ready Agent restrict(deny nameSingleMustYessee).
        for (const agent of installedAgents.values()) {
          if (!isMainAgent(agent)) restrictNovelToolsInto(agent)
        }
        return () => {
          disposeAllAgentTools()
          toolKit = undefined
        }
      })
    }
    const toolsReg = withServices(ctx, ['tools', 'userQuestions'], registerAllInstalled)
    if (!toolsReg.reactive) registerAllInstalled(ctx)
    return () => {
      disposeAllAgentTools()
      void toolsReg.fiber?.dispose?.()
    }
  })

  refreshInstalledAgents()

  // No.Fourstep:environmentself-test(YesbooktimeOverviewAvailable).
  step(ctx, 'webnovel:self-check', () => {
    const root = currentWorkspaceRoot()
    if (root === undefined) return
    const books = scanBooks(root)
    ctx.logger.info(`[webnovel-bundle] Scope of workAlreadyRegister:${root}(${books.length} book)`)
  })
  void indexing.refresh()
}
