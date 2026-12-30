/** Isolated browser acceptance fixture. Never loaded by the production profile. */
import * as fs from 'node:fs'
import * as path from 'node:path'
import { LlmAdapter, createUserMessage } from '@deepseek-ai/dsh-llm'
import { attachIndexFixture } from './index-browser-extension.mjs'
import { seedGraphFixture } from './graph-data.mjs'
import { prepareResultCardDemo, demoToolChunks } from './result-card-demo.mjs'
import { createMaintenanceCardDemo } from './maintenance-card-demo.mjs'
import * as present from '@deepseek-ai/dsh-tool-present'

const EDITOR_BRANCH_BY_LABEL = {
  Polish: 'replace',
  Expand: 'replace',
  ChangeAsRequired: 'replace',
  Review_2: 'comments',
  ContinueWriting: 'insert',
  Streamline: 'none',
}

function messageText(message) {
  const content = message?.content
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.map(block => typeof block?.text === 'string' ? block.text : '').join('\n')
}

function editorOriginal(text) {
  const lines = text.split('\n')
  const start = lines.indexOf('Original text:')
  if (start < 0) return ''
  const quoted = []
  for (const line of lines.slice(start + 1)) {
    if (!line.startsWith('> ')) break
    quoted.push(line.slice(2))
  }
  return quoted.join('\n')
}

function editorScriptArgs(branch, requestId, text) {
  if (branch === 'replace') {
    const original = editorOriginal(text)
    return { requestId, kind: 'replace', text: (original || 'OriginalText') + '(Rewritten for acceptance)', note: 'Acceptance of replacement.' }
  }
  if (branch === 'insert') return { requestId, kind: 'insert', text: 'Acceptance continues.', note: 'Acceptance continues.' }
  if (branch === 'comments') {
    const quote = editorOriginal(text).split('\n').find(line => line.length > 0)
    if (!quote) return undefined
    return { requestId, kind: 'comments', comments: [{ quote, note: 'Acceptance comments.' }], note: 'Acceptance review.' }
  }
  return undefined
}

/**
 * Acceptance adapter script for messages that start with [Study editordevice.
 * Heading intent selects the branch; a [script:replace|comments|insert|none] marker overrides it.
 * polish / Expand / Change as required → replace, review → comments, Continue writing → insert, Streamline and anything else → no tool call.
 */
