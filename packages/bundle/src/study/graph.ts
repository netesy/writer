import { documentHash, entryChapterNo, LEDGER_NAMES, normalizeNodeKey, parseBookFormatVersion, parseLedgerHistory, parseWorldbookHistory, renderTimelineContent, timelineStoryTime } from '@webnovel/core'
import type { TreeEntry } from './types'
import type { StoryGraph, StoryGraphEdge, StoryGraphRecord } from './graph-types'
import { createEvidenceRanges, type GraphEvidence } from './graph-evidence'

export interface GraphSource {
  bookId: string
  bookName: string
  maxChapter: number
  contract?: string
  list(path: string): readonly TreeEntry[]
  read(path: string): string
}
const chapter = (value: unknown): number | undefined => {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0 ? value : undefined
  if (typeof value !== 'string') return undefined
  const match = /^(?:No\.\s*)?(\d+)(?:\s*Chapter)?$/.exec(value.trim())
  return match && Number.isSafeInteger(Number(match[1])) && Number(match[1]) > 0 ? Number(match[1]) : undefined
}
const text = (value: unknown): string => typeof value === 'string' ? value : ''
const terms = (value: unknown): string[] => Array.isArray(value) ? value.flatMap(terms)
  : typeof value === 'string' ? value.split(/[,,,;]/).map(item => item.trim()).filter(Boolean) : []
const wiki = (body: string): string[] => [...body.matchAll(/\[\[([^\]\n]+)\]\]/g)].map(match => match[1]!.split('|')[0]!.trim())
const identity = (name: string) => name.trim().replace(/[\s""()()::,,. ! ?!?]/g, '').toLowerCase()
const kindOf = (path: string, declared?: unknown) => typeof declared === 'string' && declared.trim()
  ? ({ Profile: 'Characters', CharacterRelationship: 'Relationship', OrganizationsAndCamps: 'Organization', PlaceAndSpace: 'Location_2' } as Record<string, string>)[declared.trim()] ?? declared.trim()
  : path.includes('/Profile/') ? 'Characters' : path.includes('/Character relationship/') ? 'Relationship'
  : path.includes('/Organizations and camps/') ? 'Organization' : path.includes('/place and space/') ? 'Location_2' : 'settings'

