import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { searchFinalized, syncFinalizedIndex, withBookLockAsync, withBookWrite, writeBatchAtomic, type EmbeddingProvider, type FinalizedSearchResult } from '../src'
import { removeSync } from '../src/repo/remove'
import { scanFinalized } from '../src/retrieval/source'
import { CACHE_PATH } from '../src/retrieval/cache'

let root: string
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-search-')) })
afterEach(() => { vi.restoreAllMocks(); removeSync(root) })

function write(relative: string, raw: string): string {
  const file = path.join(root, relative)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, raw)
  return file
}
function chapter(number: number, body: string, fields = 'version: 1\nrole: Finalized'): string {
  return write(`Finalize/volume01/${String(number).padStart(4, '0')}-Chapter${number}.md`, `---\n${fields}\n---\n\n${body}\n`)
}
function success(result: FinalizedSearchResult): Extract<FinalizedSearchResult, { ok: true }> {
  expect(result, JSON.stringify(result)).toMatchObject({ ok: true })
  if (!result.ok) throw new Error(result.reason)
  return result
}
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}
function provider(embed?: EmbeddingProvider['embed'], revision = 'fixture-v1', dimensions = 2): EmbeddingProvider {
  return {
    metadata: { provider: 'controlled-fixture', model: 'fixture', dimensions, revision },
    embed: embed ?? (async inputs => inputs.map(() => [1, 0])),
    embedBatch: embed ?? (async inputs => inputs.map(() => [1, 0])),
  }
}
const git = (...args: string[]): string => execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true })