export function editorAcceptancePlan(messages) {
  if (!Array.isArray(messages)) return { action: 'ignore' }
  let text
  let index = -1
  for (let position = 0; position < messages.length; position++) {
    const message = messages[position]
    if (message?.role !== 'user') continue
    const body = messageText(message)
    if (!body.startsWith('[Study Editor')) continue
    text = body
    index = position
  }
  if (text === undefined) return { action: 'ignore' }
  const requestId = text.match(/^【Study editordevice · [^】]+】#([a-z0-9]{6,16})/)?.[1]
    ?? text.match(/requestId=([a-z0-9]{6,16})/)?.[1]
  const marker = text.match(/【script:(replace|comments|insert|none)】/)
  const heading = text.match(/^【Study editordevice · ([^】]+)】/)
  const branch = marker?.[1] ?? EDITOR_BRANCH_BY_LABEL[heading?.[1]] ?? 'none'
  const handled = messages.slice(index + 1).some(message => JSON.stringify(message).includes('novel_editor_suggest'))
  if (handled) return { action: 'finish', handled: true, requestId, branch }
  if (!requestId || branch === 'none') return { action: 'finish', handled: false, requestId, branch: 'none', reason: requestId ? undefined : 'missing-id' }
  const args = editorScriptArgs(branch, requestId, text)
  if (!args) return { action: 'finish', handled: false, requestId, branch, reason: 'missing-quote' }
  return { action: 'tool', handled: false, requestId, branch, args }
}

export const name = 'webnovel-browser-acceptance'
export const inject = ['agents', 'agentLoop', 'agentPresets', 'sessionPersistence', 'workspaceRegistry', 'llm', 'sessionController', 'webServer', ...(process.env.WEBNOVEL_WORKFLOW_CHECK ? ['connection', 'userQuestions'] : process.env.WEBNOVEL_MAINTENANCE_DEMO ? ['userQuestions'] : []), ...(process.env.WEBNOVEL_INDEX_CHECK ? ['embeddings', 'settings', 'credentials'] : [])]

export async function apply(ctx) {
  const root = process.env.WEBNOVEL_BROWSER_WORKSPACE
  const reportPath = process.env.WEBNOVEL_BROWSER_REPORT
  if (!root || !path.isAbsolute(root) || !reportPath) throw new Error('Missing isolated browser acceptance paths')
  const sessionId = process.env.WEBNOVEL_BROWSER_SESSION ?? 'webnovel-browser-acceptance'
  const exists = (await ctx.sessionPersistence.list()).some(snapshot => snapshot.header.id === sessionId)
  const put = (relative, text) => {
    if (exists) return
    const target = path.join(root, relative)
    if (fs.existsSync(target)) return
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, text)
  }
  const longText = 'Lin Zhou stopped at the ferry.The sound of the tide passes over the stone steps,The writing on the envelope is still clear.\n\n'.repeat(35)
  for (const [book, id] of [['Acceptance of work A', 'acceptance-a'], ['Acceptance of work B', 'acceptance-b']]) {
    put(`${book}/work contract/contract.md`, `---
bookid: ${id}
version: 1
---
# ${book}

BrowserAcceptancetemporaryworks.
`)
    put(`${book}/outline/Story skeleton.md`, '---\nversion: 1\n---\n# Story skeleton\n\nonesealLetterchangechangedferryofdaily.\n')
    put(`${book}/Draft area/draft/volume01-Letter/manuscript1.md`, `---
identity:
  volume: 1
  Chapter: 1
  Chapter name: Letter
version: 1
parent version: null
role: Manuscript to be reviewed
selected: true
---
# Letter

${longText}`)
    put(`${book}/Finalize/volume01/0002-return home.md`, '---\nidentity:\n  volume: 1\n  Chapter: 2\n  Chapter name: return home\nrole: Finalized\nversion: 1\n---\n# return home\n\nFinalizedofOriginal text,read onlyVerify.\n')
  }
  if (!exists) seedGraphFixture(path.join(root, 'Acceptance of work A'))
  if (!exists && process.env.WEBNOVEL_GRAPH_CHECK) {
    const file = path.join(root, 'Acceptance of work A/world book/Profile/Lin Zhou.md')
    const raw = fs.readFileSync(file, 'utf8') + '\n### facts@No.0004Chapter\nSource:Finalize/volume01/0004-learning skills.md\nLin ZhouYesShen Qingofdivisionfather.\n### facts@No.0005Chapter\nSource:Finalize/volume01/0005-memories.md\nLin ZhouYesShen Qingofdivisionfather.\n'
    fs.writeFileSync(file, '\uFEFF' + raw.replaceAll('\n', '\r\n'))
  }
  put('study room/knowledge base/writing notes.md', '# writing notes\n\nOriginal content of shared material.\n')
  put('study room/author memory/Preference.md', '# Author preference\n\nReserveAuthormyselfofsentence.\n')
  const report = { requests: 0, savesReceived: 0, indexErrorsReceived: 0, complete: 0, customEvents: 0, resumed: exists }
  // Restored cards describe an earlier export. The book may have changed since;
  // resume its runtime without reseeding files, revalidating old exports or replaying tools.
  const maintenanceDemo = !exists && process.env.WEBNOVEL_MAINTENANCE_DEMO ? createMaintenanceCardDemo(root) : undefined
  if (maintenanceDemo) report.maintenanceUpgrade = maintenanceDemo.report
  const demo = !exists && process.env.WEBNOVEL_RESULT_DEMO && !maintenanceDemo ? prepareResultCardDemo(root) : []
  let demoStep = 0
  let workflowRequest, workflowMode = '', workflowIndex = 100
  const persist = () => fs.writeFileSync(reportPath, JSON.stringify(report, null, 2))
  // Settings writes await Loader settlement in DSH 0.1.7. Do not await them from
  // this plugin's apply: that would keep the very Loader settlement they need pending.
  const indexReady = (process.env.WEBNOVEL_INDEX_CHECK ? attachIndexFixture(ctx, root, report, persist, { seed: !exists }) : Promise.resolve())
    .then(() => true).catch(error => { report.fixtureError = String(error); persist(); return false })
  class AcceptanceAdapter extends LlmAdapter {
    providerInfo(provider) { return { id: provider, name: 'Local acceptance provider' } }
    async listModels(provider) { return [{ provider, id: 'fixture', name: 'Local acceptance' }] }
    async * stream(options) {
      report.requests++
      const maintenanceRequest = maintenanceDemo && options.messages.some(message => message.role === 'user' && messageText(message).includes('Display the maintenance status of the book warehouse'))
      if (maintenanceRequest && options.tools?.some(tool => tool.name === 'novel_preview_book_upgrade')) {
        const entry = maintenanceDemo.next(options.messages)
        if (entry) { yield* demoToolChunks(workflowIndex++, entry); persist(); return }
      }
      if (workflowRequest && options.tools?.some(tool => tool.name === 'novel_assemble_materials')) {
        const entry = workflowRequest; workflowRequest = undefined
        yield* demoToolChunks(workflowIndex++, entry)
        persist(); return
      }
      if (demoStep < demo.length && options.tools?.some(tool => tool.name === 'novel_select_book')) {
        const index = demoStep++
        yield* demoToolChunks(index, demo[index])
        persist()
        return
      }
      if (options.system?.includes('You identify consecutive scenes for the original text of the novel')) {
        const paragraphs = JSON.parse(options.messages[0].content[0].text)
        const text = JSON.stringify({ ends: [paragraphs.length] })
        report.sceneRequests = (report.sceneRequests ?? 0) + 1
        yield { type: 'block-start', index: 0, blockType: 'text' }
        yield { type: 'text-delta', index: 0, text }
        yield { type: 'block-end', index: 0, block: { type: 'text', text } }
        yield { type: 'finish', reason: { kind: 'stop' } }
        persist()
        return
      }
      if (options.system?.includes('You create an auxiliary relationship index for the novel that has been archived and precipitated')) {
        const input = JSON.parse(options.messages[0].content[0].text)
        const from = input.entities.find(entity => entity.label === 'Lin Zhou'), to = input.entities.find(entity => entity.label === 'Shen Qing')
        const quote = 'Lin Zhou is Shen Qing\'s master.'
        const text = JSON.stringify({ relations: from && to && input.text.includes(quote) ? [{ from: from.id, to: to.id, relation: 'master and apprentice', qualifier: 'asserted', quote }] : [] })
        report.graphRequests = (report.graphRequests ?? 0) + 1
        yield { type: 'block-start', index: 0, blockType: 'text' }
        yield { type: 'text-delta', index: 0, text }
        yield { type: 'block-end', index: 0, block: { type: 'text', text } }
        yield { type: 'finish', reason: { kind: 'stop' } }
        persist(); return
      }
      const messages = JSON.stringify(options.messages)
      if (messages.includes('The author saved the document through the study editor')) report.savesReceived++
      if (messages.includes('Background retrieval index needs to be processed')) report.indexErrorsReceived++
      const editorPlan = editorAcceptancePlan(options.messages)
      if (editorPlan.action !== 'ignore') {
        // Stage D browser probe: keep this turn running so a second ask observes busy=true.
        if (messages.includes('[script:hold]')) await new Promise(resolve => setTimeout(resolve, 4500))
        if (!editorPlan.handled) {
          report.editorScripts = [...(report.editorScripts ?? []), { requestId: editorPlan.requestId, branch: editorPlan.branch, action: editorPlan.action }]
          persist()
        }
        const toolReady = options.tools?.some(tool => tool.name === 'novel_editor_suggest')
        if (editorPlan.action === 'tool' && toolReady) {
          yield* demoToolChunks(workflowIndex++, ['novel_editor_suggest', editorPlan.args])
          persist()
          return
        }
        if (editorPlan.action === 'tool') { report.editorToolMissing = true; persist() }
        const text = editorPlan.handled
          ? 'The results have been returned to the editor pending decision by the author.'
          : editorPlan.action === 'finish'
            ? 'This time I will only explain it in the dialogue and not submit the changes back to the editor.'
            : 'Editor tool is unavailable and results cannot be returned.'
        yield { type: 'block-start', index: 0, blockType: 'text' }
        yield { type: 'text-delta', index: 0, text }
        yield { type: 'block-end', index: 0, block: { type: 'text', text } }
        yield { type: 'usage', usage: { inputTokens: 0, outputTokens: 0 } }
        yield { type: 'finish', reason: { kind: 'stop' } }
        persist()
        return
      }
      const document = new URL(`http://127.0.0.1:${ctx.webServer.port}/`)
      document.searchParams.set('webnovel', JSON.stringify({ sessionId, ref: { space: 'book:acceptance-a', path: 'Draft area/draft/volume01-Letter/manuscript1.md' } }))
      const text = maintenanceRequest
        ? 'The book warehouse maintenance demonstration has been completed: preview, submission failure and renewal are all from the actual tool. The resulting file hashes for each check were reconciled with the number of commits.'
        : process.env.WEBNOVEL_RESULT_DEMO
        ? 'A draft presentation, a finalized collection of proofs, and a source list are ready.'
        : 'BrowserAcceptance session.\n\n[Open the original text](<' + document + '>)\n\nsaveNotificationAlreadyenterThis timeNativedialogue.'
      yield { type: 'block-start', index: 0, blockType: 'text' }
      yield { type: 'text-delta', index: 0, text }
      yield { type: 'block-end', index: 0, block: { type: 'text', text } }
      yield { type: 'usage', usage: { inputTokens: 0, outputTokens: 0 } }
      yield { type: 'finish', reason: { kind: 'stop' } }
      persist()
    }
  }
  ctx.llm.registerAdapter(['webnovel-acceptance'], new AcceptanceAdapter())
  const workspace = await ctx.workspaceRegistry.create(root, 'S5 Temporary acceptance study room')
  const options = { provider: 'webnovel-acceptance', model: 'fixture' }
  const setup = async scope => { await scope.get('agentPresets').mount(scope, 'writer') }
  const handle = exists ? await ctx.agents.resume({ resumeSessionId: sessionId, agentOptions: options, setup })
    : await ctx.agents.create({ sessionId, meta: { cwd: root, title: 'S5 Study room acceptance', agentPreset: 'writer' }, agentOptions: options, setup })
  report.tools = ctx.get('tools').getAll(handle.agent).map(tool => tool.name).filter(name => name.startsWith('novel_')).sort()
  report.skills = (await ctx.get('skills').list({ cwd: root, scope: handle.agent }))
    .filter(skill => skill.provider === 'webnovel-bundled').map(skill => skill.name).sort()
  const offMaintenance = maintenanceDemo ? ctx.on('user-questions/request', async request => {
    if (request.agent !== handle.agent || !request.questions.every(question => ['BookWarehouseUpgrade', 'BookWarehouseUpgradeAndRenewal'].includes(question.id))) throw new Error('Unexpected author question in isolated maintenance demo')
    maintenanceDemo.report.authorQuestions++
    persist()
    return { answers: request.questions.map(question => ({ id: question.id, selected: ['Approve'] })) }
  }) : undefined
  if (process.env.WEBNOVEL_RESULT_DEMO) handle.agent.ctx.plugin(present, { maxFiles: 8 })
  const off = ctx.on('agent/status', ({ agent, status }) => {
    if (agent !== handle.agent || status !== 'idle') return
    report.complete++
    report.customEvents = Array.from({ length: agent.session.seq }, (_, index) => agent.session.eventAt(index)).filter(event => event.type.startsWith('novel/')).length
    persist()
  })
  if (!exists && !maintenanceDemo) await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { done(); reject(new Error('Acceptance session did not finish')) }, maintenanceDemo ? 90000 : process.env.WEBNOVEL_RESULT_DEMO ? 30000 : 10000)
    const done = ctx.on('agent/status', ({ agent, status }) => {
      if (agent !== handle.agent || status !== 'idle') return
      clearTimeout(timer); done(); resolve()
    })
    handle.agent.followup(createUserMessage({ content: [{ type: 'text', text: 'Open the acceptance work and verify the document link.' }], source: { kind: 'user' } }))
  })
  await ctx.sessionPersistence.flush()
  await workspace.attachSession(sessionId)
  await ctx.sessionController.rename({ sessionId, title: process.env.WEBNOVEL_MAINTENANCE_DEMO ? 'Book warehouse maintenance demonstration' : process.env.WEBNOVEL_RESULT_DEMO ? 'Writing interactive demonstration · DSH 0.2' : process.env.WEBNOVEL_INDEX_CHECK ? 'S6 Background index acceptance' : 'S5 Study room acceptance' })
  const secondRoot = path.join(root, 'another scope of work')
  fs.mkdirSync(secondRoot, { recursive: true })
  const secondWorkspace = await ctx.workspaceRegistry.create(secondRoot, 'S5 Empty working range')
  const secondId = process.env.WEBNOVEL_BROWSER_SESSION ? sessionId + '-second' : 'webnovel-browser-second'
  const secondExists = (await ctx.sessionPersistence.list()).some(snapshot => snapshot.header.id === secondId)
  const second = secondExists ? await ctx.agents.resume({ resumeSessionId: secondId, agentOptions: options, setup })
    : await ctx.agents.create({ sessionId: secondId, meta: { cwd: secondRoot, title: 'S5 Session isolation acceptance', agentPreset: 'writer' }, agentOptions: options, setup })
  // DSH 0.1.7 restores the most recent workspace on load and ADOPTS an empty-log
  // session in it as its blank "new session", which displaces the fixture's title and
  // lets the probe's named lookup find nothing. One real turn makes this session
  // non-blank, so the title it was renamed to below is what the list renders.
  if (!secondExists) await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { done(); reject(new Error('Second acceptance session did not finish')) }, 10000)
    const done = ctx.on('agent/status', ({ agent, status }) => {
      if (agent !== second.agent || status !== 'idle') return
      clearTimeout(timer); done(); resolve()
    })
    second.agent.followup(createUserMessage({ content: [{ type: 'text', text: 'Confirm that this work scope is empty.' }], source: { kind: 'user' } }))
  })
  await ctx.sessionPersistence.flush()
  await secondWorkspace.attachSession(secondId)
  await ctx.sessionController.rename({ sessionId: secondId, title: 'S5 Session isolation acceptance' })
  if (process.env.WEBNOVEL_WORKFLOW_CHECK) {
    ctx.on('tools/execute', async (exec, next) => {
      if (exec.agent === handle.agent && exec.name === 'novel_assemble_materials') {
        if (workflowMode === 'waiting') await ctx.userQuestions.ask({ agent: exec.agent, signal: exec.signal, questions: [{ id: 'continue', question: 'Acceptance: Continue reading the synthesized manuscript?', options: [{ label: 'continue' }] }] })
        await new Promise((resolve, reject) => {
          if (exec.signal.aborted) { reject(exec.signal.reason); return }
          const aborted = () => { clearTimeout(timer); reject(exec.signal.reason) }
          const timer = setTimeout(() => { exec.signal.removeEventListener('abort', aborted); resolve() }, 3500)
          exec.signal.addEventListener('abort', aborted, { once: true })
        })
      }
      return next()
    })
    ctx.connection.fetch.register({ path: '/api/webnovel-workflow-check', methods: ['POST'], requestBody: 'buffered', fetch: async request => {
      const input = await request.json()
      if (input.action === 'cancel') { handle.agent.cancel({ kind: 'user' }); return Response.json({ ok: true }) }
      if (handle.agent.status !== 'idle') return Response.json({ ok: false }, { status: 409 })
      workflowMode = input.action
      workflowRequest = ['novel_assemble_materials', { bookId: 'acceptance-a', Volume: 1, Chapter: 1, ChapterName: 'Letter', Mode: 'Preview' }]
      handle.agent.followup(createUserMessage({ content: [{ type: 'text', text: 'Verified synthesis book warehouse material preview.' }], source: { kind: 'user' } }))
      return Response.json({ ok: true })
    } })
  }
  persist()
  void indexReady.then(ready => { report.ready = ready; persist() })
  // Author questions await Loader settlement. Run this demo after this fixture's
  // apply has returned, rather than waiting for its own pending installation.
  if (maintenanceDemo) setTimeout(() => {
    handle.agent.followup(createUserMessage({ content: [{ type: 'text', text: 'Display the maintenance status of the book warehouse and verify all real result cards.' }], source: { kind: 'user' } }))
  }, 0)
  ctx.on('dispose', () => { off(); offMaintenance?.(); return Promise.all([handle.dispose(), second.dispose()]) })
}
