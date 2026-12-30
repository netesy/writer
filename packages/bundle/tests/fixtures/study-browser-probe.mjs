import * as fs from 'node:fs'
import * as path from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const runtimePath = path.resolve(process.argv[2])
const runtime = JSON.parse(fs.readFileSync(runtimePath, 'utf8').replace(/^\uFEFF/, ''))
const evidence = path.dirname(runtimePath)
const { chromium } = await import(pathToFileURL(path.join(process.env.WEBNOVEL_PLAYWRIGHT, 'index.mjs')).href)
const browser = await chromium.launch({ headless: true, executablePath: process.env.WEBNOVEL_CHROMIUM })
const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, permissions: ['clipboard-read', 'clipboard-write'] })
const page = await context.newPage()
const captureScreen = page.screenshot.bind(page)
page.screenshot = async options => {
  await page.waitForFunction(() => document.getAnimations().every(animation => {
    const timing = animation.effect && 'getTiming' in animation.effect ? animation.effect.getTiming() : null
    if (timing && (timing.iterations === Infinity || timing.iterations > 20)) return true
    return animation.playState !== 'running'
  }), null, { timeout: 3000 }).catch(() => {})
  await page.waitForTimeout(200)
  return captureScreen(options)
}
const errors = []
const requests = []
const failedResponses = []
const layoutSamples = []
async function openEditorMenu(page, atEdge, keepSelection) {
  const editor = page.getByRole('textbox', { name: 'Document text', exact: true })
  if (!keepSelection) await editor.click()
  if (!atEdge) await editor.click({ button: 'right' })
  else {
    const box = await editor.boundingBox()
    if (!box) throw new Error('editor box missing')
    await editor.click({ button: 'right', position: { x: Math.max(12, box.width - 18), y: Math.min(72, Math.max(12, box.height / 3)) } })
  }
  await page.getByRole('menu', { name: 'Editor menu' }).waitFor()
  return page.getByRole('menu', { name: 'Editor menu' })
}
async function searchCount(page, text) {
  const editor = page.getByRole('textbox', { name: 'Document text', exact: true })
  await editor.click()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+f')
  const input = page.getByRole('textbox', { name: 'Find something' })
  await input.waitFor()
  await input.fill(text)
  const count = page.locator('.ed-find-count')
  await count.waitFor()
  const value = (await count.innerText()).trim()
  await page.keyboard.press('Escape')
  return value
}
async function editorShell(page, runtime, evidence, checks) {
  await page.setViewportSize({ width: 1440, height: 960 })
  const expandRight = page.getByRole('button', { name: 'Open the right sidebar', exact: true })
  if (await expandRight.isVisible()) { await expandRight.click(); await settleLayout() }
  const editor = page.getByRole('textbox', { name: 'Document text', exact: true })
  await editor.waitFor()
  await editor.click()
  await page.keyboard.press('Control+End')
  await page.keyboard.insertText('English input acceptance sentence')
  assert.match(await searchCount(page, 'English input acceptance sentence'), /\/1$/)
  await openEditorMenu(page, false)
  await page.getByRole('menuitem', { name: 'Cancel', exact: true }).click()
  assert.equal(await searchCount(page, 'English input acceptance sentence'), 'No result')
  checks.englishInput = true
  await editor.click()
  await page.keyboard.press('Control+h')
  await page.getByRole('textbox', { name: 'Replace with' }).fill('Share materials')
  await page.getByRole('textbox', { name: 'Find something' }).fill('Share information')
  await page.locator('.ed-find-count').filter({ hasText: '/1' }).waitFor()
  await waitForPop(page)
  await page.screenshot({ path: path.join(evidence, 'editor-find.png') })
  const replaceCurrent = page.getByRole('button', { name: 'replace current', exact: true })
  await replaceCurrent.click()
  await replaceCurrent.click()
  await page.keyboard.press('Escape')
  assert.match(await searchCount(page, 'Share materials'), /\/1$/)
  await openEditorMenu(page, false)
  await page.getByRole('menuitem', { name: 'Cancel', exact: true }).click()
  checks.findReplace = true
  await page.getByRole('tab', { name: /manuscript1\.md/ }).first().click()
  await editor.click()
  await page.keyboard.press('Control+Shift+O')
  const outline = page.getByRole('dialog', { name: 'Outline_2' })
  await outline.waitFor()
  await page.screenshot({ path: path.join(evidence, 'editor-outline.png') })
  await outline.getByRole('button', { name: 'Letter', exact: true }).click()
  checks.outline = true
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.waitForFunction(() => document.body.hasAttribute('data-ds-dark-theme'), null, { timeout: 8000 })
  await page.screenshot({ path: path.join(evidence, 'editor-dark.png') })
  checks.editorDark = true
  await page.emulateMedia({ colorScheme: 'light' })
  await page.waitForFunction(() => !document.body.hasAttribute('data-ds-dark-theme'))
  const book = page.locator('.nw-book').filter({ hasText: 'Acceptance of work A' })
  await page.getByRole('tab', { name: 'study room', exact: true }).click()
  await book.getByRole('button', { name: /Acceptance of work A/ }).click()
  await book.getByRole('button', { name: /^Finalize/ }).click()
  await book.getByRole('button', { name: 'volume01', exact: true }).click()
  await book.getByRole('button', { name: /^0002-return home/ }).click()
  await page.getByText('Corrections to the final draft will be processed through the Qishu compensation process', { exact: true }).waitFor()
  await openEditorMenu(page, false)
  assert.equal(await page.getByRole('menuitem', { name: 'saved', exact: true }).isDisabled(), true)
  assert.equal(await page.getByRole('menuitem', { name: 'cut', exact: true }).isDisabled(), true)
  assert.equal(await page.getByRole('menuitem', { name: 'quote to conversation', exact: true }).isDisabled(), false)
  await waitForPop(page)
  await page.screenshot({ path: path.join(evidence, 'editor-readonly.png') })
  await page.keyboard.press('Escape')
  checks.readOnly = true
  const skeleton = path.join(runtime.workspace, 'Acceptance of work A/outline/Story skeleton.md')
  await page.getByRole('tab', { name: 'study room', exact: true }).click()
  await book.getByRole('button', { name: /^outline/ }).click()
  await book.getByRole('button', { name: 'Story skeleton.md', exact: true }).click()
  await editor.click()
  fs.appendFileSync(skeleton, '\nDisk synchronization sentence.\n')
  let cleanToast = false
  try {
    await waitForEditorToast(page, 'New version on disk synchronized', 8000)
    cleanToast = true
  } catch { cleanToast = false }
  await page.waitForFunction(() => document.querySelector('.nw-focus .cm-content')?.textContent?.includes('Disk synchronization sentence'), null, { timeout: 10000 })
  checks.externalClean = true
  checks.externalCleanToast = cleanToast
  await editor.click()
  await page.keyboard.insertText('dirty')
  fs.appendFileSync(skeleton, '\nagainonceexternal modification.\n')
  await page.getByText('This document on disk has been modified', { exact: false }).waitFor({ timeout: 10000 })
  await page.getByRole('button', { name: 'Mark differences from the disk version in the text', exact: true }).click()
  await page.screenshot({ path: path.join(evidence, 'editor-conflict.png') })
  await page.getByRole('button', { name: 'Compared, keep my edits', exact: true }).click()
  await waitForEditorToast(page, 'Your edits have been retained, and the new version on disk will be used as the baseline when saving.')
  checks.externalDirty = true
  fs.writeFileSync(path.join(runtime.workspace, 'study room/knowledge base/memo.txt'), '# Not the title\n\nplain textmemo.\n')
  await page.getByRole('tab', { name: 'study room', exact: true }).click()
  const library = page.getByRole('button', { name: 'knowledge base', exact: true })
  if (await page.getByRole('button', { name: /writing notes\.md/ }).isVisible()) await library.click()
  await library.click()
  const memo = page.getByRole('button', { name: 'memo.txt', exact: true })
  await memo.click()
  await page.locator('.nw-focus.is-plain').waitFor()
  assert.match(await page.locator('.nw-focus.is-plain .cm-content').innerText(), /# Not the title/)
  assert.equal(await page.locator('.cm-lp-h1').count(), 0)
  checks.plainText = true
  await page.getByRole('tab', { name: /manuscript1\.md/ }).first().click()
  await editor.click()
  await page.keyboard.press('Control+End')
  const stamp = 'New manuscript status' + Date.now()
  await page.keyboard.insertText('\n' + stamp)
  await page.keyboard.press('Control+s')
  const newDraftToast = waitForEditorToast(page, /New manuscript has been generated/)
  await page.getByRole('tab', { name: /manuscript2\.md/ }).first().waitFor({ timeout: 15000 })
  await newDraftToast
  checks.newDraftToast = true
  const ownSaveStarted = Date.now()
  let ownSaveToast = false
  while (Date.now() - ownSaveStarted < 1500) {
    ownSaveToast = await page.getByText('New version on disk synchronized', { exact: true }).isVisible().catch(() => false)
    if (ownSaveToast) break
    await page.waitForTimeout(100)
  }
  assert.equal(ownSaveToast, false, 'Your own save should not prompt disk synchronization')
  checks.ownSaveSilent = true
  assert.match(await searchCount(page, stamp), /\/1$/)
  await openEditorMenu(page, false)
  await page.getByRole('menuitem', { name: 'Cancel', exact: true }).click()
  assert.equal(await searchCount(page, stamp), 'No result')
  checks.saveKeepsHistory = true
  await page.setViewportSize({ width: 960, height: 900 })
  await settleLayout()
  const menu = await openEditorMenu(page, true)
  await waitForPop(page)
  const menuBox = await menu.boundingBox()
  const shellBox = await page.locator('.nw-focus').boundingBox()
  const viewport = page.viewportSize()
  await page.screenshot({ path: path.join(evidence, 'editor-menu-edge.png') })
  if (!menuBox || !shellBox || !viewport) throw new Error('menu geometry missing')
  assert.ok(menuBox.x >= shellBox.x - 2 && menuBox.x + menuBox.width <= shellBox.x + shellBox.width + 2, 'menu stays inside the editor')
  assert.ok(menuBox.y >= shellBox.y - 2 && menuBox.y + menuBox.height <= shellBox.y + shellBox.height + 2, 'menu stays inside the editor vertically')
  assert.ok(menuBox.x >= -1 && menuBox.x + menuBox.width <= viewport.width + 1, 'menu stays inside the viewport')
  await page.keyboard.press('Escape')
  checks.menuStaysInside = true
}
async function waitForDisk(file, marker, timeout = 15000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (fs.existsSync(file) && fs.readFileSync(file, 'utf8').includes(marker)) return
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error('saved text missing on disk: ' + marker)
}
async function waitForEditorToast(page, pattern, timeout = 15000) {
  const source = pattern instanceof RegExp ? pattern.source : pattern
  const flags = pattern instanceof RegExp ? pattern.flags : ''
  await page.waitForFunction(({ source, flags }) => {
    // DSH Toast portals its banner to the body.
    const text = [...document.querySelectorAll('body > [role="alert"]')].map(node => node.textContent ?? '').join('\n')
    return new RegExp(source, flags).test(text)
  }, { source, flags }, { timeout })
}
async function waitForPop(page) {
  await page.waitForFunction(() => document.getAnimations().every(animation => {
    const timing = animation.effect && 'getTiming' in animation.effect ? animation.effect.getTiming() : null
    if (timing && (timing.iterations === Infinity || timing.iterations > 20)) return true
    return animation.playState !== 'running'
  }), null, { timeout: 3000 }).catch(() => {})
  await page.waitForTimeout(200)
}
async function settleLayout() {
  await page.evaluate(async () => {
    const deadline = performance.now() + 5000
    let previous = '', stable = 0
    while (performance.now() < deadline) {
      await new Promise(resolve => requestAnimationFrame(resolve))
      const frame = document.querySelector('[data-shell-overlay]')?.parentElement
      const column = document.querySelector('.nw-native-writing')
      const geometry = JSON.stringify([frame, frame?.children[0], column].map(element => element?.getBoundingClientRect().toJSON()))
      const moving = document.getAnimations().some(animation => animation instanceof CSSTransition && animation.playState === 'running')
      stable = !moving && geometry === previous ? stable + 1 : 0
      if (stable >= 8) return
      previous = geometry
    }
    throw new Error('Writing layout did not settle')
  })
}
page.on('response', async response => {
  if (response.status() < 400) return
  const url = new URL(response.url()).pathname
  failedResponses.push({ url, status: response.status(), ...(url.startsWith('/api/webnovel/') ? { body: (await response.text()).slice(0,500) } : {}) })
})
page.on('request', request => { if (request.method() === 'POST') requests.push({ url: new URL(request.url()).pathname, body: request.postData()?.slice(0,800) }) })
page.on('pageerror', error => errors.push(error.message))
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
try {
  const url = fs.readFileSync(path.join(runtime.root, 'stdout.log'), 'utf8').match(/dsh web: (http\S+)/)?.[1]
  if (!url) throw new Error('Acceptance host is not ready')
  await page.goto(url)
  await page.getByRole('tab', { name: 'study room', exact: true }).waitFor({ state: 'visible', timeout: 30000 })
  const welcome = page.getByRole('button', { name: 'continue', exact: true })
  await welcome.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {})
  if (await welcome.isVisible()) { await welcome.click(); await welcome.waitFor({ state: 'hidden' }) }
  if (['verify', 'production'].includes(process.argv[3])) {
    const column = page.locator('[data-rightbar-col]')
    const expandRight = page.getByRole('button', { name: 'Open the right sidebar', exact: true })
    if (await expandRight.isVisible()) await expandRight.click()
    await column.waitFor({ state: 'visible' })
    for (const width of [1920, 1680, 1440, 1280, 1190, 1100, 1024, 960, 1100, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await settleLayout()
      const geometry = await column.evaluate(element => {
        const box = element.getBoundingClientRect()
        const frame = document.querySelector('[data-shell-overlay]')?.parentElement
        const center = frame.children[1].getBoundingClientRect()
        return { left: box.left, right: box.right, width: box.width, frameWidth: frame.getBoundingClientRect().width, sidebarWidth: frame.children[0].getBoundingClientRect().width, centerRight: center.right, overflow: document.documentElement.scrollWidth > window.innerWidth }
      })
      layoutSamples.push({ viewport: width, ...geometry })
      assert.ok(geometry.width >= 240, `Native writing width at viewport ${width}`)
      assert.ok(geometry.right <= width + 1)
      assert.ok(geometry.left >= 0)
      assert.equal(geometry.overflow, false)
    }
    // Native Sidebar owns resize, fullscreen and collapse; no custom frame reservation.
    await page.getByRole('button', { name: 'Collapse right sidebar', exact: true }).click()
    await page.locator('[data-rightbar-collapsed]').waitFor()
    await page.getByRole('button', { name: 'Open the right sidebar', exact: true }).click()
    await page.locator('[data-rightbar-collapsed]').waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: 'Collapse right sidebar', exact: true }).click()
    await page.locator('[data-rightbar-collapsed]').waitFor()
    assert.equal(await page.locator('[data-webnovel-writing-frame]').count(), 0)
  }
  if (process.argv[3] === 'production') {
    await page.screenshot({ path: path.join(evidence, 'production-desktop.png'), fullPage: true })
    assert.equal(await page.getByRole('tab', { name: 'workspace', exact: true }).isVisible(), true)
    assert.equal(await page.getByRole('tab', { name: 'study room', exact: true }).isVisible(), true)
    assert.equal(await page.getByRole('button', { name: 'Refresh study room', exact: true }).isVisible(), true)
    console.log(JSON.stringify({ productionClient: true, url: page.url().split('?')[0], layoutSamples, failedResponses, errors }))
    process.exitCode = errors.length ? 1 : 0
  } else {
  if (!await page.getByRole('tab', { name: 'workspace', exact: true }).isVisible()) {
    const expand = page.getByRole('button', { name: 'Expand study', exact: true })
    if (await expand.isVisible()) await expand.click()
    else await page.getByRole('button', { name: 'Open sidebar', exact: true }).click()
  }
  await page.getByRole('tab', { name: 'workspace', exact: true }).click()
  await page.getByText('S5 Temporary acceptance study room', { exact: true }).click()
  await page.getByText(/^(S5 Study room acceptance|S6 Background index acceptance)$/).first().click()
  await page.getByRole('tab', { name: 'study room', exact: true }).click()
  await page.getByRole('button', { name: /Acceptance of work A/ }).waitFor()
  if (process.argv[3] === 'verify') {
    const checks = { blankSessionPanel: true, widthsAndNoOverlay: true, sidebarAndWritingToggle: true, keyboardAndPointerResize: true }
    const initialReport = JSON.parse(fs.readFileSync(path.join(evidence, 'browser-host-report.json'), 'utf8'))
    const firstBook = page.locator('.nw-book').filter({ hasText: 'Acceptance of work A' })
    await firstBook.getByRole('button', { name: /Acceptance of work A/ }).click()
    await firstBook.getByRole('button', { name: /^Draft area/ }).click()
    await firstBook.getByRole('button', { name: 'Draft', exact: true }).click()
    await firstBook.getByRole('button', { name: 'volume01-Letter', exact: true }).click()
    await firstBook.getByRole('button', { name: /^manuscript1.md/ }).click()
    await page.getByRole('tab', { name: /manuscript1\.md/ }).first().waitFor()
    await page.locator('[role="tab"]').filter({ hasText: 'manuscript1.md' }).getByRole('button', { name: 'Close', exact: true }).click()
    checks.nestedBookTree = true
    await page.getByText('Open the original text', { exact: true }).first().click()
    await page.getByRole('tab', { name: /manuscript1\.md/ }).first().waitFor()
    checks.nativeDocumentLink = true
    const editor = page.getByRole('textbox', { name: 'Document text', exact: true })
    await editor.click()
    await page.keyboard.press('Control+a')
    const selection = await editor.innerText()
    await openEditorMenu(page, false, true)
    await page.getByRole('menuitem', { name: 'quote to conversation', exact: true }).click()
    const composer = page.locator('[contenteditable="true"]:not([aria-label="Document text"])').filter({ visible: true }).first()
    assert.equal(await composer.locator('[data-composer-chip="webnovel-quote"]').count(), 1)
    assert.ok(!(await composer.innerText()).includes('%20'))
    await composer.focus()
    await page.keyboard.press('Control+a')
    await page.keyboard.press('Control+c')
    const quote = await page.evaluate(() => navigator.clipboard.readText())
    assert.ok(quote.includes('[Original quote from the study]') && quote.includes('acceptance-a'))
    assert.ok(quote.includes(selection.trim().split('\n').filter(Boolean).at(-1)))
    const savedProse = fs.readFileSync(path.join(runtime.workspace, 'Acceptance of work A/Draft area/draft/volume01-Letter/manuscript1.md'), 'utf8')
      .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').replaceAll('\r\n', '\n').trim()
    const quotedProse = quote.replaceAll('\r\n', '\n').split('\n').filter(line => line.startsWith('> ')).map(line => line.slice(2)).join('\n').trim()
    assert.equal(quotedProse, savedProse, 'the clipboard must retain the complete saved prose, beyond the rendered viewport')
    checks.quotedCharacters = savedProse.length
    checks.fullQuote = true
    await composer.fill('')
    await page.getByRole('button', { name: 'knowledge base', exact: true }).click()
    await page.getByRole('button', { name: 'writing notes.md', exact: true }).click()
    // Opening is asynchronous: wait for the shared note's text, or the keys land in manuscript1.md.
    const sharedEditor = page.getByRole('textbox', { name: 'Document text', exact: true }).filter({ hasText: 'Original content of shared material' })
    await sharedEditor.waitFor()
    await sharedEditor.click()
    await page.keyboard.press('Control+End')
    const marker = 'Browser save and accept ' + Date.now()
    await page.keyboard.insertText('\n' + marker + '\n')
    await page.keyboard.press('Control+s')
    const notesPath = path.join(runtime.workspace, 'study room/knowledge base/writing notes.md')
    await Promise.all([
      waitForEditorToast(page, /File saved[\s\S]*handed over to the master,Processresultseedialogue/),
      waitForDisk(notesPath, marker),
      page.locator('[data-webnovel-save-notice]').getByRole('button', { name: /writing notes\.md saved/ }).waitFor({ timeout: 15000 }),
    ])
    checks.authorSave = true
    checks.savedDiff = true
    await page.getByRole('tab', { name: 'workspace', exact: true }).click()
    const native = page.locator('.nw-native-workspaces')
    await native.getByText('S5 Empty working range', { exact: true }).hover()
    await native.getByRole('button', { name: 'in"S5 Empty working range"Create a new session in', exact: true }).click()
    await page.getByRole('tab', { name: 'study room', exact: true }).click()
    await page.getByText(/There are no works in the current scope of work/).waitFor()
    // Tab names include the nested close button, so an exact name would never match.
    assert.equal(await page.getByRole('tab', { name: /writing notes\.md/ }).count(), 0)
    await page.getByRole('tab', { name: 'workspace', exact: true }).click()
    await native.getByText(/^(S5 Study room acceptance|S6 Background index acceptance)$/).first().click()
    await page.getByRole('tab', { name: 'study room', exact: true }).click()
    await page.getByRole('tab', { name: /writing notes\.md/ }).first().waitFor()
    checks.sessionIsolation = true
    const retainedEditor = page.getByRole('textbox', { name: 'Document text', exact: true })
    await retainedEditor.click()
    await page.keyboard.press('Control+End')
    await page.keyboard.insertText('\nEdits retained after collapsing')
    await page.getByRole('button', { name: 'Collapse right sidebar', exact: true }).click()
    await settleLayout()
    await page.getByRole('button', { name: 'Open the right sidebar', exact: true }).click()
    await settleLayout()
    assert.match(await searchCount(page, 'Edits retained after collapsing'), /\/1$/)
    await openEditorMenu(page, false)
    await page.getByRole('menuitem', { name: 'Cancel', exact: true }).click()
    assert.equal(await searchCount(page, 'Edits retained after collapsing'), 'No result')
    await openEditorMenu(page, false)
    await page.getByRole('menuitem', { name: 'Redo', exact: true }).click()
    assert.match(await searchCount(page, 'Edits retained after collapsing'), /\/1$/)
    await openEditorMenu(page, false)
    await page.getByRole('menuitem', { name: 'Cancel', exact: true }).click()
    checks.collapsePreservesEditing = true
    await page.screenshot({ path: path.join(evidence, 'study-desktop.png'), fullPage: true })
    await page.setViewportSize({ width: 1190, height: 900 })
    await settleLayout()
    await page.screenshot({ path: path.join(evidence, 'study-medium.png'), fullPage: true })
    await page.setViewportSize({ width: 1440, height: 960 })
    await settleLayout()
    await page.getByRole('tab', { name: 'Visualization', exact: true }).click()
    await page.getByRole('tab', { name: 'Progress', exact: true }).click()
    await page.getByRole('heading', { name: 'Chapter progress' }).waitFor()
    await page.locator('.nw-chapter-line').first().waitFor()
    await page.screenshot({ path: path.join(evidence, 'study-chapters.png'), fullPage: true })
    checks.chapters = true
    await page.setViewportSize({ width: 960, height: 900 })
    await settleLayout()
    const narrow = page.locator('[data-rightbar-col]')
    await narrow.waitFor()
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false)
    await page.screenshot({ path: path.join(evidence, 'study-narrow-desktop.png'), fullPage: true })
    const narrowEditor = narrow.getByRole('textbox', { name: 'Document text', exact: true })
    await narrowEditor.click()
    await page.keyboard.press('Control+End')
    await page.keyboard.insertText('\nUnsaved changes')
    let unexpectedDialog = ''
    page.once('dialog', dialog => { unexpectedDialog = dialog.message(); void dialog.dismiss() })
    await page.locator('[role="tab"]').filter({ hasText: 'writing notes.md' }).getByRole('button', { name: 'Close', exact: true }).click()
    await page.getByRole('tab', { name: /manuscript1\.md/ }).first().waitFor()
    assert.equal(unexpectedDialog, '')
    await page.setViewportSize({ width: 1440, height: 960 })
    await settleLayout()
    const expandStudy = page.getByRole('button', { name: 'Expand study', exact: true })
    if (await expandStudy.isVisible()) await expandStudy.click()
    await page.getByRole('tab', { name: 'study room', exact: true }).click()
    await page.getByRole('button', { name: 'knowledge base', exact: true }).click()
    await page.getByRole('button', { name: /writing notes\.md/ }).click()
    assert.match(await searchCount(page, 'Unsaved changes'), /\/1$/)
    checks.desktopWindowAndUnsavedGuard = true
    checks.reopenKeepsBuffer = true
    await page.getByRole('button', { name: 'Collapse right sidebar', exact: true }).click()
    await page.locator('[data-rightbar-collapsed]').waitFor()
    await settleLayout()
    checks.closeRestoresHost = true
    const hostReport = JSON.parse(fs.readFileSync(path.join(evidence, 'browser-host-report.json'), 'utf8'))
    assert.ok(hostReport.savesReceived > initialReport.savesReceived)
    assert.equal(hostReport.customEvents, 0)
    checks.nativeFollowup = true
    await editorShell(page, runtime, evidence, checks)
    assert.deepEqual(errors, [])
    fs.writeFileSync(path.join(evidence, 'browser-acceptance.json'), JSON.stringify({ checks, layoutSamples, hostReport, errors }, null, 2) + '\n')
    console.log(JSON.stringify({ checks, layoutSamples, hostReport, errors }, null, 2))
  }
  await page.screenshot({ path: path.join(evidence, 'study-browser-inspect.png'), fullPage: true })
  if (process.argv[3] !== 'verify') console.log(JSON.stringify({ url: page.url().split('?')[0], text: (await page.locator('body').innerText()).slice(0,12000), buttons: await page.getByRole('button').evaluateAll(elements => elements.map(element => ({ text: element.innerText, title: element.title, aria: element.getAttribute('aria-label') }))), errors }, null, 2))
  }
} catch (error) {
  await page.screenshot({ path: path.join(evidence, 'study-browser-failure.png'), fullPage: true })
  console.log(JSON.stringify({ text: (await page.locator('body').innerText()).slice(0,10000), links: await page.locator('a').evaluateAll(elements => elements.map(element => ({ text: element.innerText, href: element.getAttribute('href'), html: element.outerHTML.slice(0,1000) }))), requests: requests.slice(-15), failedResponses, errors }, null, 2))
  throw error
} finally {
  await browser.close()
}
