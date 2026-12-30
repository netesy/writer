import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { createRequire } from 'node:module'
import { serializeDocument, type GraphModelInput, type GraphModelProvider } from '@webnovel/core'
import { removeSync } from '../../core/src/repo/remove'
import { StudyService } from '../src/study/service'
import { GraphIndexManager } from '../src/indexing/graph-manager'
import { readGraphState, readGraphCache } from '../src/indexing/graph-storage'
import { extractionInput, validateExtraction } from '../src/study/graph-extraction'

let root: string, book: string, manager: GraphIndexManager, provider: GraphModelProvider | undefined
let calls: GraphModelInput[]
const put = (relative: string, body: string) => { const target = path.join(book, relative); fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, body) }
const ref = () => new StudyService(root).indexBook('book:graph-index')
const graph = () => new StudyService(root).graph('book:graph-index')
const state = () => readGraphState(book, 'graph-index')
const factPath = 'world book/Profile/A.md'
function sampleProvider(revision = 'one'): GraphModelProvider {
  return { metadata: { provider: 'fixture', model: 'fixture', revision, timeoutMs: 1000 },
    inputChars: input => JSON.stringify(input).length,
    extract: async input => {
      calls.push(input)
      return { data: { relations: [{ from: 'A', to: 'B', relation: 'rescue', qualifier: 'asserted', quote: input.text }] }, usage: { inputTokens: 20, outputTokens: 10 } }
    }, close: async () => {} }
}
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'graph-index-')); book = path.join(root, 'test book')
  put('work contract/contract.md', serializeDocument({ Bookid: 'graph-index', BookstoreFormatVersion: 1 }, 'test book'))
  put(factPath, serializeDocument({ Name_2: 'A', Type: 'Characters', Nature: 'Plan_2' }, 'future plans.\n### facts@No.0001Chapter\nArescueGot itB.'))
  put('world book/Profile/B.md', serializeDocument({ Name_2: 'B', Type: 'Characters', Nature: 'Plan_2' }, 'plan.\n### facts@No.0001Chapter\n'))
  calls = []; provider = sampleProvider(); manager = new GraphIndexManager(() => provider)
})
afterEach(async () => { await manager.close(); removeSync(root) })
const enable = async () => manager.control(ref(), 'enable', manager.preview(ref(), 'enable').token)
const ready = () => vi.waitFor(() => expect(state().phase).toBe('ready'), { timeout: 5000, interval: 20 })

