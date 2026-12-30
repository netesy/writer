import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { execFileSync } from 'node:child_process'
import { changeIndexState, commitWithIsolatedIndex, onBookCommit, readIndexState, searchFinalized, withBookWrite, writeBatchAtomic, type EmbeddingProvider } from '@webnovel/core'
import { removeSync } from '../../core/src/repo/remove'
import { BookIndexManager, type IndexBook } from '../src/indexing/manager'
import { bookGitWatchPaths } from '../src/indexing/git'

let workspace: string
let book: IndexBook
const managers: BookIndexManager[] = []
beforeEach(() => {
  workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-index-manager-'))
  book = { root: path.join(workspace, 'test works'), bookId: 'manager-book', name: 'test works', workspace }
  put('work contract/contract.md', '---\nbookid: manager-book\n---\ntest works')
  put('Finalize/volume01/0001-Beginning.md', 'Chapter 1 original text')
  git('init', '--quiet')
  git('config', 'user.name', 'Index Test')
  git('config', 'user.email', 'index@example.invalid')
  git('config', 'commit.gpgsign', 'false')
  git('config', 'core.autocrlf', 'false')
  commit('initial')
})
afterEach(async () => {
  for (const manager of managers.splice(0)) await manager.close()
  removeSync(workspace)
})
const git = (...args: string[]) => execFileSync('git', args, { cwd: book.root, encoding: 'utf8', windowsHide: true })
function put(relative: string, content: string) {
  const file = path.join(book.root, relative)
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content)
}
function commit(message: string) { git('add', '.'); git('commit', '--quiet', '-m', message); return git('rev-parse', 'HEAD').trim() }
function client(run: EmbeddingProvider['embed'] = async inputs => inputs.map(() => [1, 0])): EmbeddingProvider {
  return { metadata: { provider: 'fixture', model: 'fixture', dimensions: 2, revision: 'v1', batchSize: 1 }, embed: run, embedBatch: run }
}
function manager(
  provider: EmbeddingProvider,
  notify?: ConstructorParameters<typeof BookIndexManager>[0]['notify'],
  workspaces: () => readonly string[] = () => [workspace],
) {
  const result = new BookIndexManager({ getProvider: () => provider, workspaces, pollMs: 50, debounceMs: 5, retry: { maxRetries: 0 }, notify })
  managers.push(result); return result
}
async function ready(head = git('rev-parse', 'HEAD').trim()) {
  await vi.waitFor(() => expect(readIndexState(book.root)).toMatchObject({ phase: 'ready', indexedHead: head }), { timeout: 8000, interval: 30 })
}
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(done => { resolve = done }); return { promise, resolve } }
function duplicateBook(): IndexBook {
  const duplicate = { ...book, root: path.join(workspace, 'Copies of works'), name: 'Copies of works' }
  fs.mkdirSync(path.join(duplicate.root, 'work contract'), { recursive: true })
  fs.writeFileSync(path.join(duplicate.root, 'work contract/contract.md'), '---\nbookid: manager-book\n---\nCopies of works')
  fs.mkdirSync(path.join(duplicate.root, 'Finalize/volume01'), { recursive: true })
  fs.writeFileSync(path.join(duplicate.root, 'Finalize/volume01/0001-copy.md'), 'Copy text')
  return duplicate
}

