/** Run only with start-study-check.mjs's isolated default workspace. */
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { pathToFileURL } from 'node:url'

const runtimePath = path.resolve(process.argv[2])
const runtime = JSON.parse(fs.readFileSync(runtimePath, 'utf8').replace(/^\uFEFF/, ''))
const evidence = path.dirname(runtimePath)
assert.ok(path.basename(runtime.root).startsWith('webnovel-browser-'))
assert.equal(path.resolve(runtime.workspace), path.join(runtime.root, 'workspace'))
const url = fs.readFileSync(path.join(runtime.root, 'stdout.log'), 'utf8').match(/dsh web: (http\S+)/)?.[1]
assert.ok(url, 'Acceptance host is not ready')
const { chromium } = await import(pathToFileURL(path.join(process.env.WEBNOVEL_PLAYWRIGHT, 'index.mjs')).href)
const browser = await chromium.launch({ headless: true, executablePath: process.env.WEBNOVEL_CHROMIUM })
const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, permissions: ['clipboard-read', 'clipboard-write'] })
page.setDefaultTimeout(15000)
const checks = [], errors = [], writes = [], temporary = []
page.on('pageerror', error => errors.push(error.message))
page.on('request', request => {
  const route = new URL(request.url()).pathname
  if (/\/api\/webnovel\/study\/(save|notify|retry-commit|ask)$/.test(route)) writes.push(route)
})
const prose = 'The first tide overflows the embankment.'
const unsaved = 'Unsaved second sentence.'
const yaml = 'location: ferry\nset sail: 5'
const fence = String.fromCharCode(96).repeat(3)
const original = ['---', 'version: 1', 'scene: dawn', '---', '# Set off', '', prose, '', fence + 'yaml', yaml, fence, ''].join('\n')
const suffix = Date.now() + '.md'
const button = name => page.getByRole('button', { name, exact: true })
const files = page.locator('[data-files-body]:visible').first()
const entry = name => files.getByRole('button', { name, exact: true })
const editor = page.getByRole('textbox', { name: 'Document text', exact: true })
const markdown = page.locator('[data-document-markdown]:visible')
const screenshot = name => page.screenshot({ path: path.join(evidence, 'markdown-' + name + '.png') })
const viewer = page.locator('[data-document-viewer-menu]:visible')
const tabId = () => viewer.evaluate(element => element.closest('[data-dockkit-content]')?.getAttribute('data-dockkit-content'))
async function selectViewer(name) {
  await viewer.click()
  const item = page.getByRole('menuitem', { name, exact: true })
  await item.waitFor()
  if (name === 'Markdown') {
    await page.getByRole('menuitem', { name: 'edit mode', exact: true }).waitFor()
    assert.equal(await page.getByRole('menuitem', { name: 'Native preview', exact: true }).count(), 0)
    await screenshot('menu')
  }
  await item.click()
  await viewer.filter({ hasText: name }).waitFor()
}
function put(relative) {
  const target = path.join(runtime.workspace, relative)
  fs.writeFileSync(target, original, { flag: 'wx' })
  temporary.push(target)
  return path.basename(target)
}
async function openFiles() {
  if (await files.isVisible()) return
  await page.keyboard.press('Control+Alt+p')
  if (!await files.waitFor({ timeout: 4000 }).then(() => true, () => false)) {
    const expand = button('Open the right sidebar')
    if (await expand.isVisible()) await expand.click()
    const guide = page.getByText('workspace file', { exact: true }).first()
    if (!await guide.isVisible()) await button('new tab page').first().click()
    await guide.click()
    await files.waitFor()
  }
}
try {
  const book = put('Acceptance of work A/outline/Preview acceptance-' + suffix)
  const ordinary = put('Ordinary document-' + suffix)
  await page.goto(url)
  const welcome = page.getByRole('button', { name: 'continue', exact: true })
  await page.addLocatorHandler(welcome, () => welcome.click(), { times: 1 })
  await page.getByRole('tab', { name: 'study room', exact: true }).waitFor({ timeout: 30000 })
  await page.getByRole('tab', { name: 'workspace', exact: true }).click()
  const group = page.locator('[role="treeitem"][aria-expanded]').filter({ has: page.getByText('S5 Temporary acceptance study room', { exact: true }) })
  if (await group.getAttribute('aria-expanded') !== 'true') await group.click()
  await page.getByText(/^(S5 Study room acceptance|S6 Background index acceptance)$/).first().click()
  await page.getByRole('tab', { name: 'study room', exact: true }).click()
  await page.locator('.nw-book').filter({ hasText: 'Acceptance of work A' }).waitFor()
  await openFiles()
  for (const name of ['Acceptance of work A', 'Outline_2']) {
    const directory = entry(name)
    if (await directory.getAttribute('aria-expanded') !== 'true') await directory.click()
  }
  await entry(book).click()
  await editor.filter({ hasText: prose }).waitFor()
  assert.equal(await viewer.innerText(), 'edit mode')
  assert.ok(!(await editor.innerText()).includes('dawn'))
  const originalTab = await tabId()
  assert.ok(originalTab)
  checks.push('workspace files open the managed manuscript in editing mode by default')

  await selectViewer('Code')
  await page.locator('[data-textpreview-body]:visible').filter({ hasText: 'dawn' }).waitFor()
  assert.equal(await markdown.count(), 0)
  assert.equal(await editor.count(), 0)
  assert.equal(await tabId(), originalTab)
  await screenshot('code')
  await selectViewer('plain text')
  const plain = page.locator('[data-textpreview-plain]:visible')
  await plain.filter({ hasText: 'dawn' }).waitFor()
  assert.equal((await plain.textContent()).trimEnd(), original.trimEnd())
  assert.equal(await editor.count(), 0)
  assert.equal(await markdown.count(), 0)
  assert.equal(await tabId(), originalTab)
  await screenshot('text')
  await selectViewer('edit mode')
  await editor.filter({ hasText: prose }).waitFor()
  assert.equal(await tabId(), originalTab)
  checks.push('native Code and Plain text show saved source, including the YAML header and fences')
  await editor.click()
  await page.keyboard.press('Control+End')
  await page.keyboard.insertText(unsaved)
  await editor.filter({ hasText: unsaved }).waitFor()
  assert.equal(await button('Preview').count(), 0)
  await selectViewer('Markdown')
  await markdown.locator('[data-document-frontmatter] dd').filter({ hasText: 'dawn' }).waitFor()
  assert.equal(await tabId(), originalTab)
  assert.equal(await editor.count(), 0)
  assert.equal(await button('Return to study').count(), 0)
  assert.ok((await markdown.innerText()).includes(prose))
  assert.ok(!(await markdown.innerText()).includes(unsaved))
  const code = markdown.locator('.md-code-block')
  await code.locator('[data-code-block-banner]').getByText('yaml', { exact: true }).waitFor()
  await code.scrollIntoViewIfNeeded()
  await code.locator('[data-code-block-content] .shiki .line span').first().waitFor()
  await code.getByRole('button', { name: 'Copy', exact: true }).click()
  await page.waitForFunction(async expected => (await navigator.clipboard.readText()).replaceAll('\r\n', '\n').trim() === expected, yaml)
  await screenshot('preview')
  checks.push('native frontmatter fields, YAML label, highlighted spans, copy button and saved content')

  await selectViewer('edit mode')
  await editor.filter({ hasText: unsaved }).waitFor()
  assert.equal(await tabId(), originalTab)
  checks.push('native viewer menu switches the same tab to preview and back without extra buttons')
  await editor.click()
  await page.keyboard.press('Control+z')
  await editor.filter({ hasText: unsaved }).waitFor({ state: 'hidden' })
  await editor.filter({ hasText: prose }).waitFor()
  await screenshot('editor')
  checks.push('editor buffer and undo history survive preview')

  await openFiles()
  await entry(ordinary).click()
  await markdown.locator('[data-document-frontmatter] dd').filter({ hasText: 'dawn' }).waitFor()
  await page.getByRole('tab', { name: new RegExp(ordinary) }).first().waitFor()
  assert.equal(await viewer.innerText(), 'Markdown')
  assert.equal(await editor.count(), 0)
  await screenshot('ordinary')
  checks.push('identical file outside study retains the native viewer')
  for (const target of temporary) assert.equal(fs.readFileSync(target, 'utf8'), original)
  assert.deepEqual(writes, [])
  assert.deepEqual(errors, [])
  checks.push('no write, followup or page error')
  console.log(JSON.stringify({ checks, errors, writes }))
} catch (error) {
  await screenshot('failure').catch(() => {})
  console.error(JSON.stringify({ checks, errors, writes }))
  throw error
} finally {
  await browser.close()
  for (const target of temporary) fs.unlinkSync(target)
}
