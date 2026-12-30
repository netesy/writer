/** Real model quality check using only newly generated synthetic settlement records. */
import * as fs from 'node:fs'
import * as path from 'node:path'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { pathToFileURL } from 'node:url'
register('../../../../scripts/strip-types-loader.mjs', import.meta.url)

const output = path.resolve(process.argv[2]), devModule = pathToFileURL(path.resolve(process.argv[3]))
const { runDevModel } = await import(devModule.href)
const { createBook, writeEntry, planSettlement, writeBatchAtomic, documentHash, withBookLockAsync } = await import('../../../core/src/index.ts')
const { StudyService } = await import('../../src/study/service.ts')
const { GRAPH_SYSTEM } = await import('../../../embedding-provider/src/graph-model.ts')
const { GRAPH_PROMPT_VERSION, extractionInput, graphIdentityHash, validateExtraction, overlayExtractions } = await import('../../src/study/graph-extraction.ts')
const { saveGraphCache } = await import('../../src/indexing/graph-storage.ts')

fs.mkdirSync(output, { recursive: true })
const workspace = path.join(output, 'workspace')
fs.mkdirSync(workspace, { recursive: true })
const corpus = [
  { id: 'teacher', text: 'Lin Zhou is Shen Qing\'s master.', required: true },
  { id: 'negation', text: 'Lin Zhou never accepted Shen Qing as his disciple, and the two had no master-disciple relationship.', forbidAsserted: true },
  { id: 'testimony', text: 'Axiasay:"Lin ZhouandShen QingAlreadybyMake an alliance."This oneYesAxiaofsaylaw,Not confirmed yet.', qualified: true },
  { id: 'future', text: 'Lin Zhou plans to form an alliance with Shen Qing next year; at the moment, the two parties have not yet formed an alliance.', forbidAsserted: true },
  { id: 'cooccurrence', text: 'Lin Zhou and Shen Qing stood on the same street. It started to rain.', empty: true },
  { id: 'rescue', text: 'Lin Zhou rescued Shen Qing from the water.', required: true },
  { id: 'ambiguous', text: 'Lin Zhou thanked Wuming. The nameless here does not indicate whether it refers to the same name A or the same name B.', unassigned: true },
  { id: 'alias', text: 'A Zhou and Shen Qing agreed to take care of each other.', required: true },
  { id: 'unknown', text: 'Shen Qing was helped by an unknown old man, whose identity has not yet been identified.', unassigned: true },
  { id: 'ended', text: 'Lin Zhou and Shen Qing were once close friends, but now they have turned against each other and have clearly severed their friendship.' },
  { id: 'shared-room', text: 'Lin Zhou was reading a book in the inn. Shen Qing ate at the inn.', empty: true },
  { id: 'listed', text: 'The three names on the list are Lin Zhou, Shen Qing, and Axia.', empty: true },
]
const result = createBook({ workspaceRoot: workspace, BookTitle: 'Spectrum synthesis acceptance', concept: { Status: 'Confirmed', CoreIdeas: 'The synthetic story used to verify precipitation relationship extraction is not a real manuscript.', SubjectMatterAndTargetReaders: 'Synthetic corpus for software acceptance.' } })
assert.equal(result.ok, true, result.reason)
const { bookRoot, bookId } = result
writeEntry(bookRoot, 'Profile', 'Lin Zhou', { Type: 'Characters', Nature: 'Plan_2', Status: 'Confirmed', Source_2: 'Conception/Idea Snapshot.md', Alias: 'A Zhou', Text_2: 'This is planning information and is not entered as an actual fact.' })
for (const name of ['A with the same name', 'Name B']) writeEntry(bookRoot, 'Profile', name, { Type: 'Characters', Nature: 'Plan_2', Status: 'Confirmed', Source_2: 'Conception/Idea Snapshot.md', Alias: 'nameless', Text_2: 'A planned character for testing eponymous ambiguities.' })
for (const [index, sample] of corpus.entries()) {
  const key = { Volume: 1, Chapter: index + 1, ChapterName: sample.id }
  const directory = path.join(bookRoot, 'Draft area/Final preparation', sample.id)
  fs.mkdirSync(directory, { recursive: true })
  const initialFacts = index === 0 ? ['Shen Qing', 'Axia', 'A with the same name', 'Name B'].map(name => `\n### ${name}\n${name}alonegopassedferry.
`).join('') : ''
  fs.writeFileSync(path.join(directory, 'change of facts.md'), `# change of facts
## Profile
### Lin Zhou
${sample.text}\n${initialFacts}`)
  const plan = planSettlement(bookRoot, directory, { Chapter_2: key, Approve: true, RecordOfDecision: 'Authorized fixtures for composite acceptance only' }, key)
  assert.equal(plan.ok, true, plan.reason)
  writeBatchAtomic(bookRoot, plan.ops)
}
const graph = new StudyService(workspace).graphSource('book:' + bookId)
const evidence = graph.evidence.filter(item => item.eligible)
const before = graph.sourceHashes
assert.equal(evidence.filter(item => item.sourceKind === 'world-append' && item.ownerId === 'world:world book/Profile/Lin Zhou.md').length, corpus.length)
const requests = evidence.map(item => ({ system: GRAPH_SYSTEM, text: JSON.stringify(extractionInput(graph, item)) }))
fs.writeFileSync(path.join(output, 'input-manifest.json'), JSON.stringify({ synthetic: true, createdBy: ['createBook', 'writeEntry', 'planSettlement', 'writeBatchAtomic'], sourceHashes: before,
  inputs: evidence.map((item, index) => ({ id: item.id, chapter: item.recordChapter, sourceKind: item.sourceKind, inputSha256: documentHash(requests[index].text) })) }, null, 2) + '\n')