describe('Final draft source, English words and positioning', () => {
  it('Singleword,doubleword,peoplenamesonstring,markpointand FTS Operators are all queried literally', async () => {
    chapter(1, 'Zhang SanFenginQingyun SwordZongWaitLin Zhou.starlight A*B and "OR",StillYes 😀galaxy.')
    chapter(2, 'Only A, B, C and D, without other search terms.')
    for (const query of ['Zhang', 'Mitutoyo', 'Qingyun Sword', 'Lin Zhou', 'A*B', '"OR"', '😀galaxy']) {
      const result = success(await searchFinalized(root, { query }))
      expect(result).toMatchObject({ mode: 'keyword', status: 'matches' })
      expect(result.hits.map(hit => hit.chapter)).toEqual([1])
      expect(result.hits[0]!.snippet).toContain(query)
    }
    expect(success(await searchFinalized(root, { query: 'Lin Zhou OR A and B' })).status).toBe('no-matches')
  })

  it('onlyIndexnormativeFinal text,exclude frontmatter,candidate factsandOthersartifact', async () => {
    chapter(1, 'real text.\n\n## draft candidate facts\n- candidate secret', 'version: 7\nrole: Finalized\nRemarks: Header Secrets')
    for (const relative of ['world book/characters/A.md', 'Draft area/draft/manuscript1.md', 'Finalize/volume01/Summary.md', 'Finalize/volume01/0000-empty.md', 'Finalize/volume01/.hide.md', 'Finalize/volume01/subdirectory/0002-Irregular.md', 'Finalize/.hide/0002-hide.md']) write(relative, 'artifact secrets')
    for (const query of ['Header Secrets', 'candidate secret', 'artifact secrets']) {
      expect(success(await searchFinalized(root, { query })).hits).toEqual([])
    }
    const result = success(await searchFinalized(root, { query: 'real text' }))
    expect(result.index.chapters).toBe(1)
    expect(result.hits[0]!.version).toBe(7)
  })

  it('CRLF,emptyOK,RepeatsegmentandlongsegmentSlicing energyreturn toOriginal textLine number,versionwithwordFestivalHash', async () => {
    const raw = ('---\nversion: 3\nrole: Finalized\n---\n\n\n' + 'preamble\n' + 'A'.repeat(785) + '😀Cross-segment clues' + 'B'.repeat(1700) + '\n\ntail row\n').replaceAll('\n', '\r\n')
    const file = write('Finalize/volume02/0042-span.md', raw)
    const snapshot = await scanFinalized(root)
    expect(snapshot.documents[0]!.chunks.length).toBeGreaterThan(2)
    const result = success(await searchFinalized(root, { query: '😀Cross-segment clues' }))
    for (const hit of result.hits) {
      expect(hit.absolutePath).toBe(file)
      expect(hit).toMatchObject({ volume: 2, chapter: 42, version: 3 })
      expect(hit.hash).toBe(createHash('sha256').update(raw).digest('hex'))
      expect(raw.replaceAll('\r\n', '\n').split('\n').slice(hit.startLine - 1, hit.endLine).join('\n')).toContain(hit.snippet)
      expect(hit.SourceAnnotation.Status).toContain('Without checking the original text')
      expect(Object.keys(hit.SourceAnnotation)).toHaveLength(6)
      expect(hit.snippet).not.toMatch(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/)
    }
  })

  it('No finalization, no hits, partial source errors and cache failures are reported separately.', async () => {
    expect(success(await searchFinalized(root, { query: 'Clues' })).status).toBe('no-finalized')
    chapter(1, 'Lin Zhou went home.')
    expect(success(await searchFinalized(root, { query: 'Clues' })).status).toBe('no-matches')
    write('Finalize/volume01/0002-bad files.md', '---\nbad YAML: [\n---\nclues')
    const partial = success(await searchFinalized(root, { query: 'Lin Zhou' }))
    expect(partial.status).toBe('partial')
    expect(partial.issues).toEqual([expect.objectContaining({ path: 'Finalize/volume01/0002-bad files.md', code: 'invalid-document' })])
    expect(partial.hits[0]!.SourceAnnotation.Integrity).toContain('part')
    fs.unlinkSync(path.join(root, CACHE_PATH))
    fs.mkdirSync(path.join(root, CACHE_PATH))
    expect(await searchFinalized(root, { query: 'Lin Zhou' })).toMatchObject({ ok: false, code: 'unsafe-cache' })
  })

  it('Unreadable files must not be silently turned into a full search', async () => {
    chapter(1, 'readable clues')
    const blocked = chapter(2, 'Hidden clues')
    const open = fs.promises.open.bind(fs.promises)
    vi.spyOn(fs.promises, 'open').mockImplementation(((filename: fs.PathLike, flags: string | number) => {
      if (String(filename) === blocked) return Promise.reject(Object.assign(new Error('denied'), { code: 'EACCES' }))
      return open(filename, flags)
    }) as typeof fs.promises.open)
    const result = success(await searchFinalized(root, { query: 'Clues' }))
    expect(result.status).toBe('partial')
    expect(result.hits.map(hit => hit.chapter)).toEqual([1])
    expect(result.issues[0]!.code).toBe('read-error')
  })

  it('Directory links, out-of-bounds file links and hard links do not participate in text indexing', async () => {
    const outside = write('Information/0001-external.md', 'external secret')
    fs.mkdirSync(path.join(root, 'Finalize/volume01'), { recursive: true })
    fs.symlinkSync(path.dirname(outside), path.join(root, 'Finalize/volume02'), 'junction')
    fs.linkSync(outside, path.join(root, 'Finalize/volume01/0003-hard link.md'))
    const result = success(await searchFinalized(root, { query: 'external secret' }))
    expect(result.hits).toEqual([])
    expect(result.status).toBe('partial')
    expect(result.issues.map(issue => issue.code)).toEqual(['unsafe-path', 'unsafe-path'])
  })

  it('When the path is replaced with another file after checking, the contents of the replaced file are not indexed.', async () => {
    const file = chapter(1, 'Shucang original text')
    const external = write('Information/external.md', 'External content that should not be sent')
    const open = fs.promises.open.bind(fs.promises)
    vi.spyOn(fs.promises, 'open').mockImplementation(((filename: fs.PathLike, flags: string | number) => open(String(filename) === file ? external : filename, flags)) as typeof fs.promises.open)
    const embeddings = provider(vi.fn(async () => [[1, 0]]))
    const result = success(await searchFinalized(root, { query: 'external content', provider: embeddings }))
    expect(result).toMatchObject({ status: 'partial', hits: [] })
    expect(result.issues[0]!.code).toBe('unsafe-path')
    expect(embeddings.embed).not.toHaveBeenCalled()
  })

  it('The non-existent bookstore clearly reports the source error and does not create a directory for it.', async () => {
    const missing = path.join(root, 'non-existent book')
    expect(await searchFinalized(missing, { query: 'Clues' })).toMatchObject({ ok: false, code: 'source-error' })
    expect(fs.existsSync(missing)).toBe(false)
  })
})

