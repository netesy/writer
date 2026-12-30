import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { changeIndexState, forgetSceneBoundaries, readIndexState, searchFinalized, syncFinalizedIndex, withBookWrite, type EmbeddingProvider, type RerankingProvider, type SceneProvider } from '../src'
import { scanFinalized } from '../src/retrieval/source'
import { readSceneRecords, SCENE_CACHE_PATH, validateSceneEnds } from '../src/retrieval/scenes'
import { removeSync } from '../src/repo/remove'

let root: string
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-retrieval-models-')) })
afterEach(() => { removeSync(root) })
function chapter(n: number, body = 'Asay:save people.\n\nBjumpEnter the riverin.\n\nAnotheroneside,city gateClose.') {
  const file = path.join(root, 'Finalize', 'volume01', String(n).padStart(4, '0') + '-Chapter' + n + '.md')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, '---\nversion: 1\nrole: Finalized\n---\n' + body)
  return file
}
const embedding = (model = 'fixture'): EmbeddingProvider => {
  const run: EmbeddingProvider['embed'] = async inputs => inputs.map(() => [1, 0])
  return { metadata: { provider: 'test', model, revision: model, dimensions: 2 }, embed: run, embedBatch: run }
}
const scenes = (segment: SceneProvider['segment'] = async paragraphs => [paragraphs.length], concurrency = 1): SceneProvider => ({
  metadata: { provider: 'test', model: 'scene', revision: 'v1', concurrency }, segment,
})
const ranker = (rerank: RerankingProvider['rerank']): RerankingProvider => ({ metadata: { provider: 'test', model: 'rank', revision: 'v1', candidates: 40 }, rerank })
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

function deadlineClock() {
  const deadlines: Array<{ milliseconds: number; controller: AbortController }> = []
  const spy = vi.spyOn(AbortSignal, 'timeout').mockImplementation(milliseconds => {
    const controller = new AbortController()
    deadlines.push({ milliseconds, controller })
    return controller.signal
  })
  return { advanceTo: (milliseconds: number) => {
    for (const deadline of deadlines) if (deadline.milliseconds <= milliseconds) deadline.controller.abort()
  }, restore: () => spy.mockRestore() }
}

