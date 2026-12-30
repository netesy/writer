import {
  ReferenceError, previewReference, referencePreviewView, importReference, listReferences, deleteReference, planReference, runReference, referenceStatus, recoverReference,
  reportReference, queryReferences, saveReferenceIdea, readReferenceEvidence, readReferenceManifest, readReferenceSource, referenceRoot, referenceRead, referenceWrite, referenceLocked, referenceHash, referenceJson, manifestOp,
  type ParseOptions, type SourceMetadata, type ReferenceRange, type ModelRunner, type InspirationReference,
} from '@webnovel/core'
import type { AgentLike, NovelToolDefinition, ToolExecContext } from '../novel-tools'
import type { ReferenceHost } from './host'
import { assertObjectJsonSchema, assertSupportedJsonSchema, validateJsonSchemaValue, type JsonSchemaNode } from '@deepseek-ai/dsh-tools'

import { REFERENCE_TOOL_NAMES } from '../tool-catalog'
export { REFERENCE_TOOL_NAMES } from '../tool-catalog'
interface Deps { workspaceRoot(agent?: AgentLike): string | undefined; referenceHost?: Pick<ReferenceHost, 'readFile' | 'runner'> }
const string = { type: 'string' } as const
const source = { sourceId: string }
const tags: JsonSchemaNode = { type: 'array', items: string }
const ranges: JsonSchemaNode = { oneOf: [{ type: 'string', const: 'all' }, { type: 'array', items: { type: 'object', additionalProperties: false, properties: { unitId: string, start: { type: 'integer' }, end: { type: 'integer' } }, required: ['unitId', 'start', 'end'] } }] }
const metadata: JsonSchemaNode = { type: 'object', additionalProperties: false, properties: { title: string, author: string, translator: string, edition: string, acquiredFrom: string, allowedUses: string, basis: string, basisKind: { type: 'string', enum: ['user-declaration', 'checkable-license'] } }, required: ['title', 'author', 'edition', 'acquiredFrom', 'allowedUses', 'basis', 'basisKind'] }
const reference: JsonSchemaNode = { type: 'object', additionalProperties: false, properties: { ReferenceBooks: string, OriginalVersion: string, Mechanism: string, MechanismVersion: { type: 'integer' } }, required: ['ReferenceBooks', 'OriginalVersion', 'Mechanism', 'MechanismVersion'] }
const encoding: JsonSchemaNode = { type: 'string', enum: ['utf-8', 'utf-16le', 'utf-16be', 'gb18030', 'big5'] }
function variant(action: string, properties: Record<string, JsonSchemaNode>, required: string[] = Object.keys(properties)) {
  const fields: Record<string, JsonSchemaNode> = { action: { type: 'string', const: action }, ...properties }
  return { type: 'object', additionalProperties: false, properties: fields, required: ['action', ...required] } satisfies JsonSchemaNode
}

/** Providers require an object root; DSH's subset forbids type beside oneOf.
 * Publish the flat argument object, retaining per-action constraints before IO. */
function actionTool(definition: Omit<NovelToolDefinition, 'parameters'> & { parameters: { oneOf: ReturnType<typeof variant>[] } }): NovelToolDefinition {
  const branches = definition.parameters.oneOf
  assertSupportedJsonSchema(definition.parameters)
  const properties: Record<string, JsonSchemaNode> = Object.fromEntries(branches.flatMap(branch => Object.entries(branch.properties)))
  properties.action = { type: 'string', enum: branches.map(branch => branch.properties.action!.const!) }
  for (const [key, schema] of Object.entries(properties)) {
    if (key === 'action') continue
    const applicable = branches.filter(branch => Object.hasOwn(branch.properties, key))
    const required = applicable.filter(branch => branch.required.includes(key))
    const actions = (items: typeof branches) => items.map(branch => branch.properties.action!.const).join(',')
    properties[key] = { ...schema, description: `${schema.description ?? ''}used for ${actions(applicable)}.${required.length ? `Required operations:${actions(required)}.` : 'Optional.'}` }
  }
  const parameters: Record<string, unknown> = {
    type: 'object', additionalProperties: false, properties,
    required: branches[0]!.required.filter(key => branches.every(branch => branch.required.includes(key))),
  }
  assertObjectJsonSchema(parameters)
  return { ...definition, parameters, execute: (args, exec) => {
    const branch = branches.find(branch => branch.properties.action!.const === args?.action)
    if (!branch) return { ok: false, code: 'invalid-action', reason: 'Unknown reference operation' }
    const violations = validateJsonSchemaValue(branch, args)
    if (violations.length) return { ok: false, code: 'invalid-args', reason: `Reference parameters are incomplete or in the wrong format:${violations.join(';')}` }
    return definition.execute(args, exec)
  } }
}
const output: NovelToolDefinition['output'] = { schema: { type: 'object', properties: { ok: { type: 'boolean' }, reason: string }, required: ['ok'] }, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }] }

