import { SearchError } from './types'
import type { IndexFailure } from './state'

export interface IndexRetryPolicy {
  readonly maxRetries: number
  readonly baseDelayMs: number
  readonly maxDelayMs: number
  readonly budgetMs: number
}
export const DEFAULT_INDEX_RETRY: IndexRetryPolicy = { maxRetries: 5, baseDelayMs: 2000, maxDelayMs: 60_000, budgetMs: 600_000 }

export function retryDelayMs(attempt: number, policy: IndexRetryPolicy, retryAfterMs = 0, random = Math.random): number {
  const exponential = Math.min(policy.maxDelayMs, policy.baseDelayMs * 2 ** Math.max(0, attempt - 1))
  const jittered = Math.round(exponential * (0.5 + Math.max(0, Math.min(1, random())) * 0.5))
  return Math.max(jittered, Number.isFinite(retryAfterMs) ? Math.max(0, retryAfterMs) : 0)
}

export function indexFailure(error: unknown): IndexFailure {
  if (error instanceof Error && /book warehouse.*lock/.test(error.message)) return { code: 'book-busy', message: 'The book warehouse is being locked by other operations. Indexing will continue later.', retryable: true }
  const value = error && typeof error === 'object' ? error as { code?: unknown; httpStatus?: unknown; retryAfterMs?: unknown } : {}
  const code = typeof value.code === 'string' ? value.code : 'index-error'
  const httpStatus = typeof value.httpStatus === 'number' && Number.isInteger(value.httpStatus) ? value.httpStatus : undefined
  const retryAfterMs = typeof value.retryAfterMs === 'number' && Number.isFinite(value.retryAfterMs) ? Math.max(0, value.retryAfterMs) : undefined
  const messages: Record<string, string> = {
    'credential-missing': 'Embed API Key Not configured yet,pleaseinmodelsettingsinfill inCredentialsafterTry again',
    'credential-error': 'Unable to read embedded credentials,pleaseCheck DSH Credential settings',
    'provider-unconfigured': 'Embedding provider is not enabled or incompletely configured',
    'provider-upgrade-required': 'The embed provider does not support single batch requests; update the provider plugin',
    'provider-changed': 'The retrieval model configuration has changed and will be recalibrated according to the new configuration',
    'invalid-scenes': 'Scene model does not return complete and valid paragraph boundaries',
    'scene-cache-error': 'The scene cache cannot be read. The original record has been retained. Please check the cache or permissions.',
    'scene-unconfigured': 'The scene model has not been configured or DSH Model service is unavailable',
    'scene-input-too-long': 'Chapter exceeds the input budget of the scene model, the original text is not truncated',
    'scene-model-error': 'The scene model has not completed valid output, please check the model configuration.',
    'scene-timeout': 'Scene model request timeout',
    'scene-transport': 'The scene model service is temporarily unable to connect',
    'source-changed': 'The final content has changed and will be recalibrated according to the latest content.',
    'source-incomplete': 'Some of the final files cannot be read or have abnormal formats. Please check the source of the exception and try again.',
    'invalid-embedding': 'The number, dimension, or value of the embedded response does not match the configuration. Please check the model and dimensions.',
    'invalid-response': 'The embedded response format, number or dimensions do not match the configuration, please check the service and model',
    'invalid-input': 'Embed input does not meet service requirements, please check model configuration',
    timeout: 'Embed request timeout', transport: 'The embedded service is temporarily unable to connect',
    'retry-exhausted': 'The number of automatic retries or time budget has been exhausted. Please check the service and try again.',
    'recovery-required': 'book warehouseYesPendingaffairs.downoncewriteWill automaticallyrestore;if novel_get_story_status ofShucang DiagnosisColumnoutIsolated transactions,pleaseAuthorfirstProcess',
    'index-busy': 'Another process is maintaining the index for this book',
    'index-lock-invalid': 'The ownership of the index task lock cannot be confirmed, please check and try again.',
    'source-error': 'The bookstore directory does not exist or cannot be read.',
    'unsafe-cache': 'The cache or status path is occupied by a directory, link or shared file, please check the path',
    'foreign-cache': 'There are other databases in the cache location and the original files have been retained.',
    'sqlite-unavailable': 'This Node version lacks built-in SQLite, so the search index cannot be built; use Node 22.19 or higher',
    'index-state-error': 'Index status file cannot be read, original file has been retained',
  }
  let message = messages[code] ?? 'The local index operation failed. Please check the read and write permissions of the book warehouse and cache.'
  let retryable = ['timeout', 'transport', 'scene-timeout', 'scene-transport'].includes(code)
  if (httpStatus !== undefined) {
    message = httpStatus === 401 || httpStatus === 403 ? `Embed servicesAuthenticationfailed(HTTP ${httpStatus}), please check credentials and permissions`
      : httpStatus === 429 ? 'Embed servicesCurrent limitingorQuotaNofoot(HTTP 429)'
        : `Embed service return HTTP ${httpStatus}, please check the service, model and request configuration`
    retryable = httpStatus === 429 || httpStatus === 408 || httpStatus === 500 || httpStatus === 502 || httpStatus === 503 || httpStatus === 504
  }
  return { code: /^[a-z0-9-]{1,80}$/.test(code) ? code : 'index-error', message, retryable,
    ...(httpStatus === undefined ? {} : { httpStatus }), ...(retryAfterMs === undefined ? {} : { retryAfterMs }) }
}

export function waitIndexRetry(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { signal?.removeEventListener('abort', abort); resolve() }, ms)
    const abort = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); reject(new SearchError('cancelled', 'Indexing task canceled')) }
    signal?.addEventListener('abort', abort, { once: true })
    if (signal?.aborted) abort()
  })
}

export function indexAbortable<T>(operation: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return operation
  return new Promise((resolve, reject) => {
    const abort = () => { signal.removeEventListener('abort', abort); reject(new SearchError('cancelled', 'Indexing task canceled')) }
    signal.addEventListener('abort', abort, { once: true })
    operation.then(value => { signal.removeEventListener('abort', abort); resolve(value) }, error => { signal.removeEventListener('abort', abort); reject(error) })
    if (signal.aborted) abort()
  })
}