describe('Discardable caching and real content calibration', () => {
  it('same size mtime Modify,UpdatenameandDeleteWillRemoveoldresult', async () => {
    const file = chapter(1, 'old port clues')
    const before = fs.statSync(file)
    expect(success(await searchFinalized(root, { query: 'old port' })).hits).toHaveLength(1)
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('old port', 'newport'))
    fs.utimesSync(file, before.atime, before.mtime)
    expect(success(await searchFinalized(root, { query: 'old port' })).hits).toEqual([])
    expect(success(await searchFinalized(root, { query: 'newport' })).hits).toHaveLength(1)
    const renamed = path.join(path.dirname(file), '0001-Change name.md')
    fs.renameSync(file, renamed)
    expect(success(await searchFinalized(root, { query: 'newport' })).hits[0]!.title).toBe('Change name')
    fs.unlinkSync(renamed)
    const empty = success(await searchFinalized(root, { query: 'newport' }))
    expect(empty).toMatchObject({ status: 'no-finalized', hits: [], index: { chunks: 0 } })
  })

  it('Both damaged and deleted indexes can reconstruct the same results, and the sorting does not change with the insertion order.', async () => {
    chapter(2, 'The clue is here')
    await searchFinalized(root, { query: 'Clues' })
    chapter(1, 'The clue is here')
    const first = success(await searchFinalized(root, { query: 'Clues', limit: 1 }))
    expect(first.hits[0]!.chapter).toBe(1)
    expect(first.limited).toBe(true)
    fs.writeFileSync(path.join(root, CACHE_PATH), 'broken sqlite')
    const rebuilt = success(await searchFinalized(root, { query: 'Clues', limit: 1 }))
    expect(rebuilt.index.state).toBe('rebuilt')
    expect(rebuilt.hits).toEqual(first.hits)
    fs.unlinkSync(path.join(root, CACHE_PATH))
    expect(success(await searchFinalized(root, { query: 'Clues', limit: 1 })).hits).toEqual(first.hits)
  })

  it.each(['DELETE FROM terms', 'DROP TABLE terms', 'DELETE FROM terms_data WHERE id > 10', "UPDATE metadata SET value='obsolete' WHERE key='chunk-version'"])(
    'cache structureorcontentdamagedautomatic rebuild:%s', async sql => {
      chapter(1, 'Reliable original clues')
      const first = success(await searchFinalized(root, { query: 'Original clue' }))
      const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
      const db = new DatabaseSync(path.join(root, CACHE_PATH))
      try {
        // Only the disposable fixture disables SQLite's default shadow-table guard.
        if (sql.includes('terms_data')) (db as typeof db & { enableDefensive?(enabled: boolean): void }).enableDefensive?.(false)
        db.exec(sql)
      } finally { db.close() }
      const rebuilt = success(await searchFinalized(root, { query: 'Original clue' }))
      expect(rebuilt.index.state).toBe('rebuilt')
      expect(rebuilt.hits).toEqual(first.hits)
    },
  )

  it('unknown SQLite and shared cache hard links are left as is and explicitly rejected', async () => {
    chapter(1, 'Clues')
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
    fs.mkdirSync(path.join(root, '.webnovel'))
    const file = path.join(root, CACHE_PATH)
    const db = new DatabaseSync(file)
    try { db.exec('CREATE TABLE author_data(value TEXT); INSERT INTO author_data VALUES (\'Reserve\')') } finally { db.close() }
    const original = fs.readFileSync(file)
    expect(await searchFinalized(root, { query: 'Clues' })).toMatchObject({ ok: false, code: 'foreign-cache' })
    expect(fs.readFileSync(file)).toEqual(original)
    fs.linkSync(file, path.join(root, 'Other caches.sqlite'))
    expect(await searchFinalized(root, { query: 'Clues' })).toMatchObject({ ok: false, code: 'unsafe-cache' })
    expect(fs.readFileSync(file)).toEqual(original)
  })

  it('branchswitchpressFilewordSave weightnewCalibration,SearchitselfNochangeworksor Git HEAD', async () => {
    const file = chapter(1, 'old branch clue')
    git('init', '--quiet')
    git('config', 'user.name', 'Search Test')
    git('config', 'user.email', 'search@example.invalid')
    git('config', 'commit.gpgsign', 'false')
    git('config', 'core.autocrlf', 'false')
    git('add', '.')
    git('commit', '--quiet', '-m', 'fixture')
    const firstHead = git('rev-parse', 'HEAD').trim()
    const original = fs.readFileSync(file, 'utf8')
    await searchFinalized(root, { query: 'old branch' })
    expect(fs.readFileSync(file, 'utf8')).toBe(original)
    expect(git('rev-parse', 'HEAD').trim()).toBe(firstHead)
    expect(git('status', '--porcelain')).toBe('')
    git('checkout', '--quiet', '-b', 'fixture-next')
    fs.writeFileSync(file, original.replace('old branch', 'new branch'))
    git('add', '.')
    git('commit', '--quiet', '-m', 'next')
    expect(success(await searchFinalized(root, { query: 'old branch' })).hits).toEqual([])
    const nextHead = git('rev-parse', 'HEAD').trim()
    expect(success(await searchFinalized(root, { query: 'new branch' })).hits).toHaveLength(1)
    expect(git('rev-parse', 'HEAD').trim()).toBe(nextHead)
    git('checkout', '--quiet', '--detach', firstHead)
    expect(success(await searchFinalized(root, { query: 'new branch' })).hits).toEqual([])
    expect(success(await searchFinalized(root, { query: 'old branch' })).hits).toHaveLength(1)
    expect(git('status', '--porcelain')).toBe('')
  })
})

