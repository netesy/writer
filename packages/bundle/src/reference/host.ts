import * as path from 'node:path'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type { SettingsForms } from '@deepseek-ai/dsh-settings'
import { BlockAssembler, createUserMessage, type LlmRuntime } from '@deepseek-ai/dsh-llm'
import { REFERENCE_LIMITS, ReferenceError, abortableReference, referenceHash, sameReferenceRoute, type ModelRunner, type ReferenceRoute } from '@webnovel/core'
import type { AgentLike } from '../novel-tools'

export interface ReferenceHostAccess {
  fs(agent: AgentLike): FileSystem | undefined
  llm(agent: AgentLike): LlmRuntime | undefined
  settings(agent: AgentLike): SettingsForms | undefined
}
/** No extra Agent, conversation, credentials, vector API or raw-prompt logging. */
export class ReferenceHost {
  private readonly shutdown = new AbortController()
  private generation = 0
  constructor(private readonly access: ReferenceHostAccess) {}
  changed(): void { this.generation++ }
  close(): void { this.shutdown.abort() }
  async readFile(agent: AgentLike, workspace: string, filename: string, signal?: AbortSignal): Promise<Uint8Array> {
    const active = AbortSignal.any([this.shutdown.signal, ...(signal ? [signal] : [])])
    active.throwIfAborted()
    const fs = this.access.fs(agent)
    if (!fs) throw new ReferenceError('fs-unavailable', 'DSH File service is unavailable')
    if (!path.isAbsolute(filename)) throw new ReferenceError('source-path', 'Please select the absolute path of the original file')
    const mapped = fs.processPathFromHostPath(filename), workspacePath = fs.processPathFromHostPath(workspace)
    if (!mapped || !workspacePath) throw new ReferenceError('fs-world', 'The file or working range cannot be mapped to the current execution environment; no fallback to other file system for reading')
    const info = await fs.lstat(mapped, undefined, active)
    if (info?.type !== 'file') throw new ReferenceError('source-type', 'The original text must be an explicitly selected ordinary file, no directories or links are accepted')
    let ancestor = path.dirname(mapped)
    while (path.dirname(ancestor) !== ancestor) {
      if ((await fs.lstat(ancestor, undefined, active))?.type !== 'directory') throw new ReferenceError('source-type', 'The ancestor directory of the original text contains a link or inaccessible path')
      ancestor = path.dirname(ancestor)
    }
    const target = await fs.resolve(mapped, { signal: active })
    const library = await fs.resolve(path.join(workspacePath, 'study room/Reference books'), { signal: active })
    if (fs.contains(library, target)) throw new ReferenceError('source-path', 'The original file cannot be located in a managed reference library to be purged')
    const before = await fs.stat(target, active)
    if (before?.type !== 'file' || (before.size !== undefined && before.size > REFERENCE_LIMITS.sourceBytes)) throw new ReferenceError('source-limit', 'The source file is unreadable or exceeds 64 MiB')
    const bytes = await fs.readBytes(target, active, REFERENCE_LIMITS.sourceBytes)
    const afterTarget = await fs.resolve(mapped, { signal: active }), after = await fs.stat(afterTarget, active)
    const afterPath = await fs.lstat(mapped, undefined, active)
    if (afterTarget.targetKey !== target.targetKey || after?.version !== before.version || afterPath?.version !== info.version || afterPath.type !== 'file') throw new ReferenceError('source-changed', 'The source file changed during reading, please re-preflight')
    active.throwIfAborted()
    return bytes
  }
  runner(agent: AgentLike): ModelRunner {
    const getRoute = async (): Promise<ReferenceRoute> => {
      this.shutdown.signal.throwIfAborted()
      // The header is the route that actually dispatched this tool-bearing step.
      // A UI model switch is admitted by DSH on the next step, then this header changes.
      const config = agent.session?.requestHeader?.()?.config
      const llm = this.access.llm(agent)
      if (!config?.provider || !config.model || !llm) throw new ReferenceError('model-unavailable', 'The current main session has no actual model routes to check')
      const provider = llm.listProviders().find(provider => provider.id === config.provider)
      if (!provider) throw new ReferenceError('model-unavailable', 'The current model provider has been uninstalled')
      const entry = llm.listConfigurableProviders().find(entry => entry.provider === config.provider)
      let profile: unknown = null
      if (entry) {
        const settings = this.access.settings(agent)
        const section = settings?.describe({ redactSecrets: true }).find(section => section.ns === entry.settingsNs)
        if (!section) throw new ReferenceError('model-unavailable', 'Unable to verify provider configuration, original text not sent')
        profile = section.value
        for (const key of entry.settingsPath) profile = profile && typeof profile === 'object' ? (profile as Record<string, unknown>)[key] : undefined
        if (!profile) throw new ReferenceError('model-unavailable', 'Provider configuration path is not available')
      }
      return { provider: config.provider, model: config.model, service: provider.name + ' · ' + referenceHash(JSON.stringify(profile)).slice(0, 24) }
    }
    return {
      route: getRoute,
      run: async (input, signal) => {
        const active = AbortSignal.any([signal, this.shutdown.signal]), generation = this.generation
        const check = async () => {
          active.throwIfAborted()
          if (this.generation !== generation || !sameReferenceRoute(input.route, await getRoute())) throw new ReferenceError('route-changed', 'Provider or model routing has changed, please check again')
        }
        await check()
        const llm = this.access.llm(agent)
        if (!llm) throw new ReferenceError('model-unavailable', 'DSH Model service is unavailable')
        const prepared = await abortableReference(llm.prepareCall({ provider: input.route.provider, model: input.route.model }, active), active)
        await check()
        const assembler = new BlockAssembler()
        try {
          await abortableReference((async () => {
            for await (const chunk of prepared.stream({ ...prepared.config, system: input.system, messages: [createUserMessage({ content: [{ type: 'text', text: input.text }], source: { kind: 'user' } })], signal: active })) {
              active.throwIfAborted(); assembler.push(chunk)
            }
          })(), active)
        } catch (error) {
          active.throwIfAborted()
          throw error instanceof ReferenceError ? error : new ReferenceError('model-transport', 'Configuration model request was not completed, no original text or original error was logged')
        }
        await check()
        if (assembler.finish?.kind !== 'stop' || assembler.blocks().some(block => block.type === 'tool-call')) throw new ReferenceError('model-output', 'The analysis reply did not end normally or an attempt was made to call the tool')
        return assembler.blocks().filter((block): block is Extract<typeof block, { type: 'text' }> => block.type === 'text').map(block => block.text).join('')
      },
    }
  }
}
