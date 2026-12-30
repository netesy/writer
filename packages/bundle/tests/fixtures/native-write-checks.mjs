import { createPresetAgent } from './preset-agents.mjs'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { pathToFileURL } from 'node:url'

/** Exercises the actual Loader, tool pipeline, observation policy, provider and Git. */
export async function checkNativeWrites({ root, book, main, ctx, service, execute, git, check, report }) {
  const core = await import(pathToFileURL(path.join(root, 'native-write-core.mjs')).href)
  const bookId = 'loader-book'
  const writes = []
  const offResult = ctx.on('tools/result', (exec, result) => {
    if (exec.name === 'write' && exec.parent !== undefined) writes.push({ exec, result })
  })
  const read = async (relative, agent = main) => {
    const result = await execute(agent, 'read', { file_path: path.join(book, relative) })
    assert.equal(result.isError, false, JSON.stringify(result))
  }
  const call = async (name, args, agent = main) => {
    const result = await execute(agent, name, { bookId, ...args })
    assert.equal(result.isError, false, JSON.stringify(result))
    return result.value
  }
  const text = relative => fs.readFileSync(path.join(book, relative), 'utf8')
  const put = (relative, content) => {
    fs.mkdirSync(path.dirname(path.join(book, relative)), { recursive: true })
    fs.writeFileSync(path.join(book, relative), content)
  }
  const head = () => git('rev-parse', 'HEAD').trim()
  const contract = { partName: 'SubjectMatterAndReaderPositioning', state: 'Confirmed', content: 'New positioning of native write acknowledgments' }
  const contractPath = 'work contract/contract.md'
  const skeletonPath = 'outline/Story skeleton.md'
  const outline = '# outline\n\n## narrative structure\nBeginning\n\n## arc\ngrow\n\n## Clues advance\nForeshadowing\n\n## Cash out at the end of the roll\ncash out\n'
  const metadata = {
    Version: 2, ParentVersion: 1, Status: 'Confirmed', GenerateModule: 'AuthorSHandModification', ExtensionFields: 'Leave it as is',
    Source_2: 'Author conversation', SourceCited: ['work contract/contract.md@1'],
    SourceSnapshot: { Contract: 'work contract/contract.md@1', Note: ['Keep original evidence'] },
    AuthorExtension: { NullValue: null, EmptyText: '', EmptyList: [] },
  }
  const volumeCases = [
    ['novel_confirm_volume_outline', 'outline/Volume planning/volume01/outline.md', { Volume: 1, Target: 'Outline', Text_2: outline }, '# Old volume outline\n', 'Confirmation of outline'],
    ['novel_confirm_volume_outline', 'outline/Volume planning/volume01/planning timeline.md', { Volume: 1, Target: 'PlanningTimeline', Text_2: '# planning timeline\n\n## window overlay\n\n- Returned to the old house three days later\n\n## anchor point outside window\n\n- Find out the truth at the end of the volume\n' }, '# Old planning timeline\n', 'Plan timeline confirmation'],
  ]
  const versionedCases = [
    ['novel_update_skeleton', skeletonPath, { Text_2: '# new story skeleton\n' }, '# old skeleton', 'Skeleton update'],
    ['novel_update_volume_layout', 'outline/Volume layout.md', { Text_2: '# New volume layout\n' }, '# old layout', 'Volume update'],
    ...volumeCases,
  ]
  const worldbookPath = 'world book/Profile/native protagonist.md'
  const worldbookIdentity = { Module: 'Profile', Name_2: 'native protagonist' }
  const worldbookArgs = { ...worldbookIdentity, Text_2: '# New character text\n\nplanlooking forold house.\n' }
  const worldbookMetadata = { ...metadata, Name_2: 'native protagonist', Type: 'Characters', Nature: 'Plan_2', Alias: ['old name', 'Nickname'] }
  const worldbookTail = '### facts@No.0001Chapter\r\nSource:Finalize/volume01/0001-first encounter.md\r\n\r\nProtagonistAlreadybyArriveferry.  \r\n\r\n```md\r\n### facts@No.0999Chapter\r\n```\r\n\r\n'
  const factTail = value => {
    const index = value.indexOf('### facts@No.0001Chapter')
    assert.ok(index >= 0, 'worldbook fixture retains its first fact heading')
    return value.slice(index)
  }
  const worldbookCase = ['novel_confirm_worldbook_entry', worldbookPath, worldbookArgs]
  try {
    await check('Seven types of design files reuse native observation and design Submit', async () => {
      const cases = [
        ['novel_update_contract', contractPath, contract, core.contractTemplate({
          'NarrativeStyleAndWritingStyle': { state: 'Confirmed', body: 'Style conventions retained by the author' },
        }, { Bookid: bookId, ExtensionFields: 'Leave it as is' })],
        ...versionedCases.map(([name, relative, args, body]) => [name, relative, args, core.serializeDocument(metadata, body)]),
        ['novel_roll_window', 'outline/Volume planning/volume01/recent window.md', { Volume: 1, action: 'Append', Name_2: 'new window tasks' }, '# recent window\n\n- old tasks [accessible〕\n'],
        [...worldbookCase, `${core.serializeDocument(worldbookMetadata, '# Old character text\n').replace(/\n/g, '\r\n')}\r\n${worldbookTail}`],
      ]
      for (const [, relative, , content] of cases) put(relative, content)
      put('world book/module declaration.md', '# module declaration\n\nAuthor reservedDescription.\n')
      git('add', '--', ...cases.map(([, relative]) => relative))
      git('commit', '--quiet', '-m', 'design: native guard fixtures')
      for (const [name, relative, args] of cases) {
        const before = text(relative)
        const beforeHead = head()
        const count = writes.length
        const unread = await call(name, args)
        assert.equal(unread.ok, false, `${name}: ${JSON.stringify(unread)}`)
        assert.match(unread.reason, /has not been read/)
        assert.equal(text(relative), before)
        assert.equal(head(), beforeHead)
        if (name === 'novel_confirm_worldbook_entry') assert.equal(text('world book/module declaration.md'), '# module declaration\n\nAuthor reservedDescription.\n')
        await read(relative)
        const written = await call(name, args)
        assert.equal(written.ok, true, `${name} (${relative}): ${JSON.stringify(written)}`)
        assert.equal(writes.length, count + 2, `${name} (${relative})`)
        assert.equal(writes.at(-1).result.isError, false, `${name} (${relative}, callId=${writes.at(-1).exec.callId}): ${JSON.stringify(writes.at(-1).result)}`)
        assert.equal(writes.at(-1).exec.agent, main)
        assert.notEqual(head(), beforeHead)
        assert.match(git('log', '-1', '--format=%s'), /^design:/)
        assert.ok(git('-c', 'core.quotepath=false', 'show', '--name-only', '--format=', 'HEAD').includes(relative))
        if (name === 'novel_confirm_worldbook_entry') {
          assert.match(text('world book/module declaration.md'), /Author reservedDescription./)
          assert.match(text('world book/module declaration.md'), /- Profile/)
          assert.match(text('world book/module declaration.md'), /- world rules/)
          assert.ok(git('-c', 'core.quotepath=false', 'show', '--name-only', '--format=', 'HEAD').includes('world book/module declaration.md'))
        }
      }
      assert.match(text(contractPath), /Style conventions retained by the author/)
      assert.match(text(contractPath), /bookid: loader-book/)
      assert.match(text(contractPath), /extension fields: Leave it as is/)
      for (const [name, relative, args, , generator] of versionedCases) {
        const saved = text(relative)
        assert.deepEqual(core.parseDocument(saved).data.fields, { ...metadata, Version: 3, ParentVersion: 2, GenerateModule: generator })
        assert.equal(core.parseDocument(saved).data.body, args.Text_2)
        const beforeHead = head()
        const count = writes.length
        const replay = await call(name, args)
        assert.equal(replay.ok, true, JSON.stringify(replay))
        assert.equal(replay.commitState, 'unchanged')
        assert.equal(writes.length, count + 1, relative)
        assert.equal(writes.at(-1).result.isError, false, `${relative} (callId=${writes.at(-1).exec.callId}): ${JSON.stringify(writes.at(-1).result)}`)
        assert.equal(text(relative), saved)
        assert.equal(head(), beforeHead)
      }
      const worldbookSaved = text(worldbookPath)
      assert.deepEqual(core.parseDocument(worldbookSaved).data.fields, worldbookMetadata)
      assert.equal(factTail(worldbookSaved), worldbookTail)
      assert.ok(core.parseDocument(worldbookSaved).data.body.startsWith(worldbookArgs.Text_2))
      const aliasUpdate = await call('novel_confirm_worldbook_entry', { ...worldbookIdentity, Alias: 'new alias' })
      assert.equal(aliasUpdate.ok, true, JSON.stringify(aliasUpdate))
      const withAlias = text(worldbookPath)
      assert.deepEqual(core.parseDocument(withAlias).data.fields, { ...worldbookMetadata, Alias: 'new alias' })
      assert.equal(core.parseDocument(withAlias).data.body, core.parseDocument(worldbookSaved).data.body)
      assert.equal(factTail(withAlias), worldbookTail)
      const worldbookHead = head()
      const worldbookWrites = writes.length
      const worldbookReplay = await call('novel_confirm_worldbook_entry', worldbookIdentity)
      assert.equal(worldbookReplay.ok, true, JSON.stringify(worldbookReplay))
      assert.equal(worldbookReplay.commitState, 'unchanged')
      assert.equal(writes.length, worldbookWrites + 1)
      assert.equal(writes.at(-1).result.isError, false, `${worldbookPath} (callId=${writes.at(-1).exec.callId}): ${JSON.stringify(writes.at(-1).result)}`)
      assert.equal(text(worldbookPath), withAlias)
      assert.equal(head(), worldbookHead)
      report.nativeWriteGuards = {
        targets: cases.length, unreadRejected: cases.length, observedCommitted: cases.length,
        versionedMetadataPreserved: versionedCases.length, unchangedNativeWrites: versionedCases.length,
        worldbookHistoryPreserved: true, worldbookAliasOnlyUpdate: true, worldbookUnchangedNativeWrite: true,
      }
      const audits = fs.readdirSync(path.join(book, '.webnovel/operations'))
        .map(file => JSON.parse(fs.readFileSync(path.join(book, '.webnovel/operations', file), 'utf8')))
      for (const [, relative] of cases) {
        assert.ok(audits.some(audit => audit.status === 'failed' && audit.targets.includes(relative)), relative)
      }
    })

    await check('Concurrent modifications before the author saves and places the order invalidate old observations.', async () => {
      await read(contractPath)
      const before = text(contractPath)
      const saved = core.saveAuthorDocument(book, {
        path: contractPath, expectedHash: core.documentHash(before),
        body: core.parseDocument(before).data.body.replace('Style conventions retained by the author', 'New writing style convention just saved by the author'),
        operationId: 'native-guard-author-save', provenance: { sessionId: main.id, agentId: main.id, toolName: 'author-editor' },
      })
      assert.equal(saved.path, contractPath)
      assert.match(git('log', '-1', '--format=%s'), /^fix:/)
      const authorText = text(contractPath)
      const authorHead = head()
      const args = { ...contract, content: 'The author\'s new position after saving' }
      const stale = await call('novel_update_contract', args)
      assert.equal(stale.ok, false, JSON.stringify(stale))
      assert.match(stale.reason, /re-read the file/)
      assert.equal(text(contractPath), authorText)
      assert.equal(head(), authorHead)
      await read(contractPath)
      const rewritten = await call('novel_update_contract', args)
      assert.equal(rewritten.ok, true, `${contractPath}: ${JSON.stringify(rewritten)}`)
      assert.match(text(contractPath), /New writing style convention just saved by the author/)

      const beforeRace = head()
      let raced = false
      const offRace = ctx.on('tools/pre-execute', async (exec, next) => {
        if (!raced && exec.agent === main && exec.name === 'write' && exec.parent !== undefined) {
          raced = true
          fs.appendFileSync(path.join(book, contractPath), '\nText added by the author after preparation\n')
        }
        return next()
      })
      try {
        const conflict = await call('novel_update_contract', { ...args, content: 'Competitive writes must not be placed' })
        assert.equal(raced, true)
        assert.equal(conflict.ok, false, JSON.stringify(conflict))
        assert.match(conflict.reason, /re-read the file/)
        assert.match(text(contractPath), /Text added by the author after preparation/)
        assert.doesNotMatch(text(contractPath), /Competitive writes must not be placed/)
        assert.equal(head(), beforeRace)
      } finally { offRace() }

      for (const [name, relative, volumeArgs] of [...volumeCases, worldbookCase]) {
        await read(relative)
        const priorText = text(relative)
        const previous = core.parseDocument(priorText).data
        const externalFields = { ...previous.fields, ExternalAnnotation: 'Design comments just saved by the author' }
        const externalText = relative === worldbookPath
          ? `${core.serializeDocument(externalFields, worldbookArgs.Text_2)}\n${factTail(priorText)}`
          : core.serializeDocument(externalFields, previous.body)
        put(relative, externalText)
        const beforeHead = head()
        const count = writes.length
        // Even an unchanged body must pass native CAS after external metadata edits.
        const stale = await call(name, volumeArgs)
        assert.equal(stale.ok, false, JSON.stringify(stale))
        assert.match(stale.reason, /re-read the file/)
        assert.equal(writes.length, count + 1, relative)
        assert.equal(writes.at(-1).result.isError, true, relative)
        assert.equal(text(relative), externalText)
        assert.equal(head(), beforeHead)
        await read(relative)
        const reapplied = await call(name, volumeArgs)
        assert.equal(reapplied.ok, true, `${name} (${relative}): ${JSON.stringify(reapplied)}`)
        assert.equal(text(relative), externalText)
        assert.equal(core.parseDocument(text(relative)).data.fields.Version, previous.fields.Version)
        if (relative === worldbookPath) assert.equal(factTail(text(relative)), factTail(priorText))

        const beforeRace = head()
        const racedText = `${externalText}
Volume planning text added by the author after preparation is completed
`
        let raced = false
        const offRace = ctx.on('tools/pre-execute', async (exec, next) => {
          if (!raced && exec.agent === main && exec.name === 'write' && exec.parent !== undefined
            && path.resolve(exec.arguments.file_path) === path.resolve(book, relative)) {
            raced = true
            put(relative, racedText)
          }
          return next()
        })
        try {
          const conflict = await call(name, { ...volumeArgs, Text_2: `${volumeArgs.Text_2}
Competitive writes must not be placed
` })
          assert.equal(raced, true, relative)
          assert.equal(conflict.ok, false, JSON.stringify(conflict))
          assert.match(conflict.reason, /re-read the file/)
          assert.equal(writes.length, count + 3, relative)
          assert.equal(writes.at(-1).result.isError, true, relative)
          assert.equal(text(relative), racedText)
          assert.equal(head(), beforeRace)
        } finally { offRace() }
      }
      report.volumeNativeConflicts = { targets: volumeCases.length, staleNoOpRejected: volumeCases.length, preparedRaceRejected: volumeCases.length }
      report.worldbookNativeConflicts = { staleNoOpRejected: true, preparedRaceRejected: true }
    })

    await check('Read observations are isolated by session and ordinary nested calls cannot bypass gate control.', async () => {
      await read(contractPath)
      const independent = await createPresetAgent(service('agents'), { sessionId: 'native-independent', meta: { cwd: path.dirname(book) } })
      const before = text(contractPath)
      const beforeHead = head()
      try {
        const unread = await call('novel_update_contract', contract, independent.agent)
        assert.equal(unread.ok, false, JSON.stringify(unread))
        assert.match(unread.reason, /has not been read/)
      } finally { await independent.dispose() }
      for (const [name, args] of [
        ['write', { file_path: path.join(book, contractPath), content: 'should not be overridden directly' }],
        ['edit', { file_path: path.join(book, contractPath), old_string: 'Author', new_string: 'model' }],
      ]) assert.equal((await execute(main, name, args)).isError, true)
      const offProbe = main.ctx.get('tools').register({
        name: 'untrusted_native_probe', description: 'Test-only nested mutation without a bridge grant',
        parameters: { type: 'object', properties: {} },
        output: {
          schema: { type: 'object', properties: { denied: { type: 'boolean' } }, required: ['denied'] },
          render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
        },
        execute: async (_args, exec) => {
          const { nativeToolRuntime } = await import(pathToFileURL(path.join(root, 'lib/webnovel.mjs')).href)
          const structured = await nativeToolRuntime(ctx).execute({
            agent: main, name: 'write', arguments: { file_path: path.join(book, contractPath), content: 'Ordinary nesting must not be written' },
            callId: 'untrusted-nested-write', rootCallId: exec.rootCallId, parent: { token: exec.token, host: exec.host }, signal: exec.signal,
          })
          assert.equal(structured.isError, true, JSON.stringify(structured))
          const legacyBareSymbol = await nativeToolRuntime(ctx).execute({
            agent: main, name: 'write', arguments: { file_path: path.join(book, contractPath), content: 'Bare symbol old parent parameter must not be written' },
            callId: 'untrusted-legacy-symbol-write', rootCallId: exec.rootCallId, parent: exec.token, signal: exec.signal,
          })
          assert.equal(legacyBareSymbol.isError, true, JSON.stringify(legacyBareSymbol))
          return { denied: structured.isError && legacyBareSymbol.isError }
        },
      })
      try {
        const probe = await execute(main, 'untrusted_native_probe', {})
        assert.equal(probe.isError, false, JSON.stringify(probe))
      } finally { offProbe() }
      assert.equal(text(contractPath), before)
      assert.equal(head(), beforeHead)
    })

    await check('If the submission fails after native writing, it can be rerun as it is without repeated upgrades.', async () => {
      const cases = [
        ['novel_update_skeleton', skeletonPath, { Text_2: '# Skeleton after submission retry\n' }],
        ...volumeCases.map(([name, relative, args]) => [name, relative, { ...args, Text_2: `${args.Text_2}
SubmitTry againafterReservethe text of.
` }]),
        ['novel_confirm_worldbook_entry', worldbookPath, { ...worldbookArgs, Alias: 'Retry alias', Text_2: '# Submit character plan after retry\n\ncontinuelooking forold house.\n' }],
      ]
      for (const [name, relative, args] of cases) {
        await read(relative)
        const beforeHead = head()
        const before = text(relative)
        const fields = core.parseDocument(before).data.fields
        const version = fields.Version
        const count = writes.length
        const gitLock = path.join(book, '.git/index.lock')
        fs.writeFileSync(gitLock, 'fixture lock', { flag: 'wx' })
        try {
          const failed = await call(name, args)
          assert.equal(failed.ok, false, `${name} (${relative}): ${JSON.stringify(failed)}`)
          assert.equal(failed.commitState, 'failed', `${name} (${relative}): ${JSON.stringify(failed)}`)
          assert.equal(failed.retryable, true, `${name} (${relative}): ${JSON.stringify(failed)}`)
          assert.match(failed.reason, /Placed but not submitted/)
          assert.equal(writes.length, count + 1, `${name} (${relative})`)
          assert.equal(writes.at(-1).result.isError, false, `${name} (${relative}, callId=${writes.at(-1).exec.callId}): ${JSON.stringify(writes.at(-1).result)}`)
          assert.equal(head(), beforeHead)
        } finally { fs.unlinkSync(gitLock) }
        const saved = text(relative)
        if (relative === worldbookPath) {
          assert.deepEqual(core.parseDocument(saved).data.fields, { ...fields, Alias: args.Alias })
          assert.ok(core.parseDocument(saved).data.body.startsWith(args.Text_2))
          assert.equal(factTail(saved), factTail(before))
        } else {
          assert.deepEqual(core.parseDocument(saved).data.fields, { ...fields, Version: version + 1, ParentVersion: version })
          assert.equal(core.parseDocument(saved).data.body, args.Text_2)
        }
        const retried = await call(name, args)
        assert.equal(retried.ok, true, JSON.stringify(retried))
        assert.equal(retried.commitState, 'committed')
        assert.equal(writes.length, count + 2, relative)
        assert.equal(writes.at(-1).result.isError, false, `${relative} retry (callId=${writes.at(-1).exec.callId}): ${JSON.stringify(writes.at(-1).result)}`)
        assert.equal(text(relative), saved)
        const committed = head()
        assert.notEqual(committed, beforeHead)
        const replay = await call(name, args)
        assert.equal(replay.ok, true, JSON.stringify(replay))
        assert.equal(replay.commitState, 'unchanged')
        assert.equal(replay.retryable, false)
        assert.match(replay.message, /No additional submission required/)
        assert.equal(writes.length, count + 3, relative)
        assert.equal(writes.at(-1).result.isError, false, `${relative} replay (callId=${writes.at(-1).exec.callId}): ${JSON.stringify(writes.at(-1).result)}`)
        assert.equal(text(relative), saved)
        assert.equal(head(), committed)
      }
      report.nativeWriteRetries = { targets: cases.length, exactRetryPreserved: cases.length, unchangedNativeWrites: cases.length }
    })

    await check('Multi-file revisions retain the transaction and are not split into native single files for writing.', async () => {
      const count = writes.length
      const beforeHead = head()
      const input = { Volume: 1, Chapter: 2, ChapterName: 'Transaction testing', Role: 'ManuscriptToBeReviewed', GenerateModule: 'Author\'s handwriting', Text_2: 'First author text.' }
      const first = await call('novel_import_draft', input)
      assert.equal(first.ok, true, JSON.stringify(first))
      const second = await call('novel_import_draft', { ...input, GenerateModule: 'AuthorSHandModification', Text_2: 'Second author text.' })
      assert.equal(second.ok, true, JSON.stringify(second))
      assert.notEqual(first.relPath, second.relPath)
      assert.equal(core.parseDocument(text(first.relPath)).data.fields.Role, 'Draft')
      assert.equal(core.parseDocument(text(second.relPath)).data.fields.Role, 'ManuscriptToBeReviewed')
      assert.equal(core.parseDocument(text(second.relPath)).data.fields.ParentVersion, 1)
      assert.equal(writes.length, count)
      assert.equal(head(), beforeHead)
      assert.deepEqual(fs.readdirSync(path.join(book, '.webnovel/transactions')), [])
    })
  } finally { offResult() }
}