describe('Vector fusion, freshness and cancellation', () => {
  it('Fusion, deduplication, stable sorting and reuse of current version vectors', async () => {
    chapter(1, 'Returning home: Lin Zhou returns to his hometown.')
    chapter(2, 'He finally returned to his home after many years of absence.')
    chapter(3, 'Snow falls on the mountain tops.')
    const embed = vi.fn<EmbeddingProvider['embed']>(async (inputs, role) => inputs.map(input => role === 'query' ? [1, 0] : input.text.includes('mountain top') ? [-1, 0] : input.text.includes('go home') ? [0.8, 0.2] : [1, 0]))
    const embeddings = provider(embed)
    expect(await syncFinalizedIndex(root, { getProvider: () => embeddings })).toMatchObject({ ok: true, state: { generated: 3 } })
    const result = success(await searchFinalized(root, { query: 'go home', provider: embeddings }))
    expect(result.mode).toBe('hybrid')
    expect(result.hits.map(hit => hit.chapter)).toEqual([1, 2])
    expect(result.hits.map(hit => hit.matchedBy)).toEqual([['keyword', 'semantic'], ['semantic']])
    expect(result.index).toMatchObject({ embedded: 0, reused: 3 })
    const again = success(await searchFinalized(root, { query: 'go home', provider: embeddings }))
    expect(again.index).toMatchObject({ embedded: 0, reused: 3 })
    expect(embed.mock.calls.map(call => call[1])).toEqual(['document', 'query', 'query'])
    expect(again.hits).toEqual(result.hits)
    const changed = provider(embed, 'fixture-v2')
    expect(await syncFinalizedIndex(root, { getProvider: () => changed })).toMatchObject({ ok: true, state: { generated: 3 } })
  })

  it.each(['short-batch', 'sparse-batch', 'wrong-width', 'zero-vector', 'non-finite', 'throw'] as const)('%s Explicitly downgrade without saving mismatch vectors', async failure => {
    chapter(1, 'Original clue')
    const broken = provider(async () => {
      if (failure === 'throw') throw new Error('SECRET remote payload')
      if (failure === 'sparse-batch') return new Array(1)
      return failure === 'short-batch' ? [] : failure === 'wrong-width' ? [[1]] : failure === 'zero-vector' ? [[0, 0]] : [[NaN, 1]]
    })
    expect((await syncFinalizedIndex(root, { getProvider: () => broken, retry: { maxRetries: 0 } })).ok).toBe(false)
    const result = success(await searchFinalized(root, { query: 'Clues', provider: broken }))
    expect(result).toMatchObject({ mode: 'keyword', index: { embedded: 0, reused: 0 } })
    expect(result.degraded).toContain('Search keywords only')
    expect(JSON.stringify(result)).not.toContain('SECRET')
    const recovered = provider()
    expect(await syncFinalizedIndex(root, { getProvider: () => recovered })).toMatchObject({ ok: true, state: { generated: 1, reused: 0 } })
  })

  it('The network wait does not hold the lock and refuses to release the old vector after writing.', async () => {
    chapter(1, 'Old clue original text')
    const entered = deferred<void>()
    const response = deferred<readonly (readonly number[])[]>()
    const embeddings = provider(async (_inputs, role) => {
      if (role === 'query') return [[1, 0]]
      entered.resolve(); return response.promise
    })
    const pending = syncFinalizedIndex(root, { getProvider: () => embeddings })
    await entered.promise
    expect(fs.existsSync(path.join(root, '.webnovel/book.lock'))).toBe(false)
    withBookWrite(root, () => writeBatchAtomic(root, [{ relPath: 'Finalize/volume01/0001-Chapter1.md', content: 'New clues original text' }]))
    response.resolve([[1, 0]])
    expect(await pending).toMatchObject({ ok: false, failure: { code: 'source-changed' } })
    expect(success(await searchFinalized(root, { query: 'old clues' })).hits).toEqual([])
  })

  it('Provider is replaced while waiting, even the same model version refuses late release', async () => {
    chapter(1, 'Clues')
    const entered = deferred<void>()
    const response = deferred<readonly (readonly number[])[]>()
    let current = provider(async (_inputs, role) => {
      if (role === 'query') return [[1, 0]]
      entered.resolve(); return response.promise
    })
    const pending = syncFinalizedIndex(root, { getProvider: () => current })
    await entered.promise
    current = provider()
    response.resolve([[1, 0]])
    expect(await pending).toMatchObject({ ok: false, failure: { code: 'provider-changed' } })
    expect(await syncFinalizedIndex(root, { getProvider: () => current })).toMatchObject({ ok: true, state: { generated: 1 } })
  })

  it('Pre-cancellation of zero calls; uncooperative providers cannot block cancellations or late write caches either', async () => {
    chapter(1, 'Clues')
    const abort = new AbortController()
    abort.abort()
    const embed = vi.fn<EmbeddingProvider['embed']>(async () => [[1, 0]])
    expect(await searchFinalized(root, { query: 'Clues', provider: provider(embed), signal: abort.signal })).toMatchObject({ code: 'cancelled' })
    expect(embed).not.toHaveBeenCalled()
    expect(fs.existsSync(path.join(root, CACHE_PATH))).toBe(false)
    const active = new AbortController()
    const entered = deferred<void>()
    const late = deferred<readonly (readonly number[])[]>()
    const delayed = provider(async () => { entered.resolve(); return late.promise })
    const pending = syncFinalizedIndex(root, { signal: active.signal, getProvider: () => delayed })
    await entered.promise
    active.abort()
    expect(await pending).toMatchObject({ ok: false, failure: { code: 'cancelled' } })
    late.resolve([[1, 0]])
    const recovered = provider()
    expect(await syncFinalizedIndex(root, { getProvider: () => recovered })).toMatchObject({ ok: true, state: { generated: 1 } })
  })

  it('Active locks and pending transactions are explicitly rejected, and lock and transaction evidence are retained.', async () => {
    chapter(1, 'Clues')
    const release = deferred<void>()
    const held = withBookLockAsync(root, () => release.promise)
    const lock = fs.readFileSync(path.join(root, '.webnovel/book.lock'), 'utf8')
    try {
      expect(await searchFinalized(root, { query: 'Clues' })).toMatchObject({ ok: false, code: 'book-busy' })
      expect(fs.readFileSync(path.join(root, '.webnovel/book.lock'), 'utf8')).toBe(lock)
    } finally { release.resolve(); await held }
    const evidence = write('.webnovel/transactions/unfinished/manifest.json', '{"incomplete":true}')
    expect(await searchFinalized(root, { query: 'Clues' })).toMatchObject({ ok: false, code: 'recovery-required' })
    expect(fs.readFileSync(evidence, 'utf8')).toBe('{"incomplete":true}')
  })

  it.each([{ query: '' }, { query: '   ' }, { query: '\0' }, { query: 'A'.repeat(257) }, { query: 'Clues', limit: 0 }, { query: 'Clues', limit: 1.5 }])('Reject invalid queries %j', async options => {
    expect(await searchFinalized(root, options)).toMatchObject({ ok: false, code: 'invalid-query' })
    expect(fs.existsSync(path.join(root, CACHE_PATH))).toBe(false)
  })
})
