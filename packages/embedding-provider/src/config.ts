import z from '@deepseek-ai/schemastery'

export const SETTINGS_NAMESPACE = 'webnovel-embeddings'
export const DEFAULT_CREDENTIAL = 'WEBNOVEL_EMBEDDING_API_KEY'

export interface EmbeddingSettings {
  enabled?: boolean
  protocol?: 'openai-compatible' | 'gemini-native'
  baseURL?: string
  model?: string
  dimensions?: number
  apiKeyEnv?: string
  batchSize?: number
  timeoutMs?: number
  maxRetries?: number
  sendDimensions?: boolean
  documentPrefix?: string
  queryPrefix?: string
  geminiTaskMode?: 'native' | 'instruction'
}

export const Config: z<EmbeddingSettings> = z.object({
  enabled: z.boolean().default(false).description('Enable semantic retrieval; the background index sends the finalized fragments of the book warehouse enabled to the configured service, and sends the query when retrieving'),
  protocol: z.union(['openai-compatible', 'gemini-native']).default('openai-compatible').description('Embed API agreement'),
  baseURL: z.string().description('API base address'),
  model: z.string().description('Vector model name'),
  dimensions: z.number().step(1).min(1).max(65_536).description('Vector dimension, required before enabling; used for request and response verification'),
  apiKeyEnv: z.string().role('credential-ref').default(DEFAULT_CREDENTIAL),
  batchSize: z.number().step(1).min(1).max(128).default(32),
  timeoutMs: z.number().step(1).min(100).max(120_000).default(30_000),
  maxRetries: z.number().step(1).min(0).max(3).default(2),
  sendDimensions: z.boolean().default(true).description('Send configuration dimensions to API;fixed dimensionspick upmouthYesClose,The response is still strictgridVerify'),
  documentPrefix: z.string().default(''),
  queryPrefix: z.string().default(''),
  geminiTaskMode: z.union(['native', 'instruction']).default('native'),
})

export interface ResolvedEmbeddingSettings extends Required<Omit<EmbeddingSettings, 'enabled'>> {}

export function resolveSettings(input: EmbeddingSettings): ResolvedEmbeddingSettings | undefined {
  if (!input.enabled) return undefined
  if (!input.baseURL?.trim() || !input.model?.trim()) throw new Error('Please fill in before enabling API Address and vector models')
  let url: URL
  try { url = new URL(input.baseURL) } catch { throw new Error('Embed API Invalid address') }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('Embed API addressMust beDoes not containkey,Queryparametersorfragmentof HTTP(S) address')
  }
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    throw new Error('External embedded services must use HTTPS,local maenglishrviceYesUse HTTP')
  }
  const integer = (value: number | undefined, fallback: number, min: number, max: number, label: string) => {
    const resolved = value ?? fallback
    if (!Number.isInteger(resolved) || resolved < min || resolved > max) throw new Error(`${label}Must be ${min}–${max} integer`)
    return resolved
  }
  const dimensions = integer(input.dimensions, 0, 1, 65_536, 'vector dimensions')
  const protocol = input.protocol ?? 'openai-compatible'
  if (protocol !== 'openai-compatible' && protocol !== 'gemini-native') throw new Error('Unsupported embedding API agreement')
  const model = protocol === 'gemini-native' ? input.model.trim().replace(/^models\//, '') : input.model.trim()
  if (model.length > 200 || /[\r\n\0]/.test(model) || (protocol === 'gemini-native' && !/^[A-Za-z0-9._-]+$/.test(model))) {
    throw new Error('Invalid vector model name')
  }
  const apiKeyEnv = input.apiKeyEnv ?? DEFAULT_CREDENTIAL
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(apiKeyEnv)) throw new Error('Credential reference name is invalid')
  if ((input.documentPrefix?.length ?? 0) > 4096 || (input.queryPrefix?.length ?? 0) > 4096) throw new Error('Embedded command prefix is too long')
  if (input.geminiTaskMode !== undefined && input.geminiTaskMode !== 'native' && input.geminiTaskMode !== 'instruction') throw new Error('Gemini Invalid role configuration')
  return {
    protocol, baseURL: url.href.replace(/\/+$/, ''), model, dimensions, apiKeyEnv,
    batchSize: integer(input.batchSize, 32, 1, 128, 'batch size'),
    timeoutMs: integer(input.timeoutMs, 30_000, 100, 120_000, 'Request timeout'),
    maxRetries: integer(input.maxRetries, 2, 0, 3, 'Number of retries'),
    sendDimensions: input.sendDimensions ?? true,
    documentPrefix: input.documentPrefix ?? '', queryPrefix: input.queryPrefix ?? '',
    geminiTaskMode: input.geminiTaskMode ?? 'native',
  }
}