describe('Independent map cache and model tasks', () => {
  it('Read when not enabled/Preview/brushnewaveragezeromodelcall,zerorunDirectory,clearbuildNoNeedmodel', async () => {
    provider = undefined
    const first = graph(); manager.track(ref()); await manager.refresh()
    const preview = manager.preview(ref(), 'build')
    expect(first.index?.cache).toBe('missing'); expect(preview.provider).toBeUndefined()
    expect(calls).toHaveLength(0); expect(fs.existsSync(path.join(book, '.webnovel'))).toBe(false)
    await manager.control(ref(), 'build', preview.token)
    expect(state().enabled).toBe(false); expect(graph().index?.cache).toBe('ready')
    expect(calls).toHaveLength(0)
  })
  it('Manually startuseafterchaseArticlepublish,reopen/brushnewReuse;NewfactsOnly smokeNewinput', async () => {
    await enable(); await ready()
    expect(calls).toHaveLength(1)
    expect(graph().edges.filter(edge => edge.evidenceKind === 'extracted')).toHaveLength(1)
    expect(calls[0]!.text).not.toContain('future plans')
    const used = state().calls
    await manager.refresh(); graph(); graph(); expect(calls).toHaveLength(1)
    fs.appendFileSync(path.join(book, factPath), '\n### facts@No.0002Chapter\nAAgaintimesrescueGot itB.\n')
    expect(graph().edges.filter(edge => edge.evidenceKind === 'extracted')).toHaveLength(0)
    await manager.refresh(); await ready()
    expect(calls).toHaveLength(2)
    expect(state().calls).toBe(used + 1)
    expect(graph().edges.filter(edge => edge.evidenceKind === 'extracted')).toHaveLength(2)
    expect(fs.existsSync(path.join(book, '.webnovel/finalized-search.sqlite'))).toBe(false)
  })
  it('Accumulated calls and usage are only counted and do not prevent subsequent increments.', async () => {
    await enable(); await ready()
    const filename = path.join(book, '.webnovel/story-graph-state.json')
    fs.writeFileSync(filename, JSON.stringify({ ...state(), calls: 2000, inputTokens: 20000000 }))
    fs.appendFileSync(path.join(book, factPath), '\n### facts@No.0002Chapter\nAstillhelpB.\n')
    await manager.refresh()
    await ready(); expect(calls).toHaveLength(2)
    expect(state()).toMatchObject({ calls: 2001, inputTokens: 20000020, outputTokens: 20 })
    expect(JSON.parse(fs.readFileSync(filename, 'utf8'))).not.toHaveProperty('budget')
  })
  it('The completed result will be retained after timeout, and no request will be sent again for pause and failed refresh.', async () => {
    fs.appendFileSync(path.join(book, factPath), '\n### facts@No.0002Chapter\nAstillhelpB.\n')
    const original = sampleProvider()
    provider = { ...original, metadata: { ...original.metadata, timeoutMs: 100 }, extract: async input => {
      if (input.text.includes('still')) { calls.push(input); return new Promise(() => {}) }
      return original.extract(input)
    } }
    await enable()
    await vi.waitFor(() => expect(state().phase).toBe('failed'), { timeout: 5000, interval: 20 })
    expect(readGraphCache(book, 'graph-index').extractions.filter(row => !row.error)).toHaveLength(1)
    expect(calls).toHaveLength(2)
    await manager.refresh(); expect(calls).toHaveLength(2)
  })
  it('The entity context only sends relevant names and retains all candidates with the same name; irrelevant new characters do not re-extract old facts.', async () => {
    put('world book/Profile/Others.md', serializeDocument({ Name_2: 'Others', Type: 'Characters', Nature: 'Plan_2' }, 'Plan_2'))
    const source = new StudyService(root).graphSource('book:graph-index'), evidence = source.evidence!.find(item => item.eligible)!
    expect(extractionInput(source, evidence).entities.map(item => item.label).sort()).toEqual(['A', 'B'].sort())
    await enable(); await ready(); expect(calls).toHaveLength(1)
    put('world book/Profile/new stranger.md', serializeDocument({ Name_2: 'new stranger', Type: 'Characters', Nature: 'Plan_2' }, 'Plan_2'))
    await manager.refresh(); await ready(); expect(calls).toHaveLength(1)
    expect(graph().edges.filter(item => item.evidenceKind === 'extracted')).toHaveLength(1)
    put('world book/Profile/B has the same name.md', serializeDocument({ Name_2: 'B', Type: 'Characters', Nature: 'Plan_2' }, 'Plan_2'))
    const ambiguous = new StudyService(root).graphSource('book:graph-index')
    expect(extractionInput(ambiguous, ambiguous.evidence!.find(item => item.eligible)!).entities.filter(item => item.label === 'B')).toHaveLength(2)
    await manager.refresh(); await ready(); expect(calls).toHaveLength(2)
    expect(graph().edges.filter(item => item.evidenceKind === 'extracted')).toHaveLength(0)
  })
  it('Pause can be canceled if you do not cooperate with the response, and late results will not be released; resume and retain call records', async () => {
    let finish!: (value: Awaited<ReturnType<GraphModelProvider['extract']>>) => void
    const hang = new Promise<Awaited<ReturnType<GraphModelProvider['extract']>>>(resolve => { finish = resolve })
    provider = { ...sampleProvider(), extract: input => { calls.push(input); return hang } }
    await enable(); await vi.waitFor(() => expect(calls).toHaveLength(1), { timeout: 5000, interval: 20 })
    await manager.control(ref(), 'pause')
    await manager.close()
    finish({ data: { relations: [{ from: 'A', to: 'B', relation: 'rescue', qualifier: 'asserted', quote: calls[0]!.text }] } })
    await Promise.resolve()
    expect(state().phase).toBe('paused'); expect(state().calls).toBe(1)
    expect(graph().edges).toHaveLength(0)
    provider = sampleProvider(); manager = new GraphIndexManager(() => provider)
    await manager.control(ref(), 'resume', manager.preview(ref(), 'resume').token)
    await ready(); expect(state().calls).toBe(2)
  })
  it('modelchangepause,Change nameorSamemtimeChanging words immediately invalidates the original source evidence.', async () => {
    await enable(); await ready()
    provider = sampleProvider('two'); await manager.refresh()
    expect(state().phase).toBe('model-changed'); expect(calls).toHaveLength(1)
    const target = path.join(book, factPath), before = fs.statSync(target)
    fs.writeFileSync(target, fs.readFileSync(target, 'utf8').replace('rescue', 'object'))
    fs.utimesSync(target, before.atime, before.mtime)
    expect(graph().edges).toHaveLength(0)
    await manager.control(ref(), 'update', manager.preview(ref()).token); await ready()
    expect(calls).toHaveLength(2)
    fs.renameSync(target, path.join(book, 'world book/Profile/A changes his name.md'))
    expect(graph().edges).toHaveLength(0)
  })
  it('Stale previews, bad caches, and link caches cannot trigger model or silent repairs', async () => {
    const preview = manager.preview(ref(), 'enable')
    fs.appendFileSync(path.join(book, factPath), '\nYesChange.')
    await expect(manager.control(ref(), 'enable', preview.token)).rejects.toThrow('Re-preview')
    fs.mkdirSync(path.join(book, '.webnovel'), { recursive: true })
    const file = path.join(book, '.webnovel/story-graph.sqlite')
    fs.writeFileSync(file, 'not-a-database')
    expect(graph().index?.cache).toBe('invalid'); expect(fs.readFileSync(file, 'utf8')).toBe('not-a-database')
    fs.unlinkSync(file)
    const outside = path.join(root, 'outside-cache'); fs.writeFileSync(outside, 'keep')
    fs.linkSync(outside, file)
    expect(readGraphCache(book, 'graph-index').status).toBe('invalid')
    expect(calls).toHaveLength(0)
  })
  it('Failures with unchanged source will not be automatically retried due to polling, and will only be called after explicit retry.', async () => {
    provider = { ...sampleProvider(), extract: async input => { calls.push(input); throw new Error('fixture-failure') } }
    await enable(); await vi.waitFor(() => expect(state().phase).toBe('failed'), { timeout: 5000, interval: 20 })
    await manager.refresh(); expect(calls).toHaveLength(1)
    provider = sampleProvider()
    const preview = manager.preview(ref(), 'retry')
    expect(preview.pending).toBe(1)
    await manager.control(ref(), 'retry', preview.token); await ready()
    expect(calls).toHaveLength(2)
  })
  it('The complete rebuild preview will count all sources, and the old library and accumulated usage will be retained after confirmation.', async () => {
    await enable(); await ready()
    const preview = manager.preview(ref(), 'rebuild')
    expect(preview.pending).toBe(1)
    await expect(manager.control(ref(), 'update', preview.token)).rejects.toThrow('Re-preview')
    await manager.control(ref(), 'rebuild', preview.token); await ready()
    expect(calls).toHaveLength(2); expect(state().calls).toBe(2)
    expect(fs.readdirSync(path.join(book, '.webnovel')).some(name => name.startsWith('story-graph.sqlite.replaced-'))).toBe(true)
  })
  it('readWALSchema cache not createdshm/walor recover files', async () => {
    await enable(); await ready(); await manager.close()
    const file = path.join(book, '.webnovel/story-graph.sqlite')
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
    const db = new DatabaseSync(file); db.exec('PRAGMA journal_mode=WAL'); db.close()
    const before = fs.readdirSync(path.dirname(file)), bytes = fs.readFileSync(file)
    expect(readGraphCache(book, 'graph-index').status).toBe('invalid')
    expect(fs.readdirSync(path.dirname(file))).toEqual(before)
    expect(fs.readFileSync(file)).toEqual(bytes)
  })
  it('The extraction rule upgrade enables the old cache to be updated, and no request is sent for normal reading.', async () => {
    await enable(); await ready()
    const file = path.join(book, '.webnovel/story-graph.sqlite')
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
    const db = new DatabaseSync(file), row = db.prepare('SELECT payload FROM extractions').get()!
    const payload = JSON.parse(String(row.payload)); payload.version = 'older-rule'
    db.prepare('UPDATE extractions SET payload=?').run(JSON.stringify(payload)); db.close()
    expect(graph().index?.cache).toBe('stale'); expect(calls).toHaveLength(1)
    await manager.refresh(); await vi.waitFor(() => expect(calls).toHaveLength(2), { timeout: 5000, interval: 20 }); await ready()
    expect(graph().index?.cache).toBe('ready')
  })
  it('Missing caches are only rebuilt by the enabled background, and no requests are issued for normal reads and paused refreshes.', async () => {
    await enable(); await ready()
    fs.unlinkSync(path.join(book, '.webnovel/story-graph.sqlite'))
    expect(graph().index?.cache).toBe('missing'); expect(calls).toHaveLength(1)
    await manager.refresh(); await ready(); expect(calls).toHaveLength(2)
    await manager.control(ref(), 'pause')
    fs.unlinkSync(path.join(book, '.webnovel/story-graph.sqlite'))
    await manager.refresh()
    expect(graph().index?.cache).toBe('missing'); expect(calls).toHaveLength(2)
  })
  it('Deterministic updates retain paused and accumulated usage, and do not implicitly resume extraction.', async () => {
    await enable(); await ready(); await manager.control(ref(), 'pause')
    const previous = state()
    fs.appendFileSync(path.join(book, factPath), '\n### facts@No.0002Chapter\nAAgaintimeshelpB.\n')
    await manager.control(ref(), 'build', manager.preview(ref(), 'build').token)
    await manager.refresh()
    expect(state()).toMatchObject({ enabled: true, paused: true, phase: 'paused', generation: previous.generation, calls: previous.calls })
    expect(calls).toHaveLength(1)
    await manager.control(ref(), 'resume', manager.preview(ref(), 'resume').token)
    await ready(); expect(calls).toHaveLength(2)
  })
  it('Corrupted deep relational caches are kept live and the backend explicitly fails instead of reusing them as successes', async () => {
    await enable(); await ready()
    const file = path.join(book, '.webnovel/story-graph.sqlite')
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
    const db = new DatabaseSync(file)
    const row = db.prepare('SELECT payload FROM extractions').get()!
    const payload = JSON.parse(String(row.payload)); payload.relations[0].offset = -1
    db.prepare('UPDATE extractions SET payload=?').run(JSON.stringify(payload)); db.close()
    const bytes = fs.readFileSync(file)
    expect(graph().index?.cache).toBe('invalid')
    await manager.refresh(); await vi.waitFor(() => expect(state().phase).toBe('failed'), { timeout: 5000, interval: 20 })
    expect(fs.readFileSync(file)).toEqual(bytes); expect(calls).toHaveLength(1)
  })
  it('After the workspace is removed reconcileWorkspaces Interrupt in-flight map tasks and stop polling', async () => {
    let finish!: (value: Awaited<ReturnType<GraphModelProvider['extract']>>) => void
    const hang = new Promise<Awaited<ReturnType<GraphModelProvider['extract']>>>(resolve => { finish = resolve })
    provider = { ...sampleProvider(), extract: input => { calls.push(input); return hang } }
    await enable()
    await vi.waitFor(() => expect(calls).toHaveLength(1), { timeout: 5000, interval: 20 })
    manager.reconcileWorkspaces(new Set())
    finish({ data: { relations: [{ from: 'A', to: 'B', relation: 'rescue', qualifier: 'asserted', quote: calls[0]!.text }] } })
    await Promise.resolve()
    await manager.refresh()
    expect(calls).toHaveLength(1)
    expect(graph().edges).toHaveLength(0)
  })
})

