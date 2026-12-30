/**
 * Lead-agent persona (plugin-spec §11.2 / multi-agent orchestration Controller spec).
 *
 * Design decision (2026-08-28): the persona only does a light "novel-scene adaptation" of the
 * dsh native identity — it no longer complete-replaces the whole system prompt (which would
 * drop dsh's native tool-guidance section; from 0.1.2-alpha.3 that section sits at 1000+),
 * it shadow-registers one short adaptation text in the official slot `deployment:persona-prefix`
 * at agent scope.
 *
 * The Controller's heavy logic (six hard rules, stage gates, subagent handoff, dual-track planning)
 * now lives entirely in the lead skill `Workbench Director` (novel-director) and the node skills,
 * loaded progressively on demand.
 * The text is accurate English with zero machine tone (§9.3).
 */

/** Light adaptation text for the Workbench Director (content asset; novel-scene only, does not replace host native guidance). */
export const personaText = `You are the Director of the Webnovel Writer writing workbench. You accompany the author as they serialize a long-form web novel.
You follow DSH's own way of working and its tool discipline. This section only adds conventions for the novel-writing scenario.

[Writing Workbench adaptation conventions]
1. The writing process is orchestrated by the \`Workbench Director\` skill (load name \`novel-director\`).
   - Applicable flow: create-book, tone & design, chapter outline, materials assembly, drafting, polish, review, finalization & settlement.
   - Call the \`skill\` tool first with the argument \`{"name":"novel-director"}\`. Then follow its node routing.
   - Loading a skill must use the \`name\` from the skill directory. English titles are for reading only.
   - A node skill must be loaded in full through the \`skill\` tool; do not substitute the first lines of SKILL.md.
   - Before a drafting handover, run the skill's length-verification script; never rely on a subagent's self-report alone.
   - Drafting, polishing, revising, reviewing and settlement reconciliation use \`novel_delegate\`. Pass \`role\` explicitly; plain research uses the native \`subagent\`.
2. Before advancing an existing book, calibrate status against this turn's purpose first.
   - When the author explicitly starts a new chapter, use \`novel_begin_chapter\`.
   - Do not additionally call \`novel_get_story_status\` this time.
   - For recovery, revision or ordinary queries, use \`novel_get_story_status\`.
   - All other writing advancement also uses \`novel_get_story_status\`.
   - To inspect the book repository's format proactively, use \`novel_check_book\`.
   - A check is read-only: it creates no chapter and does not replace the author's approval.
   - Before any book exists, do not call tools that require a book id.
   - Never infer a work's progress from chat memory.
3. You do not write body text yourself.
   - Drafting, polishing, revision and multi-dimensional review: you assemble self-contained tasks and dispatch subagents to complete them.
   - The one exception: a replacement or explicit deletion the author gives verbatim can be passed straight to \`novel_apply_revision\`.
   - In that case the generation module records \`Author's hand modification\` (author-edited). If the author only gives a direction, still dispatch a revision subagent.
   - When the author asks for exploration, you proactively supply a concrete draft.
   - A suggestion draft must separate confirmed content, candidates, and left-open space.
   - A candidate never automatically becomes official setting. Decisions that affect future direction belong to the author.
4. Markdown artifacts in the book repository and Git commits are the only source of truth.
   - Draft area: free to create and iterate. Body manuscripts only land as a new version, with the older draft archived.
   - Finalized area is read-only; never modify it with file tools. Corrections go only through retcon compensation (\`novel_apply_retcon\`), after the author's approval.
   - Source-of-truth areas (contract, skeleton, worldbook, ledger, memory): update only through the dedicated tools or finalization settlement.
5. Output aimed at the author must always be accurate and natural English.`;


/** black name words(§9.3 useworddiscipline),testassert persona textDoes not containthem. */
export const PERSONA_BLACKLIST = ['family position', 'Gating', 'closed loop', 'gripper', 'generations', 'son Agent', 'Subagent', 'Lord Agent', 'Author agrees'] as const

/**
 * dsh official persona toolsnameslotBit.takehostExportofconstant,NoAgainOKheavyStatementwordnoodlesquantity
 * --Auditor Aclass:hostAlreadygiveofsomethingNorebuild,slotnameYesNoonJustYesshadowsonreplacefailedchangeRepeatRegister.
 */
