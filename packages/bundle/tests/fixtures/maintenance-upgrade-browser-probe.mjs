/** Run inside ego-browser nodejs after opening and expanding the maintenance demo's native tool group. */
import fs from 'node:fs/promises'
import path from 'node:path'

const expected = {
  'Pending approval': 'attention', 'Not available for upgrade yet': 'attention', 'No upgrade required': 'success',
  'Written to be submitted': 'error', 'Upgrade submitted': 'success', 'Original submission verified': 'success',
}

export async function captureMaintenanceUpgradeCards(page, output, tone) {
  if (!path.isAbsolute(output) || !['light', 'dark'].includes(tone)) throw new Error('Supply an absolute output directory and light/dark tone')
  await fs.mkdir(output, { recursive: true })
  const cards = await page.evaluate(() => [...document.querySelectorAll('.nw-result')].map((card, index) => ({
    index, title: card.getAttribute('aria-label'), state: card.getAttribute('data-state'),
    label: card.querySelector('.nw-result-state')?.textContent?.trim(),
    summary: card.querySelector('.nw-result-summary')?.textContent?.trim(),
    expanded: card.querySelector('.nw-result-heading')?.getAttribute('aria-expanded') === 'true',
  })).filter(card => ['Preview book warehouse upgrade', 'Perform bookstore upgrade', 'Continue to upgrade the book warehouse'].includes(card.title)))
  for (const [label, state] of Object.entries(expected)) {
    const found = cards.find(card => card.label === label)
    if (!found || found.state !== state) throw new Error(`Actual maintenance card missing or wrong state: ${label} / ${state}; observed ${JSON.stringify(cards)}`)
  }
  const screenshots = []
  for (const label of Object.keys(expected)) {
    const card = cards.find(item => item.label === label)
    const selector = `loc=css:.nw-result-heading >> nth=${card.index}`
    if (card.expanded) {
      await page.click(selector, { label: 'Positioning maintenance result card' })
      await page.click(selector, { label: 'Expand maintenance score card' })
    } else await page.click(selector, { label: 'Expand maintenance score card' })
    const file = path.join(output, `${tone}-${label}.png`)
    await page.screenshot({ path: file })
    screenshots.push(file)
  }
  const overflow = await page.evaluate(() => [...document.querySelectorAll('.nw-result')]
    .filter(card => ['Preview book warehouse upgrade', 'Perform bookstore upgrade', 'Continue to upgrade the book warehouse'].includes(card.getAttribute('aria-label')))
    .filter(card => card.scrollWidth > card.clientWidth + 2).map(card => card.getAttribute('aria-label')))
  if (overflow.length) throw new Error(`Maintenance cards overflow horizontally: ${overflow.join(', ')}`)
  const report = { ok: true, tone, cards, screenshots, noHorizontalOverflow: true, renderedStates: Object.keys(expected), notRendered: ['recovered'], note: 'The status and text of the recovery card are covered by unit tests; this demonstration does not interrupt the process and does not falsify the recovery results.' }
  await fs.writeFile(path.join(output, `${tone}-report.json`), JSON.stringify(report, null, 2) + '\n')
  return report
}
