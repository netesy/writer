import { createPresetAgent, resumePresetAgent, mainAgents } from './preset-agents.mjs'
import { createSettingsProfile } from './settings-profile.mjs'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { parse } from 'yaml'
import { baseline, loadSourceHost } from '../../scripts/dsh-source.mjs'
import { checkNativeWrites } from './native-write-checks.mjs'
import { checkReliability } from './reliability-checks.mjs'
import { checkMemoryCatalog } from './memory-catalog-checks.mjs'
import { checkMaterialSupplements } from './material-supplement-checks.mjs'
import { checkMinimalExport } from './export-checks.mjs'
import { checkSearch } from './retrieval-checks.mjs'
import { checkSaveLoop } from './save-loop-check.mjs'
import { checkReferences } from './reference-checks.mjs'
import { checkDraftLength } from './draft-length-checks.mjs'
import { checkWorkerPolicy } from './worker-policy-checks.mjs'
import { checkMaintenanceReadonly } from './maintenance-readonly-checks.mjs'
import { checkMaintenanceUpgrade } from './maintenance-upgrade-checks.mjs'
import { checkPtcNativeWrites } from './ptc-native-write-checks.mjs'

const root = path.resolve(process.argv[2])
const bundleUrl = pathToFileURL(path.resolve(process.argv[3])).href
const { NOVEL_TOOL_NAMES, NOVEL_CONDITIONAL_TOOL_NAMES, NOVEL_PRODUCTION_TOOL_NAMES } = await import(bundleUrl)
const toolCatalog = { business: NOVEL_TOOL_NAMES, conditional: NOVEL_CONDITIONAL_TOOL_NAMES, production: NOVEL_PRODUCTION_TOOL_NAMES }
const workspace = path.join(root, 'workspace')
const require = createRequire(import.meta.url)
const host = process.env.WEBNOVEL_DSH_SOURCE === undefined ? undefined : loadSourceHost(process.env.WEBNOVEL_DSH_SOURCE)
const appBoot = await import(host === undefined ? '@deepseek-ai/dsh-app-boot' : pathToFileURL(host.entry('@deepseek-ai/dsh-app-boot')).href)
const expectedVersion = host?.version ?? baseline.registry.version
const startedAt = performance.now()
const report = { node: process.version, checks: {}, versions: {}, timings: [], baseline: { version: expectedVersion, sourceCommit: host?.commit ?? null, kind: host === undefined ? 'npm' : 'source' } }
const timing = step => {
  report.elapsedMs = Math.round(performance.now() - startedAt)
  report.timings.push({ check: report.running, step, elapsedMs: report.elapsedMs })
}
const check = async (name, fn) => {
  report.running = name
  timing('start')
  fs.writeFileSync(path.join(root, 'report.json'), JSON.stringify(report, null, 2))
  try {
    await fn(step => {
      report.runningStep = step
      timing(step)
      fs.writeFileSync(path.join(root, 'report.json'), JSON.stringify(report, null, 2))
    })
    report.checks[name] = { ok: true }
  } catch (error) {
    report.checks[name] = { ok: false, error: error.stack ?? String(error) }
  }
  delete report.runningStep
  timing('finished')
  fs.writeFileSync(path.join(root, 'report.json'), JSON.stringify(report, null, 2))
}

const profile = [
  { id: 'persona', name: '@deepseek-ai/dsh-persona', config: parse(
    fs.readFileSync(new URL('../../presets/writing.patch.yml', import.meta.url), 'utf8'),
    { customTags: [{ tag: 'tag:yaml.org,2002:js', resolve: value => value }] },
  )[0].insert[0].config.plugins.find(row => row.id === 'persona').config },
  ...(process.argv[4] === 'worker-policy' ? [
    { id: 'subagents', name: '@deepseek-ai/dsh-subagent' },
    { id: 'spawn', name: '@deepseek-ai/dsh-subagent-spawn-in-process' },
    { id: 'session-query', name: '@deepseek-ai/dsh-session-query' },
    { id: 'subagent-tool', name: '@deepseek-ai/dsh-tool-subagent', config: {
      provider: 'spawn', toolName: 'subagent', allowedAgentPresets: ['standard'],
    } },
  ] : []),
  { id: 'llm', name: '@deepseek-ai/dsh-llm' },
  { id: 'session', name: '@deepseek-ai/dsh-session-store' },
  { id: 'session-data-persisted', name: '@deepseek-ai/dsh-session-data-persisted' },
  { id: 'agent', name: '@deepseek-ai/dsh-agent' },
  { id: 'system-prompt', name: '@deepseek-ai/dsh-system-prompt' },
  { id: 'tools', name: '@deepseek-ai/dsh-tools' },
  { id: 'native-tools', name: '@deepseek-ai/dsh-tool-registry-native' },
  { id: 'skills', name: '@deepseek-ai/dsh-skill' },
  { id: 'session-projection', name: '@deepseek-ai/dsh-session-projection' },
  { id: 'agent-loop', name: '@deepseek-ai/dsh-agent-loop' },
  { id: 'approval', name: '@deepseek-ai/dsh-user-approval', config: { policy: 'ask' } },
  { id: 'user-questions', name: '@deepseek-ai/dsh-user-questions' },
  { id: 'fs', name: '@deepseek-ai/dsh-fs-local', config: { cwd: workspace } },
  ...(['worker-policy', 'draft-length', 'ptc-native-write'].includes(process.argv[4]) ? [
    { id: 'subprocess', name: '@deepseek-ai/dsh-subprocess-local' },
    { id: 'sandbox', name: '@deepseek-ai/dsh-sandbox-local' },
    { id: 'sandbox-policy', name: '@deepseek-ai/dsh-sandbox-policy', config: { mode: 'read-only', workspaceRoot: workspace } },
    { id: 'session-environment', name: '@deepseek-ai/dsh-session-environment' },
    { id: 'ptc-runtime', name: '@deepseek-ai/dsh-ptc-runtime-node' },
  ] : [
    { id: 'sandbox-policy', name: '@deepseek-ai/dsh-sandbox-policy', config: { mode: 'workspace-write', workspaceRoot: workspace } },
    { id: 'session-environment', name: '@deepseek-ai/dsh-session-environment' },
  ]),
  { id: 'working-directory', name: '@deepseek-ai/dsh-working-directory', config: { defaultDirectory: workspace } },
  { id: 'working-directory-context', name: '@deepseek-ai/dsh-working-directory-context' },
  { id: 'fs-observation-policy', name: '@deepseek-ai/dsh-fs-observation-policy' },
  { id: 'tool-fs', name: '@deepseek-ai/dsh-tool-fs' },
  { id: 'storage', name: '@deepseek-ai/dsh-storage' },
  { id: 'storage-json', name: '@deepseek-ai/dsh-storage-json', config: { root: path.join(root, 'storage') } },
  { id: 'storage-domain', name: '@deepseek-ai/dsh-storage-domain', config: { backend: 'json' } },
  { id: 'persistence', name: '@deepseek-ai/dsh-session-persistence-jsonl', config: { root: path.join(root, 'sessions'), compression: 'none' } },
  { id: 'workspace', name: '@deepseek-ai/dsh-workspace' },
  { id: 'config-editor', name: '@deepseek-ai/dsh-config-editor' },
  { id: 'settings', name: '@deepseek-ai/dsh-settings' },
  { id: 'credentials', name: '@deepseek-ai/dsh-credentials-local', config: { path: path.join(root, 'credentials.yaml'), watch: false } },
  { id: 'webnovel-embeddings', name: pathToFileURL(path.join(root, 'embedding-provider.mjs')).href },
  { id: 'webnovel-scenes', name: pathToFileURL(path.join(root, 'scenes.mjs')).href },
  { id: 'webnovel-reranking', name: pathToFileURL(path.join(root, 'reranking.mjs')).href },
  { id: 'webnovel', name: bundleUrl },
  { id: 'agent-preset-registry', name: '@deepseek-ai/dsh-agent-preset-registry', config: { default: 'writer' } },
  { id: 'preset-writer', name: '@deepseek-ai/dsh-agent-preset', config: { id: 'writer', name: 'writing mode', plugins: [
    { id: 'writer-agent', name: new URL('./preset.mjs', bundleUrl).href, isolate: { webnovelWriting: true } },
  ] } },
  { id: 'preset-standard', name: '@deepseek-ai/dsh-agent-preset', config: { id: 'standard', plugins: [] } },
]
const configuredProfile = host === undefined ? profile : profile.map(row => row.name.startsWith('@deepseek-ai/')
  ? { ...row, name: pathToFileURL(host.entry(row.name)).href }
  : row)