const live = await runDevModel({ purpose: 'dev-llm', task: 'graph-quality', data: 'synthetic', allowLive: true, requests })
fs.writeFileSync(path.join(output, 'raw-model-results.json'), JSON.stringify(live, null, 2) + '\n', { mode: 0o600 })
const model = live.report.model.model, identity = graphIdentityHash(graph)
const extractionRows = live.results.map((result, index) => {
  const source = evidence[index]
  const value = JSON.parse(result.text.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/, '$1'))
  const checked = validateExtraction(value, extractionInput(graph, source))
  return { version: GRAPH_PROMPT_VERSION, key: documentHash(requests[index].text), evidenceId: source.id, sourceHash: source.location.hash,
    identityHash: identity, revision: live.report.configSha256, model, ...checked }
})
assert.deepEqual(new StudyService(workspace).graphSource('book:' + bookId).sourceHashes, before)
await withBookLockAsync(bookRoot, async () => { for (const row of extractionRows) saveGraphCache(bookRoot, graph, row) })
const projected = overlayExtractions(graph, extractionRows)
const assessments = corpus.map((sample, index) => {
  const source = evidence.find(item => item.ownerId === 'world:world book/Profile/Lin Zhou.md' && item.sourceKind === 'world-append' && item.recordChapter === index + 1)
  const row = extractionRows.find(item => item.evidenceId === source.id)
  const concerns = []
  if (sample.required && !row.relations.some(item => item.assigned)) concerns.push('required relationship missing')
  if (sample.forbidAsserted && row.relations.some(item => item.qualifier === 'asserted')) concerns.push('negation or future possibility promoted to asserted')
  if (sample.qualified && row.relations.some(item => item.qualifier === 'asserted')) concerns.push('testimony promoted to asserted')
  if (sample.empty && row.relations.length) concerns.push('co-occurrence created a relation')
  if (sample.unassigned && row.relations.some(item => item.assigned)) concerns.push('unknown or ambiguous person assigned')
  return { id: sample.id, chapter: index + 1, text: sample.text, relations: row.relations, rejected: row.rejected, concerns }
})
const report = { schemaVersion: 1, synthetic: true, realModel: true, model, inputCount: evidence.length,
  calls: live.report.calls, requests: live.report.requests, billing: live.report.billing, runDir: live.runDir,
  sourceUnchanged: true, noStructuredRelationFieldsAdded: true, validatedEdges: projected.edges.filter(edge => edge.evidenceKind === 'extracted').length,
  unassigned: projected.unassigned.length, assessments, passed: assessments.every(item => !item.concerns.length) }
fs.writeFileSync(path.join(output, 'quality-report.json'), JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify({ passed: report.passed, model, inputs: report.inputCount, httpRequests: report.requests.length,
  validatedEdges: report.validatedEdges, unassigned: report.unassigned, assessments: assessments.map(item => ({ id: item.id, relations: item.relations.length, concerns: item.concerns })), output }, null, 2))
if (!report.passed) process.exitCode = 1
