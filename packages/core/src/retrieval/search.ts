import * as fs from 'node:fs'
import { withBookLockAsync } from '../repo/lock'
import { annotate } from '../provenance'
import { SearchCache } from './cache'
import { digest, readFinalizedBytes, scanFinalized } from './source'
import { cosine, fuseRanks, normalizedVector } from './vectors'
import { SearchError, type EmbeddingProvider, type FinalizedSearchResult, type SearchDocument, type SearchChunk, type RerankingProvider } from './types'
import { embeddingRevision } from './embedding'
import { readIndexState } from './state'
import { indexFailure } from './retry'
import { rerankTimeoutMs } from './policy'

export interface SearchOptions {
  readonly query: string
  readonly mode?: 'hybrid' | 'keyword'
  readonly rerank?: boolean
  readonly getReranker?: () => RerankingProvider | undefined
  readonly limit?: number
  readonly provider?: EmbeddingProvider
  readonly getProvider?: () => EmbeddingProvider | undefined
  readonly signal?: AbortSignal
}

function abortable<T>(operation: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return operation
  return new Promise((resolve, reject) => {
    const abort = () => { signal.removeEventListener('abort', abort); reject(new SearchError('cancelled', 'Retrieval canceled')) }
    signal.addEventListener('abort', abort, { once: true })
    operation.then(value => { signal.removeEventListener('abort', abort); resolve(value) }, error => { signal.removeEventListener('abort', abort); reject(error) })
    if (signal.aborted) abort()
  })
}