/** Read settled sources without creating state, calling a model or inferring co-occurrence. */
export function readStoryGraph(source: GraphSource): StoryGraph {
  const records: StoryGraphRecord[] = [], edges: StoryGraphEdge[] = [], events: StoryGraphRecord[] = []
  const warnings: { path: string; message: string }[] = []
  const evidence: GraphEvidence[] = []
  const entities: NonNullable<StoryGraph['entities']>[number][] = []
  const sourceHashes: Record<string, string> = {}
  const format = source.contract === undefined ? undefined : parseBookFormatVersion(source.contract)
  if (source.contract !== undefined) sourceHashes['work contract/contract.md'] = documentHash(source.contract)
  if (format && !format.ok && format.kind !== 'unversioned') return { bookId: source.bookId, bookName: source.bookName,
    maxChapter: Math.max(1, source.maxChapter), records, edges, events, warnings: [{ path: 'work contract/contract.md', message: format.reason }], evidence, entities, sourceHashes,
    fingerprint: documentHash(JSON.stringify(sourceHashes)), format }
  const aliases = new Map<string, Set<string>>()
  const links: { record: StoryGraphRecord; targets: string[]; relation?: string; pair: boolean }[] = []
  const alias = (name: string, id: string) => { if (!name) return; const values = aliases.get(name) ?? new Set<string>(); values.add(id); aliases.set(name, values) }
  const strings = (fields: Readonly<Record<string, unknown>>) => Object.fromEntries(Object.entries(fields).filter((pair): pair is [string, string] => typeof pair[1] === 'string'))
  const fromFields = (id: string, label: string, kind: string, path: string, line: number, fields: Readonly<Record<string, unknown>>, body: string): StoryGraphRecord => ({
    id, label, kind, status: text(fields['Status']), plan: fields['Nature'] === 'Plan_2',
    chapter: chapter(fields['StartingChapter']) ?? chapter(fields['Effective seal']) ?? chapter(fields['ChapterNumber']) ?? entryChapterNo({ Field: strings(fields) }) ?? undefined,
    endChapter: chapter(fields['InvalidSeal']), revealChapter: chapter(fields['DisclosureChapter']) ?? chapter(fields['Reveal Chapter']),
    source: { space: 'book:' + source.bookId, path }, line, preview: body.trim().slice(0, 600),
    // Expose authored scalar/list field names as grouping choices without
    // guessing whether sect/bloodline/Learn from means faction, family or another identity.
    affiliations: (id.startsWith('world:') ? Object.entries(fields) : []).filter(([field, value]) => !['Name_2', 'Type', 'Nature', 'Status', 'Source_2', 'SourceCited', 'Version', 'ParentVersion', 'GenerateModule', 'ChapterNumber', 'StartingChapter', 'Effective seal', 'InvalidSeal', 'DisclosureChapter', 'Reveal Chapter', 'Alias', 'Relationship', 'Relationship type', 'BothPartiesToTheRelationship', 'subject', 'object'].includes(field)
      && (typeof value === 'string' && !/[\r\n]/.test(value) && value.length <= 128 || Array.isArray(value) && value.length <= 24 && value.every(item => typeof item === 'string' && item.length <= 128 && !/[\r\n]/.test(item))))
      .flatMap(([field, value]) => terms(value).map(label => ({ field, label }))),
  })
  const scan = (path: string, depth = 0) => {
    if (depth > 12) { warnings.push({ path, message: 'The directory level is too deep and the reading is not continued.' }); return }
    let entries: readonly TreeEntry[]
    try { entries = source.list(path) } catch (error) {
      if ((error as { code?: unknown }).code !== 'not-found') warnings.push({ path, message: 'The directory cannot be read' })
      return
    }
    for (const entry of entries) {
      if (entry.error) { warnings.push({ path: entry.ref.path, message: entry.error }); continue }
      if (entry.directory) { scan(entry.ref.path, depth + 1); continue }
      if (!entry.name.endsWith('.md') || entry.name === 'module declaration.md') continue
      try {
        const raw = source.read(entry.ref.path)
        const ranges = createEvidenceRanges(raw)
        sourceHashes[entry.ref.path] = ranges.hash
        const parsed = parseWorldbookHistory(raw)
        if (!parsed.ok) { warnings.push({ path: entry.ref.path, message: 'Document field cannot be parsed' }); continue }
        const { Field: fields, FirstParagraph: body, Append: appends } = parsed.data
        const label = text(fields['Name_2']) || entry.name.replace(/\.md$/, '')
        const base = fromFields('world:' + entry.ref.path, label, kindOf(entry.ref.path, fields['Type']), entry.ref.path, 1, fields, body)
        const recordChapter = chapter(fields['ChapterNumber']) ?? entryChapterNo({ Field: strings(fields) }) ?? undefined
        const corrected = fields['GenerateModule'] === 'CompensationForEatingBooks' || fields['Nature'] === 'Facts' && Number(fields['Version']) > 1
        const historyBasis = corrected ? 'current-only' : recordChapter || base.chapter ? 'recorded' : 'unknown'
        const headId = base.id + ':head'
        const record = { ...base, recordChapter, historyBasis, ...(corrected ? { currentOnlyAt: Math.max(1, source.maxChapter) } : {}), evidenceId: headId } satisfies StoryGraphRecord
        entities.push({ id: record.id, label, aliases: terms(fields['Alias']), kind: record.kind })
        for (const name of [label, entry.name, entry.ref.path, entry.ref.path.replace(/\.md$/, ''), ...terms(fields['Alias'])]) alias(name, record.id)
        const pair = terms(fields['BothPartiesToTheRelationship']).length ? terms(fields['BothPartiesToTheRelationship']) : [text(fields['subject']), text(fields['object'])].filter(Boolean)
        // A file holding only appended facts, without fields or opening text, has no head record.
        if (body || Object.keys(fields).length || !appends.length) {
          evidence.push({ id: headId, ownerId: record.id, source: record.source, sourceKind: 'world-head', fields,
            ...ranges.range(body ? ranges.bodyStartLine : 1, appends[0]?.LineNumber ?? ranges.endLine), recordChapter,
            historyBasis, eligible: fields['Nature'] === 'Facts' && !!body.trim() })
          records.push(record)
          links.push({ record, targets: pair.length ? pair : [...terms(fields['Related persons']), ...wiki(body)], pair: pair.length === 2,
            relation: text(fields['Relationship']) || text(fields['Relationship type']) || (record.kind === 'Relationship' ? label : undefined) })
        }
        // Appended facts keep the file identity and explicit end, never its plan nature, relation pair or reveal chapter.
        for (const [index, fact] of appends.entries()) {
          const evidenceId = record.id + ':append:' + fact.LineNumber
          const settled = { ...record, status: 'Already a fact', plan: false, chapter: chapter(fact.Chapter), recordChapter: chapter(fact.Chapter),
            revealChapter: undefined, currentOnlyAt: undefined, affiliations: undefined, historyBasis: 'recorded' as const, evidenceId, line: fact.LineNumber, preview: fact.Text_2.slice(0, 600) }
          evidence.push({ id: evidenceId, ownerId: record.id, source: record.source, sourceKind: 'world-append',
            fields: { Status: 'Already a fact', ChapterNumber: fact.Chapter, ...(fact.Source_2 ? { Source_2: fact.Source_2 } : {}) },
            ...ranges.range(fact.LineNumber + (fact.Source_2 !== undefined ? 2 : 1), appends[index + 1]?.LineNumber ?? ranges.endLine),
            recordChapter: fact.Chapter, historyBasis: 'recorded', eligible: !!fact.Text_2.trim() })
          records.push(settled)
          links.push({ record: settled, targets: wiki(fact.Text_2), pair: false })
        }
        if (record.kind === 'Relationship' && !pair.length && ![body, ...appends.map(fact => fact.Text_2)].some(part => wiki(part).length)) warnings.push({ path: entry.ref.path, message: 'Relationship entries do not record clear ends; keep records and do not guess connections.' })
      } catch { warnings.push({ path: entry.ref.path, message: 'This entry is not safe to read' }) }
    }
  }
  scan('world book')
  for (const category of LEDGER_NAMES) {
    const path = 'ledger/' + category + '.md'
    let raw: string
    try { raw = source.read(path) } catch (error) {
      if ((error as { code?: unknown }).code !== 'not-found') warnings.push({ path, message: 'The ledger cannot be read' })
      continue
    }
    const ranges = createEvidenceRanges(raw)
    sourceHashes[path] = ranges.hash
    const parsed = parseLedgerHistory(raw, category, path)
    if (!parsed.ok) { warnings.push({ path, message: parsed.reason }); continue }
    for (const [index, entry] of parsed.entries.entries()) {
      const id = category === 'Timeline' ? 'event:' + path + ':' + entry.LineNumber : 'ledger:' + category + ':' + identity(entry.Name_2)
      const content = category === 'Timeline' ? renderTimelineContent(entry) : entry.Text_2
      const evidenceId = id + ':' + entry.LineNumber
      const base = fromFields(id, entry.Name_2, category === 'Timeline' ? 'Event' : category, path, entry.LineNumber, entry.Field, content)
      const recordChapter = entryChapterNo(entry) ?? undefined
      const storyTime = category === 'Timeline' ? timelineStoryTime(entry) : undefined
      const record = { ...base, recordChapter, storyTime, historyBasis: recordChapter ? 'recorded' as const : 'unknown' as const, evidenceId }
      evidence.push({ id: evidenceId, ownerId: id, source: record.source, sourceKind: category === 'Timeline' ? 'timeline' : 'ledger', fields: entry.Field,
        ...ranges.range(entry.LineNumber, parsed.entries[index + 1]?.LineNumber ?? ranges.endLine), recordChapter,
        storyTime, historyBasis: record.historyBasis, eligible: !record.plan && recordChapter !== undefined })
      records.push(record)
      if (category === 'Timeline') events.push(record)
      links.push({ record, targets: wiki(content), pair: false })
    }
  }
  const resolve = (target: string, path: string) => {
    const name = target.replace(/^\[\[|\]\]$/g, '').replace(/@\d+$/, '').replace(/\\/g, '/')
    const found = aliases.get(name)
    if (found?.size === 1) return [...found][0]
    warnings.push({ path, message: found?.size ? 'The same name or alias is not unique and is not merged:' + name : 'The reference does not find the corresponding entity:' + name })
    return undefined
  }
  for (const item of links) {
    const targets = [...new Set(item.targets.map(target => resolve(target, item.record.source.path)).filter((id): id is string => !!id))]
    if (item.pair && targets.length === 2) {
      edges.push({ ...item.record, id: 'relation:' + item.record.id, from: targets[0]!, to: targets[1]!, label: item.relation || item.record.label, relation: true, evidenceKind: 'explicit' })
    } else {
      for (const target of targets) if (target !== item.record.id) edges.push({ ...item.record, id: 'ref:' + item.record.id + ':' + target,
        from: item.record.id, to: target, label: item.record.kind === 'Event' ? 'Participation record' : 'Related references', relation: false, evidenceKind: 'reference' })
    }
  }
  const maxChapter = records.reduce((latest, item) => Math.max(latest, item.chapter ?? 0, item.recordChapter ?? 0, item.revealChapter ?? 0), Math.max(source.maxChapter, 1))
  const fingerprint = documentHash(JSON.stringify([source.bookId, Object.entries(sourceHashes).sort(([a], [b]) => a.localeCompare(b)), warnings]))
  const currentBound = <T extends StoryGraphRecord>(items: readonly T[]) => items.map(item => item.currentOnlyAt === undefined ? item : { ...item, currentOnlyAt: maxChapter })
  const withChapters = evidence.map(item => {
    const references = terms(item.fields['Source_2']).map(value => normalizeNodeKey(value.replace(/^\[\[|\]\]$/g, '').split('|')[0]!.replace(/@[^/@]+$/, '')))
      .filter((value): value is NonNullable<typeof value> => !!value && /^Finalize\/volume\d+\/\d{4}-[^/]+\.md$/.test(value))
    return { ...item, relatedChapters: [...new Set(references)].map(path => ({ space: item.source.space, path })) }
  })
  return { bookId: source.bookId, bookName: source.bookName, maxChapter, records: currentBound(records), edges: currentBound(edges), events, warnings, evidence: withChapters, entities, sourceHashes, fingerprint, format }
}
