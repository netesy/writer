import { createPresetAgent } from './preset-agents.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export async function checkSaveLoop({ root, book, workspace, ctx, service, git, check, report, host }) {
  const { LlmAdapter, createUserMessage } = await import(host === undefined ? '@deepseek-ai/dsh-llm' : pathToFileURL(host.entry('@deepseek-ai/dsh-llm')).href)
  await check('Repeated no-operations after saving are terminated and can be modified in the next round.', async () => {
    await service('workspaceRegistry').create(workspace)
    const core = await import(pathToFileURL(path.join(root, 'native-write-core.mjs')).href)
    const relative = 'work contract/contract.md'
    const partName = 'CreativeForbiddenAreasAndNonNegotiableItems'
    fs.writeFileSync(path.join(book, relative), core.contractTemplate({ [partName]: { state: 'Confirmed', body: 'No extension of branch lines' } }, { Bookid: 'loader-book', Version: 1 }))
    git('add', relative)
    git('commit', '--quiet', '-m', 'design: save loop baseline')
    const study = new core.StudyService(workspace)
    const ref = { space: 'book:loader-book', path: relative }
    const original = study.read(ref)
    const saved = study.save(ref, original.hash, original.body.replace('No extension of branch lines', 'Branch lines are not expanded.'), { sessionId: 'save-loop' }, 'save-loop-punctuation')
    assert.equal(saved.commit, 'saved')
    const savedHead = git('rev-parse', 'HEAD')
    const call = (id, name, args) => {
      const argumentsJson = JSON.stringify(args)
      return [
        { type: 'block-start', index: 0, blockType: 'tool-call' },
        { type: 'tool-call-delta', index: 0, id, name, argumentsDelta: argumentsJson },
        { type: 'block-end', index: 0, block: { type: 'tool-call', id, name, arguments: argumentsJson } },
        { type: 'finish', reason: { kind: 'tool-calls' } },
      ]
    }
    const done = [
      { type: 'block-start', index: 0, blockType: 'text' }, { type: 'text-delta', index: 0, text: 'Modification completed.' },
      { type: 'block-end', index: 0, block: { type: 'text', text: 'Modification completed.' } }, { type: 'finish', reason: { kind: 'stop' } },
    ]
    let mode = 'repeat'
    let turnRequests = 0
    let requests = 0
    let substantiveNotificationSeen = false
    const downstream = 'outline/Story skeleton.md'
    class RepeatingAdapter extends LlmAdapter {
      async * stream(options) {
        requests++
        turnRequests++
        assert.ok(turnRequests <= 5, 'repeated design operation did not conclude the real turn')
        if (mode === 'inspect') {
          const input = JSON.stringify(options.messages)
          substantiveNotificationSeen ||= input.includes('No longer aiming for revenge') && input.includes('Explain the impact and items to be determined by the author')
          const text = 'The contract and story skeleton have been checked: the protagonist no longer aims for revenge, the old skeleton still contains revenge arrangements, and the author needs to decide the scope of adjustment; the downstream has not been modified.'
          const chunks = turnRequests === 1 ? call(`inspect-read-${requests}`, 'read', { file_path: path.join(book, relative) })
            : turnRequests === 2 ? call(`inspect-downstream-${requests}`, 'read', { file_path: path.join(book, downstream) })
            : [
                { type: 'block-start', index: 0, blockType: 'text' },
                { type: 'text-delta', index: 0, text },
                { type: 'block-end', index: 0, block: { type: 'text', text } },
                { type: 'finish', reason: { kind: 'stop' } },
              ]
          for (const chunk of chunks) yield chunk
          return
        }
        const chunks = turnRequests === 1 ? call(`read-${requests}`, 'read', { file_path: path.join(book, relative) })
          : mode === 'continue' && turnRequests > 2 ? done
          : call(`design-${requests}`, 'novel_update_contract', {
            bookId: 'loader-book', partName, state: 'Confirmed',
            content: mode === 'repeat' ? 'Branch lines are not expanded.' : 'It does not expand the branch line or change the principle of the protagonist.',
            summary: `Different abstracts ${requests}`,
          })
        for (const chunk of chunks) yield chunk
      }
    }
    service('llm').registerAdapter(['save-loop-fixture'], new RepeatingAdapter())
    const handle = await createPresetAgent(service('agents'), { sessionId: 'save-loop', meta: { cwd: workspace }, agentOptions: { provider: 'save-loop-fixture', model: 'fixture' } })
    try {
      const complete = async message => new Promise((resolve, reject) => {
        const timer = setTimeout(() => { off(); reject(new Error('save loop turn did not reach idle')) }, 15000)
        const off = ctx.on('agent/status', ({ agent, status }) => {
          if (agent !== handle.agent || status !== 'idle') return
          clearTimeout(timer); off(); resolve()
        })
        handle.agent.followup(message)
      })
      await complete(createUserMessage({ content: [{ type: 'text', text: core.savedMessage(saved) }], source: { kind: 'plugin:webnovel' } }))
      const results = handle.agent.session.snapshotEvents().filter(event => event.type === 'tool/result')
      assert.equal(turnRequests, 3, 'one native read and two unchanged design calls must terminate the loop: ' + JSON.stringify(results.map(event => event.data.message)))
      assert.equal(git('rev-parse', 'HEAD'), savedHead, 'no extra commit after an author save')
      assert.equal(study.read(ref).body, saved.document.body)
      const events = () => handle.agent.session.snapshotEvents()
      const firstResults = events().filter(event => event.type === 'tool/result').map(event => JSON.stringify(event.data.message))
      assert.ok(firstResults.some(result => result.includes('This round has stopped')))
      assert.ok(!events().some(event => event.type === 'tool/call' && event.data.name === 'novel_roll_window'))
      mode = 'continue'; turnRequests = 0
      await complete(createUserMessage({ content: [{ type: 'text', text: 'One more thing: Don\'t change the protagonist principle, confirm the update.' }], source: { kind: 'user' } }))
      assert.equal(turnRequests, 3, 'a new user turn can read, change the design and report completion')
      assert.notEqual(git('rev-parse', 'HEAD'), savedHead)
      assert.ok(study.read(ref).body.includes('The principle of not changing the protagonist'))
      report.saveLoop = { repeatedTurnRequests: 3, totalRequests: requests, noExtraCommit: true, nextTurnChanged: true, model: 'scripted protocol fixture' }
      // Exercise substantive author saves separately from the no-op stop condition.
      fs.mkdirSync(path.dirname(path.join(book, downstream)), { recursive: true })
      const beforeDownstream = core.serializeDocument({ SourceCited: [relative + '@1'] }, '# Story skeleton\nProtagonistplanRevenge.\n')
      fs.writeFileSync(path.join(book, downstream), beforeDownstream)
      git('add', downstream); git('commit', '--quiet', '-m', 'design: downstream fixture')
      const current = study.read(ref)
      const substantive = study.save(ref, current.hash, current.body.replace('It does not expand the branch line or change the principle of the protagonist.', 'The protagonist no longer aims for revenge.'), { sessionId: 'save-loop' }, 'save-substantive')
      assert.equal(substantive.commit, 'saved')
      const impact = core.analyzeImpact(book, relative)
      assert.ok(impact.references.some(item => item.relPath === downstream), 'actual source references identify the affected design')
      const inspectionHead = git('rev-parse', 'HEAD')
      const beforeSeq = handle.agent.session.seq
      mode = 'inspect'; turnRequests = 0
      await complete(createUserMessage({ content: [{ type: 'text', text: core.savedMessage(substantive) }], source: { kind: 'plugin:webnovel' } }))
      const inspectionEvents = events().slice(beforeSeq)
      const reads = inspectionEvents.filter(event => event.type === 'tool/call')
      assert.equal(turnRequests, 3)
      assert.deepEqual(reads.map(event => event.data.name), ['read', 'read'])
      assert.equal(inspectionEvents.filter(event => event.type === 'tool/result').length, 2)
      assert.ok(!inspectionEvents.some(event => event.type === 'tool/result' && event.data.message.isError))
      assert.ok(substantiveNotificationSeen, 'substantive difference and reporting instructions reach the model')
      assert.equal(git('rev-parse', 'HEAD'), inspectionHead)
      assert.equal(study.read(ref).body, substantive.document.body)
      assert.equal(fs.readFileSync(path.join(book, downstream), 'utf8'), beforeDownstream)
      report.saveInspection = { notificationReceived: true, nativeReadCalls: 2, impactReferences: impact.references.map(item => item.relPath), noAutomaticWrites: true, model: 'scripted protocol fixture; not a model-compliance measurement' }
    } finally { await handle.dispose() }
  })
}