const settingsProfile = createSettingsProfile(root, configuredProfile, appBoot)
const book = path.join(workspace, 'test book')
fs.mkdirSync(path.join(book, 'work contract'), { recursive: true })
fs.writeFileSync(path.join(book, 'work contract', 'contract.md'), '---\nbookid: loader-book\n---\n\n# test book\n')
const chapter = path.join(book, 'Finalize', 'volume01', '0001-Beginning.md')
fs.mkdirSync(path.dirname(chapter), { recursive: true })
fs.writeFileSync(chapter, '---\nidentity:\n  volume: 1\n  Chapter: 1\n  Chapter name: Beginning\nrole: Finalized\nversion: 1\n---\n\nText of the original final draft.\n')
fs.writeFileSync(path.join(book, '.gitignore'), 'Draft area/\n.webnovel/\n')
const git = (...args) => execFileSync('git', args, { cwd: book, encoding: 'utf8', windowsHide: true })
git('init', '--quiet')
git('config', 'user.name', 'Loader Test')
git('config', 'user.email', 'loader-test@example.invalid')
git('config', 'commit.gpgsign', 'false')
git('config', 'core.autocrlf', 'false')
git('add', '.')
git('commit', '--quiet', '-m', 'ch: fixture')

const ctx = await settingsProfile.start('webnovel-loader-test')
const service = name => ctx.get(name)
const schemas = agent => service('tools').getAll(agent).map(tool => tool.name).filter(name => name.startsWith('novel_')).sort()
let sequence = 0
const execute = async (agent, name, args, signal = new AbortController().signal) => {
  const batch = await service('tools').execute({ agent, signal,
    calls: [{ type: 'tool-call', name, arguments: JSON.stringify(args), id: `loader-call-${++sequence}` }],
  })
  assert.equal(batch.results.length, 1)
  return batch.results[0].result
}
const events = agent => Array.from({ length: agent.session.seq }, (_, index) => agent.session.eventAt(index))
const entry = id => [...service('loader').entries()].find(item => item.options.id === id)
const presentation = async agent => {
  const assembled = await service('systemPrompt').assemble({ agent, scope: agent })
  return {
    persona: assembled.sections.filter(section => section.name === 'deployment:persona-prefix'),
    status: assembled.contexts.filter(context => context.name === 'webnovel.status'),
    worker: assembled.sections.filter(section => section.name === 'webnovel.worker-policy'),
  }
}
const toggle = async (id, disabled) => {
  await entry(id).update({ disabled }, false, true)
  await service('loader').await()
}
let turn = 0
const withTurn = async (agent, action) => {
  const number = ++turn
  agent.session.append('turn/start', { turn: number })
  try { return await action() }
  finally { agent.session.append('turn/end', { turn: number, reason: { kind: 'completed' } }) }
}
const retconArgs = { bookId: 'loader-book', Volume: 1, Chapter: 1, ChapterName: 'Beginning', CorrectedText: 'Text that must not appear after cancellation.', Summary: 'Loader cancellation probe' }
const pendingChapter = { Volume: 1, Chapter: 2, ChapterName: 'Pending continuation' }

