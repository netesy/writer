/** Run against start-study-check.mjs's isolated DSH profile, never a user profile. */
import * as fs from 'node:fs'
import * as path from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const runtimePath = path.resolve(process.argv[2])
const runtime = JSON.parse(fs.readFileSync(runtimePath, 'utf8').replace(/^\uFEFF/, ''))
assert.equal(path.basename(runtime.root).startsWith('webnovel-browser-'), true)
const evidence = path.dirname(runtimePath)
const { chromium } = await import(pathToFileURL(path.join(process.env.WEBNOVEL_PLAYWRIGHT, 'index.mjs')).href)
const browser = await chromium.launch({ headless: true, executablePath: process.env.WEBNOVEL_CHROMIUM })
const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
page.setDefaultTimeout(15000)
const report = { checks: [], pageErrors: [] }
page.on('pageerror', error => report.pageErrors.push(error.message))
const title = 'S5 Session isolation acceptance'
const renamed = title + '(menu return)'
const row = name => page.getByRole('treeitem').filter({ has: page.getByText(name, { exact: true }) })
const openMenu = async name => {
  await row(name).hover()
  await page.getByRole('button', { name: `session"${name}"Operation`, exact: true }).click()
  await page.getByRole('menu').waitFor()
}
const rename = async (from, to) => {
  await openMenu(from)
  await page.getByRole('menuitem', { name: 'Rename', exact: true }).click()
  await page.getByRole('menu').waitFor({ state: 'hidden' })
  const dialog = page.getByRole('dialog', { name: 'Rename session' })
  await dialog.getByRole('textbox', { name: 'session name' }).fill(to)
  await dialog.getByRole('button', { name: 'Rename', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  await row(to).waitFor()
}
try {
  const url = fs.readFileSync(path.join(runtime.root, 'stdout.log'), 'utf8').match(/dsh web: (http\S+)/)?.[1]
  assert.ok(url, 'Acceptance host is not ready')
  await page.goto(url)
  await page.getByRole('tab', { name: 'workspace', exact: true }).waitFor({ timeout: 30000 })
  const welcome = page.getByRole('button', { name: 'continue', exact: true })
  await welcome.waitFor({ timeout: 3000 }).catch(() => {})
  if (await welcome.isVisible()) await welcome.click()
  await page.getByRole('tab', { name: 'workspace', exact: true }).click()
  const group = page.getByRole('treeitem', { name: /^S5 Empty working range/ })
  if (await group.getAttribute('aria-expanded') === 'false') await group.click()
  await openMenu(title)
  for (const name of ['Pin conversation', 'Rename', 'Fork session', 'Archive session']) {
    const item = page.getByRole('menuitem', { name, exact: true })
    await item.waitFor()
    assert.equal(await item.evaluate(element => {
      const box = element.getBoundingClientRect()
      return box.height > 0 && element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
    }), true, `${name} must be painted and reachable`)
  }
  report.menu = await page.getByRole('menu').evaluate(element => ({ text: element.textContent, height: element.getBoundingClientRect().height, insideSidebar: !!element.closest('.nw-left') }))
  assert.equal(report.menu.insideSidebar, false)
  await page.screenshot({ path: path.join(evidence, 'workspace-menu.png'), fullPage: true })
  report.checks.push('native menu items are visible outside the clipping sidebar')
  await page.keyboard.press('Escape')
  await rename(title, renamed)
  report.checks.push('rename dialog receives the session and commits the new title')

  await openMenu(renamed)
  await page.getByRole('menuitem', { name: 'Pin conversation', exact: true }).click()
  await page.getByRole('menu').waitFor({ state: 'hidden' })
  await row(renamed).hover()
  await row(renamed).getByRole('button', { name: 'Unpin', exact: true }).click()
  await row(renamed).getByRole('button', { name: 'Pin conversation', exact: true }).waitFor()
  report.checks.push('menu pin and native inline unpin both work')

  await openMenu(renamed)
  await page.getByRole('menuitem', { name: 'Archive session', exact: true }).click()
  await row(renamed).waitFor({ state: 'hidden' })
  await page.getByRole('button', { name: 'View options', exact: true }).click()
  await page.getByText('All conversations (show archived)', { exact: true }).click()
  await row(renamed).waitFor()
  await openMenu(renamed)
  await page.getByRole('menuitem', { name: 'Unarchive', exact: true }).click()
  await row(renamed).hover()
  await row(renamed).getByRole('button', { name: 'Archive session', exact: true }).waitFor()
  await rename(renamed, title)
  report.checks.push('archive, show archived and unarchive preserve native behavior')

  await page.getByRole('tab', { name: 'study room', exact: true }).click()
  assert.equal(await page.locator('.nw-native-workspaces').isVisible(), false)
  await page.getByRole('tab', { name: 'workspace', exact: true }).click()
  await page.setViewportSize({ width: 1100, height: 720 })
  await openMenu(title)
  await page.getByRole('menuitem', { name: 'Rename', exact: true }).waitFor()
  await page.screenshot({ path: path.join(evidence, 'workspace-menu-narrow.png'), fullPage: true })
  report.checks.push('tab switching and narrower windows preserve menu contents')
  assert.deepEqual(report.pageErrors, [])
  report.ok = true
} catch (error) {
  report.error = String(error)
  await page.screenshot({ path: path.join(evidence, 'workspace-menu-failure.png'), fullPage: true }).catch(() => {})
  throw error
} finally {
  fs.writeFileSync(path.join(evidence, 'workspace-menu-report.json'), JSON.stringify(report, null, 2) + '\n')
  await browser.close()
}