it('Structure check retains negation/testimony,RepeatcitationNeedclearprefaceNo.,AmbiguityidentityLeave it for futureBelong', () => {
  const input: GraphModelInput = { sourceKind: 'world-append', fields: {}, text: 'A is not B\'s master. Some people claim that A is B\'s master. repeat. repeat.',
    entities: [{ id: 'a', label: 'A', aliases: [] }, { id: 'b', label: 'B', aliases: [] }, { id: 'c', label: 'B', aliases: [] }] }
  const result = validateExtraction({ relations: [
    { from: 'A', to: 'B', relation: 'master and apprentice', qualifier: 'negated', quote: 'A is not B\'s master.' },
    { from: 'a', to: 'b', relation: 'master and apprentice', qualifier: 'reported', quote: 'Some people claim that A is B\'s master.' },
    { from: 'a', to: 'b', relation: 'Repeat', qualifier: 'uncertain', quote: 'Repeat.' },
    { from: 'a', to: 'b', relation: 'forgery', qualifier: 'asserted', quote: 'The original text does not exist.' },
  ] }, input)
  expect(result.relations).toHaveLength(2); expect(result.rejected).toBe(2)
  expect(result.relations[0]).toMatchObject({ assigned: false, qualifier: 'negated' })
  expect(result.relations[1]).toMatchObject({ assigned: false, qualifier: 'reported' })
})