try {
  if (process.argv[4] === 'save-loop') {
    await checkSaveLoop({ root, book, workspace, ctx, service, git, check, report, host })
  } else if (process.argv[4] === 'draft-length') {
    await checkDraftLength({ root, book, workspace, ctx, service, check, report, host, execute, toggle, settingsProfile })
  } else if (process.argv[4] === 'worker-policy') {
    await checkWorkerPolicy({ root, book, workspace, ctx, service, check, report, host, execute, toggle, settingsProfile, toolCatalog })
  } else if (process.argv[4] === 'book-upgrade') {
    await checkMaintenanceUpgrade({ workspace, ctx, service, execute, withTurn, check, report })
  } else if (process.argv[4] === 'ptc-native-write') {
    await checkPtcNativeWrites({ root, book, workspace, ctx, service, git, check, report, host, toggle })
  } else {
  await check('true Loader with baseline version', async () => {
    for (const row of profile.filter(row => row.name.startsWith('@deepseek-ai/dsh-'))) {
      const metadata = host === undefined ? require(`${row.name}/package.json`) : host.get(row.name).metadata
      report.versions[metadata.name] = metadata.version
      assert.equal(metadata.version, expectedVersion)
    }
    assert.equal(entry('webnovel').options.name, bundleUrl)
    for (const name of ['agents', 'agentLoop', 'sessions', 'sessionProjections', 'userQuestions', 'approval', 'workspaceRegistry']) assert.ok(service(name), name)
    await service('workspaceRegistry').create(workspace)
  })

  const main = (await createPresetAgent(service('agents'), { sessionId: 'loader-main', meta: { cwd: workspace } })).agent
  const child = (await createPresetAgent(main.ctx.get('agents'), {
    parentAgent: main, sessionId: 'loader-child', meta: { cwd: workspace, origin: 'subagent', parentSession: main.id, delegationDepth: 1 },
  })).agent
  report.identities = { main: main.id, child: child.id, sessionFormat: main.session.header.version, runtimeRoots: mainAgents(service('agents')).map(agent => agent.id) }

  await check('Writing mode and normal mode coexist and normal files follow the host path', async () => {
    const ordinaryCwd = path.join(root, 'ordinary-workspace')
    fs.mkdirSync(ordinaryCwd)
    const ordinary = await createPresetAgent(service('agents'), { sessionId: 'ordinary-main', meta: { cwd: ordinaryCwd } }, 'standard')
    const delegated = await createPresetAgent(ordinary.agent.ctx.get('agents'), { parentAgent: ordinary.agent, sessionId: 'ordinary-child', meta: { cwd: ordinaryCwd } })
    let approvals = 0
    const off = ctx.on('approval/request', async () => { approvals++; return 'rejected' })
    try {
      assert.deepEqual(schemas(ordinary.agent), [])
      assert.deepEqual(schemas(delegated.agent), [])
      const ordinaryPrompt = await presentation(ordinary.agent)
      assert.equal(ordinaryPrompt.persona.some(section => section.text.includes('writing workbench')), false)
      assert.deepEqual(ordinaryPrompt.status, [])
      assert.equal((await service('skills').list({ cwd: ordinaryCwd, scope: ordinary.agent })).filter(skill => skill.name.startsWith('novel-')).length, 0)
      assert.equal(service('approval').overrideOf(delegated.agent.session), undefined)
      const written = await execute(ordinary.agent, 'write', { file_path: 'relative.md', content: 'ordinary' })
      assert.equal(written.isError, false, JSON.stringify(written))
      assert.equal(fs.readFileSync(path.join(ordinaryCwd, 'relative.md'), 'utf8'), 'ordinary')
      assert.equal(fs.existsSync(path.join(workspace, 'relative.md')), false)
      assert.equal(approvals, 0)
      // Pre-read the final draft first to bypass the host createIfAbsent Not yetobserverefuse to write,ensure write with apply_patch All of them actually hit the read-only access control of our finalization area.
      const readChapter = await execute(ordinary.agent, 'read', { file_path: chapter })
      assert.equal(readChapter.isError, false, JSON.stringify(readChapter))
      const denied = await execute(ordinary.agent, 'write', { file_path: chapter, content: 'cannot overwrite a book' })
      assert.equal(denied.isError, true, JSON.stringify(denied))
      assert.match(JSON.stringify(denied), /Finalization area read only/)
      assert.ok(fs.readFileSync(chapter, 'utf8').includes('Text of the original final draft'))
      // Standard mode is enabled by default apply_patch:OrdinaryFilenormalputOK,ManagedFinalizewithmove inFinalizeaverageBeaccess controlreject
      const patchOrdinary = await execute(ordinary.agent, 'apply_patch', {
        input: '*** Begin Patch\n*** Add File: patched-ordinary.md\n+ordinary patch ok\n*** End Patch',
      })
      assert.equal(patchOrdinary.isError, false, JSON.stringify(patchOrdinary))
      assert.equal(fs.readFileSync(path.join(ordinaryCwd, 'patched-ordinary.md'), 'utf8'), 'ordinary patch ok\n')
      const patchBook = await execute(ordinary.agent, 'apply_patch', {
        input: `*** Begin Patch\n*** Update File: ${chapter}
@@
-Text of the original final draft.
+Bepatchtamper.
*** End Patch`,
      })
      assert.equal(patchBook.isError, true, JSON.stringify(patchBook))
      assert.match(JSON.stringify(patchBook), /Finalization area read only/)
      assert.ok(fs.readFileSync(chapter, 'utf8').includes('Text of the original final draft'))
      const patchMoveIntoBook = await execute(ordinary.agent, 'apply_patch', {
        input: `*** Begin Patch\n*** Update File: patched-ordinary.md\n*** Move to: ${chapter}\n@@\n-ordinary patch ok\n+moved into final\n*** End Patch`,
      })
      assert.equal(patchMoveIntoBook.isError, true, JSON.stringify(patchMoveIntoBook))
      assert.match(JSON.stringify(patchMoveIntoBook), /Finalization area read only/)
      assert.ok(fs.readFileSync(chapter, 'utf8').includes('Text of the original final draft'))
      assert.equal(schemas(main).length, toolCatalog.business.length)
      report.writingMode = { separateTools: true, separateContext: true, separateSkills: true, ordinaryRelativePath: true, bookStillProtected: true, applyPatchProtected: true }
    } finally { off(); await delegated.dispose(); await ordinary.dispose() }
  })

  await check('Lord Agent Tool and global isolation', async () => {
    assert.equal(main.session.header.version, host === undefined ? baseline.registry.sessionFormat : baseline.source.sessionFormat)
    assert.equal(schemas(main).length, toolCatalog.business.length)
    assert.deepEqual(schemas(undefined), [])
    const result = await execute(main, 'novel_select_book', { bookId: 'loader-book' })
    assert.equal(result.value.ok, true, JSON.stringify(result))
    assert.match(result.value.message, /【current book】/)
    assert.equal(typeof result.value.CurrentSituation, 'string')
    assert.ok(result.value.CurrentSituation.length > 0)
  })
  await check('Changing and restoring the current directory does not change the bookstore protection or the same level directory.', async () => {
    const directories = service('workingDirectory')
    const original = main.session.header.cwd
    const before = fs.readFileSync(chapter, 'utf8')
    const ephemeral = path.join(workspace, 'temporary-cwd')
    fs.mkdirSync(ephemeral)
    try {
      await directories.set(main, book)
      assert.equal(main.session.header.cwd, original)
      assert.equal(directories.get(child.session), original)
      const relative = path.relative(book, chapter)
      assert.equal((await execute(main, 'read', { file_path: relative })).isError, false)
      const denied = await execute(main, 'write', { file_path: relative, content: 'Cannot overwrite the final version after judging based on the old directory' })
      assert.equal(denied.isError, true)
      assert.equal(fs.readFileSync(chapter, 'utf8'), before)
      assert.equal((await execute(main, 'novel_select_book', { bookId: 'loader-book' })).value.ok, false)
      const linkedShelf = path.join(root, 'linked-shelf')
      const linkedBook = path.join(linkedShelf, 'test book')
      fs.mkdirSync(linkedShelf)
      git('worktree', 'add', '--detach', linkedBook, 'HEAD')
      try {
        await directories.set(main, linkedShelf)
        const { bookRootOfBookIdFor } = await import(bundleUrl)
        assert.equal(fs.realpathSync(bookRootOfBookIdFor('loader-book', main)), fs.realpathSync(linkedBook))
        assert.equal((await execute(main, 'novel_select_book', { bookId: 'loader-book' })).value.ok, true)
        await directories.set(main, original)
        assert.equal(fs.realpathSync(bookRootOfBookIdFor('loader-book', main)), fs.realpathSync(book))
      } finally { git('worktree', 'remove', linkedBook) }
      await directories.set(main, ephemeral)
      const saved = await execute(main, 'write', { file_path: 'relative.txt', content: 'current directory' })
      assert.equal(saved.isError, false, JSON.stringify(saved))
      assert.equal(fs.readFileSync(path.join(ephemeral, 'relative.txt'), 'utf8'), 'current directory')
      assert.equal(fs.existsSync(path.join(workspace, 'relative.txt')), false)
      fs.unlinkSync(path.join(ephemeral, 'relative.txt'))
      fs.rmdirSync(ephemeral)
      assert.equal(await directories.ensure(main), original)
      assert.equal(directories.get(child.session), original)
      report.workingDirectory = { relativeTargetProtected: true, originalProjectRetained: true, siblingUnchanged: true, removedDirectoryRecovered: true }
    } finally { await directories.set(main, original) }
  })
  await check('son Agent Tool rejects and retains host approval policy', async () => {
    assert.deepEqual(schemas(child), [])
    const result = await execute(child, 'novel_select_book', { bookId: 'loader-book' })
    assert.equal(result.isError, true)
    assert.match(JSON.stringify(result), /UNKNOWN_TOOL/)
    const editor = await execute(child, 'novel_editor_suggest', { requestId: 'abcdef', kind: 'none' })
    assert.equal(editor.isError, true)
    assert.match(JSON.stringify(editor), /UNKNOWN_TOOL/)
    assert.equal(service('approval').overrideOf(child.session), undefined)
  })
  await check('Real Q&A rejects delegated call', async () => {
    await assert.rejects(service('userQuestions').ask({ agent: child, questions: [{ id: 'test', question: 'Continue?' }] }), { code: 'DELEGATED_CALLER' })
  })
  await check('The author\'s ruling is bound to this call', async () => {
    const core = await import(pathToFileURL(path.join(root, 'native-write-core.mjs')).href)
    core.settlementPack(book, 'loader-book', pendingChapter)
    let seen
    const off = ctx.on('user-questions/request', async request => {
      seen = request
      return { answers: request.questions.map(question => ({ id: question.id, selected: ['return'] })) }
    })
    try {
      const result = await execute(main, 'novel_settle_chapter', { bookId: 'loader-book', ...pendingChapter, summary: 'test' })
      assert.match(JSON.stringify(result), /Not approved by the author/)
      assert.equal(seen.agent, main)
      assert.ok(seen.signal instanceof AbortSignal)
    } finally { off() }
  })
  await check('Packaged skill discovery, resources, coverage priority and unloading and reloading', async () => {
    const skills = () => service('skills').list({ cwd: workspace, scope: main })
    const names = (await skills()).map(skill => skill.name).sort()
    assert.equal(names.length, 12)
    assert.ok(names.includes('novel-maintenance'))
    for (const name of names) {
      const skill = await service('skills').get(name, { cwd: workspace, scope: main })
      assert.equal(skill.provider, 'webnovel-bundled')
      assert.ok(skill.content.length > 100)
      assert.ok(skill.resourceBase.path.startsWith(path.join(root, 'skills')))
    }
    const local = path.join(workspace, '.agents', 'skills', names[0])
    fs.mkdirSync(local, { recursive: true })
    fs.writeFileSync(path.join(local, 'SKILL.md'), `---\nname: ${names[0]}
description: Local coverage acceptance
---
localSkillsCover.
`)
    let project
    for (let attempt = 0; attempt < 25; attempt += 1) {
      project = await service('skills').get(names[0], { cwd: workspace, scope: main })
      if (project?.content.includes('Local skills coverage.')) break
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    assert.equal(project.provider, 'webnovel-bundled')
    assert.ok(project.content.includes('Local skills coverage.'), project.content.slice(0, 180))
    fs.unlinkSync(path.join(local, 'SKILL.md'))
    await toggle('webnovel', true)
    assert.equal((await skills()).length, 0)
    await toggle('webnovel', false)
    assert.deepEqual((await skills()).map(skill => skill.name).sort(), names)
    await toggle('skills', true)
    await toggle('skills', false)
    assert.deepEqual((await skills()).map(skill => skill.name).sort(), names)
  })
  await check('Loader Uninstall reload equivalent', async () => {
    const before = schemas(main)
    const prompt = await presentation(main)
    const hostPrompt = await presentation(undefined)
    assert.equal(prompt.persona.length, 1)
    assert.equal(prompt.status.length, 1)
    const row = entry('webnovel')
    await row.update({ disabled: true }, false, true)
    await service('loader').await()
    let absentTools
    let absentPrompt
    try {
      absentTools = schemas(main)
      absentPrompt = await presentation(main)
    } finally {
      await row.update({ disabled: false }, false, true)
      await service('loader').await()
    }
    assert.deepEqual(absentTools, [])
    assert.deepEqual(absentPrompt, hostPrompt)
    assert.deepEqual(schemas(main), before)
    assert.deepEqual(schemas(child), [])
    assert.deepEqual(await presentation(main), prompt)
  })
  await check('The master and delegate identity boundaries of the current host', async () => {
    const unmarked = await createPresetAgent(main.ctx.get('agents'), { parentAgent: main, sessionId: 'loader-unmarked-child', meta: { cwd: workspace } })
    const restoredRoot = await createPresetAgent(service('agents'), { sessionId: 'loader-lineage-root', meta: { cwd: workspace, origin: 'subagent', parentSession: main.id } })
    const ordinaryFork = await createPresetAgent(service('agents'), { sessionId: 'loader-ordinary-fork', meta: { cwd: workspace, parentSession: main.id } })
    try {
      assert.ok(!mainAgents(service('agents')).includes(unmarked.agent))
      assert.equal(mainAgents(service('agents')).includes(restoredRoot.agent), false)
      assert.deepEqual(schemas(unmarked.agent), [])
      assert.equal(schemas(restoredRoot.agent).length, 0)
      assert.equal(schemas(ordinaryFork.agent).length, toolCatalog.business.length)
      assert.equal(service('approval').overrideOf(unmarked.agent.session), undefined)
      assert.equal((await presentation(unmarked.agent)).worker.length, 0)
      assert.equal((await presentation(restoredRoot.agent)).worker.length, 0)
      assert.notEqual(service('approval').overrideOf(restoredRoot.agent.session), 'never')
    } finally {
      await unmarked.dispose()
      await restoredRoot.dispose()
      await ordinaryFork.dispose()
    }
  })
  await check('Reinstall after resuming the same session', async () => {
    const registry = service('agents')
    const previous = await createPresetAgent(registry, { sessionId: 'loader-resume', meta: { cwd: workspace } })
    assert.equal(registry.get('loader-resume'), previous.agent)
    assert.equal(schemas(previous.agent).length, toolCatalog.business.length)
    await service('sessionPersistence').flush()
    await previous.dispose()
    assert.equal(registry.get('loader-resume'), undefined)
    const resumed = await resumePresetAgent(registry, { resumeSessionId: 'loader-resume' })
    try {
      assert.equal(registry.get('loader-resume'), resumed.agent)
      assert.equal(schemas(resumed.agent).length, toolCatalog.business.length)
      assert.match((await presentation(resumed.agent)).status[0].text, /【workspaceOverview]/)
    }
    finally { await resumed.dispose() }
  })
  await check('Q&A dependency unloading and reloading', async () => {
    await toggle('user-questions', true)
    const whileMissing = schemas(main)
    await toggle('user-questions', false)
    assert.deepEqual(whileMissing, [])
    assert.equal(schemas(main).length, toolCatalog.business.length)
    assert.deepEqual(schemas(child), [])
  })
  await check('Approval dependent restart does not overwrite session policy', async () => {
    await toggle('approval', true)
    const late = await createPresetAgent(main.ctx.get('agents'), { parentAgent: main, sessionId: 'loader-late-child', meta: { cwd: workspace, origin: 'subagent' } })
    await toggle('approval', false)
    let asked = 0
    const off = ctx.on('approval/request', async () => { asked++; return 'allowed-once' })
    try {
      const outcome = await withTurn(late.agent, () => service('approval').request({ agent: late.agent, toolName: 'write' }))
      assert.equal(outcome, 'allowed-once')
      assert.equal(asked, 1)
      assert.equal(service('approval').overrideOf(late.agent.session), undefined)
    } finally { off(); await late.dispose() }
  })
  await check('Real document tool action authorization and auditing', async () => {
    const destination = path.join(root, 'outside-approved.md')
    const ask = main.ctx.on('tools/pre-execute', (exec, next) => exec.name === 'write' && exec.arguments.file_path === destination
      ? { kind: 'ask', reason: 'Host fixture requires approval for this operation' } : next())
    let asked = 0
    const off = ctx.on('approval/request', async request => {
      asked++
      assert.equal(request.agent, main)
      return 'allowed-once'
    })
    try {
      const result = await withTurn(main, () => execute(main, 'write', { file_path: destination, content: 'approved once' }))
      assert.equal(result.isError, false, JSON.stringify(result))
      assert.equal(fs.readFileSync(destination, 'utf8'), 'approved once')
      assert.equal(asked, 1)
      const audit = events(main).filter(event => event.type === 'approval/asked' || event.type === 'approval/decided').slice(-2)
      assert.equal(audit[0].data.toolName, 'write')
      assert.equal(audit[1].data.outcome, 'allowed-once')
      assert.equal(audit[0].data.id, audit[1].data.id)
      const before = fs.readFileSync(chapter, 'utf8')
      const denied = await execute(main, 'write', { file_path: chapter, content: 'forbidden' })
      assert.equal(denied.isError, true)
      assert.equal(fs.readFileSync(chapter, 'utf8'), before)
    } finally { off(); ask() }
  })
  await check('File action pre-cancellation and waiting cancellation', async () => {
    const destination = path.join(root, 'outside-cancelled.md')
    const ask = main.ctx.on('tools/pre-execute', (exec, next) => exec.name === 'write' && exec.arguments.file_path === destination
      ? { kind: 'ask', reason: 'Host fixture requires approval for this operation' } : next())
    let called = 0
    let entered
    let answer
    const waiting = new Promise(resolve => { entered = resolve })
    const off = ctx.on('approval/request', async () => {
      called++
      entered()
      return await new Promise(resolve => { answer = resolve })
    })
    try {
      const cancelled = new AbortController()
      cancelled.abort()
      await withTurn(main, () => execute(main, 'write', { file_path: destination, content: 'cancelled' }, cancelled.signal))
      assert.equal(called, 0)
      assert.equal(fs.existsSync(destination), false)
      const controller = new AbortController()
      const pending = withTurn(main, () => execute(main, 'write', { file_path: destination, content: 'cancelled' }, controller.signal))
      await waiting
      controller.abort()
      answer('allowed-once')
      const result = await pending
      assert.equal(result.isError, true)
      assert.equal(fs.existsSync(destination), false)
      assert.equal(events(main).filter(event => event.type === 'approval/decided').at(-1).data.outcome, 'cancelled')
    } finally { off(); ask() }
  })
  await check('Author Adjudication Pre-Cancellation and Late Approval', async () => {
    const before = fs.readFileSync(chapter, 'utf8')
    const head = git('rev-parse', 'HEAD')
    let called = 0
    let entered
    let answer
    const waiting = new Promise(resolve => { entered = resolve })
    const off = ctx.on('user-questions/request', async request => {
      called++
      entered()
      await new Promise(resolve => { answer = resolve })
      return { answers: request.questions.map(question => ({ id: question.id, selected: ['Approve'] })) }
    })
    try {
      const cancelled = new AbortController()
      cancelled.abort()
      await execute(main, 'novel_apply_retcon', retconArgs, cancelled.signal)
      assert.equal(called, 0)
      assert.equal(fs.readFileSync(chapter, 'utf8'), before)
      const controller = new AbortController()
      const pending = execute(main, 'novel_apply_retcon', retconArgs, controller.signal)
      await waiting
      controller.abort()
      answer()
      await pending
      assert.equal(fs.readFileSync(chapter, 'utf8'), before)
      assert.equal(git('rev-parse', 'HEAD'), head)
    } finally { off() }
  })
  await check('workspaceRegister,MuchDirectoryenvironment,Aliaswithillegal cwd', async () => {
    const registry = service('workspaceRegistry')
    const registered = await registry.resolveByPath(workspace)
    assert.ok(registered)
    assert.equal(registered.path, undefined)
    assert.equal(typeof registered.defaultEnvironmentId, 'string')
    assert.equal(fs.realpathSync.native(registry.environments.mainDirectory(registered.defaultEnvironmentId)), fs.realpathSync.native(workspace))
    await registered.attachSession(main.id)
    const extraDir = path.join(root, 'workspace-extra-folder')
    const nestedDir = path.join(workspace, 'nested-extra-folder')
    const extraControl = path.join(extraDir, 'General notes.md')
    const extraNewRef = path.join(extraDir, 'study room', 'ReferenceBooks', 'new sample.md')
    const extraExistingRef = path.join(extraDir, 'study room', 'ReferenceBooks', 'protected sample.md')
    const extraPrivate = path.join(extraDir, 'study room', 'ReferenceBooks', 'ref-1', '.analysis', 'manifest.json')
    const nestedNewRef = path.join(nestedDir, 'study room', 'ReferenceBooks', 'Nested samples.md')
    fs.mkdirSync(path.dirname(extraPrivate), { recursive: true })
    fs.mkdirSync(path.dirname(nestedNewRef), { recursive: true })
    fs.writeFileSync(extraExistingRef, 'Original reference book content', 'utf8')
    fs.writeFileSync(extraPrivate, '{"secret":"private"}', 'utf8')
    await registry.environments.setResources(registered.defaultEnvironmentId, [
      { kind: 'dir', path: workspace },
      { kind: 'dir', path: extraDir },
      { kind: 'dir', path: nestedDir },
    ])
    const resultText = res => JSON.stringify(res)
    try {
      // True DSH 0.4 session-environment trigger step=1,willattachedaddDirectoryRegisterArrivecurrentwheel sandboxPolicy
      await ctx.waterfall('agent/pre-step', { agent: main, step: 1, signal: new AbortController().signal }, async () => ({ kind: 'continue', messages: [] }))
      const policyStep1 = service('sandboxPolicy').resolve({ session: main.session })
      assert.ok(policyStep1.additionalWritableRoots?.some(dir => fs.realpathSync.native(dir) === fs.realpathSync.native(extraDir)))

      // control:attachedaddDirectorywithinofOrdinaryFilewriteMustsuccess(proveNohostsandboxor observation policy refuse to write)
      const allowedControl = await execute(main, 'write', { file_path: extraControl, content: 'Additional Table of Contents General Notes' })
      assert.equal(allowedControl.isError, false, resultText(allowedControl))
      assert.equal(fs.readFileSync(extraControl, 'utf8'), 'Additional Table of Contents General Notes')

      // The reason why the new reference book file writing operation must hit our file access control
      const deniedNew = await execute(main, 'write', { file_path: extraNewRef, content: 'No new additional catalog reference books may be created' })
      assert.equal(deniedNew.isError, true)
      assert.match(resultText(deniedNew), /The reference library is maintained by the book-splitting tool/)
      assert.equal(fs.existsSync(extraNewRef), false)

      // BothYesReference booksFileRead firstafterwrite(aroundpassedhostNot yetreadrefuse to write)StillMusthitOur sideFile access controlReason
      const readExisting = await execute(main, 'read', { file_path: extraExistingRef })
      assert.equal(readExisting.isError, false, resultText(readExisting))
      const deniedExisting = await execute(main, 'write', { file_path: extraExistingRef, content: 'Additional catalog reference books must not be overridden' })
      assert.equal(deniedExisting.isError, true)
      assert.match(resultText(deniedExisting), /The reference library is maintained by the book-splitting tool/)
      assert.equal(fs.readFileSync(extraExistingRef, 'utf8'), 'Original reference book content')

      // Additional directory reference library private .analysis status file link read It must also be rejected by our access control
      const deniedPrivate = await execute(main, 'read', { file_path: extraPrivate })
      assert.equal(deniedPrivate.isError, true)
      assert.match(resultText(deniedPrivate), /The original managed text and machine status are only read by reference tools\./)

      // In-wheel removalattachedaddDirectoryandNestedDirectory(DSH session-environment in current round step=2 StillReserveAuthorize)
      await registry.environments.setResources(registered.defaultEnvironmentId, [{ kind: 'dir', path: workspace }])
      await ctx.waterfall('agent/pre-step', { agent: main, step: 2, signal: new AbortController().signal }, async () => ({ kind: 'continue', messages: [] }))
      const policyStep2 = service('sandboxPolicy').resolve({ session: main.session })
      assert.ok(policyStep2.additionalWritableRoots?.some(dir => fs.realpathSync.native(dir) === fs.realpathSync.native(extraDir)))

      const deniedPrivateMidTurn = await execute(main, 'read', { file_path: extraPrivate })
      assert.equal(deniedPrivateMidTurn.isError, true)
      assert.match(resultText(deniedPrivateMidTurn), /The original managed text and machine status are only read by reference tools\./)

      const deniedNewMidTurn = await execute(main, 'write', { file_path: extraNewRef, content: 'No writing is allowed after removal from the wheel' })
      assert.equal(deniedNewMidTurn.isError, true)
      assert.match(resultText(deniedNewMidTurn), /The reference library is maintained by the book-splitting tool/)
      assert.equal(fs.existsSync(extraNewRef), false)

      const deniedNestedMidTurn = await execute(main, 'write', { file_path: nestedNewRef, content: 'Nested directories cannot be written to after being removed from the wheel' })
      assert.equal(deniedNestedMidTurn.isError, true)
      assert.match(resultText(deniedNestedMidTurn), /The reference library is maintained by the book-splitting tool/)
      assert.equal(fs.existsSync(nestedNewRef), false)
    } finally {
      await registry.environments.setResources(registered.defaultEnvironmentId, [{ kind: 'dir', path: workspace }])
      // Enter the next round of cleaning session-environment ofcurrentround authorization,NopollutionFollow-upCheck
      await ctx.waterfall('agent/pre-step', { agent: main, step: 1, signal: new AbortController().signal }, async () => ({ kind: 'continue', messages: [] }))
      fs.rmSync(nestedDir, { recursive: true, force: true })
    }
    const alias = path.join(root, 'workspace-alias')
    fs.symlinkSync(workspace, alias, 'junction')
    try {
      assert.equal((await registry.resolveByPath(alias)).id, registered.id)
      const agent = await createPresetAgent(service('agents'), { sessionId: 'loader-alias', meta: { cwd: alias } })
      try {
        const result = await execute(agent.agent, 'novel_select_book', { bookId: 'loader-book' })
        assert.equal(result.value.ok, true, JSON.stringify(result))
      } finally { await agent.dispose() }
    } finally { fs.unlinkSync(alias) }
    await assert.rejects(createPresetAgent(service('agents'), { sessionId: 'loader-relative', meta: { cwd: 'relative/path' } }))
    const unowned = path.join(root, 'unowned')
    fs.mkdirSync(unowned)
    assert.equal(await registry.resolveByPath(unowned), undefined)
    await assert.rejects(registry.resolveByPath(path.join(root, 'missing')))
  })
  await check('Ruling service failed and no photo source', async () => {
    for (const [name, args] of [
      ['novel_apply_retcon', retconArgs],
      ['novel_settle_chapter', { bookId: 'loader-book', ...pendingChapter, summary: 'no provider' }],
    ]) {
      const before = fs.readFileSync(chapter, 'utf8')
      const result = await execute(main, name, args)
      assert.equal(result.isError, true)
      assert.match(JSON.stringify(result), /NO_PROVIDER/)
      assert.equal(fs.readFileSync(chapter, 'utf8'), before)
    }
  })
  await check('Genuine Proposals and Compensation Submissions', async () => {
    const proposal = await execute(main, 'novel_record_proposal', {
      bookId: 'loader-book', Domain: 'CompensationForEatingBooks', Type: 'fact correction', Content: 'Correct opening facts', Source_2: 'Loader Acceptance', ImpactAnalysis: 'Hits for finalized version: opening chapter; downstream for unfinalized version: none.',
    })
    assert.equal(proposal.value.ok, true)
    const decided = await execute(main, 'novel_resolve_proposal', { bookId: 'loader-book', ProposalNumber: proposal.value.No, Decide: 'Pass', RecordOfDecision: 'Acceptance responder approves this test correction' })
    assert.equal(decided.value.ok, true)
    let authorQuestions = 0
    let actionQuestions = 0
    const offAction = ctx.on('approval/request', async () => { actionQuestions++; return 'allowed-once' })
    const offAuthor = ctx.on('user-questions/request', async request => {
      authorQuestions++
      return { answers: request.questions.map(question => ({ id: question.id, selected: ['Approve'] })) }
    })
    try {
      const result = await withTurn(main, () => execute(main, 'novel_apply_retcon', { ...retconArgs, ProposalNumber: proposal.value.No, CorrectedText: 'Corrected text approved by author.', Summary: 'Loader True compensation acceptance' }))
      assert.equal(result.value.ok, true, JSON.stringify(result))
      assert.equal(authorQuestions, 1)
      assert.match(fs.readFileSync(chapter, 'utf8'), /Corrected text approved by the author/)
      assert.match(git('log', '-1', '--format=%s'), /^retcon:/)
      assert.ok(fs.existsSync(path.join(book, result.value.CompensatingEvent)))
      report.axes = { retconAuthorQuestions: authorQuestions, retconActionQuestions: actionQuestions }
    } finally { offAction(); offAuthor() }
  })
  await checkMaintenanceReadonly({ workspace, main, child, ctx, execute, check, report })
  await checkNativeWrites({ root, book, main, ctx, service, execute, git, check, report })
  await checkReliability({ root, book, main, ctx, service, execute, git, check, report, withTurn })
  await checkMemoryCatalog({ host, ctx, workspace, book, service, execute, check, report, withTurn })
  await checkMaterialSupplements({ root, workspace, main, execute, check, report, withTurn })
  await checkReferences({ workspace, main, service, execute, check, host })
  await checkMinimalExport({ root, workspace, check, report })
  // The next profile-wide switch also applies to earlier retcon/export
  // fixtures. Pause those existing books before checkSearch creates its two
  // target chapters; request counts remain exact for the selected input.
  report.searchIsolationPausedBooks = []
  for (const directory of fs.readdirSync(workspace, { withFileTypes: true })) {
    if (!directory.isDirectory()) continue
    const contract = path.join(workspace, directory.name, 'work contract/contract.md')
    if (!fs.existsSync(contract)) continue
    const header = fs.readFileSync(contract, 'utf8').match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/)?.[1]
    if (!header) continue
    const id = parse(header)?.['Bookid']
    if (typeof id !== 'string') continue
    const paused = await execute(main, 'novel_index_manage', { bookId: id, action: 'pause' })
    assert.equal(paused.value.ok, true, JSON.stringify(paused))
    assert.equal(paused.value.index.paused, true)
    report.searchIsolationPausedBooks.push(id)
  }
  await checkSearch({ root, workspace, main, child, ctx, service, execute, check, toggle, host })
  await check('The workspace depends on restarting and returning the old root.', async () => {
    const bundle = await import(bundleUrl)
    for (const name of ['workspace-next', 'workspace-final']) {
      const next = path.join(root, name)
      fs.mkdirSync(next)
      await service('workspaceRegistry').create(next)
      await toggle('workspace', true)
      await toggle('workspace', false)
      assert.equal(bundle.currentWorkspaceRoot(), fs.realpathSync.native(next))
    }
  })
  await check('Instant revocation during writing ability deactivation and skill dependency interruption', async () => {
    // Inspect the exact capability owner; newer presets expose detached inventory only.
    const capability = service('agentPresets').serviceFor(main, 'webnovelWriting')
    const implementation = Object.getOwnPropertySymbols(ctx.reflect.store)
      .map(key => ctx.reflect.store[key]).find(item => item?.value === capability)
    const writingEntry = implementation?.fiber?.entry ?? implementation?.ctx?.fiber.entry
    assert.equal(writingEntry?.options.id, 'writer-agent')
    const tree = writingEntry.parent.tree
    const assertInactive = async () => {
      assert.equal(service('agentPresets').serviceFor(main, 'webnovelWriting'), undefined)
      assert.deepEqual(schemas(main), [])
      const prompt = await presentation(main)
      assert.equal(prompt.persona.some(section => section.text.includes('writing workbench')), false)
      assert.deepEqual(prompt.status, [])
      const rejected = await execute(main, 'novel_select_book', { bookId: 'loader-book' })
      assert.equal(rejected.isError, true)
      assert.match(JSON.stringify(rejected), /UNKNOWN_TOOL/)
      const before = fs.readFileSync(chapter, 'utf8')
      assert.equal((await execute(main, 'write', { file_path: chapter, content: 'Cannot bypass protection' })).isError, true)
      assert.equal(fs.readFileSync(chapter, 'utf8'), before)
    }
    try {
      await writingEntry.update({ disabled: true }, false, true)
      await tree.await()
      await assertInactive()
    } finally {
      await writingEntry.update({ disabled: false }, false, true)
      await tree.await()
    }
    assert.equal(schemas(main).length, toolCatalog.business.length)
    try { await toggle('skills', true); await assertInactive() }
    finally { await toggle('skills', false) }
    assert.equal(schemas(main).length, toolCatalog.business.length)
  })
  await check('Blank toggles remain isolated from generations of presets with the same name', async () => {
    const blank = await createPresetAgent(service('agents'), { sessionId: 'preset-switch', meta: { cwd: workspace } }, 'standard')
    const presets = service('agentPresets')
    const declaration = entry('preset-writer')
    const original = structuredClone(declaration.options.config)
    let newer
    try {
      assert.deepEqual(schemas(blank.agent), [])
      await presets.select(blank.agent, 'writer')
      assert.equal(schemas(blank.agent).length, toolCatalog.business.length)
      await presets.select(blank.agent, 'standard')
      assert.deepEqual(schemas(blank.agent), [])
      assert.equal((await presentation(blank.agent)).status.length, 0)
      const originalCapability = presets.serviceFor(main, 'webnovelWriting')
      await declaration.update({ config: { ...original, description: 'Same ID new generation' } }, false, true)
      await service('loader').await()
      newer = await createPresetAgent(service('agents'), { sessionId: 'preset-new-revision', meta: { cwd: workspace } })
      assert.notEqual(presets.serviceFor(newer.agent, 'webnovelWriting'), originalCapability)
      assert.equal(presets.serviceFor(main, 'webnovelWriting'), originalCapability)
      assert.equal(schemas(main).length, toolCatalog.business.length)
      assert.equal(schemas(newer.agent).length, toolCatalog.business.length)
      assert.deepEqual(schemas(blank.agent), [])
    } finally {
      await newer?.dispose()
      await declaration.update({ config: original }, false, true)
      await service('loader').await()
      await blank.dispose()
    }
    assert.equal(schemas(main).length, toolCatalog.business.length)
  })
  await check('Native file tool pair Agent the boundary of', async () => {
    const denied = await execute(child, 'write', { file_path: chapter, content: 'Final draft should not be overwritten' })
    assert.equal(denied.isError, true)
    const outside = path.join(root, 'child-outside.md')
    const ordinary = await withTurn(child, () => execute(child, 'write', { file_path: outside, content: 'Ordinary files are managed by the host' }))
    assert.equal(ordinary.isError, false)
    assert.equal(fs.readFileSync(outside, 'utf8'), 'Ordinary files are managed by the host')
    const read = await execute(child, 'read', { file_path: chapter })
    assert.equal(read.isError, false, JSON.stringify(read))
    report.nativeFileBoundary = { sourceWriteDenied: true, ordinaryFileDelegated: true, sourceReadStillVisible: true, sandboxBackend: 'fs-local (no OS sandbox)' }
  })
  await check('Restart the tool service and then reinstall the machine.', async () => {
    await toggle('tools', true)
    assert.equal(service('agents').list().length, 0)
    await toggle('tools', false)
    const fresh = await createPresetAgent(service('agents'), { sessionId: 'loader-after-tools', meta: { cwd: workspace } })
    const delegated = await createPresetAgent(fresh.agent.ctx.get('agents'), { parentAgent: fresh.agent, sessionId: 'loader-after-tools-child', meta: { cwd: workspace, origin: 'subagent' } })
    try {
      assert.equal(schemas(fresh.agent).length, toolCatalog.business.length)
      assert.deepEqual(schemas(delegated.agent), [])
      assert.equal((await presentation(fresh.agent)).status.length, 1)
      assert.equal((await execute(fresh.agent, 'novel_select_book', { bookId: 'loader-book' })).value.ok, true)
    } finally { await delegated.dispose(); await fresh.dispose() }
  })
  await check('Continue after native conversation resumes', async () => {
    const { LlmAdapter, createUserMessage } = await import(host === undefined
      ? '@deepseek-ai/dsh-llm' : pathToFileURL(host.entry('@deepseek-ai/dsh-llm')).href)
    const textResponse = text => [
      { type: 'block-start', index: 0, blockType: 'text' },
      { type: 'text-delta', index: 0, text },
      { type: 'block-end', index: 0, block: { type: 'text', text } },
      { type: 'usage', usage: { inputTokens: 10, outputTokens: 5 } },
      { type: 'finish', reason: { kind: 'stop' } },
    ]
    const callResponse = (id, name, args) => {
      const argumentsJson = JSON.stringify(args)
      return [
        { type: 'block-start', index: 0, blockType: 'tool-call' },
        { type: 'tool-call-delta', index: 0, id, name, argumentsDelta: argumentsJson },
        { type: 'block-end', index: 0, block: { type: 'tool-call', id, name, arguments: argumentsJson } },
        { type: 'usage', usage: { inputTokens: 10, outputTokens: 5 } },
        { type: 'finish', reason: { kind: 'tool-calls' } },
      ]
    }
    const script = [
      callResponse('native-select', 'novel_select_book', { bookId: 'loader-book' }),
      callResponse('native-settle', 'novel_settle_chapter', { bookId: 'loader-book', ...pendingChapter, summary: 'Native context recovery test' }),
      textResponse('The current situation has been read; the author returned the final draft and is waiting to continue.'),
      textResponse('Once received, continue with the previous processing.'),
    ]
    class ScriptedAdapter extends LlmAdapter {
      requests = []
      async * stream(options) {
        this.requests.push(options)
        const chunks = script.shift()
        assert.ok(chunks, 'unexpected model request')
        for (const chunk of chunks) yield chunk
      }
    }
    const adapter = new ScriptedAdapter()
    const options = { provider: 'loader-native', model: 'fixture' }
    const completeTurn = async (context, agent, text) => {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => { off(); reject(new Error('native turn did not finish')) }, 10_000)
        const off = context.on('agent/status', ({ agent: subject, status }) => {
          if (subject !== agent || status !== 'idle') return
          clearTimeout(timer)
          off()
          resolve()
        })
        agent.followup(createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }))
      })
      assert.equal(events(agent).filter(event => event.type === 'turn/end').at(-1).data.reason.kind, 'completed')
    }
    service('llm').registerAdapter(['loader-native'], adapter)
    // Another provider changes its runtime context between model steps. The memory catalog
    // must not be repeated just because the host emits a new combined runtime snapshot.
    service('systemPrompt').context({ name: 'acceptance.changed-context', order: 999, text: () => `Acceptance status${adapter.requests.length}` })
    let authorQuestions = 0
    ctx.on('user-questions/request', async request => {
      authorQuestions++
      return { answers: request.questions.map(question => ({ id: question.id, selected: ['return'] })) }
    })
    const previous = await createPresetAgent(service('agents'), { sessionId: 'loader-native-resume', meta: { cwd: workspace }, agentOptions: options })
    await completeTurn(ctx, previous.agent, 'Continue to write the "test book", retaining the native contextual markup.')
    assert.equal(authorQuestions, 1)
    assert.equal(adapter.requests.length, 3)
    // 15A:Author's memory directoryonly inNo.oncemodelinputofSnapshotinsideappearonce;SamesessionFollow-upRequestInherithistory,NoRepeatInject
    const snapshotMessages = request => request.messages.filter(message => message.role === 'user'
      && (message.content ?? []).some(part => part.type === 'text' && part.text.includes('[Author memory directory] When the session starts')))
    const catalogHits = adapter.requests.map(request => snapshotMessages(request).length)
    assert.deepEqual(catalogHits, [1, 1, 1], JSON.stringify(catalogHits))
    assert.equal(snapshotMessages(adapter.requests[0])[0].source?.form, 'snapshot')
    assert.equal(snapshotMessages(adapter.requests[0])[0].source?.kind, 'plugin:webnovel-memory-catalog')
    assert.match(JSON.stringify(adapter.requests[0].messages), /- cold open — Author preference \{\{cold open\}\} Go straight into the play/)
    assert.match(JSON.stringify(adapter.requests[1].messages), /【Book memory directory】When choosing a book/)
    assert.ok(events(previous.agent).some(event => event.type === 'tool/result'))
    assert.ok(events(previous.agent).every(event => !event.type.startsWith('novel/')))
    await ctx.fiber.dispose()

    const restoredHost = await settingsProfile.start('webnovel-native-resume')
    try {
      restoredHost.get('llm').registerAdapter(['loader-native'], adapter)
      const restored = await resumePresetAgent(restoredHost.get('agents'), { resumeSessionId: 'loader-native-resume', agentOptions: options })
      await completeTurn(restoredHost, restored.agent, 'continue')
      assert.equal(adapter.requests.length, 4)
      const history = JSON.stringify(adapter.requests.at(-1).messages)
      assert.match(history, /Preserve native context markup/)
      assert.match(history, /loader-book/)
      assert.match(history, /Current situation/)
      assert.match(history, /Not approved by the author/)
      assert.match(history, /continue/)
      // The plugin recognizes its already delivered ordinary message; changed runtime
      // context in the restored Host does not append another author catalog.
      assert.equal(snapshotMessages(adapter.requests.at(-1)).length, 1)
      assert.equal(adapter.requests.at(-1).messages.filter(message => JSON.stringify(message).includes('[Book Memory Catalog]When choosing a book')).length, 1)
      assert.ok(events(restored.agent).every(event => !event.type.startsWith('novel/')))
      report.nativeContinuation = { restored: true, previousUserText: true, bookAndProgress: true, priorToolOutcome: true, customEvents: 0 }
    } finally { await restoredHost.fiber.dispose() }
  })
  }
} finally {
  await ctx.fiber.dispose()
  delete report.running
  fs.writeFileSync(path.join(root, 'report.json'), JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report))
}