describe('Scene boundaries and independent caching', () => {
  it('Cache recovery and scene model replacement jointly reject late boundaries and only reuse verified scenes after changing dimensions.', async () => {
    chapter(1)
    const client = embedding()
    await syncFinalizedIndex(root, { getProvider: () => client })
    const entered = deferred<void>(), late = deferred<readonly number[]>()
    let sceneClient = scenes(async () => { entered.resolve(); return late.promise })
    const pending = syncFinalizedIndex(root, { getProvider: () => client, getSceneProvider: () => sceneClient })
    await entered.promise
    const before = readIndexState(root)
    fs.writeFileSync(path.join(root, '.webnovel/finalized-search.sqlite'), 'broken')
    expect(await searchFinalized(root, { query: 'save people', provider: client })).toMatchObject({ ok: true, index: { ready: false } })
    expect(readIndexState(root)).toMatchObject({ generation: before.generation + 1, completedChunks: 0, phase: 'disabled' })
    sceneClient = scenes()
    late.resolve([3])
    expect(await pending).toMatchObject({ ok: false, failure: { code: 'cancelled' } })
    expect(Object.keys(readSceneRecords(root))).toHaveLength(0)
    const segment = vi.fn<SceneProvider['segment']>(async paragraphs => [paragraphs.length])
    sceneClient = scenes(segment)
    const newEmbed = vi.fn<EmbeddingProvider['embed']>(async inputs => inputs.map(() => [1, 0, 0]))
    const newClient: EmbeddingProvider = { metadata: { ...client.metadata, dimensions: 3, revision: 'new-dimensions' }, embed: newEmbed, embedBatch: newEmbed }
    expect(await syncFinalizedIndex(root, { getProvider: () => newClient, getSceneProvider: () => sceneClient })).toMatchObject({ ok: true, state: { provider: { dimensions: 3 }, generated: 1 } })
    const boundaries = fs.readFileSync(path.join(root, SCENE_CACHE_PATH))
    fs.writeFileSync(path.join(root, '.webnovel/finalized-search.sqlite'), 'broken again')
    await searchFinalized(root, { query: 'save people', provider: newClient })
    sceneClient = { ...sceneClient, metadata: { ...sceneClient.metadata, revision: 'new-scene-model' } }
    expect(await syncFinalizedIndex(root, { getProvider: () => newClient, getSceneProvider: () => sceneClient })).toMatchObject({ ok: true, state: { generated: 1 } })
    expect(segment).toHaveBeenCalledTimes(1)
    expect(fs.readFileSync(path.join(root, SCENE_CACHE_PATH))).toEqual(boundaries)
    expect(newEmbed.mock.calls.map(call => call[1])).toEqual(['document', 'document'])
  })
  it('Concurrency identification is saved through serial short locks, and the progress of the same task is not misjudged as external lock competition.', async () => {
    chapter(1); chapter(2, 'another chapter.\n\nAnotheronesegment.'); chapter(3, 'Chapter 3 is an independent text.')
    const client = embedding(), sceneClient = scenes(async paragraphs => [paragraphs.length], 2)
    expect(await syncFinalizedIndex(root, { getProvider: () => client, getSceneProvider: () => sceneClient })).toMatchObject({
      ok: true, state: { phase: 'ready', scenes: { completed: 3, generated: 3, fallback: 0 } },
    })
    expect(Object.keys(readSceneRecords(root))).toHaveLength(3)
  })
  it.each([[], [1], [2, 2, 3], [3, 2], [0, 3], [1, 4], [1, NaN, 3], new Array(3)])('rejectOmission,overlap,Cross the linewithsparseborder %j', ends => {
    expect(() => validateSceneEnds(ends, 3)).toThrow()
  })

  it('The original text is intercepted according to the scene, long scenes are divided into blocks and do not span scenes, and the query does not request the scene model.', async () => {
    const body = Array.from({ length: 16 }, (_, i) => 'Segment' + i + 'mountain'.repeat(99)).join('\n\n')
    chapter(1, body)
    const segment = vi.fn<SceneProvider['segment']>(async () => [8, 16])
    const client = embedding()
    const scenesClient = scenes(segment)
    expect(await syncFinalizedIndex(root, { getProvider: () => client, getSceneProvider: () => scenesClient })).toMatchObject({ ok: true })
    const snapshot = await scanFinalized(root)
    const chunks = snapshot.documents[0]!.chunks
    expect(chunks.length).toBeGreaterThan(2)
    expect(new Set(chunks.map(chunk => chunk.scene?.id)).size).toBe(2)
    for (const chunk of chunks) {
      expect(chunk.text).toBe(body.slice(chunk.start, chunk.end))
      expect(chunk.startLine).toBeGreaterThanOrEqual(chunk.scene!.startLine)
      expect(chunk.endLine).toBeLessThanOrEqual(chunk.scene!.endLine)
    }
    const result = await searchFinalized(root, { query: 'segment8', provider: client })
    expect(result.ok && result.hits[0]?.scene).toBeDefined()
    expect(segment).toHaveBeenCalledTimes(1)
  })

  it('Restart, rename, metadata, replace model and vector reconstruction reuse scenarios, text changes only identify this chapter', async () => {
    const file = chapter(1)
    chapter(2, 'Don'tChapter.\n\nAnotheronecurtain.')
    const segment = vi.fn<SceneProvider['segment']>(async p => [p.length])
    let client = embedding()
    let sceneClient = scenes(segment)
    const run = () => syncFinalizedIndex(root, { getProvider: () => client, getSceneProvider: () => sceneClient })
    expect((await run()).ok).toBe(true)
    expect(segment).toHaveBeenCalledTimes(2)
    fs.renameSync(file, path.join(path.dirname(file), '0001-Change name.md'))
    const renamed = path.join(path.dirname(file), '0001-Change name.md')
    fs.writeFileSync(renamed, fs.readFileSync(renamed, 'utf8').replace('version: 1', 'version: 2'))
    client = embedding('new-embedding')
    sceneClient = { ...scenes(segment), metadata: { provider: 'another', model: 'new-scene-model', revision: 'v2' } }
    await changeIndexState(root, state => ({ ...state, rebuild: true }))
    expect((await run()).ok).toBe(true)
    expect(segment).toHaveBeenCalledTimes(2)
    fs.appendFileSync(renamed, '\n\nAdd scene.')
    expect((await run()).ok).toBe(true)
    expect(segment).toHaveBeenCalledTimes(3)
    expect(fs.readFileSync(path.join(root, SCENE_CACHE_PATH), 'utf8')).not.toContain('Add scene')
  })

  it('Cancellation retains the success stamp, and models that do not cooperate with the cancellation will not be released with late boundaries.', async () => {
    chapter(1); chapter(2, 'Chapter 2.\n\ndialogue.')
    const entered = deferred<void>(), late = deferred<readonly number[]>()
    let calls = 0
    const abort = new AbortController()
    const client = embedding()
    const sceneClient = scenes(async p => { if (++calls === 2) { entered.resolve(); return late.promise }; return [p.length] })
    const running = syncFinalizedIndex(root, { getProvider: () => client, getSceneProvider: () => sceneClient, signal: abort.signal })
    await entered.promise
    abort.abort()
    expect(await running).toMatchObject({ ok: false, failure: { code: 'cancelled' } })
    expect(Object.keys(readSceneRecords(root))).toHaveLength(1)
    late.resolve([99])
    const resumed = vi.fn<SceneProvider['segment']>(async p => [p.length])
    const next = scenes(resumed)
    expect(await syncFinalizedIndex(root, { getProvider: () => client, getSceneProvider: () => next })).toMatchObject({ ok: true })
    expect(resumed).toHaveBeenCalledTimes(1)
    expect(Object.keys(readSceneRecords(root))).toHaveLength(2)
  })

  it('Invalid boundaries are clearly rolled back, and ordinary updates are not called repeatedly; explicit re-identification only cleans the specified chapter.', async () => {
    chapter(1); chapter(2, 'OthersChapter.\n\nSecond paragraph.')
    const client = embedding()
    const invalid = vi.fn<SceneProvider['segment']>(async () => [999])
    const bad = scenes(invalid)
    expect(await syncFinalizedIndex(root, { getProvider: () => client, getSceneProvider: () => bad })).toMatchObject({ ok: true, state: { scenes: { fallback: 2 } } })
    expect((await syncFinalizedIndex(root, { getProvider: () => client, getSceneProvider: () => bad })).ok).toBe(true)
    expect(invalid).toHaveBeenCalledTimes(2)
    await forgetSceneBoundaries(root, 1)
    await changeIndexState(root, state => ({ ...state, paused: false }))
    const valid = vi.fn<SceneProvider['segment']>(async p => [p.length])
    const restored = scenes(valid)
    expect((await syncFinalizedIndex(root, { getProvider: () => client, getSceneProvider: () => restored })).ok).toBe(true)
    expect(valid).toHaveBeenCalledTimes(1)
    expect((await scanFinalized(root)).documents.map(doc => doc.sceneStatus)).toEqual(['ready', 'fallback'])
  })

  it('Saving is allowed during recognition, and old boundaries are not written after the source changes.', async () => {
    const file = chapter(1)
    const entered = deferred<void>(), response = deferred<readonly number[]>()
    const client = embedding(), sceneClient = scenes(async () => { entered.resolve(); return response.promise })
    const run = syncFinalizedIndex(root, { getProvider: () => client, getSceneProvider: () => sceneClient })
    await entered.promise
    withBookWrite(root, () => fs.appendFileSync(file, '\n\nAuthornewwriteonesegment.'))
    response.resolve([3])
    expect(await run).toMatchObject({ ok: false, failure: { code: 'source-changed' } })
    expect(Object.keys(readSceneRecords(root))).toHaveLength(0)
  })

  it('damagedScene cacheBeReserve,NoImplicitclearemptyafterproducewhole book LLM Request', async () => {
    chapter(1)
    const client = embedding()
    await syncFinalizedIndex(root, { getProvider: () => client })
    const file = path.join(root, SCENE_CACHE_PATH)
    fs.writeFileSync(file, '{broken')
    const segment = vi.fn<SceneProvider['segment']>()
    const sceneClient = scenes(segment)
    expect(await syncFinalizedIndex(root, { getProvider: () => client, getSceneProvider: () => sceneClient })).toMatchObject({ ok: false, failure: { code: 'scene-cache-error' } })
    expect(segment).not.toHaveBeenCalled()
    expect(fs.readFileSync(file, 'utf8')).toBe('{broken')
  })
})

describe('Optional reordering during query phase', () => {
  it('Another query rebuilds the cache while the reordering is waiting, and late sorting cannot release the old generation.', async () => {
    chapter(1); chapter(2, 'The city gate is closed.')
    const client = embedding()
    await syncFinalizedIndex(root, { getProvider: () => client })
    const entered = deferred<void>(), late = deferred<readonly number[]>()
    const reranker = ranker(async () => { entered.resolve(); return late.promise })
    const pending = searchFinalized(root, { query: 'city gate', provider: client, getReranker: () => reranker })
    await entered.promise
    fs.writeFileSync(path.join(root, '.webnovel/finalized-search.sqlite'), 'broken')
    await searchFinalized(root, { query: 'city gate', provider: client, mode: 'keyword' })
    late.resolve([0, 1])
    expect(await pending).toMatchObject({ ok: false, code: 'index-changed' })
    expect(readIndexState(root)).toMatchObject({ completedChunks: 0, phase: 'disabled' })
  })
  async function ready() {
    chapter(1, 'Test: Brawl at the City Gate.'); chapter(2, 'Test: The experience of rescuing people by the river.')
    const client = embedding()
    expect((await syncFinalizedIndex(root, { getProvider: () => client })).ok).toBe(true)
    return client
  }
  it('followProviderofCustomizewaittimeroom,Not hereold 15 Rewind early in seconds', async () => {
    const client = await ready()
    const clock = deadlineClock()
    const entered = deferred<void>(), reply = deferred<readonly number[]>()
    let requestSignal: AbortSignal | undefined
    const ranking: RerankingProvider = {
      metadata: { provider: 'test', model: 'rank', revision: 'v1', candidates: 40, timeoutMs: 45_000 },
      rerank: async (_query, _inputs, signal) => { requestSignal = signal; entered.resolve(); return reply.promise },
    }
    try {
      const running = searchFinalized(root, { query: 'test', limit: 1, provider: client, getReranker: () => ranking })
      await entered.promise
      clock.advanceTo(20_000)
      expect(requestSignal?.aborted).toBe(false)
      reply.resolve([0, 1])
      expect(await running).toMatchObject({ ok: true, reranking: { applied: true }, hits: [{ chapter: 2 }] })
    } finally { reply.resolve([0, 1]); clock.restore() }
  })
  it('You can still go back after reaching the custom budget, even if the provider does not cooperate with the cancellation', async () => {
    const client = await ready()
    const clock = deadlineClock()
    const entered = deferred<void>(), late = deferred<readonly number[]>()
    const ranking: RerankingProvider = { metadata: { provider: 'test', model: 'rank', revision: 'v1', timeoutMs: 45_000 },
      rerank: async () => { entered.resolve(); return late.promise } }
    try {
      const running = searchFinalized(root, { query: 'test', limit: 1, provider: client, getReranker: () => ranking })
      await entered.promise
      clock.advanceTo(45_000)
      expect(await running).toMatchObject({ ok: true, reranking: { applied: false, reason: 'Reschedule wait for more than 45 seconds,This timeUseoriginalsort' }, hits: [{ chapter: 1 }] })
    } finally { late.resolve([0, 1]); clock.restore() }
  })
  it.each([undefined, 0, NaN, Infinity, 120_001, 1.5])('Old provider or illegal timeout statement %s Use 30 seconds bounded default', async timeoutMs => {
    const client = await ready()
    const clock = deadlineClock()
    const entered = deferred<void>(), late = deferred<readonly number[]>()
    let requestSignal: AbortSignal | undefined
    const ranking: RerankingProvider = { metadata: { provider: 'test', model: 'rank', revision: 'v1', timeoutMs },
      rerank: async (_query, _inputs, signal) => { requestSignal = signal; entered.resolve(); return late.promise } }
    try {
      const running = searchFinalized(root, { query: 'test', provider: client, getReranker: () => ranking })
      await entered.promise
      clock.advanceTo(20_000)
      expect(requestSignal?.aborted).toBe(false)
      clock.advanceTo(30_000)
      expect(await running).toMatchObject({ ok: true, reranking: { applied: false, reason: 'Reschedule wait for more than 30 seconds,This timeUseoriginalsort' } })
    } finally { late.resolve([0, 1]); clock.restore() }
  })
  it('Do not publish old results when the waiting timeout statement changes', async () => {
    const client = await ready()
    const entered = deferred<void>(), reply = deferred<readonly number[]>()
    const metadata = { provider: 'test', model: 'rank', revision: 'v1', timeoutMs: 45_000 }
    const ranking: RerankingProvider = { metadata, rerank: async () => { entered.resolve(); return reply.promise } }
    const running = searchFinalized(root, { query: 'test', provider: client, getReranker: () => ranking })
    await entered.promise
    metadata.timeoutMs = 60_000
    reply.resolve([0, 1])
    expect(await running).toMatchObject({ ok: false, code: 'provider-changed' })
  })
  it('from the end limit outsiderearrangecandidate,andKeep the original textPositioning', async () => {
    const client = await ready()
    const rerank = vi.fn<RerankingProvider['rerank']>(async (_q, inputs) => inputs.map(input => input.text.includes('save people') ? 1 : 0))
    const ranking = ranker(rerank)
    const result = await searchFinalized(root, { query: 'test', limit: 1, provider: client, getReranker: () => ranking })
    expect(result).toMatchObject({ ok: true, reranking: { applied: true, candidates: 2 }, hits: [{ chapter: 2 }] })
    expect(rerank.mock.calls[0]![1]).toHaveLength(2)
    if (result.ok) expect(fs.readFileSync(result.hits[0]!.absolutePath, 'utf8')).toContain(result.hits[0]!.snippet)
  })
  it.each([[], [1, NaN], new Array(2)])('Invalid rating downgraded to original ranking %j', scores => {
    return (async () => {
      const client = await ready()
      const ranking = ranker(async () => scores)
      expect(await searchFinalized(root, { query: 'test', limit: 1, provider: client, getReranker: () => ranking })).toMatchObject({ ok: true, reranking: { applied: false }, hits: [{ chapter: 1 }] })
    })()
  })
  it('No additional model calls are made when keyword mode and rearrangement are turned off.', async () => {
    const client = await ready()
    const embed = vi.spyOn(client, 'embed')
    const rerank = vi.fn<RerankingProvider['rerank']>(async () => [0, 1])
    const ranking = ranker(rerank)
    expect(await searchFinalized(root, { query: 'test', mode: 'keyword', provider: client, getReranker: () => ranking })).toMatchObject({ ok: true, mode: 'keyword' })
    expect(embed).not.toHaveBeenCalled()
    expect(rerank).not.toHaveBeenCalled()
    await searchFinalized(root, { query: 'test', provider: client, rerank: false, getReranker: () => ranking })
    expect(rerank).not.toHaveBeenCalled()
  })
  it('Rearrange network wait does not hold write lock, reject the result after source change', async () => {
    const client = await ready()
    const entered = deferred<void>(), reply = deferred<readonly number[]>()
    const ranking = ranker(async () => { entered.resolve(); return reply.promise })
    const result = searchFinalized(root, { query: 'test', provider: client, getReranker: () => ranking })
    await entered.promise
    withBookWrite(root, () => fs.appendFileSync(path.join(root, 'Finalize/volume01/0001-Chapter1.md'), 'Author changes'))
    reply.resolve([0, 1])
    expect(await result).toMatchObject({ ok: false, code: 'source-changed' })
  })
  it('Late rescheduling will not be posted for configuration changes and cancellations', async () => {
    const client = await ready()
    const entered = deferred<void>(), reply = deferred<readonly number[]>()
    let ranking = ranker(async () => { entered.resolve(); return reply.promise })
    const result = searchFinalized(root, { query: 'test', provider: client, getReranker: () => ranking })
    await entered.promise
    ranking = ranker(async () => [1, 0])
    reply.resolve([0, 1])
    expect(await result).toMatchObject({ ok: false, code: 'provider-changed' })
    const abort = new AbortController(), waiting = deferred<void>(), late = deferred<readonly number[]>()
    ranking = ranker(async () => { waiting.resolve(); return late.promise })
    const cancelled = searchFinalized(root, { query: 'test', provider: client, getReranker: () => ranking, signal: abort.signal })
    await waiting.promise
    abort.abort()
    expect(await cancelled).toMatchObject({ ok: false, code: 'cancelled' })
    late.resolve([0, 1])
  })
})
