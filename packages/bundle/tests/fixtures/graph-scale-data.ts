import type { GraphSource } from '../../src/study/graph'
import type { StoryGraph } from '../../src/study/graph-types'

/** Synthetic quantities are real; source content is deliberately invented. */
export function graphScaleSource(entities = 2000, chapters = 2000, recordsPerPerson = 20) {
  const files = new Map<string, string>()
  const person = (index: number) => `Characters${String(index).padStart(4, '0')}`
  for (let index = 1; index <= entities; index++) {
    const label = person(index), records: string[] = []
    const count = index === 1 ? chapters : recordsPerPerson
    for (let record = 1; record <= count; record++) {
      const at = index === 1 ? record : 1 + ((record - 1) * 97 + index) % chapters
      const other = person(index === 1 ? 2 : (index + record) % entities + 1)
      records.push(`### facts@No.${String(at).padStart(4, '0')}Chapter
Source:Finalize/volume01/${String(at).padStart(4, '0')}-synthesis.md
${label}for[[${other}]]mentionsupplyGot itclues.thisrecordOnly useatscaleAcceptance.`)
    }
    files.set(`world book/Profile/${label}.md`, `---
Name: ${label}
Type: characters
nature: facts
Source: No.1Chapter
power: sect${index % 12 + 1}
family: family${index % 20 + 1}
Alias: [Alias${index}]
---
charactersInformation.
${records.join('\n')}`)
  }
  const source: GraphSource = { bookId: 'scale-synthetic', bookName: 'Qianzhang synthetic scale sample', maxChapter: chapters,
    contract: '---\nbookid: scale-synthetic\nBookstore format version: 1\n---\nSynthetic scale sample',
    read(relative) { const raw = files.get(relative); if (raw === undefined) throw Object.assign(new Error('Missing fixture'), { code: 'not-found' }); return raw },
    list(relative) {
      if (relative === 'WorldBook') return [{ directory: true, draft: false, name: 'Profile', ref: { space: 'book:scale-synthetic', path: 'world book/Profile' } }]
      return [...files.keys()].filter(key => key.startsWith(relative + '/')).map(key => ({ name: key.split('/').at(-1)!, directory: false, draft: false, ref: { space: 'book:scale-synthetic', path: key } }))
    } }
  return { source, files, entities, chapters, sourceBytes: [...files.values()].reduce((sum, text) => sum + Buffer.byteLength(text), 0) }
}

export function addScaleRelations(graph: StoryGraph): StoryGraph {
  // Declared synthetic relation evidence, independent of production extraction quality.
  const records = graph.records.filter(item => item.recordChapter)
  const entities = graph.entities!
  const edges = records.map((record, index) => ({ ...record, id: `scale-relation-${index}`, from: entities[0]!.id,
    to: entities[1 + index % (entities.length - 1)]!.id, relation: true, evidenceKind: 'extracted' as const,
    label: index % 4 === 0 ? 'Differences in stance' : 'help each other', qualifier: index % 7 === 0 ? 'reported' : 'asserted' }))
  return { ...graph, edges: [...graph.edges, ...edges] }
}
