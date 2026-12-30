/**
 * opportunistic read systemPrompt service(B6 discipline):Not declared inject of ctx On attribute access will throw
 * 「cannot get property without inject"--Go together ctx.get,PropertiesreadJust doNone get noodles
 * timeofDowngrade.(dsh Align batches at runtime:scope ctx Than the host agent ctx strictergrid,exposedGot this question.)
 */
function sysPromptOf(ctx: Context): SystemPromptLike | undefined {
  const get = (ctx as unknown as { get?: (n: string) => unknown }).get
  if (typeof get === 'function') {
    try {
      const value = get.call(ctx, 'systemPrompt') as SystemPromptLike | undefined
      if (value !== undefined) return value
    } catch { /* Not injectedtimechangegoProperties. */ }
  }
  try { return (ctx as unknown as { systemPrompt?: SystemPromptLike }).systemPrompt } catch { return undefined }
}

/** bookrackfactsFollowRequestCurrent calculation;choosebookand current situationbyOrdinaryToolsreturnRe-enterhostdialogue. */
import { type Context } from '@deepseek-ai/cordis'
import { scanBooks, type BookOverview } from './bookshelf'
import { activeChapterLine, readAuthorMemoryCatalog, readBookMemoryCatalog, renderMemoryCatalog } from '@webnovel/core'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { MEMORY_CATALOG_SOURCE, isMemoryCatalogSource } from './message-sources'
export { MEMORY_CATALOG_SOURCE } from './message-sources'
import type { Agent, PreStepDecision } from '@deepseek-ai/dsh-agent'
import type { SessionSeq } from '@deepseek-ai/dsh-session'

/** renderingworkspaceOverview:booklist + Newentrance;AlreadydialogueInheritAuthorChoose. */
export function renderOverview(
  workspaceRoot: string,
  bookIdOf: (book: BookOverview) => string | undefined = (b) => b.bookId,
): string {
  const books = scanBooks(workspaceRoot)
  const lines: string[] = ['[Workspace Overview]', '']
  if (books.length === 0) {
    lines.push('No book yet.')
    lines.push('- Create a new book:tell me about you firstofConception,I will sort it out with youWork concept.', '')
  } else {
    lines.push('Books on the bookshelf:')
    for (const book of books) {
      const id = bookIdOf(book) ?? '(no booksid)'
      lines.push(`- 《${book.name}>(bookid:${id})--continue writing this book`)
    }
    lines.push('', '- Create a new book:tell me about youofConception,I will sort it out with youWork concept.', '')
  }
  lines.push('InheritAuthorinBendialogueinSpecifyofbook;not yetclearbibliographytimeAsk again.Toolscallcarrybookid,continuewritingbeforefrombook warehouseCheckCurrent situation.')
  return lines.join('\n')
}

/** Render the current book+Current situation(When a book has been selected):"Nowinwrite"Which book"+ thebookProgress. */
export function renderCurrentBook(bookName: string, bookId: string, overviewLine: string): string {
  return [
    `[Current book] What I am writing now is "${bookName}>(bookid:${bookId}).`,
    overviewLine,
  ].join('\n')
}

/** choosebookresultattachedbringofBook memory directory(When choosing a bookSnapshot;Just doPositioning,TextNoenter). */
export function bookMemoryCatalogText(bookRoot: string): string {
  try {
    return renderMemoryCatalog(readBookMemoryCatalog(bookRoot), 'When choosing a book')
  } catch (error) {
    return `[Memory directory of this book] Reading error:${error instanceof Error ? error.message : String(error)}`
  }
}

/** Author's memory directoryofinitialSnapshottext(At the beginning of the session). */
export function authorMemoryCatalogText(workspaceRoot: string): string {
  try {
    return renderMemoryCatalog(readAuthorMemoryCatalog(workspaceRoot), 'At the beginning of the session')
  } catch (error) {
    return `[Author Memory Directory] Reading error:${error instanceof Error ? error.message : String(error)}`
  }
}