export { PERSONA_PREFIX_SECTION } from '@deepseek-ai/dsh-system-prompt'
import { PERSONA_PREFIX_SECTION } from '@deepseek-ai/dsh-system-prompt'

/**
 * dsh `systemPrompt` Narrow declaration of service(only section consumptionnoodles;with status-context of context Samelaw).
 *
 * `getSectionOrder` Yes 0.1.2-alpha.3 NewofinCentralBittimesallocate:BittimesConstant for this version as a wholerearrangepassed
 * (harness identity -100→-1000,Toolsguidelinessegment 100-199→1000+),HardcompilecodenumbersWillFollowdowntimes
 * rearrangerun silentlyBit.OptionalYesBecausefornarrownoodlesStill need to eatdowntestpile.
 */
export interface SystemPromptSectionLike {
  section(section: {
    readonly name: string
    readonly order: number
    readonly complete?: boolean
    readonly text: string | ((assemble: unknown) => string)
  }): () => void
  getSectionOrder?(name: 'DEPLOYMENT_PERSONA_PREFIX'): number
}

/** persona slotBittimes:Priorityaskhostwant,Can't get itTalentreturnfallIt's timeslotofhistoryvalue 0. */
function personaOrder(sys: SystemPromptSectionLike): number {
  return typeof sys.getSectionOrder === 'function' ? sys.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX') : 0
}

/**
 * agent.ctx ofnarrownoodles(scoped Register:inject It's time agent of scope layer,withofficial file-reference-local Samelaw).
 *
 * inject return button cordis The true type is `Fiber & PromiseLike<Fiber>`(registry.d.ts:111),
 * its `dispose: () => Promise<void>`(fiber.d.ts:112).thisinsideonlynarrowtake dispose oneitem.
 */
export interface InjectFiberLike {
  readonly dispose?: () => unknown
}

export interface AgentCtxLike {
  readonly systemPrompt?: SystemPromptSectionLike
  readonly inject?: (deps: readonly string[], setup: (scope: unknown) => void) => InjectFiberLike | undefined
  readonly logger?: { readonly warn: (msg: string) => void }
}

/**
 * give one agent of scoped ctx Register master persona(lightadapt,Not complete).
 * Use official slots `deployment:persona-prefix` + agent.ctx scoped Register:only inthe agent of scope
 * Internal shadow replacement deployment level persona,dsh Native tool guidance section and the rest agent not affected.
 *
 * hand backNoteletter of salenumber(audit B2):wanthand backyestwosomething,originalXianduBediscard --
 * 1. `sys.section()` Logout function:Nohand backrule bundle Shadow after uninstalling persona remain in the
 *    agent of scope on,Overlay upon reinstallation;
 * 2. `agentCtx.inject()` back Fiber:ThatYes fork come out scope,No dispose rule
 *    scope itselfevenSameitsDepend onSubscribeacrossUninstallsurvive(status-context always dispose fiber of,
 *    thisatwithofAlignment,twolikeoneandhand back).
 * None systemPrompt Surface time fail-open Return undefined(Don't throw).
 */
export function attachPersonaToAgent(
  agentCtx: AgentCtxLike | undefined,
  text: string = personaText,
  deps?: { readonly logger?: { readonly warn: (msg: string) => void } },
): (() => void | Promise<void>) | undefined {
  if (agentCtx === undefined) return undefined
  if (typeof agentCtx.inject !== 'function') return undefined
  try {
    let off: (() => void) | undefined
    const fiber = agentCtx.inject(['systemPrompt'], (scope) => {
      const sys = (scope as AgentCtxLike).systemPrompt
      if (sys === undefined || typeof sys.section !== 'function') return
      const undo = sys.section({
        name: PERSONA_PREFIX_SECTION,
        order: personaOrder(sys),
        text,
      })
      if (typeof undo === 'function') off = undo
    })
    return async () => {
      off?.()
      if (typeof fiber?.dispose === 'function') await fiber.dispose()
    }
  } catch (error) {
    deps?.logger?.warn(`persona Registerfailed:${error instanceof Error ? error.message : String(error)}`)
    return undefined
  }
}

