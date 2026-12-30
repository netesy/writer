import * as fs from 'node:fs'
import * as path from 'node:path'
import { parseDocument, serializeDocument } from '../repo/frontmatter'
import { ingestNote, searchNotes, type InspirationReference } from '../inspire/pool'
import { ReferenceError, type MechanismRecord, type ReferenceRoute, type BatchResult, type ReferenceManifest, type ParsedSource } from './types'
import { manifestOp, readReferenceManifest, readReferenceSource, referenceHash, referenceId, referenceJson, referenceLocked, referencePath, referenceRead, referenceRoot, referenceWrite, listReferences } from './storage'
import { mechanismBody, referenceStatus, sameReferenceRoute, validBatch } from './analysis'

export const mechanismPath = (id: string) => `mechanism/${referenceId(id)}.md`
export const mechanismHistoryPath = (id: string, version: number) => `.analysis/mechanisms/${referenceId(id)}/${version}.md`
export function reportReference(workspace: string, sourceId: string) {
  return referenceLocked(workspace, sourceId, root => {
    const manifest = readReferenceManifest(root), source = readReferenceSource(root, manifest)
    const ops: { relPath: string; content: string }[] = []
    const cache = new Map<string, BatchResult | undefined>()
    const observations: string[] = []
    for (const batch of Object.values(manifest.batches)) {
      const result = validBatch(root, manifest, source, batch, cache)
      if (!result) continue
      const observationPath = `observe/${batch.id}-${batch.resultHash!.slice(0, 16)}.md`
      const observationText = `# Source Observation and Interpretation

Original version:${batch.revision}

Reading range:${batch.range.unitId} ${batch.readStart}–${batch.range.end}\n\n${result.extraction.observations.map(item => `## ${item.kind}:${item.statement}

actionsubject:${item.actor}

eventtimepreface:${item.eventOrder}

Disclosure timing:${item.disclosureOrder}

charactersInformed:${item.characterKnowledge}

readers informed:${item.readerKnowledge}

evidence:${item.evidence.map(i => result.evidence[i]!.id).join(',')}\n`).join('\n')}
## explanatory hypothesis

${result.extraction.hypotheses.map(item => `- ${item.statement}(${item.evidence.map(i => result.evidence[i]!.id).join(',')})`).join('\n') || 'No hypotheses were formulated.'}

## open question

${result.extraction.openQuestions.join('\n') || 'The current fragment is not presented; no assertion is made on this basis that the entire book is unknown.'}\n`
      if (!fs.existsSync(referencePath(root, observationPath))) ops.push({ relPath: observationPath, content: observationText })
      observations.push(`- [${batch.range.unitId} ${batch.range.start}–${batch.range.end}](${observationPath})`)
      for (const [index, draft] of result.extraction.mechanisms.entries()) {
        const id = `m-${referenceHash(referenceJson([batch.id, batch.resultHash, index])).slice(0, 32)}`
        if (manifest.mechanisms[id]) continue
        const evidence = draft.evidence.map(i => result.evidence[i]!.id)
        const text = serializeDocument({ schemaVersion: 1, Identity: id, Version: 1, Status: 'Candidate', Title: draft.title, Label: draft.tags,
          OriginalBasis: [{ ReferenceBooks: sourceId, OriginalVersion: manifest.currentRevision, Evidence: evidence }] }, mechanismBody(draft))
        manifest.mechanisms[id] = [{ id, version: 1, revision: manifest.currentRevision, hash: referenceHash(text), batchId: batch.id, resultHash: batch.resultHash!, evidence }]
        ops.push({ relPath: mechanismPath(id), content: text }, { relPath: mechanismHistoryPath(id, 1), content: text })
      }
    }
    const status = referenceStatus(workspace, sourceId)
    const records = Object.values(manifest.mechanisms).flatMap(versions => {
      const record = versions[versions.length - 1]!, batch = manifest.batches[record.batchId]
      const pending = ops.find(op => op.relPath === mechanismPath(record.id))
      const text = pending?.content ?? referenceRead(root, mechanismPath(record.id))
      return record.revision === manifest.currentRevision && referenceHash(text) === record.hash && batch?.resultHash === record.resultHash && validBatch(root, manifest, source, batch, cache) ? [record] : []
    })
    const inputHash = referenceHash(referenceJson([manifest.currentRevision, manifest.metadata, status.units, [...cache.entries()].filter(([, result]) => result).map(([id]) => [id, manifest.batches[id]!.resultHash]), records.map(record => [record.id, record.version, record.hash]), source.issues]))
    const title = status.fullBookEligible ? 'A dismantling compilation of the readable text of the entire book' : 'Partial disassembly report'
    const content = `# ${title}

works:${manifest.metadata.title}

Source version:${manifest.currentRevision}

Verified batch:${status.verifiedBatches}.structurewithevidence locationchecked,explainstillfalseSet,Not yetVerifycreative effects.

## Read coverage

${status.units.map(unit => `- ${unit.unitId}:${unit.covered}/${unit.characters} character`).join('\n')}

## Gaps and unknowns

${source.issues.length ? source.issues.map(issue => `- ${issue.message}`).join('\n') : status.fullBookEligible ? 'The current range of readable text is covered; this does not prove that the interpretation of the work is unique or correct.' : 'There are still areas that have not been read, so no conclusion can be drawn on the entire book.'}

## Source Observation and Interpretation

${observations.join('\n') || 'There are no verified extracts yet.'}

## reference mechanism

${records.length ? records.map(record => `- [${record.id} · v${record.version}](${mechanismPath(record.id)})`).join('\n') : 'There is no evidence-based mechanism yet; it is not made up for quantity.'}

## Model source

${[...new Set(Object.values(manifest.batches).filter(batch => validBatch(root, manifest, source, batch, cache)).map(batch => `${batch.route?.provider}/${batch.route?.model}`))].join('\n')}\n`
    let reportPath = 'report.md'
    if (manifest.report && fs.existsSync(referencePath(root, manifest.report.path))) {
      const current = referenceRead(root, manifest.report.path)
      if (manifest.report.inputHash === inputHash && referenceHash(current) === manifest.report.hash) {
        if (ops.length) referenceWrite(root, [...ops, manifestOp(manifest)])
        return { sourceId, reportPath: path.join(root, manifest.report.path), fullBookComplete: status.fullBookEligible, mechanisms: records.length }
      }
      if (referenceHash(current) !== manifest.report.hash) reportPath = `report-${inputHash.slice(0, 16)}.md`
      else reportPath = manifest.report.path
    } else if (fs.existsSync(referencePath(root, reportPath))) reportPath = `report-${inputHash.slice(0, 16)}.md`
    if (fs.existsSync(referencePath(root, reportPath))) {
      const existing = referenceRead(root, reportPath)
      if (existing !== content && (manifest.report?.path !== reportPath || manifest.report.hash !== referenceHash(existing))) {
        let suffix = 1
        do { reportPath = `report-${inputHash.slice(0, 16)}-${suffix++}.md` } while (fs.existsSync(referencePath(root, reportPath)))
      }
    }
    manifest.report = { path: reportPath, hash: referenceHash(content), inputHash }
    const historyPath = `.analysis/reports/${inputHash}.md`
    if (!fs.existsSync(referencePath(root, historyPath))) ops.push({ relPath: historyPath, content })
    referenceWrite(root, [...ops, { relPath: reportPath, content }, manifestOp(manifest)])
    return { sourceId, reportPath: path.join(root, reportPath), fullBookComplete: status.fullBookEligible, mechanisms: records.length }
  })
}

