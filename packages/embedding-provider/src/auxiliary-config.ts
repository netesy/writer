import z from '@deepseek-ai/schemastery'
import { DEFAULT_RERANK_TIMEOUT_MS, MAX_RERANK_TIMEOUT_MS, MIN_RERANK_TIMEOUT_MS } from '@webnovel/core/retrieval-policy'

export const SCENE_NAMESPACE = 'webnovel-scenes'
export const RERANK_NAMESPACE = 'webnovel-reranking'
export const RERANK_CREDENTIAL = 'WEBNOVEL_RERANK_API_KEY'
export interface SceneSettings { enabled?: boolean; provider?: string; model?: string; concurrency?: number; timeoutMs?: number }
export interface RerankSettings { enabled?: boolean; endpoint?: string; model?: string; apiKeyEnv?: string; candidates?: number; timeoutMs?: number }
export const SceneConfig: z<SceneSettings> = z.object({
  enabled: z.boolean().default(false).description('The background sends the final text to the selected chat model and identifies the scene boundaries; existing boundaries will continue to be reused after closing'),
  provider: z.string().description('Host model provider routing'),
  model: z.string().description('scene recognition model'),
  concurrency: z.number().step(1).min(1).max(8).default(2),
  timeoutMs: z.number().step(1).min(100).max(180_000).default(60_000),
})
export const RerankConfig: z<RerankSettings> = z.object({
  enabled: z.boolean().default(false).description('Semantic queries send questions and a small number of finalization candidates to the reranking service; do not participate in index rebuilding'),
  endpoint: z.string().description('Full rearrangement of interface addresses,contains /rerank path'),
  model: z.string().description('Dedicated reordering model'),
  apiKeyEnv: z.string().role('credential-ref').default(RERANK_CREDENTIAL),
  candidates: z.number().step(1).min(1).max(200).default(40),
  timeoutMs: z.number().step(1).min(MIN_RERANK_TIMEOUT_MS).max(MAX_RERANK_TIMEOUT_MS).default(DEFAULT_RERANK_TIMEOUT_MS),
})
const integer = (value: number | undefined, fallback: number, min: number, max: number) => {
  const result = value ?? fallback
  if (!Number.isSafeInteger(result) || result < min || result > max) throw new Error('The parameters must be ' + min + '–' + max + ' integer')
  return result
}
function name(value: string | undefined, label: string): string {
  if (!value?.trim() || value.length > 256 || /[\r\n\0]/.test(value)) throw new Error('Please fill in a valid' + label)
  return value.trim()
}
export function resolveSceneSettings(input: SceneSettings): Required<Omit<SceneSettings, 'enabled'>> | undefined {
  if (!input.enabled) return undefined
  return { provider: name(input.provider, 'hosting provider'), model: name(input.model, 'scene model'),
    concurrency: integer(input.concurrency, 2, 1, 8), timeoutMs: integer(input.timeoutMs, 60_000, 100, 180_000) }
}
export function resolveRerankSettings(input: RerankSettings): Required<Omit<RerankSettings, 'enabled'>> | undefined {
  if (!input.enabled) return undefined
  let endpoint: URL
  try { endpoint = new URL(input.endpoint ?? '') } catch { throw new Error('Invalid rearrangement interface address') }
  if (!['http:', 'https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password || endpoint.search || endpoint.hash
    || endpoint.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname)) throw new Error('The rearrangement interface must be HTTPS address(local machineAvailable HTTP),Not allowedContainsCredentialsorQueryparameters')
  const apiKeyEnv = input.apiKeyEnv ?? RERANK_CREDENTIAL
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(apiKeyEnv)) throw new Error('Invalid reflow credential reference name')
  return { endpoint: endpoint.href, model: name(input.model, 'rearrange model'), apiKeyEnv,
    candidates: integer(input.candidates, 40, 1, 200),
    timeoutMs: integer(input.timeoutMs, DEFAULT_RERANK_TIMEOUT_MS, MIN_RERANK_TIMEOUT_MS, MAX_RERANK_TIMEOUT_MS) }
}
