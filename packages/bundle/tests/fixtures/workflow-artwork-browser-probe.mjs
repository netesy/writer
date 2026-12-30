/** Product browser regression with explicit synthetic API states, not live writing. */
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'

const runtimePath = path.resolve(process.argv[2])
const runtime = JSON.parse(fs.readFileSync(runtimePath, 'utf8'))
const output = path.dirname(runtimePath)
const { chromium } = await import(pathToFileURL(path.join(process.env.WEBNOVEL_PLAYWRIGHT, 'index.mjs')).href)
const browser = await chromium.launch({ headless: true, executablePath: process.env.WEBNOVEL_CHROMIUM })
const page = await browser.newPage({ viewport: { width: 1500, height: 1300 } })
page.setDefaultTimeout(15000)
const report = { simulated: true, checks: [], errors: [], screenshots: [] }
page.on('pageerror', e => report.errors.push(e.message))
const now = Date.now()
const call = (id, chapter, stage, state, age) => ({ id, bookId: 'acceptance-a', chapter, stage,
  name: stage === 'confirm' ? 'novel_settle_chapter' : stage === 'revise' ? 'novel_apply_revision_batch' : 'novel_assemble_materials',
  state, started: now - age, summary: id,
  ...(['running', 'waiting', 'preparing'].includes(state) ? {} : { ended: now - age + 1 }) })