export function createReferenceTools(deps: Deps): NovelToolDefinition[] {
  const context = (exec?: ToolExecContext) => {
    const workspace = deps.workspaceRoot(exec?.agent)
    if (!workspace) throw new ReferenceError('workspace-missing', 'There is no valid working scope for the current session')
    return workspace
  }
  const host = (exec?: ToolExecContext) => {
    if (!deps.referenceHost || !exec?.agent) throw new ReferenceError('host-unavailable', 'of current session DSH File or model capability not available')
    return { runtime: deps.referenceHost, agent: exec.agent }
  }
  const wrap = (operation: (args: Record<string, unknown>, exec?: ToolExecContext) => unknown | Promise<unknown>): NovelToolDefinition['execute'] => async (args, exec) => {
    try { exec?.signal?.throwIfAborted(); return { ok: true, ...(await operation(args, exec) as object) } }
    catch (error) { return { ok: false, code: error instanceof ReferenceError ? error.code : 'reference-failed', reason: error instanceof ReferenceError ? error.message : exec?.signal?.aborted ? 'The operation has been canceled and the verified results are retained.' : 'Reference processing failed, please check the input or local files; the original text or original service error was not returned' } }
  }
  async function checkOriginal(workspace: string, sourceId: string, exec?: ToolExecContext) {
    const { runtime, agent } = host(exec), root = referenceRoot(workspace, sourceId), manifest = readReferenceManifest(root)
    const origin = JSON.parse(referenceRead(root, '.analysis/origin.json')) as { filename: string }
    const bytes = await runtime.readFile(agent, workspace, origin.filename, exec?.signal)
    const hash = referenceHash(bytes), changed = hash !== manifest.revisions[manifest.currentRevision]!.sourceHash
    if (changed) referenceLocked(workspace, sourceId, root => {
      const current = readReferenceManifest(root)
      for (const batch of Object.values(current.batches)) batch.state = 'stale'
      for (const plan of Object.values(current.plans)) plan.allowed = false
      referenceWrite(root, [manifestOp(current)])
    })
    return { changed, sourceHash: hash }
  }
  function guardedRunner(workspace: string, sourceId: string, exec?: ToolExecContext): ModelRunner {
    const { runtime, agent } = host(exec), runner = runtime.runner(agent)
    return { route: () => runner.route(), run: async (input, signal) => {
      const fresh = async () => { if ((await checkOriginal(workspace, sourceId, { ...exec, signal })).changed) throw new ReferenceError('source-changed', 'original filechanged,pleaseYesthe sourceId heavynewimport;oldanalysisAlreadyTo be reviewed') }
      await fresh(); const response = await runner.run(input, signal); await fresh(); return response
    } }
  }
  return [
    { name: REFERENCE_TOOL_NAMES[0], description: 'local TXT/EPUB Preflight,import,enumerate,versionCheckandClear.PreflightonlyReturnFormat,Indexwithquestion,NoReturnOriginal text.importonlysavelocalcopy,Nosendmodel;ClearDelete onlySpecifyReferenceLibrary,NoDeleteoriginal fileorAuthorinspiration.SourceStatementNoGuarantee of representation rights.',
      parameters: { oneOf: [variant('preview', { filename: string, encoding }, ['filename']), variant('import', { filename: string, encoding, metadata, sourceId: string, expectedSourceHash: string }, ['filename', 'metadata', 'expectedSourceHash']), variant('list', {}), variant('check', source), variant('delete', source)] }, output,
      execute: wrap(async (args, exec) => {
        const workspace = context(exec)
        if (args.action === 'list') return { sources: listReferences(workspace) }
        if (args.action === 'delete') { deleteReference(workspace, String(args.sourceId)); return { deleted: true, notice: 'The local reference library has been cleared; original files, author ideas, and data sent to the server are not within the scope of local clearing' } }
        if (args.action === 'check') return checkOriginal(workspace, String(args.sourceId), exec)
        if (args.action !== 'preview' && args.action !== 'import') throw new ReferenceError('invalid-action', 'Unknown source operation')
        const { runtime, agent } = host(exec), filename = String(args.filename)
        const bytes = await runtime.readFile(agent, workspace, filename, exec?.signal)
        const options: ParseOptions = args.encoding ? { encoding: args.encoding as ParseOptions['encoding'] } : {}
        if (args.action === 'preview') return referencePreviewView(await previewReference(bytes, filename, options, exec?.signal))
        if (args.expectedSourceHash !== referenceHash(bytes)) throw new ReferenceError('source-changed', 'The original file is inconsistent with the preflight, please preflight again')
        const result = await importReference(workspace, { bytes, filename, options, metadata: args.metadata as SourceMetadata, sourceId: args.sourceId as string | undefined }, exec?.signal)
        referenceLocked(workspace, result.sourceId, root => referenceWrite(root, [{ relPath: '.analysis/origin.json', content: referenceJson({ filename }) }]))
        return result
      }) },
    { name: REFERENCE_TOOL_NAMES[1], description: 'Gradual dismantlingbook:plan showselectedOriginal textrangeandactualConfigurationservice;Authorclearallowafter run of allowProcessing=true recordthetimesProcessXuYes,ofafterSameserviceSamerangeNoneNeedQuestion again.run onceonlyProcessdownoneYesboundarybatch.status NosendOriginal text;recover ReserveVerifiedresult,resetinbreakbatch.',
      parameters: { oneOf: [variant('plan', { ...source, ranges }), variant('run', { ...source, planId: string, allowProcessing: { type: 'boolean' } }, ['sourceId', 'planId']), variant('status', { ...source, planId: string }, ['sourceId']), variant('recover', source)] }, output,
      execute: wrap(async (args, exec) => {
        const workspace = context(exec), sourceId = String(args.sourceId)
        if (args.action === 'status') return referenceStatus(workspace, sourceId, args.planId as string | undefined)
        if (args.action === 'recover') return recoverReference(workspace, sourceId)
        const runner = guardedRunner(workspace, sourceId, exec)
        if (args.action === 'plan') { if ((await checkOriginal(workspace, sourceId, exec)).changed) throw new ReferenceError('source-changed', 'The original file has changed, please re-import it first'); return planReference(workspace, sourceId, args.ranges as ReferenceRange[] | 'all', runner) }
        if (args.action === 'run') return runReference(workspace, sourceId, String(args.planId), runner, args.allowProcessing === true, exec?.signal)
        throw new ReferenceError('invalid-action', 'Unknown book opening operation')
      }) },
    { name: REFERENCE_TOOL_NAMES[2], description: 'local text/labelSearch,distinguishAuthorIdeawithYesAccording toreference mechanism;InvalidresultNomix inmechanism.only inThe author explicitly requestsChecksomeoneevidenceused when evidence,andCheckcurrentserviceallowrange;shortOriginal textwillentermain session.NonevectorizationorExtraserviceRequest.',
      parameters: { oneOf: [variant('search', { query: { type: 'string' }, sourceId: string, tags, type: string }, ['query']), variant('evidence', { ...source, evidenceId: string, allowInChat: { type: 'boolean', const: true } })] }, output,
      execute: wrap(async (args, exec) => {
        const workspace = context(exec)
        if (args.action === 'search') return queryReferences(workspace, String(args.query ?? ''), { sourceId: args.sourceId as string | undefined, tags: args.tags as string[] | undefined, type: args.type as string | undefined })
        if (args.action !== 'evidence') throw new ReferenceError('invalid-action', 'Unknown search operation')
        const { runtime, agent } = host(exec)
        return readReferenceEvidence(workspace, String(args.sourceId), String(args.evidenceId), await runtime.runner(agent).route(), args.allowInChat === true)
      }) },
    { name: REFERENCE_TOOL_NAMES[3], description: 'savereadabledemolishbookreportwithversionizationmechanism,partCoveronlyoutlocalreport.mechanismsaveNoAutomatically enterinspiration pool;Exploreshapeintonewcandidatetime save-idea writeBothYesinspiration pool,FixedBasisversion,operationId SametimesTry againReuse;Norepresentbookadopt.',
      parameters: { oneOf: [variant('build', source), variant('save-idea', { body: string, operationId: string, references: { type: 'array', items: reference }, tags, type: string }, ['body', 'operationId', 'references'])] }, output,
      execute: wrap((args, exec) => {
        const workspace = context(exec)
        if (args.action === 'build') return reportReference(workspace, String(args.sourceId))
        if (args.action === 'save-idea') return saveReferenceIdea(workspace, { body: String(args.body), operationId: String(args.operationId), references: args.references as InspirationReference[], tags: args.tags as string[] | undefined, type: args.type as string | undefined })
        throw new ReferenceError('invalid-action', 'Unknown reporting action')
      }) },
  ].map(actionTool)
}