/** frombook warehousereadcurrentChapterofoneOKCurrent situation,not dependent onchatrecord. */
export function progressLineOf(bookRoot: string): string {
  try {
    const result = activeChapterLine(bookRoot)
    return result.ok ? result.OK : `Recent situation derivation anomaly:${result.reason}`
  } catch (error) {
    return `Recent situation derivation anomaly:${error instanceof Error ? error.message : String(error)}`
  }
}

/** dsh `systemPrompt` Narrow declaration of service(Only the consumer side of this plug-in;Anti-lock dsh Full type). */
export interface SystemPromptLike {
  context(context: {
    readonly name: string
    readonly order: number
    readonly text: string | (() => string)
  }): () => void
}

/** Only our own delivery is inspected; this never derives or stores a current book. */
function catalogWasDelivered(agent: Agent): boolean {
  for (let seq = agent.session.seq - 1; seq >= 0; seq--) {
    const event = agent.session.eventAt(seq as SessionSeq)
    if (event?.type !== 'user/message') continue
    if (isMemoryCatalogSource(event.data.source)) return true
  }
  return false
}

/** Append once on an admitted step. Rejected/cancelled steps do not mark a delivery. */
export function attachInitialMemoryCatalog(ctx: Context, deps: StatusDeps): () => void {
  let delivered = false
  return ctx.on('agent/pre-step', async ({ agent, signal }, next): Promise<PreStepDecision> => {
    const decision = await next()
    if (decision.kind === 'reject' || signal.aborted || delivered || agent.ctx !== ctx) return decision
    delivered = catalogWasDelivered(agent)
    if (delivered || decision.messages.some(message => isMemoryCatalogSource(message.source))) return decision
    const root = deps.workspaceRoot()
    if (root === undefined) return decision
    const text = authorMemoryCatalogText(root)
    return { ...decision, messages: [...decision.messages, createUserMessage({
      content: [{ type: 'text', text }],
      source: { kind: MEMORY_CATALOG_SOURCE, form: 'snapshot', sections: [{ name: 'webnovel.memory', text }] },
    })] }
  }, { prepend: true })
}

/** agent/created When the time comes agent scoped ctx ofDepend onnoodles. */
export interface StatusDeps {
  /** work scope root;When not installed, it is undefined(No injection at this time). */
  readonly workspaceRoot: () => string | undefined
}

/**
 * Register Bookshelf context(every timeScan now)andAuthor's memory directoryofoncesexNativenews.
 * The author list is independent of the entire runtime snapshot,Others context changealsoNoWill meet againtimesattachedbringit.
 *
 * audit B2(Symmetry correction):wanthand backyestwolike -- `sys.context()` Logout function
 * (dsh system-prompt true type `context(context: PromptContext): () => void`),
 * with `agentCtx.inject()` back Fiber fork.originalFirst only dispose fiber,discardNoteletter of salenumber,
 * and in fiber None dispose Return directly when surface undefined -- callBased on thistofor"Nohangon,NoneNeed
 * hand back",Yes context itsrealAlreadybyRegister,ThatArticlepathYesReal leak.nowintwoEverythingreceive,RenoneinThat ishand back.
 */
export function attachStatusToAgent(
  agentCtx: Context & { readonly systemPrompt?: SystemPromptLike },
  deps: StatusDeps,
): (() => Promise<void>) | undefined {
  if (sysPromptOf(agentCtx) === undefined) return undefined
  try {
    let off: (() => void) | undefined
    const offMemory = typeof agentCtx.on === 'function' ? attachInitialMemoryCatalog(agentCtx, deps) : undefined
    const fiber = agentCtx.inject(['systemPrompt'], (scope) => {
      const sys = sysPromptOf(scope as Context)
      if (sys === undefined) return
      const undo = sys.context({
        name: 'webnovel.status',
        order: 90,
        text: () => {
          const ws = deps.workspaceRoot()
          return ws === undefined ? '' : renderOverview(ws)
        },
      })
      if (typeof undo === 'function') off = undo
    })
    return async () => {
      offMemory?.()
      off?.()
      if (typeof fiber?.dispose === 'function') await fiber.dispose()
    }
  } catch {
    return undefined
  }
}
