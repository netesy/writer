/** Synthetic files and deterministic model calls; tools, Session and UI remain real. */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export function prepareResultCardDemo(root) {
  const book = path.join(root, 'Acceptance of work A')
  const target = path.join(root, 'Demo export')
  const script = process.env.WEBNOVEL_TEST_PACKAGE
    ? path.join(process.env.WEBNOVEL_TEST_PACKAGE, 'skills/novel-export/scripts/minimal export.mjs')
    : fileURLToPath(new URL('../../skills/novel-export/scripts/minimal export.mjs', import.meta.url))
  const run = (...args) => JSON.parse(execFileSync(process.execPath, [script, '--book', book, ...args], { encoding: 'utf8', windowsHide: true }))
  const computed = run()
  if (!computed.ok) throw new Error(JSON.stringify(computed.gaps))
  if (!fs.existsSync(target)) {
    const report = run('--target', target)
    if (!report.ok) throw new Error(JSON.stringify(report))
    fs.mkdirSync(target)
    for (const file of report.File) fs.writeFileSync(path.join(target, file.Name_2), file.content, { flag: 'wx' })
  }
  const verification = run('--target', target, '--Verify', 'true')
  if (!verification.ok) throw new Error(JSON.stringify(verification))
  return [
    ['novel_select_book', { bookId: 'acceptance-a' }],
    ['novel_get_book_progress', { bookId: 'acceptance-a' }],
    ['novel_get_story_status', { bookId: 'non-existent book' }],
    ['present', { files: [
      { path: path.join(book, 'Draft area/draft/volume01-Letter/manuscript1.md'), description: 'Presentation draft · Letter' },
      { path: path.join(target, computed.CollectionFile), description: 'Demo work · Verified and finalized collection' },
      { path: path.join(target, computed.ManifestFile), description: 'Demo work · Source and version list' },
    ] }],
  ]
}

export function* demoToolChunks(index, entry) {
  const [name, args] = entry
  const id = `writing-ui-demo-${index}`
  const raw = JSON.stringify(args)
  yield { type: 'block-start', index: 0, blockType: 'tool-call' }
  yield { type: 'tool-call-delta', index: 0, id, name, argumentsDelta: raw }
  yield { type: 'block-end', index: 0, block: { type: 'tool-call', id, name, arguments: raw } }
  yield { type: 'finish', reason: { kind: 'tool-calls' } }
}
