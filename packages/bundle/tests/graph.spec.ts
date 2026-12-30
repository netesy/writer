import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { planSettlement, serializeDocument, writeBatchAtomic } from '@webnovel/core'
import { removeSync } from '../../core/src/repo/remove'
import { StudyService } from '../src/study/service'
import { projectStoryGraph, storyGraphHistory, type StoryGraph } from '../src/study/graph-types'

let root: string
const put = (relative: string, value: string) => { const file = path.join(root, 'test book', relative); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, value) }
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-graph-')); put('work contract/contract.md', serializeDocument({ Bookid: 'graph-book' }, 'test book')) })
afterEach(() => removeSync(root))
const read = () => new StudyService(root).graph('book:graph-book')
const project = (graph: StoryGraph, chapter: number, reader = false, unknown = true) => projectStoryGraph(graph, { chapter, reader, unknown, plans: false })
function fixture() {
  const fields = { Nature: 'Facts', Status: 'Already a fact', StartingChapter: 1, DisclosureChapter: 1 }
  put('world book/Profile/Lin Zhou.md', serializeDocument({ ...fields, Name_2: 'Lin Zhou', Alias: ['A Zhou'] }, 'The man guarding the ferry.'))
  put('world book/Profile/Shen Qing.md', serializeDocument({ ...fields, Name_2: 'Shen Qing', DisclosureChapter: 3 }, 'The person who carries the letter.'))
  put('world book/Character relationship/Covenant.md', serializeDocument({ ...fields, Name_2: 'ferry covenant', BothPartiesToTheRelationship: ['A Zhou', 'Shen Qing'], Relationship: 'allies', StartingChapter: 3, InvalidSeal: 6, DisclosureChapter: 3 }, 'Relationships come from existing records.'))
  put('ledger/clues.md', '# clues\n\n## old letter\nType: clues\nStatus: Buried\nSource: No.2Chapter\n### Text\n[[Lin Zhou]] receivedownold letter.\n\n## old letter\nType: clues\nStatus: Received\nSource: No.6Chapter\n### Text\n[[Lin Zhou]] FindArriveanswer.')
  put('ledger/timeline.md', '# timeline\n\n## Meeting at the ferry\nSource: No.2Chapter\nActual landing point: Finalize/volume01/0002-return home.md\n### Text\n[[Lin Zhou]] with [[Shen Qing]] meet.\n')
}
describe('Read the time series map of existing precipitation', () => {
  it('Structural fields of actual timeline artifacts entered into event previews and explicit references', () => {
    put('world book/Profile/Lin Zhou.md', serializeDocument({ Name_2: 'Lin Zhou', Nature: 'Facts', StartingChapter: 1 }, 'Ferry Figures.'))
    put('ledger/timeline.md', '# timeline\n')
    const relative = 'Draft area/Final preparation/timeline-graph'
    put(`${relative}/Timeline changes.md`, '## ferry incident\nevent:[[Lin Zhou]] Arriveferry.\ntime point:three days later\n')
    const bookRoot = path.join(root, 'test book')
    const key = { Volume: 1, Chapter: 2, ChapterName: 'return home' }
    const plan = planSettlement(bookRoot, path.join(bookRoot, relative), { Chapter_2: key, Approve: true, RecordOfDecision: 'Author confirmed' }, key)
    expect(plan.ok, !plan.ok ? plan.reason : '').toBe(true)
    if (!plan.ok) throw new Error(plan.reason)
    writeBatchAtomic(bookRoot, plan.ops)
    const graph = read()
    expect(graph.events).toHaveLength(1)
    expect(graph.events[0]).toMatchObject({ chapter: 2, preview: 'event:[[Lin Zhou]] Arriveferry.\ntime point:three days later' })
    expect(graph.edges.some(edge => edge.from === graph.events[0]!.id && edge.to === 'world:world book/Profile/Lin Zhou.md' && !edge.relation)).toBe(true)
    expect(project(graph, 1).edges).toHaveLength(0)
  })

  it('Text import does not forge relationships, and empty images are separated from chapter progress.', () => {
    put('Finalize/volume01/0001-Beginning.md', serializeDocument({ Role: 'Finalized' }, 'A and B talk.'))
    const graph = read()
    expect(graph.records).toEqual([])
    expect(graph.edges).toEqual([])
    expect(graph.maxChapter).toBe(1)
  })
  it('Reuse characters, explicit relationships and complete ledger history, displaying current status by chapter', () => {
    fixture()
    const graph = read()
    expect(graph.records.filter(node => node.kind === 'Clues')).toHaveLength(2)
    expect(project(graph, 2).edges.some(edge => edge.relation)).toBe(false)
    expect(project(graph, 4).edges.find(edge => edge.relation)?.label).toBe('allies')
    expect(project(graph, 7).edges.some(edge => edge.relation)).toBe(false)
    expect(project(graph, 4).nodes.find(node => node.kind === 'Clues')?.status).toBe('Buried')
    expect(project(graph, 7).nodes.find(node => node.kind === 'Clues')?.status).toBe('Received')
    expect(graph.events[0]).toMatchObject({ chapter: 2, source: { space: 'book:graph-book', path: 'ledger/timeline.md' } })
  })
  it('Undisclosed and unknown records with disclosed chapters will not enter the reader filter', () => {
    fixture()
    expect(project(read(), 2, true).nodes.map(node => node.label)).toEqual(['Lin Zhou'])
    expect(project(read(), 4, true).edges.some(edge => edge.relation)).toBe(true)
    expect(project(read(), 4, true).nodes.some(node => node.kind === 'Clues')).toBe(false)
  })
  it('Unknown times can be listed separately, plans do not pretend to be facts, and names with the same name are not automatically merged.', () => {
    fixture()
    put('world book/Profile/A with the same name.md', serializeDocument({ Name_2: 'Same name', Nature: 'Facts' }, 'A'))
    put('world book/Profile/Name B.md', serializeDocument({ Name_2: 'Same name', Nature: 'Facts' }, 'B'))
    put('world book/Character relationship/unclear.md', serializeDocument({ Name_2: 'unclear relationship', Nature: 'Facts', BothPartiesToTheRelationship: ['Same name', 'Lin Zhou'] }, 'No guessing'))
    put('world book/Profile/planning person.md', serializeDocument({ Name_2: 'planning person', Nature: 'Plan_2', StartingChapter: 1 }, 'hasn\'t happened yet'))
    const graph = read()
    expect(graph.warnings.some(item => item.message.includes('Not unique'))).toBe(true)
    expect(project(graph, 4).nodes.filter(node => node.label === 'Same name')).toHaveLength(2)
    expect(project(graph, 4, false, false).nodes.some(node => node.label === 'Same name')).toBe(false)
    expect(project(graph, 4).nodes.some(node => node.label === 'planning person')).toBe(false)
  })
  it('Missing references and bad formats are clearly indicated, and the original file is read without overwriting.', () => {
    put('world book/Profile/bad files.md', '---\nName: [\n---\ncontent')
    const content = serializeDocument({ Name_2: 'Lin Zhou' }, '[[non-existent person]]')
    put('world book/Profile/Lin Zhou.md', content)
    const graph = read()
    expect(graph.warnings).toHaveLength(2)
    expect(fs.readFileSync(path.join(root, 'test book/world book/Profile/Lin Zhou.md'), 'utf8')).toBe(content)
    expect(() => new StudyService(root).graph('book:another')).toThrow()
  })
  it('After the historical state ends, older outdated relationships cannot be redisplayed.', () => {
    fixture()
    const graph = read()
    const original = graph.edges.find(edge => edge.relation)!
    const model = { ...graph, edges: [{ ...original, chapter: 1, endChapter: undefined }, { ...original, chapter: 3, endChapter: 6 }] }
    expect(project(model, 7).edges.some(edge => edge.relation)).toBe(false)
  })
  it('World Book Link does not read data outside the scope of the job', () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-graph-outside-'))
    try {
      fs.writeFileSync(path.join(outside, 'external.md'), serializeDocument({ Name_2: 'external secret' }, 'Not readable'))
      fs.mkdirSync(path.join(root, 'test book/world book'), { recursive: true })
      fs.symlinkSync(outside, path.join(root, 'test book/world book/link'), 'junction')
      const graph = read()
      expect(graph.records.some(node => node.label === 'external secret')).toBe(false)
      expect(graph.warnings.length).toBeGreaterThan(0)
      fs.unlinkSync(path.join(root, 'test book/world book/link'))
    } finally { removeSync(outside) }
  })

  it('The plan header is read separately from the chapter-by-chapter facts, which have actual line numbers and do not contain future appends.', () => {
    const relative = 'world book/Profile/Lin Zhou.md'
    const content = serializeDocument({ Name_2: 'Lin Zhou', Nature: 'Plan_2', StartingChapter: 9, DisclosureChapter: 1 }, [
      'Future plans are not facts that have already happened.', '### facts@No.0001Chapter', 'Source:Finalize/volume01/0001-first meeting.md', 'Shen Qing has been rescued in Chapter One.',
      '### facts@No.0008Chapter', 'Source:Finalize/volume01/0008-break.md', 'Chapter 8 breaks with Shen Qing.',
    ].join('\n'))
    put(relative, content)
    const graph = read()
    expect(graph.records).toHaveLength(3)
    const early = project(graph, 1).nodes[0]!
    expect(early).toMatchObject({ plan: false, chapter: 1, status: 'Already a fact' })
    expect(early.preview).toBe('Shen Qing has been rescued in Chapter One.')
    expect(early.line).toBe(content.split('\n').indexOf('### facts@No.0001Chapter') + 1)
    expect(project(graph, 8).nodes[0]?.preview).toBe('Chapter 8 breaks with Shen Qing.')
    expect(storyGraphHistory(graph, early.id, { chapter: 8, reader: false, plans: false, unknown: true }).map(record => record.chapter)).toEqual([1, 8])
    expect(project(graph, 8, true).nodes).toHaveLength(0)
  })

  it('The first paragraph of the new creation is retained, and references and facts from later chapters will not enter the early chapter view.', () => {
    put('world book/Profile/Lin Zhou.md', serializeDocument({ Name_2: 'Lin Zhou', Nature: 'Facts', Source_2: 'Finalize/volume01/0001-first meeting.md', DisclosureChapter: 1 },
      'Chapter 1guardferry.\n### facts@No.0008Chapter\nSource:Finalize/volume01/0008-Letter.md\nLater received [[Shen Qing]] ofletter.'))
    put('world book/Profile/Shen Qing.md', serializeDocument({ Name_2: 'Shen Qing', Nature: 'Facts', StartingChapter: 1, DisclosureChapter: 1 }, 'Another character.'))
    const graph = read()
    expect(project(graph, 1).nodes.find(record => record.label === 'Lin Zhou')?.preview).toBe('Chapter 1 Guarding the ferry.')
    expect(project(graph, 1).edges).toHaveLength(0)
    expect(project(graph, 8).edges).toHaveLength(1)
    expect(project(graph, 8, true).nodes.find(record => record.label === 'Lin Zhou')?.preview).toBe('Chapter 1 Guarding the ferry.')
    expect(project(graph, 8, true).edges).toHaveLength(0)
  })

  it('The planned relationship will not become a confirmed relationship due to the addition of facts, and the expired relationship will not be resurrected.', () => {
    fixture()
    put('world book/Character relationship/plan.md', serializeDocument({ Name_2: 'planning alliance', Nature: 'Plan_2', BothPartiesToTheRelationship: ['Lin Zhou', 'Shen Qing'], Relationship: 'future allies', StartingChapter: 1, DisclosureChapter: 1 },
      'planning alliance.\n### facts@No.0003Chapter\nSource:Finalize/volume01/0003-argue.md\ntwo peoplecarry outGot itonceargue.'))
    const expired = 'world book/Character relationship/Covenant.md'
    const original = fs.readFileSync(path.join(root, 'test book', expired), 'utf8')
    put(expired, original + '\n### facts@No.0007Chapter\nSource:Finalize/volume01/0007-memories.md\nmemoriespassedgoCovenant.\n')
    expect(project(read(), 4).edges.some(edge => edge.label === 'future allies')).toBe(false)
    expect(project(read(), 7).edges.some(edge => edge.relation)).toBe(false)
  })

  it('fencewithinfactsTitleNopointssegment,CRLF Old files with only appended segments can still be read', () => {
    const content = serializeDocument({ Name_2: 'Lin Zhou', Nature: 'Facts', StartingChapter: 1 },
      'first paragraph.\n```text\n### facts@No.0999Chapter\nExamples not history.\n```\n### facts@No.0002Chapter\nSource:Finalize/volume01/0002-Letter.md\nChapter 2facts.').replaceAll('\n', '\r\n')
    put('world book/Profile/Lin Zhou.md', content)
    put('world book/Profile/Shen Qing.md', '### facts@No.0001Chapter\nSource:Finalize/volume01/0001-first meeting.md\nChapter 1facts.\n')
    const graph = read()
    expect(graph.records.filter(record => record.label === 'Lin Zhou')).toHaveLength(2)
    expect(project(graph, 1).nodes.find(record => record.label === 'Lin Zhou')?.preview).toContain('Examples not history')
    expect(project(graph, 2).nodes.find(record => record.label === 'Lin Zhou')?.preview).toBe('Chapter 2 Facts.')
    expect(project(graph, 1).nodes.find(record => record.label === 'Shen Qing')).toMatchObject({ chapter: 1, preview: 'Chapter 1 Facts.' })
  })
})
