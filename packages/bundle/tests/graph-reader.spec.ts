import { describe, expect, it } from 'vitest'
import { readGraphPage } from '../src/study/graph-reader'
import { readStoryGraph } from '../src/study/graph'
import type { StoryGraph, StoryGraphRecord } from '../src/study/graph-types'
import { graphScaleSource, addScaleRelations } from './fixtures/graph-scale-data'

const record = (id: string, chapter: number, label = id): StoryGraphRecord => ({ id, label, chapter, recordChapter: chapter, kind: 'Characters', status: 'Already a fact', plan: false, line: 1, preview: '', source: { space: 'book:test', path: `world book/Profile/${id}.md` } })
const fixture = (): StoryGraph => {
  const records = [record('a', 1), { ...record('b', 2), affiliations: [{ field: 'power', label: 'Qingyun Sect' }, { field: 'family', label: 'Shen family' }] }, record('c', 700), { ...record('future', 999), affiliations: [{ field: 'power', label: 'Future Sect' }] }]
  return { bookId: 'test', bookName: 'label counterexample', maxChapter: 1000, records, events: [], warnings: [], entities: records.map(r => ({ id: r.id, label: r.label, aliases: [], kind: r.kind })),
    edges: [10, 11, 12].map((chapter, i) => ({ ...record(`e${i}`, chapter), from: 'a', to: 'b', relation: true, label: i === 2 ? 'Differences in stance' : 'alliance', qualifier: i === 2 ? 'reported' : 'asserted' })).concat([
      { ...record('recent', 990), from: 'a', to: 'c', relation: true, label: 'rescue', qualifier: 'asserted' },
      { ...record('future-edge', 999), from: 'a', to: 'future', relation: true, label: 'new allies', qualifier: 'asserted' },
    ]) }
}
describe('Cluster and paging relationship reading', () => {
  it('Earlier relationships were based on clear forces/familyfold,ExpandReservesameYescharactersofAllevidence', () => {
    const graph = fixture(), closed = readGraphPage(graph, { chapter: 995, person: 'a' })
    expect(closed.clusters.items).toMatchObject([{ label: 'Qingyun Sect', members: 1, evidence: 3, lastChapter: 12 }])
    expect(closed.graph.records.some(item => item.id === 'b')).toBe(false)
    expect(closed.graph.records.some(item => item.kind === 'StarCluster')).toBe(true)
    const opened = readGraphPage(graph, { chapter: 995, person: 'a', cluster: closed.clusters.items[0]!.id })
    expect(opened.relations.total).toBe(1)
    expect(opened.relations.items[0]).toMatchObject({ count: 3, labels: ['alliance', 'Differences in stance'] })
    expect(opened.graph.records.some(item => item.id === 'b')).toBe(true)
    const detail = readGraphPage(graph, { chapter: 995, person: 'a', relation: opened.relations.items[0]!.id })
    expect(detail.details.total).toBe(3)
    expect(detail.details.items[0]).toMatchObject({ label: 'Differences in stance', qualifier: 'reported' })
    expect(readGraphPage(graph, { chapter: 995, person: 'a', groupField: 'family' }).clusters.items[0]!.label).toBe('Shen family')
  })
  it('All paging parameters are independent. Star cluster members do not borrow the character directory page, and those who are not affiliated do not borrow the evidence page.', () => {
    const graph = fixture()
    const records = [...graph.records, ...Array.from({ length: 100 }, (_, i) => ({ ...record(`p${i}`, 1), affiliations: [{ field: 'power', label: i < 50 ? 'common forces' : `power${i}` }] }))]
    const edges = [...graph.edges, ...records.slice(4).flatMap((node, i) => [{ ...record(`old-${i}`, 10), from: 'a', to: node.id, relation: true }, { ...record(`new-${i}`, 995), from: 'a', to: node.id, relation: true }]),
      ...Array.from({ length: 55 }, (_, i) => ({ ...record(`many-${i}`, i + 1), from: 'a', to: 'b', relation: true, label: i % 2 ? 'friends' : 'turn against one another', qualifier: i % 2 ? 'asserted' : 'reported' }))]
    const model: StoryGraph = { ...graph, records, edges, unassigned: Array.from({ length: 55 }, (_, i) => ({ ...record(`u${i}`, 2), from: 'A', to: 'unknown', qualifier: 'uncertain', evidenceId: `u${i}` })) }
    const common = { person: 'a', chapter: 995, mode: 'all' as const, relation: JSON.stringify(['a', 'b']) }
    const whole = readGraphPage(model, common), cluster = whole.clusters.items.find(item => item.label === 'common forces')!.id
    const options = { ...common, cluster }, base = readGraphPage(model, options)
    const pages = { catalogPage: 'catalog', relationPage: 'relations', clusterPage: 'clusters', memberPage: 'members', evidencePage: 'details', unassignedPage: 'unassigned', transitionPage: 'transitions' } as const
    for (const [parameter, target] of Object.entries(pages)) {
      expect(base[target as typeof pages[keyof typeof pages]].pages).toBeGreaterThan(1)
      const flipped = readGraphPage(model, { ...options, [parameter]: 1 })
      for (const list of Object.values(pages)) expect(flipped[list].page, `${parameter} must only change ${target}`).toBe(list === target ? 1 : 0)
    }
  })
  it('Recent Records and Preserved Testimonies in Chapter-by-Chapter Change Sequence/Negate,earlyChapterNoWill readArriveafterComeofturn against one another', () => {
    const graph = fixture()
    const rows = [[12, 'sworn brotherhood', 'asserted'], [100, 'sworn brotherhood', 'asserted'], [340, 'turn against one another', 'reported'], [500, 'turn against one another', 'negated'], [801, 'Reconciliation', 'asserted']] as const
    const model: StoryGraph = { ...graph, edges: rows.map(([at, label, qualifier], i) => ({ ...record(`change-${i}`, at, label), evidenceId: `quote-${i}`, from: 'a', to: 'b', relation: true, qualifier })) }
    const relation = JSON.stringify(['a', 'b'])
    const early = readGraphPage(model, { person: 'a', chapter: 200, relation })
    expect(early.selectedRelation!.latest).toMatchObject({ label: 'sworn brotherhood', chapter: 100, qualifier: 'asserted' })
    expect(JSON.stringify(early)).not.toContain('turn against one another')
    const reported = readGraphPage(model, { person: 'a', chapter: 400, relation })
    expect(reported.graph.edges[0]).toMatchObject({ label: 'turn against one another · recent records', qualifier: 'reported' })
    const latest = readGraphPage(model, { person: 'a', chapter: 995, relation })
    expect(latest.transitions.items.map(item => [item.chapter, item.label, item.qualifier])).toEqual([[12, 'sworn brotherhood', 'asserted'], [340, 'turn against one another', 'reported'], [500, 'turn against one another', 'negated'], [801, 'Reconciliation', 'asserted']])
    const located = readGraphPage(model, { person: 'a', chapter: 995, relation, evidenceId: 'quote-2' })
    expect(located.details.items.some(item => item.evidenceId === 'quote-2')).toBe(true)
  })
  it('Core relationships with substantial cross-chapter evidence take precedence over recent one-time connections', () => {
    const graph = fixture(), records = [...graph.records, ...Array.from({ length: 10 }, (_, i) => record(`guest-${i}`, 1))]
    const model: StoryGraph = { ...graph, records, edges: [
      ...Array.from({ length: 600 }, (_, i) => ({ ...record(`core-${i}`, 200 + i), from: 'a', to: 'b', label: 'alliance', relation: true })),
      ...Array.from({ length: 10 }, (_, i) => ({ ...record(`guest-edge-${i}`, 830 + i), from: 'a', to: `guest-${i}`, label: 'Ask for directions', relation: true })),
    ] }
    const page = readGraphPage(model, { person: 'a', chapter: 850 })
    expect(page.relations.items[0]).toMatchObject({ to: 'b', count: 600 })
    expect(page.graph.records.some(item => item.id === 'b')).toBe(true)
  })
  it('GroupFieldPress originalnameChoose,sect/bloodlineNoheavyClassification;unknowntimeroomrelationshipsingle column', () => {
    const graph = fixture(), model: StoryGraph = { ...graph, records: graph.records.map(item => item.id === 'b' ? { ...item, affiliations: [{ field: 'sect', label: 'Qingyunmen' }, { field: 'bloodline', label: 'Qinglong' }] } : item),
      edges: [...graph.edges, { ...record('undated', 1), chapter: undefined, recordChapter: undefined, from: 'a', to: 'c', label: 'old friend', relation: true }] }
    expect(readGraphPage(model, { person: 'a', chapter: 995, groupField: 'sect' }).groupFields).toContain('bloodline')
    const page = readGraphPage(model, { person: 'a', chapter: 995, groupField: 'bloodline' })
    expect(page.clusters.items.map(item => item.label)).toContain('Qinglong')
    // A separate pair with no dated evidence must never enter the recent group.
    const onlyUnknown = { ...model, edges: model.edges.filter(item => item.id === 'undated') }
    const unknown = readGraphPage(onlyUnknown, { person: 'a', chapter: 995 })
    expect(unknown.relations.total).toBe(0)
    expect(unknown.clusters.items).toMatchObject([{ id: 'unknown-time', label: 'Time unknown' }])
    expect(readGraphPage(onlyUnknown, { mode: 'all', chapter: 995 }).clusters.items.some(item => item.id === 'unknown-time')).toBe(true)
    expect(readGraphPage(onlyUnknown, { person: 'a', chapter: 995, unknown: false }).clusters.total).toBe(0)
  })
  it('future tags/evidenceinvisible,NonelabelkeepNot yetClassification,NoearlierrelationshipDelete', () => {
    const graph = fixture(), page = readGraphPage(graph, { chapter: 995, person: 'a' })
    expect(JSON.stringify(page)).not.toContain('Future Sect')
    expect(page.catalog.total).toBe(3)
    const noTags = { ...graph, records: graph.records.map(row => ({ ...row, affiliations: undefined })) }
    expect(readGraphPage(noTags, { chapter: 995, person: 'a' }).clusters.items[0]!.label).toBe('Other earlier relationships')
  })
  it('Two thousand chapters/twoThousandEntityofreadwithpointspageNooverflowout,HTTPView remains bounded', () => {
    const fixture = graphScaleSource(), graph = addScaleRelations(readStoryGraph(fixture.source))
    expect(graph.records.length).toBeGreaterThan(40000)
    const page = readGraphPage(graph, { person: graph.entities![0]!.id, chapter: 2000 })
    expect(page.catalog.total).toBe(2000)
    expect(page.catalog.items.length).toBeLessThanOrEqual(24)
    expect(page.relations.items.length).toBeLessThanOrEqual(24)
    expect(page.details.items.length).toBeLessThanOrEqual(20)
    expect(page.graph.records.length).toBeLessThanOrEqual(10)
    expect(Buffer.byteLength(JSON.stringify(page))).toBeLessThan(150000)
    const last = readGraphPage(graph, { query: 'Alias2000', person: graph.entities![0]!.id })
    expect(last.catalog.items.map(item => item.label)).toEqual(['characters2000'])
  }, 15000)
})