/** Derived data only. Both source scans are locked, while all external calls are unlocked. */
export async function searchFinalized(root: string, options: SearchOptions): Promise<FinalizedSearchResult> {
  const signal = options.signal
  try {
    signal?.throwIfAborted()
    const query = typeof options.query === 'string' ? options.query.trim() : ''
    const limit = options.limit ?? 10
    if (options.mode !== undefined && !['hybrid', 'keyword'].includes(options.mode) || options.rerank !== undefined && typeof options.rerank !== 'boolean') throw new SearchError('invalid-query', 'Invalid search mode or reorder switch')
    let reranker: RerankingProvider | undefined
    let rerankReason: string | undefined
    try { if (options.rerank !== false) reranker = options.getReranker?.() } catch { rerankReason = 'The rearrangement configuration is unavailable. The original sorting is used this time.' }
    const rerankRevision = reranker?.metadata.revision
    const rerankTimeout = rerankTimeoutMs(reranker?.metadata.timeoutMs)
    const requestedCandidates = reranker?.metadata.candidates ?? 40
    const rerankBudget = Number.isInteger(requestedCandidates) ? Math.max(limit, Math.min(200, Math.max(1, requestedCandidates))) : Math.max(limit, 40)
    if (!query || query.length > 256 || query.includes('\0') || !Number.isInteger(limit) || limit < 1 || limit > 50) {
      throw new SearchError('invalid-query', 'The query must be 1-256 acharacter,ReturnArticlenumberMust be 1-50 integer')
    }
    try {
      if (!fs.statSync(root).isDirectory()) throw new Error('not a directory')
    } catch { throw new SearchError('source-error', 'The bookstore directory does not exist or cannot be read.') }
    let provider: EmbeddingProvider | undefined
    try { provider = options.getProvider ? options.getProvider() : options.provider }
    catch { /* Invalid provider configuration degrades to a local keyword query. */ }
    const originalProvider = provider
    const revision = embeddingRevision(provider)
    const dimensions = provider?.metadata.dimensions
    let degraded: string | undefined = provider ? undefined : 'The embedding provider is not enabled or configured. Only keywords are retrieved this time.'
    if (provider && (!Number.isInteger(dimensions) || dimensions! < 1 || dimensions! > 65_536)) {
      provider = undefined; degraded = 'The embedding provider did not declare valid dimensions. Only keywords are searched this time.'
    }
    const first = await withBookLockAsync(root, async () => {
      const snapshot = await scanFinalized(root, signal)
      const cache = await SearchCache.open(root)
      try {
        const vectors = provider ? cache.vectors(snapshot, revision!, dimensions!) : new Map<string, Float32Array>()
        cache.publish(snapshot, new Map(), undefined, signal)
        return { snapshot, state: cache.state, vectors, sync: readIndexState(root) }
      }
      finally { cache.close() }
    })
    const indexed = new Map<string, { document: SearchDocument; chunk: SearchChunk }>()
    for (const document of first.snapshot.documents) for (const chunk of document.chunks) indexed.set(chunk.id, { document, chunk })
    const missing = indexed.size - first.vectors.size
    const ready = !!provider && missing === 0 && !first.sync.paused && !first.sync.rebuild && first.sync.phase !== 'failed'
    let queryVector: Float32Array | undefined
    if (provider && !ready) degraded = `Semantic indexing is not ready yet (${first.vectors.size}/${indexed.size} fragment),This timeSearch keywords only;YesinIndexpageVieworstartBackstageupdate`
    if (options.mode === 'keyword') degraded = 'The specified keyword mode this time'
    if (provider && ready && indexed.size && options.mode !== 'keyword') {
      try {
        signal?.throwIfAborted()
        const result = await abortable(provider.embed([{ text: query }], 'query', signal), signal)
        if (result.length !== 1) throw new SearchError('invalid-embedding', 'The number of query embedding results does not match')
        queryVector = normalizedVector(result[0], dimensions)
      } catch (error) {
        signal?.throwIfAborted()
        if (error instanceof SearchError && error.code === 'cancelled') throw error
        degraded = indexFailure(error).message + ', this time only search keywords'
      }
    }
    const preliminary = await withBookLockAsync(root, async () => {
      signal?.throwIfAborted()
      const current = await scanFinalized(root, signal)
      if (current.fingerprint !== first.snapshot.fingerprint) throw new SearchError('source-changed', 'The final version has changed during the search, please search again')
      let active: EmbeddingProvider | undefined
      try { active = options.getProvider ? options.getProvider() : options.provider } catch { /* Compared below. */ }
      if (active !== originalProvider || embeddingRevision(active) !== revision) throw new SearchError('provider-changed', 'The embedding configuration has changed during retrieval, please search again')
      const cache = await SearchCache.open(root)
      try {
        if (readIndexState(root).generation !== first.sync.generation) throw new SearchError('index-changed', 'The index has been rebuilt or changed during retrieval, please search again')
        cache.publish(current, new Map(), undefined, signal)
        const literalMatches = new Set([...indexed].filter(([, { chunk }]) => chunk.text.includes(query)).map(([id]) => id))
        const lexical = cache.keyword(query, literalMatches)
        const stableOrder = new Map([...indexed.keys()].map((id, order) => [id, order]))
        const candidateLimit = Math.max(100, limit * 4)
        // A phrase can span an overlap; source text, rather than cache text, remains authoritative.
        const keyword = lexical.filter(item => indexed.get(item.id)?.chunk.text.includes(query))
          .sort((a, b) => a.score - b.score || stableOrder.get(a.id)! - stableOrder.get(b.id)!).map(item => item.id)
        const vectors = first.vectors
        const semantic = queryVector ? [...vectors].map(([id, vector]) => ({ id, score: cosine(queryVector!, vector) }))
          .filter(item => item.score > 0).sort((a, b) => b.score - a.score || stableOrder.get(a.id)! - stableOrder.get(b.id)!) : []
        const fused = fuseRanks(keyword.slice(0, candidateLimit), semantic.slice(0, candidateLimit).map(item => item.id))
          .sort((a, b) => b.score - a.score || stableOrder.get(a.id)! - stableOrder.get(b.id)!)
        const selected = fused.slice(0, queryVector && reranker ? rerankBudget : limit)
        const checked = new Set<string>()
        for (const match of selected) {
          const { document } = indexed.get(match.id)!
          if (checked.has(document.path)) continue
          if (digest(await readFinalizedBytes(root, document.path, signal)) !== document.hash) throw new SearchError('source-changed', 'The original text of the hit has changed, please search again')
          checked.add(document.path)
        }
        signal?.throwIfAborted()
        const hits = selected.map(match => {
          const { document: doc, chunk } = indexed.get(match.id)!
          return {
            relativePath: doc.path, absolutePath: doc.absolutePath, volume: doc.volume, chapter: doc.chapter, title: doc.title,
            startLine: chunk.startLine, endLine: chunk.endLine, snippet: chunk.text, version: doc.version, hash: doc.hash, matchedBy: match.matchedBy, ...(chunk.scene ? { scene: chunk.scene } : {}),
            SourceAnnotation: annotate({ Entry: `Volume${doc.volume} No.${doc.chapter}Chapter ${doc.title}`, Fragment: chunk.text, Source_2: `${doc.path}:${chunk.startLine}-${chunk.endLine}`, Version: doc.version, Status: 'Finalized positioning without checking the original text', Integrity: current.issues.length ? 'Some sources are unreadable' : 'Positioning fragment, not full text' }),
          }
        })
        return {
          ok: true, mode: queryVector ? 'hybrid' : 'keyword', query, hits,
          status: current.issues.length ? 'partial' : !current.documents.length ? 'no-finalized' : hits.length ? 'matches' : 'no-matches',
          limited: fused.length > limit || keyword.length > candidateLimit || semantic.length > candidateLimit,
          issues: current.issues, ...(degraded ? { degraded } : {}),
          index: { state: first.state === 'ready' ? cache.state : first.state, chapters: current.documents.length, chunks: indexed.size,
            embedded: 0, reused: queryVector ? first.vectors.size : 0, ready, missing, phase: first.sync.phase },
          message: 'The results are for positioning only, please read the original text for verification based on the path, line number and hash; they cannot be directly used as facts or audit evidence.',
        } as FinalizedSearchResult
      } finally { cache.close() }
    })
    if (!preliminary.ok) return preliminary
    if (!reranker || !queryVector || preliminary.hits.length < 2) return { ...preliminary, hits: preliminary.hits.slice(0, limit),
      ...(rerankReason ? { reranking: { applied: false, candidates: 0, reason: rerankReason } } : {}) }
    let hits = preliminary.hits
    let applied = false
    const deadline = AbortSignal.timeout(rerankTimeout)
    const rerankSignal = signal ? AbortSignal.any([signal, deadline]) : deadline
    try {
      const scores = await abortable(reranker.rerank(query, hits.map(hit => ({ text: hit.snippet, title: hit.title })), rerankSignal), rerankSignal)
      if (!Array.isArray(scores) || scores.length !== hits.length) throw new SearchError('invalid-reranking', 'Rearrangement return quantity does not match')
      for (let i = 0; i < scores.length; i++) if (typeof scores[i] !== 'number' || !Number.isFinite(scores[i])) throw new SearchError('invalid-reranking', 'Invalid rearrangement score')
      hits = hits.map((hit, index) => ({ hit, index, score: scores[index]! })).sort((a, b) => b.score - a.score || a.index - b.index).map(item => item.hit)
      applied = true
    } catch (error) {
      signal?.throwIfAborted()
      const providerTimedOut = error != null && typeof error === 'object' && 'code' in error && error.code === 'timeout'
      rerankReason = deadline.aborted ? `Reschedule wait for more than ${rerankTimeout / 1000} seconds,This timeUseoriginalsort`
        : providerTimedOut ? 'The reordering request timed out. This time, the original sorting is used.' : 'The reordering service has not completed effective scoring, so the original ranking will be used this time.'
    }
    return await withBookLockAsync(root, async () => {
      signal?.throwIfAborted()
      const current = await scanFinalized(root, signal)
      if (current.fingerprint !== first.snapshot.fingerprint) throw new SearchError('source-changed', 'The original text or scene boundary has changed during reflow, please search again')
      if (readIndexState(root).generation !== first.sync.generation) throw new SearchError('index-changed', 'The index has been rebuilt or changed during reordering, please search again')
      let active: EmbeddingProvider | undefined
      let activeReranker: RerankingProvider | undefined
      try { active = options.getProvider ? options.getProvider() : options.provider; activeReranker = options.getReranker?.() } catch { /* Compared below. */ }
      if (active !== originalProvider || embeddingRevision(active) !== revision || activeReranker !== reranker
        || activeReranker?.metadata.revision !== rerankRevision || rerankTimeoutMs(activeReranker?.metadata.timeoutMs) !== rerankTimeout) {
        throw new SearchError('provider-changed', 'The retrieval model configuration has changed during rescheduling, please search again.')
      }
      return { ...preliminary, hits: hits.slice(0, limit), reranking: { applied, model: reranker.metadata.model,
        candidates: preliminary.hits.length, ...(rerankReason ? { reason: rerankReason } : {}) } }
    })
  } catch (error) {
    if (signal?.aborted) return { ok: false, code: 'cancelled', reason: 'Retrieval canceled' }
    if (error instanceof SearchError) return { ok: false, code: error.code, reason: error.message }
    if (error instanceof Error && /book warehouse.*lock/.test(error.message)) return { ok: false, code: 'book-busy', reason: 'The book warehouse is being locked by other operations, please try again later.' }
    return { ok: false, code: 'index-error', reason: 'Local index or source verification failed; the work has not been modified, please check the book warehouse read and cache write permissions' }
  }
}
