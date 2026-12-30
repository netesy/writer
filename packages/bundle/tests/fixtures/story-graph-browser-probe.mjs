/** Approved story example through the product component; API data is explicitly synthetic. */
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
const runtimePath = path.resolve(process.argv[2]), runtime = JSON.parse(fs.readFileSync(runtimePath, 'utf8')), output = path.dirname(runtimePath)
const model = JSON.parse(fs.readFileSync(new URL('./story-graph-sample.json', import.meta.url), 'utf8'))
const { chromium } = await import(pathToFileURL(path.join(process.env.WEBNOVEL_PLAYWRIGHT, 'index.mjs')).href)
const browser = await chromium.launch({ headless: true, executablePath: process.env.WEBNOVEL_CHROMIUM })
const page = await browser.newPage({ viewport: { width: 1500, height: 1250 } })
page.setDefaultTimeout(20000)
const report = { simulated: true, checks: [], errors: [], screenshots: [], externalRequests: [] }
page.on('pageerror', e => report.errors.push(e.message))
page.on('request', r => { if (/^https?:/.test(r.url()) && !r.url().startsWith('http://127.0.0.1:')) report.externalRequests.push(r.url()) })
let graphData = model
await page.route('**/api/webnovel/study/graph', route => route.fulfill({ json: { ok: true, value: route.request().postDataJSON().space === 'book:acceptance-a' ? graphData : { ...model, records: [], edges: [], events: [] } } }))
const ready = async () => { await page.waitForTimeout(150); await page.locator('.nw-g6-map[data-ready="true"]').waitFor() }
// DSH Menu replaced the native select: open the trigger named by the choice, then pick the row.
const choose = async (label, option) => {
  await page.getByRole('button', { name: new RegExp('^' + label) }).click()
  await page.getByRole('menu').getByRole('menuitem', { name: option, exact: true }).click()
  await page.getByRole('menu').waitFor({ state: 'hidden' })
}
const count = () => page.locator('[aria-label="Select map record"] optgroup[label="People and articles"] option').count()
const pick = async id => { await page.getByLabel('Select map record', { exact: true }).selectOption(id); await ready() }
const chapter = async n => { await page.getByLabel('Map chapter timeline').fill(String(n)); await ready() }
const capture = async name => { await page.locator('.nw-viz').evaluate(el => { el.scrollTop = 0 }); await page.locator('.nw-viz').screenshot({ path: path.join(output, name + '.png') }); report.screenshots.push(name + '.png') }
const pixels = () => page.locator('.nw-g6-canvas').evaluate(el => [...el.querySelectorAll('canvas')].map(c => c.toDataURL()).join('|'))
try {
  const url = fs.readFileSync(path.join(runtime.root, 'stdout.log'), 'utf8').match(/dsh web: (http\S+)/)?.[1]; assert.ok(url)
  await page.goto(url)
  const welcome = page.getByRole('button', { name: 'continue', exact: true }); await welcome.waitFor({ timeout: 5000 }).catch(() => {}); if (await welcome.isVisible()) await welcome.click()
  await page.getByRole('tab', { name: 'workspace', exact: true }).click()
  const workspace = page.getByRole('treeitem', { name: /^S5 Temporary acceptance study room/ }).first(); if (await workspace.getAttribute('aria-expanded') === 'false') await workspace.click()
  await page.getByText('S5 Study room acceptance', { exact: true }).first().click()
  await page.getByRole('tab', { name: 'Visualization', exact: true }).click()
  await choose('Choose a visualization', 'Acceptance of work A')
  await page.getByRole('tab', { name: 'CharacterRelationship', exact: true }).click(); await ready()
  assert.equal(await count(), 37); await page.getByText('37 nodes · 66 Article association', { exact: true }).waitFor()
  await capture('g6-overview-light'); report.checks.push('actualProductsshowConfirmedstorysample:37node,66association,fiveclassEntity')
  await pick('father'); assert.equal(await page.locator('.nw-graph-history li').count(), 2); await page.locator('.nw-inspector').filter({ hasText: 'nervous' }).waitFor(); await capture('g6-relation-history')
  await chapter(3); await pick('missing'); assert.equal(await page.locator('.nw-graph-history li').count(), 1); assert.match(await page.locator('.nw-inspector').innerText(), /Buried/)
  await chapter(4); await pick('missing'); assert.equal(await page.locator('.nw-graph-history li').count(), 2); assert.match(await page.locator('.nw-inspector').innerText(), /Received/)
  await chapter(13); await pick('manage'); await capture('g6-temporary-relation'); await chapter(16)
  assert.equal(await page.locator('option[value="manage"]').count(), 0)
  await page.getByRole('button', { name: 'Back to latest', exact: true }).click(); await ready()
  await page.getByLabel('include plans').check(); await ready(); assert.equal(await count(), 39)
  await page.getByRole('tablist', { name: 'Map information view' }).getByRole('tab', { name: 'only disclosed', exact: true }).click(); await ready(); assert.equal(await page.locator('option[value="poetry"],option[value="finance"],option[value="oldaccount"]').count(), 0)
  await page.getByRole('tablist', { name: 'Map information view' }).getByRole('tab', { name: 'Author\'s perspective', exact: true }).click(); await page.getByLabel('include plans').uncheck(); await ready()
  report.checks.push('old chapterhistoryNoshowfutureversion,Buried/Received,Invalidrelationship,planwithdisclosure screenchoose')
  await pick('baoyu'); await page.getByRole('button', { name: 'Directly related', exact: true }).click(); await ready(); const one = await count()
  await page.getByRole('button', { name: 'More connections', exact: true }).click(); await ready(); assert.ok(await count() > one)
  await page.getByLabel('relationship endpoint').selectOption('hengwu'); await ready(); assert.match(await page.locator('.nw-inspector [role="status"]').innerText(), /Jia Baoyu.*Hengwuyuan/); await capture('g6-path')
  await page.getByRole('button', { name: 'Close details', exact: true }).click(); await ready(); await pick('xuepan'); await page.getByLabel('relationship endpoint').selectOption('case'); await ready(); await page.getByText('No connectable path found', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Close details', exact: true }).click(); await ready(); await pick('case'); await page.getByLabel('relationship endpoint').selectOption('xuepan'); await ready(); assert.equal(await count(), 2)
  report.checks.push('Neighborhoods and paths only use the current projection, and one-way references cannot be traversed in reverse.')
  await page.getByRole('button', { name: 'Close details', exact: true }).click(); await ready()
  const dragBefore = await pixels()
  await page.locator('.nw-g6-scroll').scrollIntoViewIfNeeded()
  const box = await page.locator('.nw-g6-canvas').boundingBox()
  await page.mouse.move(box.x + 40, box.y + 40); await page.mouse.down(); await page.waitForTimeout(150)
  await page.mouse.move(box.x + 104, box.y + 60, { steps: 12 }); await page.mouse.up(); await ready()
  assert.ok(await pixels() !== dragBefore, 'pointer drag changes the canvas viewport')
  report.checks.push('Actual pointer dragging of canvas changes viewport')
  const before = await pixels(); await page.getByRole('button', { name: 'Zoom in', exact: true }).click(); await page.waitForTimeout(150); assert.ok(await pixels() !== before, 'zoom changes rendered canvas')
  await page.getByRole('group', { name: 'Character relationship diagram', exact: true }).focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('0'); await page.waitForTimeout(150)
  await page.getByRole('button', { name: 'full screen', exact: true }).click(); await page.waitForFunction(() => !!document.fullscreenElement)
  await pick('baoyu'); assert.equal(await page.locator('.nw-inspector').evaluate(el => document.fullscreenElement.contains(el)), true)
  await page.screenshot({ path: path.join(output, 'g6-fullscreen.png') })
  await page.getByRole('button', { name: 'Exit full screen', exact: true }).click(); await page.getByRole('button', { name: 'Close details', exact: true }).click(); await ready()
  const light = await pixels(); await page.emulateMedia({ colorScheme: 'dark' }); await page.waitForFunction(previous => [...document.querySelectorAll('.nw-g6-canvas canvas')].map(c => c.toDataURL()).join('|') !== previous, light); await capture('g6-overview-dark')
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' }); await page.setViewportSize({ width: 720, height: 1100 }); await ready(); await pick('missing'); await capture('g6-narrow-details')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
  await page.setViewportSize({ width: 360, height: 1000 }); await ready(); await capture('g6-360px'); assert.equal(await page.locator('.nw-viz').evaluate(el => el.scrollWidth > el.clientWidth + 1), false)
  report.checks.push('shrinkput,keydiskPan/returnBit,full screenContainsDetails,shadeLordquestion,720/360pxNo horizontal overflow')
  await page.setViewportSize({ width: 1500, height: 1250 }); await page.getByLabel('Search graph').fill('non-existent name'); await page.getByText('There are currently no matching records', { exact: true }).waitFor(); await page.getByLabel('Search graph').fill(''); await ready()
  await choose('Choose a visualization', 'Acceptance of work B'); await page.getByText('No character relationship yet', { exact: true }).waitFor(); assert.equal(await page.locator('.nw-inspector').count(), 0)
  graphData = { ...model, records: Array.from({ length: 185 }, (_, i) => ({ ...model.records[0], id: 'stress' + i, label: 'Long English test character' + i })), edges: [], events: [] }
  await choose('Choose a visualization', 'Acceptance of work A'); await ready(); assert.equal(await count(), 180)
  await page.getByLabel('Search graph').fill('Long English test character184'); await ready(); assert.equal(await count(), 1); await page.locator('.nw-map-search-results button').click(); await ready(); await page.getByRole('heading', { name: 'Long English test character184', exact: true }).waitFor(); assert.equal(await count(), 1)
  const singleBox = await page.locator('.nw-g6-canvas').boundingBox()
  await page.locator('.nw-g6-scroll').scrollIntoViewIfNeeded()
  const actualBox = await page.locator('.nw-g6-canvas').boundingBox()
  const center = { x: actualBox.x + singleBox.width / 2, y: actualBox.y + singleBox.height / 2 }
  await page.mouse.move(center.x, center.y); await page.mouse.down(); await page.waitForTimeout(150); await page.mouse.move(center.x + 70, center.y + 20, { steps: 12 }); await page.mouse.up(); await ready()
  await page.mouse.click(center.x + 70, center.y + 36); await ready()
  assert.equal(await page.getByLabel('Select map record', { exact: true }).inputValue(), 'stress184')
  await capture('g6-stress-search'); report.checks.push('emptySearchrestore,cutbookClearStatus,185record/180Show upper and lower searches')
  assert.deepEqual(report.errors, []); assert.deepEqual(report.externalRequests, []); report.passed = true
} catch (error) { report.failure = String(error); await capture('g6-failure').catch(() => {}); throw error }
finally { fs.writeFileSync(path.join(output, 'g6-browser-report.json'), JSON.stringify(report, null, 2)); await browser.close() }
