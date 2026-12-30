import { createPresetAgent, resumePresetAgent } from './preset-agents.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const SOURCE = 'plugin:webnovel-draft-length'
const feedback = result => (result.additionalContexts ?? []).filter(message => message.source.kind === SOURCE)
const data = message => JSON.parse(message.content[0].text.split('\n')[1])

export async function checkDraftLength({ root, book, workspace, ctx, service, check, report, host, execute, toggle, settingsProfile }) {
  const core = await import(pathToFileURL(path.join(root, 'native-write-core.mjs')).href)
  const { LlmAdapter, createUserMessage } = await import(host === undefined ? '@deepseek-ai/dsh-llm' : pathToFileURL(host.entry('@deepseek-ai/dsh-llm')).href)
  core.seedMinDesign(book)
  fs.writeFileSync(path.join(book, 'work contract/contract.md'), core.contractTemplate({ ReadingExperienceAndEmotionalCommitment: {
    state: 'Confirmed', body: '### Chapter length\n- Target number of English characters: 4\n- Minimum number of English characters: 3\n- Maximum number of English characters: 6',
  } }, { Bookid: 'loader-book' }))
  const key = { Volume: 1, Chapter: 2, ChapterName: 'count' }
  const directory = path.join(book, 'Draft area/draft/volume01-count')
  const draft = path.join(directory, 'manuscript1.md')
  const partial = path.join(directory, 'manuscript1.Under drafting.txt')
  const prose = '# Night ferry\n\nA𠮷A1.\n\n## draft candidate facts\n- facts:candidateNoplan.'
  const text = core.serializeDocument({ Identity: key, Role: 'ManuscriptToBeReviewed', Version: 1 }, prose)
  fs.mkdirSync(path.join(book, 'outline/Volume planning/volume01/Chapter details'), { recursive: true })
  fs.writeFileSync(path.join(book, 'outline/Volume planning/volume01/Chapter details/0002-count.md'), core.serializeDocument({ Status: 'Confirmed', Version: 1 }, '# Chapter details\n## positioning segment\n### Chapter function\nCompletecrossriver.'))
  const main = await createPresetAgent(service('agents'), { sessionId: 'length-main', meta: { cwd: workspace } })
  let child = await createPresetAgent(main.agent.ctx.get('agents'), { parentAgent: main.agent, sessionId: 'length-child',
    meta: { cwd: workspace, origin: 'subagent' }, agentOptions: { provider: 'length-fixture', model: 'fixture' } })
  const call = (name, args) => {
    const argumentsJson = JSON.stringify(args)
    return [{ type: 'block-start', index: 0, blockType: 'tool-call' },
      { type: 'tool-call-delta', index: 0, id: 'length-call', name, argumentsDelta: argumentsJson },
      { type: 'block-end', index: 0, block: { type: 'tool-call', id: 'length-call', name, arguments: argumentsJson } },
      { type: 'finish', reason: { kind: 'tool-calls' } }]
  }
  const done = [{ type: 'block-start', index: 0, blockType: 'text' }, { type: 'text-delta', index: 0, text: 'Complete' },
    { type: 'block-end', index: 0, block: { type: 'text', text: 'Complete' } }, { type: 'finish', reason: { kind: 'stop' } }]
  let steps = []
  let streamError
  const seen = []
  class Adapter extends LlmAdapter {
    async * stream(options) {
      seen.push(options)
      const step = steps.shift()
      try {
        assert.ok(step, 'unexpected model request')
        for (const chunk of step(options)) yield chunk
      } catch (error) {
        streamError ??= error
        throw error
      }
    }
  }
  const adapter = new Adapter()
  service('llm').registerAdapter(['length-fixture'], adapter)
  const receipts = options => options.messages.filter(message => message.source?.kind === SOURCE)
  const complete = (context, agent, message) => new Promise((resolve, reject) => {
    streamError = undefined
    const timer = setTimeout(() => { off(); reject(new Error('draft feedback turn timed out')) }, 10000)
    const off = context.on('agent/status', ({ agent: subject, status }) => {
      if (subject !== agent || status !== 'idle') return
      clearTimeout(timer); off()
      if (streamError !== undefined) reject(streamError)
      else resolve()
    })
    agent.followup(createUserMessage({ content: [{ type: 'text', text: message }], source: { kind: 'user' } }))
  })
  await check('The word count receipt enters the actual writing session and the review and recalculation are consistent.', async () => {
    steps = [
      () => call('write', { file_path: partial, content: 'A𠮷' }),
      options => {
        assert.equal(receipts(options).length, 1)
        assert.equal(data(receipts(options)[0]).TextStatistics.NumberOfEnglishCharacters, 2)
        assert.equal(core.scanChapter(book, key).ThereIsADraft, false)
        assert.equal(core.nextDraftFileName(book, key), 'manuscript1.md')
        return call('write', { file_path: draft, content: text })
      },
      options => {
        assert.equal(receipts(options).length, 2)
        assert.equal(data(receipts(options).at(-1)).TextStatistics.NumberOfEnglishCharacters, 4)
        return call('edit', { file_path: draft, old_string: 'A', new_string: 'A and B' })
      },
      options => {
        assert.equal(receipts(options).length, 3)
        assert.equal(data(receipts(options).at(-1)).TextStatistics.NumberOfEnglishCharacters, 5)
        return done
      },
    ]
    await complete(ctx, child.agent, 'Save as script and read feedback.')
    assert.equal(steps.length, 0)
    const review = core.computeReview(book, key)
    assert.equal(review.TextStatistics.NumberOfEnglishCharacters, 5)
    assert.equal(review.LengthCheck.Result, 'within range')
    assert.ok(main.agent.session.snapshotEvents().every(event => !JSON.stringify(event).includes(SOURCE)))
    report.draftLength = { modelRequests: 4, childReceipts: 3, reviewMatches: true, partialExcluded: true }
  })
  await check('Native failure to cancel version protection and main session receipt', async () => {
    const rejected = await execute(main.agent, 'write', { file_path: draft, content: 'No observation, no coverage' })
    assert.equal(rejected.isError, true)
    assert.equal(feedback(rejected).length, 0)
    await execute(main.agent, 'read', { file_path: draft })
    fs.appendFileSync(draft, '\nexternal modification')
    const stale = await execute(main.agent, 'edit', { file_path: draft, old_string: 'A and B', new_string: 'A' })
    assert.equal(stale.isError, true)
    assert.equal(feedback(stale).length, 0)
    const other = path.join(directory, 'manuscript2.md')
    const aborted = await execute(main.agent, 'write', { file_path: other, content: 'A and B' }, AbortSignal.abort())
    assert.equal(aborted.isError, true)
    assert.equal(feedback(aborted).length, 0)
    assert.equal(fs.existsSync(other), false)
    const offBlock = main.agent.ctx.on('tools/post-execute', (exec, _result, next) => exec.name === 'write'
      ? { kind: 'block', feedback: [{ type: 'text', text: 'fixture block' }] } : next())
    try {
      const blocked = await execute(main.agent, 'write', { file_path: other, content: 'A and B' })
      assert.equal(blocked.isError, true)
      assert.equal(feedback(blocked).length, 0)
    } finally { offBlock() }
    const direct = await execute(main.agent, 'write', { file_path: path.join(directory, 'manuscript3.md'), content: 'A and B𠮷' })
    assert.equal(direct.isError, false)
    assert.equal(direct.value.after, 'A and B𠮷')
    assert.ok(direct.content.length)
    assert.equal(feedback(direct).length, 1)
    assert.equal(data(feedback(direct)[0]).TextStatistics.NumberOfEnglishCharacters, 3)
    const controller = new AbortController()
    const offAbort = main.agent.ctx.on('tools/post-execute', (exec, _result, next) => {
      if (exec.name === 'write') controller.abort()
      return next()
    })
    try {
      const during = await execute(main.agent, 'write', { file_path: path.join(directory, 'manuscript4.md'), content: 'A and B' }, controller.signal)
      assert.equal(during.isError, true)
      assert.equal(feedback(during).length, 0)
    } finally { offAbort() }
  })
  await check('Native write to quarantine draft rejected with no success word count receipt', async () => {
    const q = path.join(book, '.webnovel/quarantine/length-fixture')
    fs.mkdirSync(q, { recursive: true })
    const qFile = path.join(q, 'quarantine.json')
    const original = fs.readFileSync(draft, 'utf8')
    try {
      for (const targets of [[path.relative(book, draft).replaceAll('\\', '/')], null]) {
        const record = JSON.stringify({ id: 'length-fixture', reason: 'fixture conflict', targets,
          location: '.webnovel/quarantine/length-fixture', quarantinedAt: '' })
        fs.writeFileSync(qFile, record)
        const read = await execute(main.agent, 'read', { file_path: draft })
        assert.equal(read.isError, false)
        for (const [name, args] of [
          ['write', { file_path: draft, content: 'cannot overwrite' }],
          ['edit', { file_path: draft, old_string: 'A and B', new_string: 'cannot overwrite' }],
          ...(targets === null ? [['write', { file_path: path.join(directory, 'manuscript99.md'), content: 'Cannot create new' }]] : []),
        ]) {
          const result = await execute(main.agent, name, args)
          assert.equal(result.isError, true)
          assert.ok(JSON.stringify(result).includes('quarantine'))
          assert.equal(feedback(result).length, 0)
          assert.equal(fs.readFileSync(draft, 'utf8'), original)
          assert.equal(fs.readFileSync(qFile, 'utf8'), record)
        }
        assert.equal(fs.existsSync(path.join(directory, 'manuscript99.md')), false)
      }
      report.draftLength.quarantine = true
    } finally {
      fs.unlinkSync(qFile)
      fs.rmdirSync(q)
    }
  })
  await check('PTC Native dispatch only appends the receipt once to the next request', async () => {
    const ptcHost = await import(host ? pathToFileURL(host.entry('@deepseek-ai/dsh-tool-registry-ptc')).href : '@deepseek-ai/dsh-tool-registry-ptc')
    const mode = child.agent.ctx.inject(['tools', 'systemPrompt', 'ptcRuntime'], scope => {
      new ptcHost.PtcToolRegistry(scope, { name: 'run_code' }).mountRoot()
    })
    try {
      await mode.await()
      const countBefore = receipts(seen.at(-1)).length
      const args = { file_path: path.join(directory, 'manuscript5.md'), content: 'A and B𠮷' }
      const code = `inspect(await tools.write(${JSON.stringify(args)}))`
      steps = [() => call('run_code', { code, description: 'save draft' }),
        options => { assert.equal(receipts(options).length, countBefore + 1); return done }]
      await complete(ctx, child.agent, 'Pass PTC saveonce.')
      assert.equal(steps.length, 0)
      assert.equal(fs.existsSync(args.file_path), true)
      report.draftLength.ptcReceivedOnce = true
    } finally { await mode.dispose() }
  })
  await check('Statistical monitoring uninstallation and reloading tool restart and session recovery', async () => {
    await toggle('webnovel', true)
    const noPlugin = await execute(main.agent, 'write', { file_path: path.join(directory, 'manuscript6.md'), content: 'A and B' })
    assert.equal(feedback(noPlugin).length, 0)
    await toggle('webnovel', false)
    const restored = await execute(main.agent, 'write', { file_path: path.join(directory, 'manuscript7.md'), content: 'A and B' })
    assert.equal(feedback(restored).length, 1)
    await child.dispose()
    child = await resumePresetAgent(service('agents'), { resumeSessionId: 'length-child', agentOptions: { provider: 'length-fixture', model: 'fixture' } })
    const resumed = await execute(child.agent, 'write', { file_path: path.join(directory, 'manuscript8.md'), content: 'A and B' })
    assert.equal(feedback(resumed).length, 1)
    await toggle('tools', true)
    await toggle('tools', false)
    const fresh = await createPresetAgent(service('agents'), { sessionId: 'length-after-tools', meta: { cwd: workspace } })
    const afterTools = await execute(fresh.agent, 'write', { file_path: path.join(directory, 'manuscript9.md'), content: 'A and B' })
    assert.equal(feedback(afterTools).length, 1)
    report.draftLength.lifecycle = true
    // Full Host restart verifies the new source in actual persisted history.
    await ctx.fiber.dispose()
    const restarted = await settingsProfile.start('length-restart')
    try {
      restarted.get('llm').registerAdapter(['length-fixture'], adapter)
      const saved = await resumePresetAgent(restarted.get('agents'), { resumeSessionId: 'length-child', agentOptions: { provider: 'length-fixture', model: 'fixture' } })
      steps = [options => { assert.equal(receipts(options).length, 4); return done }]
      await complete(restarted, saved.agent, 'Just check the history after restoration.')
      assert.equal(steps.length, 0)
      report.draftLength.historyRestored = true
    } finally { await restarted.fiber.dispose() }
  })
}
