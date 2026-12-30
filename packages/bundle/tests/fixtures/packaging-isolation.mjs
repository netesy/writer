/** Minimal real Loader check under Node permissions; workspace source is unreadable. */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
const [profile, hostAnchor, blockedSource, reportPath] = process.argv.slice(2)
assert.equal(process.permission.has('fs.read', blockedSource), false)
assert.throws(() => fs.readFileSync(blockedSource), { code: 'ERR_ACCESS_DENIED' })
const require = createRequire(hostAnchor)
const checkEmbedding = process.argv.includes('--embedding')
const packageRequire = checkEmbedding
  ? createRequire(require.resolve('@linfengqaqtat/dsh-writer-full/package.json', { paths: [profile] }))
  : createRequire(path.join(profile, 'package.json'))
const packageEntry = packageRequire.resolve('@linfengqaqtat/dsh-writer')
const { boot, PluginPackages, resolvePluginResource } = await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-app-boot')).href)
const resolution = JSON.parse(fs.readFileSync(path.join(profile, 'writer-probe-resolution.json'), 'utf8'))
const configPath = path.join(path.dirname(reportPath), 'isolation-loader.json')
const config = [
  { id: 'llm', name: pathToFileURL(require.resolve('@deepseek-ai/dsh-llm')).href },
  { id: 'session', name: pathToFileURL(require.resolve('@deepseek-ai/dsh-session-store')).href },
  { id: 'session-data-persisted', name: pathToFileURL(require.resolve('@deepseek-ai/dsh-session-data-persisted')).href },
  { id: 'agent', name: pathToFileURL(require.resolve('@deepseek-ai/dsh-agent')).href },
  { id: 'system-prompt', name: pathToFileURL(require.resolve('@deepseek-ai/dsh-system-prompt')).href },
  { id: 'tools', name: pathToFileURL(require.resolve('@deepseek-ai/dsh-tools')).href },
  { id: 'tool-registry-native', name: pathToFileURL(require.resolve('@deepseek-ai/dsh-tool-registry-native')).href },
  { id: 'fs', name: pathToFileURL(require.resolve('@deepseek-ai/dsh-fs-local')).href, config: { cwd: process.cwd() } },
  { id: 'working-directory', name: pathToFileURL(require.resolve('@deepseek-ai/dsh-working-directory')).href },
  { id: 'skills', name: pathToFileURL(require.resolve('@deepseek-ai/dsh-skill')).href },
  { id: 'session-projection', name: pathToFileURL(require.resolve('@deepseek-ai/dsh-session-projection')).href },
  { id: 'agent-loop', name: pathToFileURL(require.resolve('@deepseek-ai/dsh-agent-loop')).href },
  { id: 'webnovel', name: pathToFileURL(packageEntry).href },
  { id: 'agent-preset-registry', name: pathToFileURL(require.resolve('@deepseek-ai/dsh-agent-preset-registry')).href, config: { default: 'writer' } },
  { id: 'preset-writer', name: pathToFileURL(require.resolve('@deepseek-ai/dsh-agent-preset')).href, config: { id: 'writer', name: 'writing mode', plugins: [{ id: 'writer-agent', name: pathToFileURL(packageRequire.resolve('@linfengqaqtat/dsh-writer/preset')).href, isolate: { webnovelWriting: true } }] } },
]
if (checkEmbedding) {
  config.push({ id: 'credentials', name: pathToFileURL(require.resolve('@deepseek-ai/dsh-credentials-local')).href,
    config: { path: path.join(path.dirname(reportPath), 'full-credentials.yaml'), watch: false } })
  for (const [id, subpath] of [['webnovel-embeddings', ''], ['webnovel-scenes', '/scenes'], ['webnovel-reranking', '/reranking'], ['webnovel-graph', '/graph']]) {
    config.push({ id, name: pathToFileURL(packageRequire.resolve(`@linfengqaqtat/dsh-writer-retrieval${subpath}`)).href })
  }
}
fs.writeFileSync(configPath, JSON.stringify(config))
const ctx = await boot('packaging-source-isolation', configPath, [], async host => {
  await host.plugin(PluginPackages, { resolution })
})
try {
  const owner = await import(pathToFileURL(packageRequire.resolve('@linfengqaqtat/dsh-writer/ptc')).href)
  assert.equal(owner.name, 'writer-ptc-root')
  assert.equal(typeof owner.apply, 'function')
  const peers = {}
  const plugins = ['@linfengqaqtat/dsh-writer', ...(checkEmbedding ? ['@linfengqaqtat/dsh-writer-retrieval'] : [])]
  for (const plugin of plugins) {
    const manifest = JSON.parse(fs.readFileSync(packageRequire.resolve(`${plugin}/package.json`), 'utf8'))
    const parent = pathToFileURL(packageRequire.resolve(plugin)).href
    peers[plugin] = Object.keys(manifest.peerDependencies).filter(peer => peer.startsWith('@deepseek-ai/') && !peer.includes('/dsh-client-'))
    for (const peer of peers[plugin]) {
      assert.equal(fs.realpathSync.native(resolvePluginResource(peer, parent)), fs.realpathSync.native(require.resolve(peer)), `Duplicate Host peer: ${plugin} / ${peer}`)
    }
  }
  assert.equal((await ctx.skills.list({ cwd: process.cwd() })).length, 0)
  // Skills are contributed by the installed writing preset, never by the root Host.
  const writing = await ctx.get('agents').create({ sessionId: 'packaging-writing', meta: { cwd: process.cwd(), agentPreset: 'writer' },
    setup: async scope => { await scope.get('agentPresets').mount(scope, 'writer') },
  })
  const skills = await ctx.skills.list({ cwd: process.cwd(), scope: writing.agent })
  assert.equal(skills.length, 12)
  const skillsRoot = fs.realpathSync.native(path.resolve(path.dirname(packageEntry), '..', 'skills'))
  for (const skill of skills) {
    const loaded = await ctx.skills.get(skill.name, { cwd: process.cwd(), scope: writing.agent })
    assert.equal(loaded.provider, 'webnovel-bundled')
    assert.ok(fs.realpathSync.native(loaded.resourceBase.path).startsWith(skillsRoot + path.sep))
    assert.ok(loaded.content.length > 100)
  }
  if (checkEmbedding) {
    for (const service of ['embeddings', 'sceneSegmentation', 'reranking', 'graphExtraction']) assert.ok(ctx.get(service), `Full package must load ${service}`)
  }
  fs.writeFileSync(reportPath, JSON.stringify({ ok: true, sourceReadDenied: true, trustedNativeAddons: true, actualLoader: true, peers, skills: skills.length, embeddingLoaded: checkEmbedding && !!ctx.get('embeddings'), graphLoaded: checkEmbedding && !!ctx.get('graphExtraction') }, null, 2) + '\n')
  console.log('Source-blocked installed Host Loader: 12 skills passed')
  await writing.dispose()
  assert.equal((await ctx.skills.list({ cwd: process.cwd() })).length, 0)
} finally { await ctx.fiber.dispose() }
