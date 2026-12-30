import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { changeIndexState, embeddingRevision, readIndexState, searchFinalized, syncFinalizedIndex, withBookLockAsync, withBookWrite, writeBatchAtomic, type EmbeddingProvider } from '../src'
import { SearchCache } from '../src/retrieval/cache'
import { removeSync } from '../src/repo/remove'
import { scanFinalized } from '../src/retrieval/source'
import { vectorBytes, normalizedVector } from '../src/retrieval/vectors'
import { retryDelayMs, DEFAULT_INDEX_RETRY } from '../src/retrieval/retry'

let root: string
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-index-sync-')) })
afterEach(() => { removeSync(root) })
function chapter(number: number, body: string, title = `Chapter${number}`) {
  const relative = `Finalize/volume01/${String(number).padStart(4, '0')}-${title}.md`
  fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true })
  fs.writeFileSync(path.join(root, relative), `---
version: 1
role: Finalized
---
${body}\n`)
  return relative
}
function provider(run: EmbeddingProvider['embed'] = async inputs => inputs.map(() => [1, 0]), batchSize = 1): EmbeddingProvider {
  return { metadata: { provider: 'fixture', model: 'fixture', dimensions: 2, revision: 'v1', batchSize }, embed: run, embedBatch: run }
}
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

