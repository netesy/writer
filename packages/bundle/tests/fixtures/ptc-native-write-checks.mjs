import { createPresetAgent } from './preset-agents.mjs'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { pathToFileURL } from 'node:url'

/** Exercises real AgentLoop + Node PTC composite design writes, guards and revocation. */
export async function checkPtcNativeWrites({ root, book, workspace, ctx, service, git, check, report, host, toggle }) {
  const core = await import(pathToFileURL(path.join(root, 'native-write-core.mjs')).href)
  const { LlmAdapter, createUserMessage } = await import(host === undefined ? '@deepseek-ai/dsh-llm' : pathToFileURL(host.entry('@deepseek-ai/dsh-llm')).href)
  const { mountWritingPtcRoot, nativeToolRuntime } = await import(pathToFileURL(path.join(root, 'lib/webnovel.mjs')).href)
  await service('workspaceRegistry').create(workspace)
  const runtime = service('ptcRuntime')
  assert.equal(runtime.isolation, 'process')
  assert.equal(runtime.programFormat, 'scoped-repl')
  assert.equal(runtime.retainsState, true)
  const ptcHost = await import(host ? pathToFileURL(host.entry('@deepseek-ai/dsh-tool-registry-ptc')).href : '@deepseek-ai/dsh-tool-registry-ptc')

  const bookId = 'loader-book'
  const contractPath = 'work contract/contract.md'
  const skeletonPath = 'outline/Story skeleton.md'
  const layoutPath = 'outline/Volume layout.md'
  const outlinePath = 'outline/Volume planning/volume01/outline.md'
  const timelinePath = 'outline/Volume planning/volume01/planning timeline.md'
  const windowPath = 'outline/Volume planning/volume01/recent window.md'
  const worldbookPath = 'world book/Profile/native protagonist.md'
  const newWorldbookPath = 'world book/Profile/Create a new supporting role.md'
  const text = relative => fs.readFileSync(path.join(book, relative), 'utf8')
  const put = (relative, content) => {
    fs.mkdirSync(path.dirname(path.join(book, relative)), { recursive: true })
    fs.writeFileSync(path.join(book, relative), content)
  }
  const head = () => git('rev-parse', 'HEAD').trim()
  const metadata = {
    Version: 2, ParentVersion: 1, Status: 'Confirmed', GenerateModule: 'AuthorSHandModification', ExtensionFields: 'Leave it as is',
    Source_2: 'Author conversation', SourceCited: ['work contract/contract.md@1'],
    SourceSnapshot: { Contract: 'work contract/contract.md@1', Note: ['Keep original evidence'] },
    AuthorExtension: { NullValue: null, EmptyText: '', EmptyList: [] },
  }
  const contract = { partName: 'SubjectMatterAndReaderPositioning', state: 'Confirmed', content: 'PTC Write confirmed new location' }
  const outline = '# outline\n\n## narrative structure\nBeginning\n\n## arc\ngrow\n\n## Clues advance\nForeshadowing\n\n## Cash out at the end of the roll\ncash out\n'
  const volumeCases = [
    ['novel_confirm_volume_outline', outlinePath, { Volume: 1, Target: 'Outline', Text_2: outline }, '# Old volume outline\n', 'Confirmation of outline'],
    ['novel_confirm_volume_outline', timelinePath, { Volume: 1, Target: 'PlanningTimeline', Text_2: '# planning timeline\n\n## window overlay\n\n- Returned to the old house three days later\n\n## anchor point outside window\n\n- Find out the truth at the end of the volume\n' }, '# Old planning timeline\n', 'Plan timeline confirmation'],
  ]
  const versionedCases = [
    ['novel_update_skeleton', skeletonPath, { Text_2: '# PTC new story skeleton\n' }, '# old skeleton', 'Skeleton update'],
    ['novel_update_volume_layout', layoutPath, { Text_2: '# PTC New volume layout\n' }, '# old layout', 'Volume update'],
    ...volumeCases,
  ]
  const worldbookIdentity = { Module: 'Profile', Name_2: 'native protagonist' }
  const worldbookArgs = { ...worldbookIdentity, Text_2: '# PTC New character text\n\nplanlooking forold house.\n' }
  const worldbookMetadata = { ...metadata, Name_2: 'native protagonist', Type: 'Characters', Nature: 'Plan_2', Alias: ['old name', 'Nickname'] }
  const worldbookTail = '### facts@No.0001Chapter\r\nSource:Finalize/volume01/0001-first encounter.md\r\n\r\nProtagonistAlreadybyArriveferry.  \r\n\r\n```md\r\n### facts@No.0999Chapter\r\n```\r\n\r\n'
  const factTail = value => {
    const index = value.indexOf('### facts@No.0001Chapter')
    assert.ok(index >= 0, 'worldbook fixture retains its first fact heading')
    return value.slice(index)
  }
  const initialFiles = [
    [contractPath, core.contractTemplate({
      'NarrativeStyleAndWritingStyle': { state: 'Confirmed', body: 'Style conventions retained by the author' },
      'CreativeForbiddenAreasAndNonNegotiableItems': { state: 'Confirmed', body: 'No extension of branch lines' },
    }, { Bookid: bookId, ExtensionFields: 'Leave it as is' })],
    ...versionedCases.map(([, relative, , body]) => [relative, core.serializeDocument(metadata, body)]),
    [windowPath, '# recent window\n\n- old tasks [accessible〕\n'],
    [worldbookPath, `${core.serializeDocument(worldbookMetadata, '# Old character text\n').replace(/\n/g, '\r\n')}\r\n${worldbookTail}`],
  ]
  for (const [relative, content] of initialFiles) put(relative, content)
  put('world book/module declaration.md', '# module declaration\n\nAuthor reservedDescription.\n')
  git('add', '--', ...initialFiles.map(([relative]) => relative))
  git('commit', '--quiet', '-m', 'design: ptc native guard fixtures')

  const writes = []
  const offResult = ctx.on('tools/result', (exec, result) => {
    if (exec.name === 'write' && exec.parent !== undefined) writes.push({ exec, result })
  })
  let serial = 0
  let steps = []
  const seen = []
  const call = (name, args) => {
    const id = `ptc-write-${++serial}`
    const argumentsJson = JSON.stringify(args)
    return [
      { type: 'block-start', index: 0, blockType: 'tool-call' },
      { type: 'tool-call-delta', index: 0, id, name, argumentsDelta: argumentsJson },
      { type: 'block-end', index: 0, block: { type: 'tool-call', id, name, arguments: argumentsJson } },
      { type: 'finish', reason: { kind: 'tool-calls' } },
    ]
  }
  const done = [
    { type: 'block-start', index: 0, blockType: 'text' },
    { type: 'text-delta', index: 0, text: 'Done.' },
    { type: 'block-end', index: 0, block: { type: 'text', text: 'Done.' } },
    { type: 'finish', reason: { kind: 'stop' } },
  ]
  const runToolCode = (toolName, args, readRelative) => {
    const readStmt = readRelative ? `await tools.read(${JSON.stringify({ file_path: path.join(book, readRelative) })});\n` : ''
    const invoke = `await tools.${toolName}(${JSON.stringify(args)})`
    return `${readStmt}inspect(${invoke})`
  }
  class Adapter extends LlmAdapter {
    async * stream(options) {
      seen.push(options)
      const next = steps.shift()
      assert.ok(next, 'unexpected model request in PTC native write checks')
      const chunks = await next(options)
      for (const chunk of chunks) yield chunk
    }
  }
  service('llm').registerAdapter(['ptc-write-fixture'], new Adapter())
  const main = await createPresetAgent(service('agents'), {
    sessionId: 'ptc-write-main', meta: { cwd: workspace },
    agentOptions: { provider: 'ptc-write-fixture', model: 'fixture' },
  })
  const driveTurn = async (message, turnSteps, agent = main.agent) => {
    steps = [...turnSteps]
    const before = agent.session.seq
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { off(); reject(new Error('PTC native write turn timed out')) }, 25000)
      const off = ctx.on('agent/status', ({ agent: current, status }) => {
        if (current !== agent || status !== 'idle') return
        clearTimeout(timer); off(); resolve()
      })
      agent.followup(typeof message === 'string'
        ? createUserMessage({ content: [{ type: 'text', text: message }], source: { kind: 'user' } })
        : message)
    })
    assert.equal(steps.length, 0, 'unconsumed scripted steps remain in PTC turn')
    return agent.session.snapshotEvents().slice(before)
  }
  const dispatchValue = (trace, name, index = -1) => {
    const matches = trace.filter(event => event.type === 'tool/ptc-dispatch' && event.data.name === name)
    const entry = matches.at(index)
    assert.ok(entry, `missing tool/ptc-dispatch for ${name}`)
    assert.equal(entry.data.isError, false, JSON.stringify(entry.data))
    return JSON.parse(entry.data.content[0].text)
  }

  report.ptcNativeWrites = {}
  try {
    await check('Default PTC Root is not exposed and hidden write And the combined write fails to close', async () => {
      const stockMain = await createPresetAgent(service('agents'), {
        sessionId: 'ptc-write-stock', meta: { cwd: workspace },
        agentOptions: { provider: 'ptc-write-fixture', model: 'fixture' },
      })
      const stock = stockMain.agent.ctx.inject(['tools', 'systemPrompt', 'ptcRuntime'], scope => {
        new ptcHost.PtcToolRegistry(scope, { name: 'run_code', host: 'bound' }).mountRoot()
      })
      await stock.await()
      try {
        const beforeText = text(contractPath)
        const beforeHead = head()
        const trace = await driveTurn('Default PTC The true source of the design must not be written at all', [
          () => call('run_code', { code: runToolCode('novel_update_contract', { bookId, ...contract }, contractPath), description: 'Default PTC test' }),
          () => done,
        ], stockMain.agent)
        const payload = dispatchValue(trace, 'novel_update_contract')
        assert.equal(payload.ok, false, JSON.stringify(payload))
        assert.equal(text(contractPath), beforeText)
        assert.equal(head(), beforeHead)
        const audits = fs.readdirSync(path.join(book, '.webnovel/operations'))
          .map(file => JSON.parse(fs.readFileSync(path.join(book, '.webnovel/operations', file), 'utf8')))
        assert.ok(audits.some(audit => audit.status === 'failed' && audit.targets.includes(contractPath)))
        report.ptcNativeWrites.stockPtcFailClosed = true
      } finally {
        await stock.dispose()
        await stockMain.dispose()
      }
    })

    const mode = main.agent.ctx.inject(['tools', 'systemPrompt', 'ptcRuntime'], scope => mountWritingPtcRoot(scope, {}))
    try {
      await mode.await()
      await check('explicit PTC rootsupportTrustedSixclasssingle filedesign writing,observeprotectwith #167 stop wheel', async () => {
        assert.deepEqual(service('tools').getAll(main.agent).map(tool => tool.name), ['run_code'])
        const beforeHead = head()
        const beforeContract = text(contractPath)
        const beforeSkeleton = text(skeletonPath)
        const unreadTrace = await driveTurn('Directly calling the design tool without reading the target first', [
          () => call('run_code', { code: runToolCode('novel_update_contract', { bookId, ...contract }), description: 'Refuse to write unread contract' }),
          () => call('run_code', { code: runToolCode('novel_update_skeleton', { bookId, Text_2: '# Not allowed to write\n' }), description: 'Unread skeleton refuses to write' }),
          () => done,
        ])
        for (const name of ['novel_update_contract', 'novel_update_skeleton']) {
          const unread = dispatchValue(unreadTrace, name)
          assert.equal(unread.ok, false)
          assert.match(unread.reason, /has not been read/)
        }
        assert.equal(text(contractPath), beforeContract)
        assert.equal(text(skeletonPath), beforeSkeleton)
        assert.equal(head(), beforeHead)

        const writeCountBefore = writes.length
        const designCases = [
          ['novel_update_contract', contractPath, contract, undefined],
          ...versionedCases,
          ['novel_roll_window', windowPath, { Volume: 1, action: 'Append', Name_2: 'PTCnew window tasks' }, undefined],
          ['novel_confirm_worldbook_entry', worldbookPath, worldbookArgs, undefined],
        ]
        const designTrace = await driveTurn('Perform new entry creation and seven types of targets to read first and then write', [
          () => call('run_code', {
            code: runToolCode('novel_confirm_worldbook_entry', {
              bookId, Module: 'Profile', Name_2: 'Create a new supporting role', Type: 'Characters', Nature: 'Plan_2', Status: 'Confirmed', Source_2: 'Author\'s conception', Text_2: '# Create a new supporting role\n\nBeginningtimescome on stagesettings.\n',
            }),
            description: 'Create a new world book entry',
          }),
          ...designCases.map(([name, relative, args]) => () => call('run_code', {
            code: runToolCode(name, { bookId, ...args }, relative),
            description: `PTCdesign writing-${name}`,
          })),
          () => done,
        ])
        const createdWorldbook = dispatchValue(designTrace, 'novel_confirm_worldbook_entry', 0)
        assert.equal(createdWorldbook.ok, true, JSON.stringify(createdWorldbook))
        assert.equal(createdWorldbook.commitState, 'committed')
        assert.equal(fs.existsSync(path.join(book, newWorldbookPath)), true)
        assert.match(text('world book/module declaration.md'), /- Profile/)
        assert.match(text('world book/module declaration.md'), /- world rules/)
        const contractResult = dispatchValue(designTrace, 'novel_update_contract')
        assert.equal(contractResult.ok, true, `novel_update_contract: ${JSON.stringify(contractResult)}`)
        const windowResult = dispatchValue(designTrace, 'novel_roll_window')
        assert.equal(windowResult.ok, true, `novel_roll_window: ${JSON.stringify(windowResult)}`)
        const worldbookResult = dispatchValue(designTrace, 'novel_confirm_worldbook_entry', 1)
        assert.equal(worldbookResult.ok, true, `novel_confirm_worldbook_entry: ${JSON.stringify(worldbookResult)}`)
        assert.equal(writes.length, writeCountBefore + 1 + designCases.length)
        for (const item of writes.slice(writeCountBefore)) {
          assert.equal(item.result.isError, false, JSON.stringify({
            callId: item.exec.callId,
            file: item.exec.arguments?.file_path,
            error: item.result.error,
            content: item.result.content,
          }))
          assert.equal(item.exec.agent, main.agent)
          assert.notEqual(item.exec.parent, undefined)
        }
        assert.match(text(contractPath), /Style conventions retained by the author/)
        assert.match(text(contractPath), /extension fields: Leave it as is/)
        for (const [, relative, args, , generator] of versionedCases) {
          const saved = text(relative)
          assert.deepEqual(core.parseDocument(saved).data.fields, { ...metadata, Version: 3, ParentVersion: 2, GenerateModule: generator })
          assert.equal(core.parseDocument(saved).data.body, args.Text_2)
        }
        const worldbookSaved = text(worldbookPath)
        assert.deepEqual(core.parseDocument(worldbookSaved).data.fields, worldbookMetadata)
        assert.equal(factTail(worldbookSaved), worldbookTail)
        assert.ok(core.parseDocument(worldbookSaved).data.body.startsWith(worldbookArgs.Text_2))

        const beforeAuthorSave = text(contractPath)
        const saved = core.saveAuthorDocument(book, {
          path: contractPath, expectedHash: core.documentHash(beforeAuthorSave),
          body: core.parseDocument(beforeAuthorSave).data.body.replace('Style conventions retained by the author', 'New writing style convention just saved by the author'),
          operationId: 'ptc-native-author-save', provenance: { sessionId: main.agent.id, agentId: main.agent.id, toolName: 'author-editor' },
        })
        assert.equal(saved.path, contractPath)
        assert.equal(saved.commit.ok, true)
        const authorHead = head()
        const staleTrace = await driveTurn('Old observations should be invalidated after the author saves them and written after rereading', [
          () => call('run_code', { code: runToolCode('novel_update_contract', { bookId, ...contract, content: 'Old observations must not be overwritten' }), description: 'old observation failed' }),
          () => call('run_code', { code: runToolCode('novel_update_contract', { bookId, ...contract, content: 'New positioning after re-reading' }, contractPath), description: 'Reread and try again' }),
          () => done,
        ])
        const stalePayload = dispatchValue(staleTrace, 'novel_update_contract', 0)
        assert.equal(stalePayload.ok, false)
        assert.match(stalePayload.reason, /re-read the file/)
        const refreshedPayload = dispatchValue(staleTrace, 'novel_update_contract', 1)
        assert.equal(refreshedPayload.ok, true, JSON.stringify(refreshedPayload))
        assert.notEqual(head(), authorHead)
        assert.match(text(contractPath), /New writing style convention just saved by the author/)
        assert.match(text(contractPath), /New positioning after re-reading/)

        const beforeRaceHead = head()
        let raced = false
        const offRace = ctx.on('tools/pre-execute', async (exec, next) => {
          if (!raced && exec.agent === main.agent && exec.name === 'write' && exec.parent !== undefined) {
            raced = true
            fs.appendFileSync(path.join(book, contractPath), '\nText added by the author after preparation\n')
          }
          return next()
        })
        try {
          const raceTrace = await driveTurn('External modification of competition protection after preparation is complete', [
            () => call('run_code', { code: runToolCode('novel_update_contract', { bookId, ...contract, content: 'Competitive writes must not be placed' }, contractPath), description: 'Concurrency race testing' }),
            () => done,
          ])
          assert.equal(raced, true)
          const conflict = dispatchValue(raceTrace, 'novel_update_contract')
          assert.equal(conflict.ok, false)
          assert.match(conflict.reason, /re-read the file/)
          assert.match(text(contractPath), /Text added by the author after preparation/)
          assert.doesNotMatch(text(contractPath), /Competitive writes must not be placed/)
          assert.equal(head(), beforeRaceHead)
        } finally { offRace() }

        // #167 PTC repeated no-op stops the turn, then the next user turn still mutates cleanly.
        const partName = 'CreativeForbiddenAreasAndNonNegotiableItems'
        await driveTurn('Reread and restore clean contracts for verification #167', [
          () => call('run_code', { code: runToolCode('novel_update_contract', { bookId, partName, state: 'Confirmed', content: 'No extension of branch lines' }, contractPath), description: 'Restoring contract baseline' }),
          () => done,
        ])
        const study = new core.StudyService(workspace)
        const ref = { space: `book:${bookId}`, path: contractPath }
        const beforePunct = study.read(ref)
        const punctSaved = study.save(ref, beforePunct.hash, beforePunct.body.replace('No extension of branch lines', 'Branch lines are not expanded.'), { sessionId: main.agent.id }, 'ptc-save-loop-punctuation')
        assert.equal(punctSaved.commit, 'saved')
        const savedHead = head()
        const seenBefore = seen.length
        const loopTrace = await driveTurn(
          createUserMessage({ content: [{ type: 'text', text: core.savedMessage(punctSaved) }], source: { kind: 'plugin:webnovel' } }),
          [
            () => call('run_code', { code: runToolCode('read', { file_path: path.join(book, contractPath) }), description: 'PTCRead saved results' }),
            () => call('run_code', { code: runToolCode('novel_update_contract', { bookId, partName, state: 'Confirmed', content: 'Branch lines are not expanded.', summary: 'PTCSummary1' }), description: 'PTCNo operation1' }),
            () => call('run_code', { code: runToolCode('novel_update_contract', { bookId, partName, state: 'Confirmed', content: 'Branch lines are not expanded.', summary: 'PTCSummary2' }), description: 'PTCNo operation2' }),
          ],
        )
        assert.equal(seen.length - seenBefore, 3)
        const secondNoOp = dispatchValue(loopTrace, 'novel_update_contract', 1)
        assert.equal(secondNoOp.ok, true)
        assert.equal(secondNoOp.commitState, 'unchanged')
        assert.match(secondNoOp.message, /This round has stopped/)
        assert.equal(head(), savedHead)

        const nextTrace = await driveTurn('A new round: does not expand the branch line or change the protagonist principle.', [
          () => call('run_code', {
            code: runToolCode('novel_update_contract', { bookId, partName, state: 'Confirmed', content: 'It does not expand the branch line or change the principle of the protagonist.', summary: 'PTCNew round of updates' }, contractPath),
            description: 'PTCNew round of updates',
          }),
          () => done,
        ])
        assert.equal(dispatchValue(nextTrace, 'novel_update_contract').commitState, 'committed')
        assert.notEqual(head(), savedHead)
        assert.ok(study.read(ref).body.includes('It does not expand the branch line or change the principle of the protagonist.'))
        report.ptcNativeWrites = {
          ...report.ptcNativeWrites,
          realNode: true,
          unreadRejected: true,
          newWorldbookCreated: true,
          designTargetsCommitted: designCases.length,
          authorSaveInvalidated: true,
          concurrentRaceRejected: true,
          saveLoopConcluded: true,
        }
      })

      await check('PTC Overstepping authoritywrite,publicExportquarantinewithGuard removalborder', async () => {
        const beforeText = text(contractPath)
        const beforeHead = head()
        const directTrace = await driveTurn('PTC Call directly within tools.write with tools.edit Modifying the true source must be rejected by the access control', [
          () => call('run_code', { code: runToolCode('write', { file_path: path.join(book, contractPath), content: 'PTCDirect photo sources are not allowed to be released' }), description: 'PTCwrite-through interception' }),
          () => call('run_code', { code: runToolCode('edit', { file_path: path.join(book, contractPath), old_string: 'test book', new_string: 'tamper' }), description: 'PTCEdit interception' }),
          () => done,
        ])
        for (const name of ['write', 'edit']) {
          const dispatch = directTrace.find(event => event.type === 'tool/ptc-dispatch' && event.data.name === name)
          assert.ok(dispatch, `expected tool/ptc-dispatch for ${name}`)
          assert.equal(dispatch.data.isError, true)
        }
        assert.equal(text(contractPath), beforeText)
        assert.equal(head(), beforeHead)

        {
          const outsideFile = path.join(workspace, 'outside-book-probe.txt')
          const leaked = await nativeToolRuntime(ctx).execute({
            agent: main.agent, name: 'write',
            arguments: { file_path: outsideFile, content: 'no-leak' },
            callId: 'public-ptc-write-probe', rootCallId: 'public-ptc-write-probe', signal: new AbortController().signal,
          })
          assert.equal(leaked.isError, true)
          assert.equal(fs.existsSync(outsideFile), false)
          const forged = await nativeToolRuntime(ctx).execute({
            agent: main.agent, name: 'write',
            arguments: { file_path: outsideFile, content: 'no-leak-forged-parent' },
            callId: 'public-ptc-forged-parent-probe', rootCallId: 'public-ptc-forged-parent-probe',
            parent: { token: Symbol('forged-parent') },
            signal: new AbortController().signal,
          })
          assert.equal(forged.isError, true)
          assert.equal(fs.existsSync(outsideFile), false)
        }

        const offGuard = service('tools').guard(exec => exec.agent === main.agent && exec.name === 'write' ? 'PTCWrite guard reject probe' : undefined)
        try {
          const guardedTrace = await driveTurn('Ground floor write Guard intercepts nested combined writes', [
            () => call('run_code', { code: runToolCode('novel_update_contract', { bookId, ...contract, content: 'Guard interception must not be written' }, contractPath), description: 'guard rejection probe' }),
            () => done,
          ])
          const guarded = dispatchValue(guardedTrace, 'novel_update_contract')
          assert.equal(guarded.ok, false)
          assert.match(guarded.reason, /PTCWrite guard reject probe/)
          assert.equal(text(contractPath), beforeText)
          assert.equal(head(), beforeHead)
        } finally { offGuard() }

        await toggle('tool-fs', true)
        try {
          const removedTrace = await driveTurn('Withdraw tool-fs Post combination write failure closure', [
            () => call('run_code', { code: runToolCode('novel_update_contract', { bookId, ...contract, content: 'No writing is allowed after withdrawal' }), description: 'Withdrawwriteprobe' }),
            () => done,
          ])
          const removed = dispatchValue(removedTrace, 'novel_update_contract')
          assert.equal(removed.ok, false)
          assert.equal(text(contractPath), beforeText)
          assert.equal(head(), beforeHead)
        } finally { await toggle('tool-fs', false) }

        const staleTrace = await driveTurn('Overloading within model steps tool-fs The old steps are invalid', [
          async () => {
            await toggle('tool-fs', true)
            await toggle('tool-fs', false)
            return call('run_code', { code: runToolCode('novel_update_contract', { bookId, ...contract, content: 'Cross-step substitutions must not be written' }), description: 'Cross-step failure probe' })
          },
          () => done,
        ])
        const staleStep = dispatchValue(staleTrace, 'novel_update_contract')
        assert.equal(staleStep.ok, false)
        assert.equal(text(contractPath), beforeText)
        assert.equal(head(), beforeHead)

        const recoveredTrace = await driveTurn('The next step after restoring stability is to read and write again successfully.', [
          () => call('run_code', { code: runToolCode('novel_update_contract', { bookId, ...contract, content: 'New positioning after restoration of stability' }, contractPath), description: 'Restore stable writing' }),
          () => done,
        ])
        const recovered = dispatchValue(recoveredTrace, 'novel_update_contract')
        assert.equal(recovered.ok, true, JSON.stringify(recovered))
        assert.match(text(contractPath), /New positioning after restoration of stability/)
        report.ptcNativeWrites.boundariesVerified = true
      })
    } finally {
      await mode.dispose()
      const { NativeToolRegistry } = await import(host ? pathToFileURL(host.entry('@deepseek-ai/dsh-tool-registry-native')).href : '@deepseek-ai/dsh-tool-registry-native')
      main.agent.ctx.tools.setRoot(new NativeToolRegistry())
    }
  } finally {
    offResult()
    await main.dispose()
  }
}
