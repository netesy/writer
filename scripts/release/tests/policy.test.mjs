import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { checkPublicPath, checkPublicText, checkMarkdownLinks } from '../check-public-tree.mjs'
import { checkCurrentInstructions, releaseVersion, root as sourceRoot } from '../version.mjs'

test('public policy rejects private files and permits runtime Markdown', () => {
  for (const file of ['.trellis/prd.md', 'session.jsonl', 'packages/bundle/.env', '../README.md', 'packages/bundle/dsh-local.yml', 'docs/dsh-baseline.md']) assert.throws(() => checkPublicPath(file))
  checkPublicPath('packages/bundle/skills/novel-director/SKILL.md')
  checkPublicPath('docs/user/install.md')
  checkPublicPath('docs/tool-catalog.md')
})
test('credential and personal-path checks do not echo their values', () => {
  for (const value of ['sk-' + 'a'.repeat(40), 'ghp_' + 'b'.repeat(40), ['C:', 'Users', 'private', 'book'].join('/')]) {
    assert.throws(() => checkPublicText('README.md', value), error => !error.message.includes(value))
  }
  checkPublicText('example.md', 'API key: <YOUR_API_KEY>')
})
test('release version binds exact tag, package and changelog', () => {
  const value = releaseVersion()
  assert.equal(value.tag, `writer-v${value.version}`)
  assert.throws(() => releaseVersion(undefined, 'v6.2.1'))
})

test('version checks every user tutorial and optional package installation example', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'writer-doc-versions-'))
  const files = ['package.json', 'CHANGELOG.md', 'README.md', 'packages/meta/RELEASE_NOTES.md',
    ...['bundle', 'meta', 'embedding-provider', 'companion'].flatMap(name => [`packages/${name}/package.json`, `packages/${name}/README.md`])]
  try {
    for (const file of files) {
      fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
      fs.copyFileSync(path.join(sourceRoot, file), path.join(root, file))
    }
    fs.mkdirSync(path.join(root, 'docs/user'), { recursive: true })
    const tutorial = path.join(root, 'docs/user/another-tutorial.md')
    for (const sample of ['@linfengqaqtat/dsh-writer-retrieval@1.0.0', 'linfengqaqtat-dsh-writer-companion-1.0.0.tgz']) {
      fs.writeFileSync(tutorial, sample)
      assert.throws(() => releaseVersion(root), /Stale.*example/)
    }
  } finally {
    const remove = dir => { for (const entry of fs.readdirSync(dir, { withFileTypes: true })) { const target = path.join(dir, entry.name); if (entry.isDirectory()) remove(target); else fs.unlinkSync(target) }; fs.rmdirSync(dir) }
    remove(root)
  }
})
test('documentation links cannot escape the exported tree', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'writer-links-'))
  try {
    fs.writeFileSync(path.join(root, 'README.md'), 'ok')
    checkMarkdownLinks(root, 'README.md', '[self](README.md)')
    assert.throws(() => checkMarkdownLinks(root, 'README.md', '[private](../secret.md)'))
    assert.throws(() => checkMarkdownLinks(root, 'README.md', '[missing](missing.md)'))
    assert.throws(() => checkMarkdownLinks(root, 'docs/guide.md', '[%41](%41.md)'))
  } finally { fs.unlinkSync(path.join(root, 'README.md')); fs.rmdirSync(root) }
})


test('current prose, host and UI checks preserve historical provenance', () => {
  for (const text of ['Writer 8.3.2 Supporting DSH 0.2.1-rc.3', 'successtime,Installed list display 8.3.2', 'This version comes with **DSH 0.2.1-rc.3**', '11 writing skills', 'settings → model → embedded model', 'They were not moved to the plug-in management page in this round.']) {
    assert.throws(() => checkCurrentInstructions(text, 'guide.md', '0.0.1', '0.2.2-rc.1'), /Stale current/)
  }
  checkCurrentInstructions('Writer 0.0.1 Supporting DSH 0.2.2-rc.1\n| 0.2.1-rc.3 | 8.3.2 |\n> In the picture is Writer 8.2.0 ofscreenshot.\n## 8.3.2 Historical upgrade instructions\nThis version comes with DSH 0.2.1-rc.3', 'guide.md', '0.0.1', '0.2.2-rc.1')
})