type ReferenceResolution = { state: 'current' | 'stale' | 'unavailable'; message: string; path?: string }
function resolveLoadedReference(root: string, manifest: ReferenceManifest, source: ParsedSource, reference: InspirationReference, cache = new Map<string, BatchResult | undefined>()): ReferenceResolution {
  try {
    const versions = manifest.mechanisms[reference.Mechanism], record = versions?.find(record => record.version === reference.MechanismVersion && record.revision === reference.OriginalVersion)
    if (!record) return { state: 'unavailable', message: 'Unavailable depending on version, author\'s ideas reserved' }
    const batch = manifest.batches[record.batchId], latest = versions![versions!.length - 1]!
    const history = referenceRead(root, mechanismHistoryPath(record.id, record.version))
    const current = referenceRead(root, mechanismPath(record.id))
    const valid = reference.OriginalVersion === manifest.currentRevision && latest.version === record.version && referenceHash(history) === record.hash && referenceHash(current) === record.hash
      && batch?.resultHash === record.resultHash && validBatch(root, manifest, source, batch, cache)
    return { state: valid ? 'current' : 'stale', message: valid ? 'Available depending on version; analysis and interpretation still available for discussion' : 'Basis has changed or is subject to review, author\'s ideas retained', ...(valid ? { path: path.join(root, mechanismPath(record.id)) } : {}) }
  } catch { return { state: 'unavailable', message: 'Source missing or unreadable, author\'s ideas retained' } }
}
export function resolveReference(workspace: string, reference: InspirationReference): ReferenceResolution {
  try {
    const root = referenceRoot(workspace, reference.ReferenceBooks), manifest = readReferenceManifest(root)
    return resolveLoadedReference(root, manifest, readReferenceSource(root, manifest), reference)
  } catch { return { state: 'unavailable', message: 'Source missing or unreadable, author\'s ideas retained' } }
}
export function queryReferences(workspace: string, query: string, filter?: { sourceId?: string; tags?: string[]; type?: string }) {
  const ideas = searchNotes(workspace, query, filter).map(note => ({ ...note, referenceStatus: note.references?.map(ref => ({ reference: ref, ...resolveReference(workspace, ref) })) }))
  const mechanisms: { sourceId: string; mechanismId: string; version: number; revision: string; title: string; tags: string[]; body: string; path: string }[] = []
  const sources = filter?.sourceId ? [{ sourceId: filter.sourceId }] : listReferences(workspace)
  const issues: { sourceId: string; message: string }[] = []
  for (const { sourceId } of sources) {
    try {
      const root = referenceRoot(workspace, sourceId), manifest = readReferenceManifest(root), source = readReferenceSource(root, manifest)
      const cache = new Map<string, BatchResult | undefined>()
      for (const versions of Object.values(manifest.mechanisms)) {
        const record = versions[versions.length - 1]!
        if (resolveLoadedReference(root, manifest, source, { ReferenceBooks: sourceId, OriginalVersion: record.revision, Mechanism: record.id, MechanismVersion: record.version }, cache).state !== 'current') continue
        const text = referenceRead(root, mechanismPath(record.id)), parsed = parseDocument(text)
        if (!parsed.ok) continue
        const tags = Array.isArray(parsed.data.fields['Label']) ? parsed.data.fields['Label'].filter((tag): tag is string => typeof tag === 'string') : []
        if (filter?.tags && !filter.tags.every(tag => tags.includes(tag))) continue
        if (query && !text.toLocaleLowerCase().includes(query.toLocaleLowerCase())) continue
        mechanisms.push({ sourceId, mechanismId: record.id, version: record.version, revision: record.revision, title: String(parsed.data.fields['Title'] ?? record.id), tags, body: parsed.data.body, path: path.join(root, mechanismPath(record.id)) })
      }
    } catch { issues.push({ sourceId, message: 'The reference library is unavailable and the old mechanism is not returned as a valid basis' }) }
  }
  return { ideas: ideas.slice(0, 50), mechanisms: mechanisms.slice(0, 30), limited: ideas.length > 50 || mechanisms.length > 30, issues }
}
export function saveReferenceIdea(workspace: string, input: { body: string; operationId: string; references: InspirationReference[]; tags?: string[]; type?: string }) {
  if (!input.body.trim() || !input.operationId.trim() || !input.references.length) throw new ReferenceError('idea-invalid', 'Please provide new ideas, save operational identities and specific mechanism versions')
  for (const ref of input.references) if (resolveReference(workspace, ref).state !== 'current') throw new ReferenceError('evidence-stale', 'The reference basis needs to be reviewed, please save it after checking; existing ideas will not be affected.')
  const id = ingestNote(workspace, input.body, { operationId: input.operationId, references: input.references, tags: input.tags, type: input.type ?? 'Open book for inspiration' })
  return { noteId: id, path: path.join(workspace, 'study room/inspiration pool', `${id}.md`), adopted: false }
}
export function readReferenceEvidence(workspace: string, sourceId: string, evidenceId: string, route: ReferenceRoute, allowInChat: boolean) {
  if (!allowInChat) throw new ReferenceError('evidence-permission', 'The original text review will enter the current conversation. Please explicitly request the original text first.')
  referenceId(evidenceId)
  const root = referenceRoot(workspace, sourceId), manifest = readReferenceManifest(root), source = readReferenceSource(root, manifest)
  for (const batch of Object.values(manifest.batches)) {
    const result = validBatch(root, manifest, source, batch), evidence = result?.evidence.find(item => item.id === evidenceId)
    if (!evidence) continue
    const grant = Object.values(manifest.plans).find(plan => plan.allowed && plan.revision === manifest.currentRevision && plan.metadataHash === referenceHash(referenceJson(manifest.metadata)) && sameReferenceRoute(plan.route, route)
      && plan.ranges.some(range => range.unitId === evidence.unitId && range.start <= evidence.start && range.end >= evidence.end))
    if (!grant) throw new ReferenceError('processing-required', 'This evidence is not within the permitted processing scope of the current service')
    const unit = source.units.find(unit => unit.id === evidence.unitId)!
    return { sourceId, revision: manifest.currentRevision, evidence, text: unit.text.slice(evidence.start, evidence.end), locations: unit.locations.filter((loc, index) => loc.char < evidence.end && (unit.locations[index + 1]?.char ?? unit.text.length) > evidence.start) }
  }
  throw new ReferenceError('evidence-missing', 'No current valid evidence found')
}