let calls = [call('No.12Chapter\'s last revision failed', 12, 'revise', 'error', 10000), call('No.12Chapter is retrying', 12, 'revise', 'running', 4000), call('No.13Chapter waiting for data selection', 13, 'materials', 'waiting', 1000)]
let active = true, syncing = false, disconnected = false, finalized = false, chapterReads = 0, holdFacts = false, releaseFacts
await page.route('**/api/webnovel/study/workflow', route => {
  if (disconnected) return route.abort()
  const body = route.request().postDataJSON()
  return route.fulfill({ json: { ok: true, value: { available: true, active, syncing, asOf: calls.length,
    calls: body.space === 'book:acceptance-a' ? calls : [], otherActive: 0, waiting: active && calls.some(c => c.state === 'waiting') } } })
})
await page.route('**/api/webnovel/study/chapters', async route => {
  chapterReads++
  if (holdFacts) await new Promise(resolve => { releaseFacts = resolve })
  await route.fulfill({ json: { ok: true, value: { bookId: 'acceptance-a', bookName: 'synthetic sample', chapters: [
    { volume: 1, chapter: 11, title: 'old letter', status: 'Complete', finalized: true },
    { volume: 1, chapter: 12, title: 'Night ferry', status: finalized ? 'Complete' : 'Revise the manuscript', finalized },
    { volume: 1, chapter: 13, title: 'return home', status: 'Prepare materials', finalized: false },
  ] } } })
})
const node = id => page.locator('.nw-archify g[data-node-id="' + id + '"]')
// DSH Menu replaced the native select: open the trigger named by the choice, then pick the row.
const choose = async (label, option) => {
  await page.getByRole('button', { name: new RegExp('^' + label) }).click()
  await page.getByRole('menu').getByRole('menuitem', { name: option, exact: true }).click()
  await page.getByRole('menu').waitFor({ state: 'hidden' })
}
const state = async (id, value) => page.waitForFunction(({ id, value }) => document.querySelector('[data-node-id="' + id + '"]')?.getAttribute('data-run-state') === value, { id, value })
const capture = async name => {
  await page.locator('.nw-viz').evaluate(el => { el.scrollTop = 0 })
  const target = await page.evaluate(() => !!document.fullscreenElement) ? page : page.locator('.nw-viz')
  await target.screenshot({ path: path.join(output, name + '.png') })
  report.screenshots.push(name + '.png')
}
try {
  const url = fs.readFileSync(path.join(runtime.root, 'stdout.log'), 'utf8').match(/dsh web: (http\S+)/)?.[1]
  assert.ok(url)
  await page.goto(url)
  const welcome = page.getByRole('button', { name: 'continue', exact: true })
  await welcome.waitFor({ timeout: 5000 }).catch(() => {})
  if (await welcome.isVisible()) await welcome.click()
  await page.getByRole('tab', { name: 'workspace', exact: true }).click()
  const workspace = page.getByRole('treeitem', { name: /^S5 Temporary acceptance study room/ }).first()
  if (await workspace.getAttribute('aria-expanded') === 'false') await workspace.click()
  await page.getByText('S5 Study room acceptance', { exact: true }).first().click()
  await page.getByRole('tab', { name: 'Visualization', exact: true }).click()
  await choose('Choose a visualization', 'Acceptance of work A')
  await node('concept').waitFor()
  assert.equal(await page.locator('.nw-archify g[data-node-id]').count(), 13)
  await capture('archify-overview-light')
  report.checks.push('original13Node graph and all chapter status')

  await choose('Select process chapter', 'No. 12 Chapter')
  await page.locator('.nw-flow-summary').filter({ hasText: 'Revise the manuscript · In progress' }).waitFor()
  await state('materials', '')
  await node('revision').click()
  await page.getByText('No.12Chapter\'s last revision failed', { exact: true }).waitFor()
  await page.getByText('No.12Chapter is retrying', { exact: true }).waitFor()
  assert.equal(await page.locator('.nw-inspector').getByText('No.13Chapter waiting for data selection', { exact: true }).count(), 0)
  await capture('archify-retry-details')
  await choose('Select process chapter', 'No. 13 Chapter')
  await page.locator('.nw-flow-summary').filter({ hasText: 'Prepare materials · To be confirmed' }).waitFor()
  await state('revision', '')
  await page.getByRole('button', { name: 'Back to the present', exact: true }).click()
  await page.getByText('No.13Chapter waiting for data selection', { exact: true }).waitFor()
  report.checks.push('12Chapter retry/failedhistory,13Chapter waiting and current positioning are completely isolated')

  await page.getByRole('button', { name: 'View full image', exact: true }).click()
  const svg = page.locator('svg[aria-label="Writing flow chart"]')
  const initial = await svg.getAttribute('viewBox')
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click()
  assert.notEqual(await svg.getAttribute('viewBox'), initial)
  await svg.focus(); await page.keyboard.press('ArrowRight')
  await page.keyboard.press('0')
  assert.equal(await svg.getAttribute('viewBox'), initial)
  await node('review').focus(); await page.keyboard.press('Enter')
  await page.getByRole('heading', { name: 'comprehensive review', exact: true }).waitFor()
  await page.getByRole('button', { name: 'View associations', exact: true }).click()
  assert.equal(await node('concept').getAttribute('data-related-hidden'), 'true')
  await page.getByRole('button', { name: 'View associations', exact: true }).click()
  await page.getByRole('button', { name: 'Close details', exact: true }).click()
  await page.getByRole('button', { name: 'full screen', exact: true }).click()
  await page.waitForFunction(() => !!document.fullscreenElement)
  await node('review').click()
  assert.equal(await page.locator('.nw-inspector').evaluate(el => document.fullscreenElement.contains(el)), true)
  await capture('archify-fullscreen-details')
  await page.getByRole('button', { name: 'Exit full screen', exact: true }).click()
  await page.getByRole('button', { name: 'Close details', exact: true }).click()
  report.checks.push('shrinkput,keydiskPan/reset,keydisknodeChoose,associationandfull screen')

  const light = await node('concept').locator('rect').first().evaluate(el => getComputedStyle(el).fill)
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.waitForFunction(previous => getComputedStyle(document.querySelector('[data-node-id="concept"] rect')).fill !== previous, light)
  await capture('archify-overview-dark')
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 720, height: 1100 })
  await node('materials').click()
  await page.locator('.nw-viz').evaluate(el => { el.scrollTop = el.scrollHeight })
  await page.getByText('No.13Chapter waiting for data selection', { exact: true }).waitFor()
  assert.equal(await page.getByText('No.13Chapter waiting for data selection', { exact: true }).evaluate(el => {
    const composer = Number.parseFloat(getComputedStyle(document.querySelector('.nw-viz')).getPropertyValue('--dsh-composer-height')) || 152
    return el.getBoundingClientRect().bottom < innerHeight - composer
  }), true, 'the final history row must be reachable above the composer')
  await page.locator('.nw-viz').screenshot({ path: path.join(output, 'archify-narrow-inspector.png') })
  report.screenshots.push('archify-narrow-inspector.png')
  await capture('archify-narrow-details')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
  await page.setViewportSize({ width: 1500, height: 1300 })
  report.checks.push('Dark and light themes and720pxNarrow window details without horizontal overflow')

  await choose('Select process chapter', 'No. 12 Chapter')
  calls = [call('Waiting for author\'s approval for archiving', 12, 'confirm', 'waiting', 0)]
  await state('approval', 'waiting'); await state('settled', '')
  await node('approval').click()
  await capture('archify-author-approval')
  calls = calls.map(c => ({ ...c, state: 'running', summary: 'The author has replied and is being archived' }))
  await state('settled', 'running'); await state('approval', '')
  const readsBefore = chapterReads
  holdFacts = true
  calls = calls.map(c => ({ ...c, state: 'success', ended: now + 100, summary: 'Finalization tool returns' }))
  active = false
  await state('settled', 'success')
  const until = Date.now() + 5000
  while (!releaseFacts && Date.now() < until) await new Promise(resolve => setTimeout(resolve, 25))
  assert.ok(chapterReads > readsBefore && releaseFacts, 'settlement must reread chapter facts')
  assert.equal(await page.locator('.nw-archify-badge').filter({ hasText: 'Finalized' }).count(), 0)
  finalized = true; holdFacts = false; releaseFacts()
  await page.locator('.nw-archify-badge').filter({ hasText: 'Finalized' }).waitFor()
  await node('wait').click(); await page.getByText('This chapter has been finalized.', { exact: true }).waitFor()
  await capture('archify-finalized-fact')
  report.checks.push('real waiting/Fileexecuterespectivelymapping;Toolssuccesstriggerfactsheavyread,factsReturnafterTalentshowFinalized')

  calls = [call('The review is still in progress', 12, 'review', 'running', 0)]; active = true
  await state('review', 'running')
  syncing = true; await state('review', 'unknown')
  syncing = false; await state('review', 'running')
  disconnected = true; await page.locator('.nw-flow-summary').filter({ hasText: 'The connection has been lost' }).waitFor()
  await state('review', 'unknown')
  disconnected = false; await state('review', 'running')
  await choose('Choose a visualization', 'Acceptance of work B')
  await node('concept').waitFor()
  assert.equal(await page.locator('.nw-inspector').count(), 0)
  // The chapter choice is a DSH Menu; its trigger names the current value.
  assert.equal(await page.getByRole('button', { name: /^Select process chapter/ }).getAttribute('aria-label'), 'Select process chapter: all chapters')
  await state('review', '')
  report.checks.push('sync/DisconnectedRemovefalserun,Reconnectrestoreandcutbookclearemptyold chapterFestivalwithDetails')
  assert.deepEqual(report.errors, [])
  report.passed = true
} catch (error) { report.failure = String(error); await capture('archify-failure'); throw error }
finally {
  fs.writeFileSync(path.join(output, 'archify-browser-report.json'), JSON.stringify(report, null, 2))
  await browser.close()
}