describe('Program-maintained vector index', () => {
  it.each(['query', 'checkpoint'] as const)('true SQLite quarantinemakeold batchgenerationInvalid,sendnowentrance:%s', async discoveredBy => {
    chapter(1, 'first portion'); chapter(2, 'second copy')
    const entered = deferred<void>(), late = deferred<readonly (readonly number[])[]>()
    let calls = 0
    const client = provider(async () => { if (++calls === 2) { entered.resolve(); return late.promise }; return [[1, 0]] })
    await changeIndexState(root, state => ({ ...state, auto: true }))
    const pending = syncFinalizedIndex(root, { getProvider: () => client })
    await entered.promise
    const before = readIndexState(root)
    expect(before.completedChunks).toBe(1)
    fs.writeFileSync(path.join(root, '.webnovel/finalized-search.sqlite'), 'broken')
    if (discoveredBy === 'query') expect(await searchFinalized(root, { query: 'first portion', provider: client }))
      .toMatchObject({ ok: true, mode: 'keyword', index: { phase: 'queued', ready: false, missing: 2 } })
    late.resolve([[1, 0]])
    expect(await pending).toMatchObject({ ok: false, failure: { code: 'cancelled' } })
    expect(readIndexState(root)).toMatchObject({ generation: before.generation + 1, phase: 'queued', completedChunks: 0, completedChapters: 0 })
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
    const db = new DatabaseSync(path.join(root, '.webnovel/finalized-search.sqlite'))
    try { expect(db.prepare('SELECT count(*) AS count FROM embeddings').get()?.['count']).toBe(0) } finally { db.close() }
    expect(await syncFinalizedIndex(root, { getProvider: () => client })).toMatchObject({ ok: true, state: { generated: 2, reused: 0 } })
  })

  it('Rebuilding after external deletion also clears the old cache ready,RepeatQueryNoRepeatincreasegeneration', async () => {
    chapter(1, 'OriginalText')
    const client = provider()
    await syncFinalizedIndex(root, { getProvider: () => client })
    const before = readIndexState(root)
    fs.unlinkSync(path.join(root, '.webnovel/finalized-search.sqlite'))
    expect(await searchFinalized(root, { query: 'OriginalText', provider: client })).toMatchObject({ ok: true, index: { ready: false, phase: 'disabled' } })
    expect(readIndexState(root)).toMatchObject({ generation: before.generation + 1, completedChunks: 0, phase: 'disabled', auto: false })
    await searchFinalized(root, { query: 'OriginalText', provider: client })
    expect(readIndexState(root).generation).toBe(before.generation + 1)
  })

  it('Queryvectorwaitperiod cachingdamaged,lateArriveQueryNocancontinueclaim ready', async () => {
    chapter(1, 'OriginalText')
    const entered = deferred<void>(), late = deferred<readonly (readonly number[])[]>()
    const client = provider(async (inputs, role) => {
      if (role === 'query') { entered.resolve(); return late.promise }
      return inputs.map(() => [1, 0])
    })
    await syncFinalizedIndex(root, { getProvider: () => client })
    const pending = searchFinalized(root, { query: 'OriginalText', provider: client })
    await entered.promise
    fs.writeFileSync(path.join(root, '.webnovel/finalized-search.sqlite'), 'broken')
    late.resolve([[1, 0]])
    expect(await pending).toMatchObject({ ok: false, code: 'index-changed' })
    expect(readIndexState(root)).toMatchObject({ phase: 'disabled', completedChunks: 0 })
  })

  it('Repair only FTS The internal recall still retains the vector sum ready generation', async () => {
    chapter(1, 'The swordsman returns with a letter')
    const client = provider()
    await syncFinalizedIndex(root, { getProvider: () => client })
    const before = readIndexState(root)
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
    await withBookLockAsync(root, async () => {
      const snapshot = await scanFinalized(root)
      const cache = await SearchCache.open(root)
      try {
        const db = new DatabaseSync(path.join(root, '.webnovel/finalized-search.sqlite'))
        try {
          const writable = db as typeof db & { enableDefensive?(enabled: boolean): void }
          writable.enableDefensive?.(false)
          db.exec("UPDATE terms SET body='irrelevant content'; UPDATE terms_content SET c1=(SELECT body FROM chunks WHERE id=c0)")
        } finally { db.close() }
        const ids = snapshot.documents.flatMap(doc => doc.chunks.map(chunk => chunk.id))
        expect(cache.keyword('Swordsman brings message', new Set(ids)).map(hit => hit.id)).toEqual(ids)
        expect(cache.state).toBe('rebuilt')
        expect(cache.vectors(snapshot, embeddingRevision(client)!, 2).size).toBe(1)
      } finally { cache.close() }
    })
    expect(readIndexState(root)).toEqual(before)
  })

  it('The query does not generate a text vector; after the background is ready, the query only requests questions.', async () => {
    chapter(1, 'The protagonist returns with a letter.')
    const embed = vi.fn<EmbeddingProvider['embed']>(async inputs => inputs.map(() => [1, 0]))
    const client = provider(embed)
    const cold = await searchFinalized(root, { query: 'Bring a message', provider: client })
    expect(cold).toMatchObject({ ok: true, mode: 'keyword', index: { ready: false, missing: 1 } })
    expect(embed).not.toHaveBeenCalled()
    expect(await syncFinalizedIndex(root, { getProvider: () => client })).toMatchObject({ ok: true, state: { phase: 'ready', generated: 1, completedChunks: 1 } })
    expect(await searchFinalized(root, { query: 'Bring a message', provider: client })).toMatchObject({ ok: true, mode: 'hybrid', index: { embedded: 0, reused: 1, ready: true } })
    expect(embed.mock.calls.map(call => call[1])).toEqual(['document', 'query'])
  })

  it('Each batch is persisted, and new calls after failure only make up for the unfinished parts.', async () => {
    for (let number = 1; number <= 3; number++) chapter(number, `Text_2${number}`)
    let calls = 0
    const failed = provider(async () => {
      if (++calls === 2) throw { code: 'http-error', httpStatus: 503 }
      return [[1, 0]]
    })
    expect(await syncFinalizedIndex(root, { getProvider: () => failed, retry: { maxRetries: 0 } })).toMatchObject({ ok: false, state: { phase: 'failed', completedChunks: 1, failed: 2 } })
    const requested: string[] = []
    const restored = provider(async inputs => { requested.push(...inputs.map(input => input.text)); return inputs.map(() => [1, 0]) })
    expect(await syncFinalizedIndex(root, { getProvider: () => restored })).toMatchObject({ ok: true, state: { generated: 2, reused: 1, completedChunks: 3 } })
    expect(requested).toEqual(['Text2', 'Text3'])
  })

  it('The same input is deduplicated. Small changes to the content of a single chapter still reuse the unchanged fragments with other chapters.', async () => {
    const relative = chapter(1, Array.from({ length: 20 }, (_, index) => `${index}Segment${'mountain'.repeat(96)}`).join('\n\n') + '\n\nold ending')
    chapter(2, 'Chapters that don\'t move at all')
    const embed = vi.fn<EmbeddingProvider['embed']>(async inputs => inputs.map(() => [1, 0]))
    const client = provider(embed, 32)
    const first = await syncFinalizedIndex(root, { getProvider: () => client })
    expect(first.ok).toBe(true)
    fs.writeFileSync(path.join(root, relative), fs.readFileSync(path.join(root, relative), 'utf8').replace('old ending', 'new ending'))
    embed.mockClear()
    const next = await syncFinalizedIndex(root, { getProvider: () => client })
    expect(next.ok).toBe(true)
    if (!next.ok) return
    expect(next.state.generated).toBeLessThan(next.state.chunks)
    expect(next.state.reused).toBeGreaterThan(1)
    expect(embed.mock.calls.flatMap(call => call[0]).every(input => input.title !== 'Chapter2')).toBe(true)
    const content = fs.readFileSync(path.join(root, relative), 'utf8')
    fs.writeFileSync(path.join(root, relative), content.replace('version: 1', 'version: 2'))
    embed.mockClear()
    expect(await syncFinalizedIndex(root, { getProvider: () => client })).toMatchObject({ ok: true, state: { generated: 0 } })
    expect(embed).not.toHaveBeenCalled()
  })

  it('The same text and title in different chapters are only requested once, and the sources are still located separately.', async () => {
    chapter(1, 'Same original text', 'Same title'); chapter(2, 'Same original text', 'Same title')
    const embed = vi.fn<EmbeddingProvider['embed']>(async inputs => inputs.map(() => [1, 0]))
    const client = provider(embed)
    expect(await syncFinalizedIndex(root, { getProvider: () => client })).toMatchObject({ ok: true, state: { chunks: 2, completedChunks: 2 } })
    expect(embed).toHaveBeenCalledTimes(1)
    const result = await searchFinalized(root, { query: 'Same original text', provider: client })
    expect(result.ok && result.hits.map(hit => hit.chapter)).toEqual([1, 2])
  })

  it('CancelReserveSubmittedbatch,andinNot cooperativeof API Release task lease before returning', async () => {
    chapter(1, 'first portion'); chapter(2, 'second copy')
    const entered = deferred<void>(), late = deferred<readonly (readonly number[])[]>()
    let calls = 0
    const client = provider(async () => { if (++calls === 2) { entered.resolve(); return late.promise }; return [[1, 0]] })
    const controller = new AbortController()
    const pending = syncFinalizedIndex(root, { getProvider: () => client, signal: controller.signal })
    await entered.promise
    controller.abort()
    expect(await pending).toMatchObject({ ok: false, failure: { code: 'cancelled' }, state: { completedChunks: 1 } })
    late.resolve([[1, 0]])
    expect(fs.existsSync(path.join(root, '.webnovel/finalized-search.worker.lock'))).toBe(false)
    const next = provider()
    expect(await syncFinalizedIndex(root, { getProvider: () => next })).toMatchObject({ ok: true, state: { generated: 1, reused: 1 } })
  })

  it('API waitNoaccount forbook warehouselock,sourcechangerejectlateArrivebatch', async () => {
    const relative = chapter(1, 'old text')
    const entered = deferred<void>(), late = deferred<readonly (readonly number[])[]>()
    const client = provider(async () => { entered.resolve(); return late.promise })
    const pending = syncFinalizedIndex(root, { getProvider: () => client })
    await entered.promise
    expect(fs.existsSync(path.join(root, '.webnovel/book.lock'))).toBe(false)
    withBookWrite(root, () => writeBatchAtomic(root, [{ relPath: relative, content: 'NewText' }]))
    late.resolve([[1, 0]])
    expect(await pending).toMatchObject({ ok: false, failure: { code: 'source-changed' }, state: { phase: 'queued', completedChunks: 0 } })
    expect((await searchFinalized(root, { query: 'old text' }))).toMatchObject({ ok: true, hits: [] })
  })

  it('If the provider changes the instance, the old vector will not be published, and the second worker will not be started in the same book.', async () => {
    chapter(1, 'OriginalText')
    const entered = deferred<void>(), late = deferred<readonly (readonly number[])[]>()
    let current = provider(async () => { entered.resolve(); return late.promise })
    const pending = syncFinalizedIndex(root, { getProvider: () => current })
    await entered.promise
    expect(await syncFinalizedIndex(root, { getProvider: () => current })).toMatchObject({ ok: false, failure: { code: 'index-busy' } })
    current = provider()
    late.resolve([[1, 0]])
    expect(await pending).toMatchObject({ ok: false, failure: { code: 'provider-changed' } })
    expect(await syncFinalizedIndex(root, { getProvider: () => current })).toMatchObject({ ok: true, state: { generated: 1 } })
  })

  it('refer tonumberretreat,Retry-After andbudgetbyonelayer control,InstanttimeErrorNogeneratefinal notice', async () => {
    chapter(1, 'Try again original text')
    let now = 1000, calls = 0
    const sleeps: number[] = []
    const client = provider(async () => {
      if (++calls === 1) throw { code: 'http-error', httpStatus: 429, retryAfterMs: 7000 }
      if (calls === 2) throw { code: 'http-error', httpStatus: 503 }
      return [[1, 0]]
    })
    const result = await syncFinalizedIndex(root, { getProvider: () => client,
      clock: { now: () => now, random: () => 1, sleep: async ms => { sleeps.push(ms); now += ms } } })
    expect(result).toMatchObject({ ok: true, state: { phase: 'ready', completedChunks: 1 } })
    expect(sleeps).toEqual([7000, 4000])
    expect(calls).toBe(3)
    expect(readIndexState(root).errors).toHaveLength(2)
    expect(readIndexState(root).notice).toBeUndefined()
    expect(retryDelayMs(9, DEFAULT_INDEX_RETRY, 120_000, () => 1)).toBe(120_000)
  })

  it('Authentication and format errors are not retried, security reasons and notifications are bound to the original session', async () => {
    chapter(1, 'Private original text')
    await changeIndexState(root, state => ({ ...state, recipientSession: 'owner-session' }))
    const embed = vi.fn(async () => { throw { code: 'http-error', httpStatus: 401, message: 'SECRET key and prompt' } })
    const client = provider(embed)
    const sleep = vi.fn(async () => {})
    const result = await syncFinalizedIndex(root, { getProvider: () => client, clock: { now: Date.now, random: () => 1, sleep } })
    expect(result).toMatchObject({ ok: false, failure: { httpStatus: 401, retryable: false }, state: { notice: { sessionId: 'owner-session' } } })
    expect(embed).toHaveBeenCalledTimes(1)
    expect(sleep).not.toHaveBeenCalled()
    expect(JSON.stringify(result)).not.toContain('SECRET')
  })

  it('Corrupt cache reconstruction preserves automatic updates and notification settings', async () => {
    chapter(1, 'OriginalText')
    await changeIndexState(root, state => ({ ...state, auto: true, recipientSession: 'owner-session' }))
    const client = provider()
    await syncFinalizedIndex(root, { getProvider: () => client })
    fs.writeFileSync(path.join(root, '.webnovel/finalized-search.sqlite'), 'broken')
    expect(await syncFinalizedIndex(root, { getProvider: () => client })).toMatchObject({ ok: true, state: { auto: true, recipientSession: 'owner-session', generated: 1 } })
  })

  it('v1 The cache can only be migratedwithcurrentSource,modelCorrespondofvector', async () => {
    chapter(1, 'Already have vector')
    const client = provider(vi.fn(async () => { throw new Error('should not call API') }))
    const snapshot = await scanFinalized(root)
    const chunk = snapshot.documents[0]!.chunks[0]!
    fs.mkdirSync(path.join(root, '.webnovel'), { recursive: true })
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
    const db = new DatabaseSync(path.join(root, '.webnovel/finalized-search.sqlite'))
    try {
      db.exec("CREATE TABLE chunks(id TEXT PRIMARY KEY,body TEXT,vector BLOB,revision TEXT,dimensions INTEGER); CREATE VIRTUAL TABLE terms USING fts5(id UNINDEXED,body,tokenize='trigram case_sensitive 1'); CREATE TABLE metadata(key TEXT PRIMARY KEY,value TEXT); PRAGMA user_version=1;")
      db.exec('PRAGMA application_id=' + 0x57565336)
      db.prepare('INSERT INTO chunks VALUES (?,?,?,?,?)').run(chunk.id, chunk.text, vectorBytes(normalizedVector([1, 0])), embeddingRevision(client)!, 2)
      db.prepare('INSERT INTO terms(id,body) VALUES (?,?)').run(chunk.id, chunk.text)
    } finally { db.close() }
    expect(await syncFinalizedIndex(root, { getProvider: () => client })).toMatchObject({ ok: true, state: { generated: 0, reused: 1 } })
    expect(client.embedBatch).not.toHaveBeenCalled()
  })

  it('After the actual process is interrupted, the dead lease will be recycled, and the restart will only make up for the batches that have not been dropped into the inventory.', async () => {
    chapter(1, 'Batch saved'); chapter(2, 'Batch not saved yet')
    const loader = pathToFileURL(path.resolve(__dirname, '../../../scripts/strip-types-loader.mjs')).href
    const module = pathToFileURL(path.resolve(__dirname, '../src/retrieval/sync.ts')).href
    const script = `import { register } from 'node:module'; register(${JSON.stringify(loader)});
      const { syncFinalizedIndex } = await import(${JSON.stringify(module)});
      let calls = 0;
      // Announce from inside the hanging second request: batch one is committed and no book
      // lock or acquire guard is held, so killing here orphans only the worker lease.
      const embed = async () => { if (++calls > 1) { process.stdout.write('CHECKPOINT\\n'); return new Promise(() => { setInterval(() => {}, 1000) }) } return [[1,0]] };
      const provider = { metadata: { provider:'fixture', model:'fixture', dimensions:2, revision:'v1', batchSize:1 }, embed, embedBatch:embed };
      await syncFinalizedIndex(${JSON.stringify(root)}, { getProvider: () => provider });`
    const child = spawn(process.execPath, ['--experimental-transform-types', '--input-type=module', '-e', script], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    const exited = new Promise<void>(resolve => child.once('exit', () => resolve()))
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('child checkpoint timeout')), 10_000)
        child.stdout.on('data', data => { if (String(data).includes('CHECKPOINT')) { clearTimeout(timer); resolve() } })
        child.once('error', reject)
      })
      child.kill()
      await exited
      expect(readIndexState(root).completedChunks).toBe(1)
      const requested: string[] = []
      const restored = provider(async inputs => { requested.push(...inputs.map(input => input.text)); return inputs.map(() => [1, 0]) })
      expect(await syncFinalizedIndex(root, { getProvider: () => restored })).toMatchObject({ ok: true, state: { generated: 1, reused: 1 } })
      expect(requested).toEqual(['Batch not saved yet'])
    } finally { if (child.exitCode === null) child.kill(); await exited }
  }, 15_000)
})
