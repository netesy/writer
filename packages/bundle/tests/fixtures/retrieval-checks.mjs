import { createPresetAgent } from './preset-agents.mjs'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { execFileSync } from 'node:child_process'
import { checkAuxiliary } from './auxiliary-checks.mjs'

const deferred = () => {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}

/** Actual Loader + scoped tools + installed embedding plugin + loopback HTTP. */
export async function checkSearch({ root, workspace, main, child, ctx, service, execute, check, toggle, host }) {
  const { credentialRef } = await import(host === undefined ? '@deepseek-ai/dsh-credentials' : pathToFileURL(host.entry('@deepseek-ai/dsh-credentials')).href)
  const bookId = 'loader-search'
  const book = path.join(workspace, 'Search acceptance letter')
  const put = (relative, body, base = book) => {
    const file = path.join(base, relative)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, body)
    return file
  }
  put('work contract/contract.md', `---
bookid: ${bookId}
---
# Search acceptance letter
`)
  const first = put('Finalize/volume01/0001-go home.md', '---\nversion: 7\nrole: Finalized\nRemarks: Header Secrets\n---\n\ngo home:Lin Zhou returns to his hometown.\n\n## draft candidate facts\n- candidate secret\n')
  put('Finalize/volume01/0002-hometown.md', '---\nversion: 1\nrole: Finalized\n---\n\nhimFinallyreturnstay awayMuchyearofhome.\n')
  put('Draft area/draft/manuscript1.md', 'Unfinished secret')
  const git = (...args) => execFileSync('git', args, { cwd: book, encoding: 'utf8', windowsHide: true })
  git('init', '--quiet')
  git('config', 'user.name', 'Search Loader')
  git('config', 'user.email', 'search-loader@example.invalid')
  git('config', 'commit.gpgsign', 'false')
  git('config', 'core.autocrlf', 'false')
  git('add', '.')
  git('commit', '--quiet', '-m', 'fixture')
  const originalHead = git('rev-parse', 'HEAD')
  const originalText = fs.readFileSync(first, 'utf8')
  const requests = []
  let held
  const server = createServer((req, res) => {
    void (async () => {
      let text = ''
      for await (const part of req) text += part
      const body = JSON.parse(text)
      assert.equal(req.url, '/v1/embeddings')
      assert.equal(req.headers.authorization, 'Bearer fixture-search-key')
      requests.push(body)
      if (held) {
        const pause = held
        pause.entered.resolve()
        await pause.release.promise
      }
      if (res.destroyed) return
      res.setHeader('content-type', 'application/json')
      const data = body.input.map((input, index) => ({
        index,
        embedding: Array.from({ length: body.dimensions }, (_, dimension) => dimension === 0 ? 1 : dimension === 1 && input.startsWith('document:\n') && input.includes('go home') ? 0.2 : 0),
      })).reverse()
      res.end(JSON.stringify({ data }))
    })().catch(() => res.destroy())
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const ns = 'webnovel-embeddings'
  const search = async (query = 'go home', agent = main, signal) => {
    const result = await execute(agent, 'novel_search_finalized', { bookId, query }, signal)
    assert.equal(result.isError, false, JSON.stringify(result))
    return result.value
  }
  const manage = async (action = 'status') => {
    const result = await execute(main, 'novel_index_manage', { bookId, action })
    assert.equal(result.isError, false, JSON.stringify(result))
    assert.equal(result.value.ok, true, JSON.stringify(result))
    return result.value.index
  }
  const ready = async () => {
    const deadline = Date.now() + 10_000
    while (Date.now() < deadline) {
      const state = await manage()
      if (state.phase === 'ready') return state
      if (state.phase === 'failed') assert.fail(JSON.stringify(state))
      await new Promise(resolve => setTimeout(resolve, 30))
    }
    assert.fail('background index did not finish: ' + JSON.stringify(await manage()))
  }
  const pause = () => { held = { entered: deferred(), release: deferred() }; return held }
  const release = () => { held?.release.resolve(); held = undefined }
  try {
    await check('Finalized search for true permissions, keywords and original text positioning', async () => {
      const result = await search('Lin Zhou')
      assert.equal(result.ok, true, JSON.stringify(result))
      assert.equal(result.mode, 'keyword')
      assert.equal(result.hits.length, 1)
      const hit = result.hits[0]
      assert.equal(hit.absolutePath, first)
      assert.equal(hit.version, 7)
      assert.equal(hit.hash, createHash('sha256').update(originalText).digest('hex'))
      assert.match(hit.SourceAnnotation.Status, /Without checking the original text/)
      assert.ok(originalText.split('\n').slice(hit.startLine - 1, hit.endLine).join('\n').includes(hit.snippet))
      const read = await execute(main, 'read', { file_path: hit.absolutePath })
      assert.equal(read.isError, false, JSON.stringify(read))
      assert.match(JSON.stringify(read), /Lin Zhou returns to his hometown/)
      assert.equal(requests.length, 0)
      for (const agent of [child, undefined]) {
        for (const name of ['novel_search_finalized', 'novel_index_manage']) {
          const denied = await execute(agent, name, { bookId, query: 'go home' })
          assert.equal(denied.isError, true)
          assert.match(JSON.stringify(denied), /UNKNOWN_TOOL/)
        }
      }
      const elsewhere = path.join(root, 'search-other-workspace')
      const otherBook = path.join(elsewhere, 'Sameidbook')
      put('work contract/contract.md', `---
bookid: ${bookId}
---
another scope of work`, otherBook)
      put('Finalize/volume01/0001-independent.md', 'Other workspace clues', otherBook)
      const other = await createPresetAgent(service('agents'), { sessionId: 'loader-search-other', meta: { cwd: elsewhere } })
      try {
        assert.equal((await search('Lin Zhou', other.agent)).hits.length, 0)
        assert.equal((await search('Other workspace clues', other.agent)).hits[0].absolutePath, path.join(otherBook, 'Finalize/volume01/0001-independent.md'))
        // Automatic indexing now belongs to the profile. Keep the separate
        // identity fixture paused so request-count assertions below cover only
        // this test's two target chapters, not a second workspace's background job.
        const paused = await execute(other.agent, 'novel_index_manage', { bookId, action: 'pause' })
        assert.equal(paused.value.ok, true, JSON.stringify(paused))
        assert.equal(paused.value.index.paused, true)
      } finally { await other.dispose() }
    })

    await check('independent embed provider real HTTP Hybrid retrieval and configuration refresh', async step => {
      step('credential')
      await service('credentials').set(credentialRef('WEBNOVEL_SEARCH_TEST_KEY'), 'fixture-search-key')
      step('enable-settings')
      await service('settings').update(ns, {
        enabled: true, protocol: 'openai-compatible', baseURL: `http://127.0.0.1:${server.address().port}/v1`,
        model: 'controlled-fixture', dimensions: 3, apiKeyEnv: 'WEBNOVEL_SEARCH_TEST_KEY',
        documentPrefix: 'document:', queryPrefix: 'query:', maxRetries: 0,
      })
      step('enable-index')
      await manage('enable')
      assert.equal(service('settings').describe().find(item => item.ns === 'webnovel').value.autoIndexOnCommit, true)
      assert.equal(Object.hasOwn(JSON.parse(fs.readFileSync(path.join(book, '.webnovel/finalized-search-state.json'), 'utf8')), 'auto'), false)
      step('first-index')
      assert.equal((await ready()).generated, 2)
      step('first-search')
      const result = await search()
      assert.equal(result.mode, 'hybrid', JSON.stringify(result))
      assert.deepEqual(result.hits.map(hit => hit.chapter), [1, 2])
      assert.deepEqual(result.hits.map(hit => hit.matchedBy), [['keyword', 'semantic'], ['semantic']])
      assert.equal(result.index.embedded, 0)
      assert.equal(requests.length, 2, JSON.stringify(requests.map(request => request.input)))
      assert.ok(requests[0].input.every(text => text.startsWith('document:\n')))
      assert.deepEqual(requests[1].input, ['query:\ngo home'])
      assert.ok(!/Header Secrets|candidate secret|Unfinished secret/.test(JSON.stringify(requests)))
      const cached = await search()
      assert.equal(cached.index.embedded, 0)
      assert.equal(cached.index.reused, 2)
      step('refresh-settings')
      await service('settings').update(ns, { model: 'fixture-next', dimensions: 4 })
      step('refresh-index')
      await manage('update')
      assert.equal((await ready()).generated, 2)
      const changed = await search()
      assert.equal(changed.mode, 'hybrid')
      assert.equal(changed.index.embedded, 0)
      assert.equal(changed.index.reused, 2)
      assert.equal(requests.at(-1).dimensions, 4)
      assert.equal(git('rev-parse', 'HEAD'), originalHead)
      assert.equal(fs.readFileSync(first, 'utf8'), originalText)
      assert.equal(git('status', '--porcelain'), '')
    })

    await check('Embed provider unloading, late arrival and cancellation without polluting the cache', async () => {
      await service('settings').update(ns, { dimensions: 5 })
      const firstPause = pause()
      await manage('update')
      await firstPause.entered.promise
      assert.equal(fs.existsSync(path.join(book, '.webnovel/book.lock')), false)
      assert.equal((await manage('pause')).phase, 'paused')
      release()
      await manage('resume')
      assert.equal((await ready()).generated, 2)
      const retried = await search()
      assert.equal(retried.index.embedded, 0)
      assert.equal(retried.index.reused, 2)
      await service('settings').update(ns, { dimensions: 6 })
      const secondPause = pause()
      await manage('update')
      await secondPause.entered.promise
      await toggle('webnovel-embeddings', true)
      release()
      assert.equal((await search()).mode, 'keyword')
      await toggle('webnovel-embeddings', false)
      await manage('update')
      assert.equal((await ready()).generated, 2)
      const restored = await search()
      assert.equal(restored.mode, 'hybrid')
      assert.equal(restored.index.embedded, 0)
      assert.equal(git('rev-parse', 'HEAD'), originalHead)
      assert.equal(fs.readFileSync(first, 'utf8'), originalText)
    })
    await checkAuxiliary({ book, bookId, main, service, execute, check, manage, ready, toggle, host })
  } finally {
    release()
    await manage('disable')
    await service('settings').update(ns, { enabled: false })
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
  }
}