/** Called under the source lock by the existing author-save transaction. */
export function prepareReferenceAuthorEdit(studyRoot: string, relative: string, original: string, body: string) {
  const match = /^Reference books\/(ref-[a-f0-9]{20,64})\/mechanism\/(m-[a-f0-9]{20,64})\.md$/.exec(relative)
  if (!match) return undefined
  const [, sourceId, mechanismId] = match
  const root = referenceRoot(path.dirname(studyRoot), sourceId!), manifest = readReferenceManifest(root), versions = manifest.mechanisms[mechanismId!]
  const previous = versions?.[versions.length - 1], parsed = parseDocument(original)
  if (!previous || previous.hash !== referenceHash(original) || !parsed.ok) throw new ReferenceError('mechanism-conflict', 'The mechanism version or content has changed, please read again')
  const fields = { ...parsed.data.fields, Version: previous.version + 1 }
  const text = serializeDocument(fields, body), record: MechanismRecord = { ...previous, version: previous.version + 1, hash: referenceHash(text), authorEdited: true }
  versions!.push(record)
  const prefix = `Reference books/${sourceId}/`
  const op = manifestOp(manifest)
  return { fields, operations: [{ relPath: prefix + mechanismHistoryPath(mechanismId!, record.version), content: text }, { relPath: prefix + op.relPath, content: op.content }] }
}
