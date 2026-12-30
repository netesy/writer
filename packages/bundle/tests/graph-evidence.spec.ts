import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { documentHash, parseLedgerHistory, serializeDocument, timelineStoryTime } from '@webnovel/core'
import { removeSync } from '../../core/src/repo/remove'
import { StudyService } from '../src/study/service'
import { projectStoryGraph } from '../src/study/graph-types'
import { createEditorStore, fileKey } from '../src/client/store'
import { callStudy } from '../src/client/api'
import { GRAPH_PROMPT_VERSION, graphIdentityHash, overlayExtractions } from '../src/study/graph-extraction'

vi.mock('../src/client/api', async original => ({ ...await original<typeof import('../src/client/api')>(), callStudy: vi.fn() }))
const request = vi.mocked(callStudy)
let root: string, book: string
const put = (relative: string, raw: string) => { const target = path.join(book, relative); fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, raw) }
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'graph-evidence-')); book = path.join(root, 'test book')
  put('work contract/contract.md', serializeDocument({ Bookid: 'evidence', BookstoreFormatVersion: 1 }, 'evidence sample'))
  request.mockReset()
})
afterEach(() => removeSync(root))
const service = () => new StudyService(root)

describe('Complete precipitation and accurate sources', () => {
  it('Concurrencyread onlySourcewithsyncpathconsistent,ReserveBOMand refuse to share hard links', async () => {
    const relative = 'world book/Profile/A.md'
    put(relative, '\uFEFF' + serializeDocument({ Name_2: 'A', Type: 'Characters', Nature: 'Facts', Source_2: 'No.2Chapter' }, 'A helps B.').replaceAll('\n', '\r\n'))
    const before = service().graph('book:evidence')
    const first = await service().graphForReader('book:evidence'), repeated = await service().graphForReader('book:evidence')
    expect(first).toEqual(before)
    expect(repeated.records).toBe(first.records)
    const target = path.join(book, relative), stat = fs.statSync(target)
    fs.writeFileSync(target, fs.readFileSync(target, 'utf8').replace('help', 'object')); fs.utimesSync(target, stat.atime, stat.mtime)
    expect((await service().graphForReader('book:evidence')).fingerprint).not.toBe(before.fingerprint)
    fs.linkSync(target, path.join(book, 'world book/Profile/share.md'))
    const refused = await service().graphForReader('book:evidence')
    expect(refused.records).toHaveLength(0); expect(refused.warnings).toHaveLength(2)
    await expect(service().graphForReader('book:evidence', AbortSignal.abort())).rejects.toThrow()
    expect(fs.existsSync(path.join(book, '.webnovel'))).toBe(false)
  })
  it('The old timeline prefix is no longer read as the current field, and normal text does not infer time', () => {
    const fields = { ChapterNumber: 'No.3Chapter', Source_2: 'Finalize/volume01/0003-ferry.md', RecordOfDecision: 'Fixture Approval' }
    expect(timelineStoryTime({ Field: fields, Text_2: 'event:two peoplemeet\ntime point:Early next morning\nText.' })).toBeUndefined()
    expect(timelineStoryTime({ Field: { ...fields, Event: 'new format event' }, Text_2: 'event:This isin the textExampleson\ntime point:andNotField' })).toBeUndefined()
    expect(timelineStoryTime({ Field: { Source_2: 'No.3Chapter' }, Text_2: 'event:Exampleson\ntime point:Nocan infer' })).toBeUndefined()
    expect(timelineStoryTime({ Field: fields, Text_2: 'event:Exampleson\ntime point:A\ntime point:B' })).toBeUndefined()
    expect(timelineStoryTime({ Field: fields, Text_2: '```\nevent:fenceExample\ntime point:NomakeField\n```' })).toBeUndefined()
  })
  it('pumptakeafterofsoncitationStillYespreciseraw bytesrange,containsCRLFand nonBMPcharacter', () => {
    const raw = '\uFEFF' + serializeDocument({ Name_2: 'A', Nature: 'Plan_2' }, 'plan.\n### facts@No.0002Chapter\nPrevious article.\n🌊AhelpGot itB.\nFollowafterfarewell.\nLater text.').replaceAll('\n', '\r\n')
    put('world book/Profile/A.md', raw)
    put('world book/Profile/B.md', serializeDocument({ Name_2: 'B', Nature: 'Plan_2' }, 'Plan_2'))
    const graph = service().graph('book:evidence'), evidence = graph.evidence!.find(item => item.sourceKind === 'world-append')!
    const quote = '🌊AhelpGot itB.\nFollowafterfarewell.'
    const result = overlayExtractions(graph, [{ version: GRAPH_PROMPT_VERSION, key: 'fixture', evidenceId: evidence.id, sourceHash: evidence.location.hash, identityHash: graphIdentityHash(graph), revision: 'one', model: 'fixture', rejected: 0,
      relations: [{ from: 'world:world book/Profile/A.md', to: 'world:world book/Profile/B.md', relation: 'rescue', qualifier: 'asserted', quote, offset: evidence.location.quote.indexOf(quote), assigned: true }] }])
    const extracted = result.evidence!.at(-1)!
    expect(raw.slice(extracted.rawFrom, extracted.rawTo).replaceAll('\r\n', '\n')).toBe(quote)
    expect(Buffer.from(raw).subarray(extracted.byteFrom, extracted.byteTo).toString().replaceAll('\r\n', '\n')).toBe(quote)
    expect(extracted.byteFrom).toBe(Buffer.byteLength(raw.slice(0, extracted.rawFrom)))
    expect(service().read(extracted.source).body.slice(extracted.location.from, extracted.location.to)).toBe(quote)
  })
  it('BOM,CRLF,RepeatcitationandlongfactspresseachsinceoriginalrangePositioning,readNoCreate cache', () => {
    const raw = '\uFEFF' + serializeDocument({ Name_2: 'Lin Zhou', Type: 'Characters', Nature: 'Plan_2' },
      'planNoYespumptake.\n### facts@No.0001Chapter\nSource:Finalize/volume01/0001-first meeting.md\nsamesentencefacts.\n### facts@No.0002Chapter\nSource:Finalize/volume01/0002-looking back.md\nsamesentencefacts.\n' + 'Very long addition.'.repeat(200)).replaceAll('\n', '\r\n')
    const relative = 'world book/Profile/Lin Zhou.md'; put(relative, raw)
    const graph = service().graph('book:evidence'), evidence = graph.evidence!
    expect(evidence).toHaveLength(3)
    expect(evidence.map(item => item.eligible)).toEqual([false, true, true])
    expect(evidence[2]!.location.quote.length).toBeGreaterThan(600)
    expect(evidence[2]!.relatedChapters).toEqual([{ space: 'book:evidence', path: 'Finalize/volume01/0002-looking back.md' }])
    expect(evidence[2]!.source.path).toBe(relative)
    for (const item of evidence) {
      expect(item.location.hash).toBe(documentHash(raw))
      expect(Buffer.from(raw).subarray(item.byteFrom, item.byteTo).toString()).toBe(raw.slice(item.rawFrom, item.rawTo))
      const doc = service().read(item.source)
      expect(doc.hash).toBe(documentHash(raw))
      expect(doc.body.slice(item.location.from, item.location.to)).toBe(item.location.quote)
    }
    expect(evidence[1]!.rawFrom).toBeLessThan(evidence[2]!.rawFrom)
    expect(fs.existsSync(path.join(book, '.webnovel'))).toBe(false)
    expect(fs.readFileSync(path.join(book, relative), 'utf8')).toBe(raw)
  })

  it('The timeline retains complete fields and story points, and the titles and fields in the fence do not generate pseudo entries.', () => {
    const raw = '# timeline\n\n## first meeting\nSource:No.1Chapter\nevent:Lin ZhouencounterseeShen Qing.\ntime point:three days later\n```text\n## Not the second event\nSource:No.9999Chapter\n```\n### Text\nsupplementtestimony.\n\n## respectively\nSource:No.2Chapter\nevent:The two separated.\n'
    put('ledger/timeline.md', raw)
    const parsed = parseLedgerHistory(raw, 'Timeline', 'ledger/timeline.md')
    expect(parsed.entries).toHaveLength(2)
    expect(parsed.entries[0]!.Field['Source_2']).toBe('No.1Chapter')
    const graph = service().graph('book:evidence')
    expect(graph.events).toHaveLength(2)
    expect(graph.evidence![0]).toMatchObject({ recordChapter: 1, storyTime: 'three days later', eligible: true })
    expect(graph.evidence![0]!.location.quote).toContain('Source:No.9999Chapter')
    expect(graph.evidence![0]!.location.quote).not.toContain('The two separated')
  })

  it('Custom type fidelity, the corrected first paragraph cannot forge history along the old chapter number', () => {
    put('world book/Profile/Lin Zhou.md', serializeDocument({ Name_2: 'Lin Zhou', Type: 'mythical beast', Nature: 'Facts', GenerateModule: 'CompensationForEatingBooks', Source_2: 'No.1Chapter' }, 'Corrected facts.'))
    put('Finalize/volume01/0005-Current situation.md', serializeDocument({ Role: 'Finalized' }, 'Current text'))
    const graph = service().graph('book:evidence')
    expect(graph.records[0]).toMatchObject({ kind: 'mythical beast', historyBasis: 'current-only', recordChapter: 1 })
    expect(projectStoryGraph(graph, { chapter: 1, plans: false, reader: false, unknown: true }).nodes).toHaveLength(0)
    expect(projectStoryGraph(graph, { chapter: graph.maxChapter, plans: false, reader: false, unknown: true }).nodes).toHaveLength(1)
  })

  it('Evidence filed in a later chapter will not be leaked to an earlier chapter due to an earlier effective date.', () => {
    for (const name of ['A', 'B']) put(`world book/Profile/${name}.md`, serializeDocument({ Name_2: name, Type: 'Characters', Nature: 'Facts', Source_2: 'No.1Chapter' }, 'Character information.'))
    put('world book/Character relationship/allies.md', serializeDocument({ Name_2: 'allies', Type: 'Relationship', Nature: 'Facts', Source_2: 'No.8Chapter', StartingChapter: 2, BothPartiesToTheRelationship: ['A', 'B'], Relationship: 'allies' }, 'In Chapter 8, we learned that the two sides had already formed an alliance.'))
    const graph = service().graph('book:evidence')
    expect(graph.edges[0]).toMatchObject({ chapter: 2, recordChapter: 8 })
    expect(graph.maxChapter).toBe(8)
    expect(projectStoryGraph(graph, { chapter: 2, plans: false, reader: false, unknown: true }).edges).toHaveLength(0)
    expect(projectStoryGraph(graph, { chapter: 8, plans: false, reader: false, unknown: true }).edges).toHaveLength(1)
  })

  it('Open the source and re-read the disk and accurately select the second repeated citation. Subsequent edits will not be overwritten by the positioning.', async () => {
    put('world book/Profile/Lin Zhou.md', serializeDocument({ Name_2: 'Lin Zhou', Nature: 'Plan_2' }, 'plan.\n### facts@No.0001Chapter\nsamesentence.\n### facts@No.0002Chapter\nsamesentence.'))
    const graph = service().graph('book:evidence'), item = graph.evidence!.at(-1)!
    const doc = service().read(item.source), store = createEditorStore()
    request.mockResolvedValue(doc)
    await store.open('session', item.source, item.location)
    const key = fileKey(item.source)
    expect(store.get('session').buffers[key]!.location?.from).toBe(doc.body.lastIndexOf('Same sentence.'))
    store.updateBuffer('session', key, { text: doc.body + 'Unsaved words.' })
    await store.open('session', item.source, item.location)
    expect(store.get('session').buffers[key]!.text).toContain('unsaved words')
    expect(store.get('session').buffers[key]!.location).toBeUndefined()
    expect(store.get('session').notice).toContain('Unsaved edits')
    store.dispose()
  })

  it('Source change rejects old location; only metafield\'s origin checks original prefix', async () => {
    const relative = 'world book/Character relationship/allies.md'
    put(relative, serializeDocument({ Nature: 'Facts', BothPartiesToTheRelationship: ['A', 'B'], Relationship: 'allies' }, ''))
    const item = service().graph('book:evidence').evidence![0]!, store = createEditorStore()
    request.mockResolvedValue(service().read(item.source))
    await store.open('one', item.source, item.location)
    expect(store.get('one').buffers[fileKey(item.source)]!.location!.from).toBeLessThan(0)
    put(relative, serializeDocument({ Nature: 'Facts', BothPartiesToTheRelationship: ['A', 'B'], Relationship: 'opponent' }, ''))
    request.mockResolvedValue(service().read(item.source))
    await store.open('one', item.source, item.location)
    expect(store.get('one').notice).toContain('Source has changed')
    expect(store.get('one').buffers[fileKey(item.source)]!.location).toBeUndefined()
    store.dispose()
  })
})