describe('Git Driven background index', () => {
  it.each(['queued', 'disabled', 'paused'] as const)('New scanned duplicate book ID NostartanyonebookorsendNotification,Reserveswitch:%s', async phase => {
    const duplicate = duplicateBook()
    const auto = phase !== 'disabled', paused = phase === 'paused'
    const error = { code: 'http-error', message: 'existing diagnosis', retryable: false }
    for (const root of [book.root, duplicate.root]) await changeIndexState(root, state => ({ ...state, generation: 3, auto, paused, phase,
      notice: { id: 'pending-notice', generation: 3, error, attempts: 1, completed: 0, total: 1, sessionId: 'owner' } }))
    const embed = vi.fn<EmbeddingProvider['embed']>(async inputs => inputs.map(() => [1, 0]))
    const notify = vi.fn(async () => true)
    const runtime = manager(client(embed), notify)
    await runtime.refresh()
    for (const item of [book, duplicate]) {
      expect(await runtime.status(item)).toMatchObject({ phase: 'failed', auto, paused, lastError: { code: 'duplicate-book-id' } })
      await expect(runtime.control(item, 'enable', 'owner')).rejects.toThrow(/bookid.*Repeat|Repeat.*bookid/)
      expect(readIndexState(item.root)).toMatchObject({ generation: 3, phase, auto, paused, notice: { id: 'pending-notice' } })
      expect(readIndexState(item.root).notice?.delivered).toBeUndefined()
    }
    await new Promise(resolve => setTimeout(resolve, 60))
    expect(embed).not.toHaveBeenCalled()
    expect(notify).not.toHaveBeenCalled()
  })

  it('Tracked book duplicates while vector waits ID,withoutpollingalsorejectoldpublish;restoreonlyoneaftercontinueoriginalTask', async () => {
    const entered = deferred<void>(), late = deferred<readonly (readonly number[])[]>()
    let calls = 0
    const embed = vi.fn<EmbeddingProvider['embed']>(async inputs => { if (++calls === 1) { entered.resolve(); return late.promise }; return inputs.map(() => [1, 0]) })
    const notify = vi.fn(async () => true)
    const runtime = new BookIndexManager({ getProvider: () => provider, pollMs: 60_000, debounceMs: 5, notify })
    const provider = client(embed)
    managers.push(runtime)
    await runtime.control(book, 'enable', 'owner')
    await entered.promise
    const original = readIndexState(book.root)
    const duplicate = duplicateBook()
    late.resolve([[1, 0]])
    await vi.waitFor(() => expect(fs.existsSync(path.join(book.root, '.webnovel/finalized-search.worker.lock'))).toBe(false), { timeout: 8000, interval: 30 })
    expect(readIndexState(book.root)).toMatchObject({ auto: true, paused: false, generation: original.generation, completedChunks: 0 })
    expect(await runtime.status(book)).toMatchObject({ phase: 'failed', lastError: { code: 'duplicate-book-id' } })
    expect(notify).not.toHaveBeenCalled()
    expect(embed).toHaveBeenCalledTimes(1)
    fs.unlinkSync(path.join(duplicate.root, 'work contract/contract.md'))
    await runtime.refresh()
    await ready()
    expect(embed).toHaveBeenCalledTimes(2)
    expect(readIndexState(book.root)).toMatchObject({ auto: true, paused: false, completedChunks: 1 })
  })

  it.each(['enabled', 'disabled', 'paused'] as const)('Caching automaticallyquarantineafterClearCompleteStatus,onlyrestoreoriginalautomaticTask:%s', async mode => {
    const embed = vi.fn<EmbeddingProvider['embed']>(async inputs => inputs.map(() => [1, 0]))
    const provider = client(embed)
    const segment = vi.fn(async (paragraphs: readonly string[]) => [paragraphs.length])
    const scenes = { metadata: { provider: 'fixture', model: 'scene', revision: 'v1' }, segment }
    const original = new BookIndexManager({ getProvider: () => provider, getSceneProvider: () => scenes, debounceMs: 5, pollMs: 60_000 })
    managers.push(original)
    await original.control(book, 'enable', 'owner')
    await ready()
    if (mode !== 'enabled') await original.control(book, mode === 'paused' ? 'pause' : 'disable', 'owner')
    await original.close()
    const before = readIndexState(book.root)
    const sceneBytes = fs.readFileSync(path.join(book.root, '.webnovel/finalized-scenes.json'))
    fs.writeFileSync(path.join(book.root, '.webnovel/finalized-search.sqlite'), 'broken SQLite cache')
    const query = await searchFinalized(book.root, { query: 'OriginalText', provider })
    const phase = mode === 'enabled' ? 'queued' : mode
    expect(query).toMatchObject({ ok: true, mode: 'keyword', index: { ready: false, missing: 1, phase } })
    expect(readIndexState(book.root)).toMatchObject({ generation: before.generation + 1, phase,
      auto: before.auto, paused: before.paused, completedChunks: 0, completedChapters: 0, generated: 0, reused: 0, recipientSession: 'owner' })
    expect(readIndexState(book.root).indexedHead).toBeUndefined()
    expect(readIndexState(book.root).fingerprint).toBeUndefined()
    expect(fs.readdirSync(path.join(book.root, '.webnovel')).filter(name => name.includes('.invalid-'))).toHaveLength(1)
    expect(embed.mock.calls.map(call => call[1])).toEqual(['document'])
    expect(fs.readFileSync(path.join(book.root, '.webnovel/finalized-scenes.json'))).toEqual(sceneBytes)
    const recoveredGeneration = readIndexState(book.root).generation
    await searchFinalized(book.root, { query: 'OriginalText', provider })
    expect(readIndexState(book.root).generation).toBe(recoveredGeneration)
    const restarted = new BookIndexManager({ getProvider: () => provider, getSceneProvider: () => scenes, workspaces: () => [workspace], debounceMs: 5, pollMs: 60_000 })
    managers.push(restarted)
    expect(await restarted.status(book)).toMatchObject({ phase, completedChunks: 0 })
    await restarted.refresh()
    if (mode === 'enabled') {
      await ready()
      expect(embed.mock.calls.map(call => call[1])).toEqual(['document', 'document'])
      expect(readIndexState(book.root).generation).toBe(recoveredGeneration)
      expect(segment).toHaveBeenCalledTimes(1)
    } else {
      await new Promise(resolve => setTimeout(resolve, 60))
      expect(embed).toHaveBeenCalledTimes(1)
      expect(readIndexState(book.root)).toMatchObject({ phase, generation: recoveredGeneration })
    }
  }, 15_000)

  it('After restarting, the newly enabled scene configuration is found; change the model and vector to rebuild the reuse boundary', async () => {
    const embedding = client()
    const old = manager(embedding)
    await old.control(book, 'enable', 'owner')
    await ready()
    await old.close()
    const segment = vi.fn(async (paragraphs: readonly string[]) => [paragraphs.length])
    let scenes = { metadata: { provider: 'fixture', model: 'scene', revision: 'v1' }, segment }
    const runtime = new BookIndexManager({ getProvider: () => embedding, getSceneProvider: () => scenes, workspaces: () => [workspace], pollMs: 50, debounceMs: 5 })
    managers.push(runtime)
    await runtime.refresh()
    await vi.waitFor(() => expect(readIndexState(book.root)).toMatchObject({ phase: 'ready', scenes: { completed: 1 } }), { timeout: 8000 })
    expect(segment).toHaveBeenCalledTimes(1)
    scenes = { ...scenes, metadata: { ...scenes.metadata, model: 'new-model', revision: 'v2' } }
    await runtime.refresh()
    await ready()
    expect(segment).toHaveBeenCalledTimes(1)
    await runtime.control(book, 'rebuild', 'owner')
    await ready()
    expect(segment).toHaveBeenCalledTimes(1)
    await runtime.control(book, 'rescan-scenes', 'owner', 1)
    await ready()
    expect(segment).toHaveBeenCalledTimes(2)
  }, 15_000)

  it('It is disabled by default. When enabled, manual submission will be overridden and design submission will not be repeatedly embedded.', async () => {
    const embed = vi.fn<EmbeddingProvider['embed']>(async inputs => inputs.map(() => [1, 0]))
    const runtime = manager(client(embed))
    await runtime.refresh()
    expect(embed).not.toHaveBeenCalled()
    await runtime.control(book, 'enable', 'owner')
    await ready()
    expect(embed).toHaveBeenCalledTimes(1)
    put('Finalize/volume01/0002-new chapter.md', 'Chapter 2 original text')
    const next = commit('external chapter')
    await ready(next)
    expect(embed).toHaveBeenCalledTimes(2)
    expect(embed.mock.calls[1]![0][0]!.text).toBe('Chapter 2 original text')
    put('outline/Story skeleton.md', 'Just a design update')
    const design = commit('design only')
    await ready(design)
    expect(embed).toHaveBeenCalledTimes(2)
    fs.unlinkSync(path.join(book.root, 'Finalize/volume01/0002-new chapter.md'))
    await ready(commit('delete chapter'))
    expect(readIndexState(book.root).chunks).toBe(1)
    expect(embed).toHaveBeenCalledTimes(2)
  }, 20_000)

  it('Backstage API Suspension does not hinder Git Submit,Submitobserveor failureNochangechangeSubmitresult', async () => {
    const entered = deferred<void>(), response = deferred<readonly (readonly number[])[]>()
    const runtime = manager(client(async () => { entered.resolve(); return response.promise }))
    await runtime.control(book, 'enable', 'owner')
    await entered.promise
    const observed: string[][] = []
    const off = onBookCommit(event => { observed.push([...event.paths]); throw new Error('observer failure') })
    try {
      const result = withBookWrite(book.root, () => {
        writeBatchAtomic(book.root, [{ relPath: 'outline/Story skeleton.md', content: 'Author save can still be completed' }])
        return commitWithIsolatedIndex(book.root, ['outline/Story skeleton.md'], 'design: while embedding')
      })
      expect(result.status).toBe(0)
      await Promise.resolve()
      expect(observed).toEqual([['outline/Story skeleton.md']])
      expect(fs.existsSync(path.join(book.root, '.webnovel/book.lock'))).toBe(false)
    } finally { off(); response.resolve([[1, 0]]) }
    await ready()
  }, 15_000)

  it('After removing the workspace or attaching the table of contents, canceling the bibliographic tracking and map, subsequent submissions will no longer trigger embedding.', async () => {
    const extraWs = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-index-removed-'))
    const extraBookRoot = path.join(extraWs, 'Additional book')
    fs.mkdirSync(path.join(extraBookRoot, 'work contract'), { recursive: true })
    fs.mkdirSync(path.join(extraBookRoot, 'Finalize/volume01'), { recursive: true })
    fs.writeFileSync(path.join(extraBookRoot, 'work contract/contract.md'), '---\nbookid: extra-book\n---\n\n# Additional book\n')
    fs.writeFileSync(path.join(extraBookRoot, 'Finalize/volume01/0001-A.md'), 'Additional Book Chapter 1.')
    const gitExtra = (...args: string[]) => execFileSync('git', args, { cwd: extraBookRoot, encoding: 'utf8', windowsHide: true })
    gitExtra('init', '--quiet')
    gitExtra('config', 'user.name', 'Test'); gitExtra('config', 'user.email', 'test@example.com'); gitExtra('config', 'commit.gpgsign', 'false'); gitExtra('config', 'core.autocrlf', 'false')
    gitExtra('add', '.'); gitExtra('commit', '--quiet', '-m', 'init extra')
    let activeWorkspaces = [workspace, extraWs]
    const embed = vi.fn<EmbeddingProvider['embed']>(async inputs => inputs.map(() => [1, 0]))
    const provider = client(embed)
    const runtime = new BookIndexManager({
      getProvider: () => provider,
      workspaces: () => activeWorkspaces,
      pollMs: 60_000,
      debounceMs: 5,
      retry: { maxRetries: 0 },
    })
    managers.push(runtime)
    try {
      const extraBook: IndexBook = { root: extraBookRoot, bookId: 'extra-book', name: 'Additional book', workspace: extraWs }
      await runtime.refresh()
      await runtime.control(extraBook, 'enable', 'owner')
      await vi.waitFor(() => expect(readIndexState(extraBookRoot).phase).toBe('ready'), { timeout: 8000 })
      const callsBeforeRemove = embed.mock.calls.length
      // RemoveattachedaddDirectoryafterbrushnew,Write off thebibliographyandClosemonitor
      activeWorkspaces = [workspace]
      await runtime.refresh()
      // Subsequent new submissions of additional books shall no longer trigger automatic embedding.
      fs.writeFileSync(path.join(extraBookRoot, 'Finalize/volume01/0002-B.md'), 'Additional Book Chapter 2.')
      gitExtra('add', '.'); gitExtra('commit', '--quiet', '-m', 'after remove')
      await runtime.refresh()
      await new Promise(resolve => setTimeout(resolve, 100))
      expect(embed.mock.calls.length).toBe(callsBeforeRemove)
      // Removed old workspace control Must reject and may not be re-tracked
      await expect(runtime.control(extraBook, 'enable', 'owner')).rejects.toThrow(/Move out of current work scope/)
    } finally {
      await runtime.close()
      removeSync(extraWs)
    }
  }, 15_000)

  it('Concurrency refresh The workspace or directory was removed during junction After redirection, the old keys and monitoring are still completely written off', async () => {
    const extraWs = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-index-redirect-'))
    const redirectTarget = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-index-target-'))
    const extraBookRoot = path.join(extraWs, 'heavy reference book')
    fs.mkdirSync(path.join(extraBookRoot, 'work contract'), { recursive: true })
    fs.mkdirSync(path.join(extraBookRoot, 'Finalize/volume01'), { recursive: true })
    fs.writeFileSync(path.join(extraBookRoot, 'work contract/contract.md'), '---\nbookid: redirect-book\n---\n\n# heavy reference book\n')
    fs.writeFileSync(path.join(extraBookRoot, 'Finalize/volume01/0001-A.md'), 'Re-refer to the first chapter of the book.')
    const gitExtra = (...args: string[]) => execFileSync('git', args, { cwd: extraBookRoot, encoding: 'utf8', windowsHide: true })
    gitExtra('init', '--quiet')
    gitExtra('config', 'user.name', 'Test'); gitExtra('config', 'user.email', 'test@example.com'); gitExtra('config', 'commit.gpgsign', 'false'); gitExtra('config', 'core.autocrlf', 'false')
    gitExtra('add', '.'); gitExtra('commit', '--quiet', '-m', 'init redirect')
    let activeWorkspaces = [workspace, extraWs]
    const entered = deferred<void>(), release = deferred<readonly (readonly number[])[]>()
    let holdFirst = false
    const embed = vi.fn<EmbeddingProvider['embed']>(async inputs => {
      if (holdFirst) { holdFirst = false; entered.resolve(); return release.promise }
      return inputs.map(() => [1, 0])
    })
    const provider = client(embed)
    const runtime = new BookIndexManager({
      getProvider: () => provider,
      workspaces: () => activeWorkspaces,
      pollMs: 60_000,
      debounceMs: 5,
      retry: { maxRetries: 0 },
    })
    managers.push(runtime)
    try {
      const extraBook: IndexBook = { root: extraBookRoot, bookId: 'redirect-book', name: 'heavy reference book', workspace: extraWs }
      await runtime.refresh()
      await runtime.control(extraBook, 'enable', 'owner')
      await vi.waitFor(() => expect(readIndexState(extraBookRoot).phase).toBe('ready'), { timeout: 8000 })
      // Concurrency refresh:No.oncearecarry outtimeRemove extraWs and trigger a second time refresh,Not allowedMissed write-off
      const firstRefresh = runtime.refresh()
      activeWorkspaces = [workspace]
      const secondRefresh = runtime.refresh()
      await Promise.all([firstRefresh, secondRefresh])
      // Even if the original directory has been emptied and redirected to point to redirectTarget of junction,originalbookhas beenthoroughBottomWrite offandYessafeDeleteDirectory(NoneResidue watcher handle)
      removeSync(extraWs)
      fs.symlinkSync(redirectTarget, extraWs, process.platform === 'win32' ? 'junction' : 'dir')
      await runtime.refresh()
      expect((runtime as unknown as { books: Map<string, unknown> }).books.has(extraBookRoot)).toBe(false)
      // On the way control periodworkspaceBeRemovetime,control Must reject and may not reinsert removed titles books
      fs.unlinkSync(extraWs)
      fs.mkdirSync(path.join(extraBookRoot, 'work contract'), { recursive: true })
      fs.mkdirSync(path.join(extraBookRoot, 'Finalize/volume01'), { recursive: true })
      fs.writeFileSync(path.join(extraBookRoot, 'work contract/contract.md'), '---\nbookid: redirect-book\n---\n\n# heavy reference book\n')
      fs.writeFileSync(path.join(extraBookRoot, 'Finalize/volume01/0001-A.md'), 'Re-referring to the first chapter of the book reconstruction.')
      gitExtra('init', '--quiet')
      gitExtra('config', 'user.name', 'Test'); gitExtra('config', 'user.email', 'test@example.com'); gitExtra('config', 'commit.gpgsign', 'false'); gitExtra('config', 'core.autocrlf', 'false')
      gitExtra('add', '.'); gitExtra('commit', '--quiet', '-m', 'reinit')
      activeWorkspaces = [workspace, extraWs]
      await runtime.refresh()
      holdFirst = true
      await runtime.control(extraBook, 'enable', 'owner')
      await entered.promise
      const pendingControl = runtime.control(extraBook, 'update', 'owner')
      activeWorkspaces = [workspace]
      await runtime.refresh()
      release.resolve([[1, 0]])
      await expect(pendingControl).rejects.toThrow(/Move out of current work scope/)
      expect((runtime as unknown as { books: Map<string, unknown> }).books.has(extraBookRoot)).toBe(false)
      // Move out of workspace and redirect to unregistered directory B after,old status / control / graphs.control No tracking is allowed B,Activitiesrootis emptyAgain refresh Nor does it trigger indexes or graphs
      const unregisteredWs = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-index-unreg-'))
      const unregBookRoot = path.join(unregisteredWs, 'unregistered certificate')
      fs.mkdirSync(path.join(unregBookRoot, 'work contract'), { recursive: true })
      fs.mkdirSync(path.join(unregBookRoot, 'Finalize/volume01'), { recursive: true })
      fs.writeFileSync(path.join(unregBookRoot, 'work contract/contract.md'), '---\nbookid: unreg-book\n---\n\n# unregistered certificate\n')
      fs.writeFileSync(path.join(unregBookRoot, 'Finalize/volume01/0001-A.md'), 'The text of the unregistered book.')
      const gitUnreg = (...args: string[]) => execFileSync('git', args, { cwd: unregBookRoot, encoding: 'utf8', windowsHide: true })
      gitUnreg('init', '--quiet')
      gitUnreg('config', 'user.name', 'Test'); gitUnreg('config', 'user.email', 'test@example.com'); gitUnreg('config', 'commit.gpgsign', 'false'); gitUnreg('config', 'core.autocrlf', 'false')
      gitUnreg('add', '.'); gitUnreg('commit', '--quiet', '-m', 'init unreg')
      await changeIndexState(unregBookRoot, state => ({ ...state, auto: true, phase: 'queued', generation: 1 }))
      const unregBook: IndexBook = { root: unregBookRoot, bookId: 'unreg-book', name: 'unregistered certificate', workspace: unregisteredWs }
      const callsBeforeUnreg = embed.mock.calls.length
      try {
        await runtime.status(unregBook)
        await expect(runtime.control(unregBook, 'enable', 'owner')).rejects.toThrow(/Move out of current work scope/)
        await expect(runtime.graphs.control(unregBook, 'build', 'bad-token')).rejects.toThrow(/Move out of current work scope/)
        activeWorkspaces = []
        await runtime.refresh()
        await new Promise(resolve => setTimeout(resolve, 60))
        expect((runtime as unknown as { books: Map<string, unknown> }).books.size).toBe(0)
        expect((runtime.graphs as unknown as { books: Map<string, unknown> }).books.size).toBe(0)
        expect(embed.mock.calls.length).toBe(callsBeforeUnreg)
      } finally {
        removeSync(unregisteredWs)
      }
      // between scans status RegisterofDirectoryinRemoveafteralsoWillcompleteWrite off,NoResidue
      const transientWs = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-index-transient-'))
      const transientBookRoot = path.join(transientWs, 'temporary book')
      fs.mkdirSync(path.join(transientBookRoot, 'work contract'), { recursive: true })
      fs.mkdirSync(path.join(transientBookRoot, 'Finalize/volume01'), { recursive: true })
      fs.writeFileSync(path.join(transientBookRoot, 'work contract/contract.md'), '---\nbookid: transient-book\n---\n\n# temporary book\n')
      fs.writeFileSync(path.join(transientBookRoot, 'Finalize/volume01/0001-A.md'), 'Temporary book text.')
      const transientBook: IndexBook = { root: transientBookRoot, bookId: 'transient-book', name: 'temporary book', workspace: transientWs }
      try {
        activeWorkspaces = [transientWs]
        await runtime.status(transientBook)
        expect((runtime as unknown as { books: Map<string, unknown> }).books.size).toBe(1)
        activeWorkspaces = []
        await runtime.refresh()
        expect((runtime as unknown as { books: Map<string, unknown> }).books.size).toBe(0)
        expect((runtime.graphs as unknown as { books: Map<string, unknown> }).books.size).toBe(0)
      } finally {
        removeSync(transientWs)
      }
    } finally {
      await runtime.close()
      try { if (fs.lstatSync(extraWs).isSymbolicLink()) fs.unlinkSync(extraWs); else removeSync(extraWs) } catch { /* ignore */ }
      removeSync(redirectTarget)
    }
  }, 25_000)

  it('While waiting for the first round of refresh, the concurrently removed workspace will be written off immediately and synchronously without starting the old timer or index request.', async () => {
    const extraWs = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-index-race-'))
    const extraBookRoot = path.join(extraWs, 'Competition book')
    fs.mkdirSync(path.join(extraBookRoot, 'work contract'), { recursive: true })
    fs.mkdirSync(path.join(extraBookRoot, 'Finalize/volume01'), { recursive: true })
    fs.writeFileSync(path.join(extraBookRoot, 'work contract/contract.md'), '---\nbookid: race-book\n---\n\n# Competition book\n')
    fs.writeFileSync(path.join(extraBookRoot, 'Finalize/volume01/0001-A.md'), 'Chapter 1 of the Competition Book.')
    const gitRace = (...args: string[]) => execFileSync('git', args, { cwd: extraBookRoot, encoding: 'utf8', windowsHide: true })
    gitRace('init', '--quiet')
    gitRace('config', 'user.name', 'Test'); gitRace('config', 'user.email', 'test@example.com'); gitRace('config', 'commit.gpgsign', 'false'); gitRace('config', 'core.autocrlf', 'false')
    gitRace('add', '.'); gitRace('commit', '--quiet', '-m', 'init race')
    await changeIndexState(extraBookRoot, state => ({ ...state, auto: true, phase: 'queued', generation: 1 }))
    let activeWorkspaces = [extraWs]
    const embed = vi.fn<EmbeddingProvider['embed']>(async inputs => inputs.map(() => [1, 0]))
    const runtime = new BookIndexManager({
      getProvider: () => client(embed),
      workspaces: () => activeWorkspaces,
      pollMs: 60_000,
      debounceMs: 1,
      retry: { maxRetries: 0 },
    })
    managers.push(runtime)
    try {
      const first = runtime.refresh()
      activeWorkspaces = []
      const second = runtime.refresh()
      await Promise.all([first, second])
      await new Promise(resolve => setTimeout(resolve, 60))
      expect((runtime as unknown as { books: Map<string, unknown> }).books.size).toBe(0)
      expect((runtime.graphs as unknown as { books: Map<string, unknown> }).books.size).toBe(0)
      expect(embed).not.toHaveBeenCalled()
    } finally {
      await runtime.close()
      removeSync(extraWs)
    }
  }, 15_000)

  it('pauseandRestartReservesuccessbatch,not dependent onLord Agent survive', async () => {
    put('Finalize/volume01/0002-Next chapter.md', 'Chapter 2 original text'); commit('second')
    const entered = deferred<void>(), response = deferred<readonly (readonly number[])[]>()
    let block = true, calls = 0
    const provider = client(async () => {
      calls++
      if (calls === 2 && block) { entered.resolve(); return response.promise }
      return [[1, 0]]
    })
    const original = manager(provider)
    await original.control(book, 'enable', 'owner')
    await entered.promise
    expect(readIndexState(book.root).completedChunks).toBe(1)
    await original.close()
    block = false
    response.resolve([[1, 0]])
    const restarted = manager(provider)
    await restarted.refresh()
    await ready()
    expect(readIndexState(book.root)).toMatchObject({ completedChunks: 2, reused: 1, generated: 1, recipientSession: 'owner' })
    expect(calls).toBe(3)
    await restarted.control(book, 'pause', 'owner')
    put('Finalize/volume01/0003-Final chapter.md', 'Chapter 3 original text'); const newest = commit('while paused')
    await restarted.refresh()
    expect(readIndexState(book.root).phase).toBe('paused')
    expect(calls).toBe(3)
    await restarted.control(book, 'resume', 'owner')
    await ready(newest)
    expect(calls).toBe(4)
  }, 20_000)

  it('The reason for failure to retain and the receiving session will be delivered only once after the recipient is restored.', async () => {
    let receiver = false
    const deliveries: string[] = []
    const runtime = manager(client(async () => { throw { code: 'http-error', httpStatus: 401 } }), (_book, notice) => {
      expect(notice.sessionId).toBe('owner-session')
      if (!receiver) return false
      deliveries.push(notice.id); return true
    })
    await runtime.control(book, 'enable', 'owner-session')
    await vi.waitFor(() => expect(readIndexState(book.root).phase).toBe('failed'), { timeout: 8000, interval: 30 })
    expect(readIndexState(book.root).notice?.error.message).toContain('401')
    expect(deliveries).toEqual([])
    receiver = true
    await runtime.refresh()
    await vi.waitFor(() => expect(readIndexState(book.root).notice?.delivered).toBe(true), { timeout: 8000, interval: 30 })
    await runtime.refresh()
    expect(deliveries).toHaveLength(1)
  }, 15_000)

  it('Two running instances coordinate the same persistent task and do not replace each other or repeat requests.', async () => {
    const entered = deferred<void>(), response = deferred<readonly (readonly number[])[]>()
    const embed = vi.fn<EmbeddingProvider['embed']>(async () => { entered.resolve(); return response.promise })
    const provider = client(embed)
    const first = manager(provider), second = manager(provider)
    await first.control(book, 'enable', 'owner')
    await entered.promise
    const generation = readIndexState(book.root).generation
    await second.refresh()
    await new Promise(resolve => setTimeout(resolve, 100))
    expect(readIndexState(book.root).generation).toBe(generation)
    expect(embed).toHaveBeenCalledTimes(1)
    response.resolve([[1, 0]])
    await ready()
  }, 15_000)

  it('worktree of git Files and sharing refs All capablePositioning,branchswitchbrushnewSource', async () => {
    const original = book
    const alternateWorkspace = path.join(workspace, 'linked')
    fs.mkdirSync(alternateWorkspace)
    const alternateRoot = path.join(alternateWorkspace, 'branch works')
    git('worktree', 'add', '--quiet', '-b', 'index-side', alternateRoot)
    book = { ...book, root: alternateRoot, workspace: alternateWorkspace }
    expect(fs.lstatSync(path.join(book.root, '.git')).isFile()).toBe(true)
    const watches = await bookGitWatchPaths(book.root)
    expect(watches.some(directory => directory.startsWith(path.join(original.root, '.git')))).toBe(true)
    const embed = vi.fn<EmbeddingProvider['embed']>(async inputs => inputs.map(() => [1, 0]))
    const runtime = manager(client(embed), undefined, () => [workspace, alternateWorkspace])
    await runtime.control(book, 'enable', 'owner')
    await ready()
    put('Finalize/volume01/0001-Beginning.md', 'branch new text'); const changed = commit('side edit')
    await ready(changed)
    git('checkout', '--quiet', '--detach', 'HEAD~1')
    await ready()
    expect(embed.mock.calls.some(call => call[0][0]?.text === 'branch new text')).toBe(true)
    await runtime.close()
    book = original
    expect(path.resolve(alternateRoot).startsWith(path.resolve(workspace) + path.sep)).toBe(true)
    git('worktree', 'remove', '--force', alternateRoot)
  }, 25_000)
})
