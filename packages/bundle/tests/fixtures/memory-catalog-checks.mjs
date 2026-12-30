import { createPresetAgent } from './preset-agents.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

/** Initial catalog enters via the actual pre-step waterfall and normal user/message events. */
export async function checkMemoryCatalog({ host, ctx, workspace, book, service, execute, check, report, withTurn }) {
  const { LlmAdapter, createUserMessage } = await import(host === undefined
    ? '@deepseek-ai/dsh-llm' : pathToFileURL(host.entry('@deepseek-ai/dsh-llm')).href)
  class CatalogAdapter extends LlmAdapter {
    async *stream() {
      yield { type: 'block-start', index: 0, blockType: 'text' }
      yield { type: 'text-delta', index: 0, text: 'The context has been read.' }
      yield { type: 'block-end', index: 0, block: { type: 'text', text: 'The context has been read.' } }
      yield { type: 'finish', reason: { kind: 'stop' } }
    }
  }
  const releaseAdapter = service('llm').registerAdapter(['catalog-fixture'], new CatalogAdapter())
  const agentOptions = { provider: 'catalog-fixture', model: 'fixture' }
  const authorDir = path.join(workspace, 'study room', 'author memory')
  const entry = (dir, name, fields, body) => {
    fs.mkdirSync(dir, { recursive: true })
    const head = Object.entries(fields).map(([k, v]) => `${k}: ${v}`).join('\n')
    fs.writeFileSync(path.join(dir, `${name}.md`), `---\n${head}\n---\n\n${body}\n`)
  }
  const index = (dir, title, rows) => fs.writeFileSync(path.join(dir, 'Index.md'), `# ${title}\n\n${rows.map(([n, d]) => `- [${n}](${n}.md) — ${d}`).join('\n')}\n`)
  const memoryText = async (agent, expectedCatalogs = 1) => {
    const assembly = await service('systemPrompt').assemble({ agent, scope: agent })
    assert.equal(assembly.contexts.filter(c => c.name === 'webnovel.memory').length, 0)
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { off(); reject(new Error('catalog fixture turn timeout')) }, 10000)
      const off = ctx.on('agent/status', ({ agent: subject, status }) => {
        if (subject !== agent || status !== 'idle') return
        clearTimeout(timer); off(); resolve()
      })
      agent.followup(createUserMessage({ content: [{ type: 'text', text: 'Check this context.' }], source: { kind: 'user' } }))
    })
    const catalogs = Array.from({ length: agent.session.seq }, (_, i) => agent.session.eventAt(i))
      .filter(event => event.type === 'user/message' && event.data.source.kind === 'plugin:webnovel-memory-catalog')
    assert.equal(catalogs.length, expectedCatalogs)
    return { rendered: catalogs.map(catalog => ({ text: catalog.data.content[0].text })) }
  }
  await check('Memory catalog session start snapshot and book selection catalog', async () => {
    entry(authorDir, 'cold open', { Name_2: 'cold open', Description: 'Author preference {{cold open}} Go straight into the play', Class: 'style of writing', Label: '[test book]', Source_2: 'conversation', GenerateModule: 'model' }, 'The main text may not be entered into the table of contents.')
    index(authorDir, 'Author memory index', [['cold open', 'Author preference {{cold open}} Go straight into the play']])
    const created = await createPresetAgent(service('agents'), { sessionId: 'loader-memory', meta: { cwd: workspace }, agentOptions })
    const agent = created.agent
    try {
      const first = await memoryText(agent)
      assert.equal(first.rendered.length, 1)
      const text = first.rendered[0].text
      assert.match(text, /【Author's memory directory】At the beginning of the session/)
      assert.match(text, /- cold open — Author preference \{\{cold open\}\} Go straight into the play|class:style of writing/)
      assert.ok(text.includes(path.join(authorDir, 'Index.md')), text)
      assert.doesNotMatch(text, /Text is not allowed in the directory/)
      const delegated = await createPresetAgent(service('agents'), { parentAgent: agent, sessionId: 'loader-memory-child', meta: { cwd: workspace }, agentOptions })
      try { await memoryText(delegated.agent, 0) } finally { await delegated.dispose() }
      // This roundNewmemory:same agent ofSnapshotunchanged;OrdinaryQuerywithmemorywriteallNochangeDirectory
      entry(authorDir, 'I wrote it later', { Name_2: 'I wrote it later', Description: 'Added mid-session', Class: 'decision making', Label: '[test book]', Source_2: 'conversation', GenerateModule: 'model' }, 'x')
      index(authorDir, 'Author memory index', [['cold open', 'Author preference {{cold open}} Go straight into the play'], ['I wrote it later', 'Added mid-session']])
      const recorded = await withTurn(agent, () => execute(agent, 'novel_record_memory', { scope: 'author', Operation: 'New', Name_2: 'Tool writing', Description: 'Items written by tools', Class: 'decision making', Label: ['Universal'], Source_2: 'conversation', Text_2: 'From now on, I will explain the basis first and then give suggestions.' }))
      assert.equal(recorded.value.ok, true, JSON.stringify(recorded))
      const bookArgs = { scope: 'book', Operation: 'New', bookId: 'loader-book', Name_2: 'book selection', Description: 'Reasons for selection that only apply to the current book', Class: 'decision making', Source_2: 'conversation', Text_2: 'To maintain suspense, the sender will not be disclosed for now.' }
      const bookRecorded = await withTurn(agent, () => execute(agent, 'novel_record_memory', bookArgs))
      assert.equal(bookRecorded.value.ok, true, JSON.stringify(bookRecorded))
      assert.equal(bookRecorded.value.scope, 'book')
      assert.equal(bookRecorded.value.changed, true)
      assert.equal(fs.existsSync(path.join(book, 'book memory/book selection.md')), true)
      assert.equal(fs.existsSync(path.join(authorDir, 'book selection.md')), false)
      const bookRepeated = await withTurn(agent, () => execute(agent, 'novel_record_memory', bookArgs))
      assert.equal(bookRepeated.value.changed, false)
      const invalid = await withTurn(agent, () => execute(agent, 'novel_record_memory', { ...bookArgs, scope: 'author' }))
      assert.equal(invalid.value.ok, false)
      const again = await memoryText(agent)
      assert.equal(again.rendered[0].text, text)
      assert.doesNotMatch(text, /I wrote it later|Tool writing/)
      // choosebook:resultattachedbookDirectory(When choosing a bookSnapshot);OrdinaryQueryNoattached
      entry(path.join(book, 'BookMemory'), 'Not writing the system', { Name_2: 'Not writing the system', Class: 'decision making', Status: 'Confirmed', Source_2: 'Finalize/volume01/0001-Beginning.md', RecordOfDecision: 'Author approval' }, 'There is no system panel in this book.')
      index(path.join(book, 'BookMemory'), 'BookMemoryIndex', [['Not writing the system', 'class:decision making|Source:Finalize/volume01/0001-Beginning.md']])
      const selected = await withTurn(agent, () => execute(agent, 'novel_select_book', { bookId: 'loader-book' }))
      assert.equal(selected.value.ok, true, JSON.stringify(selected))
      assert.match(selected.value.MemoryDirectory, /【Book memory directory】When choosing a book/)
      assert.match(selected.value.MemoryDirectory, /- Not writing the system — (Missing description)|class:decision making/)
      assert.ok(selected.value.MemoryDirectory.includes(path.join(book, 'BookMemory', 'Index.md')))
      assert.doesNotMatch(selected.value.MemoryDirectory, /No system panel in the book/)
      const status = await withTurn(agent, () => execute(agent, 'novel_get_story_status', { bookId: 'loader-book' }))
      assert.equal(status.value.ok, true)
      assert.equal(status.value.MemoryDirectory, undefined)
      assert.equal((await memoryText(agent)).rendered[0].text, text)
      // new session:heavynewtakeGet the initialDirectory,ContainshalfwayNewofentry
      const fresh = await createPresetAgent(service('agents'), { sessionId: 'loader-memory-fresh', meta: { cwd: workspace }, agentOptions })
      try {
        const freshText = (await memoryText(fresh.agent)).rendered[0].text
        assert.match(freshText, /- I wrote it later — Added mid-session/)
        assert.match(freshText, /- Tool writing — Items written by tools/)
        assert.notEqual(freshText, text)
      } finally { await fresh.dispose() }
      report.memoryCatalog = { nativeMessage: true, literalBraces: true, snapshotFixedWithinAgent: true, delegatedCatalogAbsent: true, selectBookCatalog: true, statusWithoutCatalog: true, freshAgentRereads: true, initialCatalogChars: Array.from(text).length }
    } finally { await created.dispose(); releaseAdapter() }
  })
}
