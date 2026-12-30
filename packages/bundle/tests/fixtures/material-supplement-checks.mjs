import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

export async function checkMaterialSupplements({ root, workspace, main, execute, check, report, withTurn }) {
  const core = await import(pathToFileURL(path.join(root, 'native-write-core.mjs')).href)
  await check('Supplement the original text preview save, resume review and source change invalidation', async () => {
    const book = path.join(workspace, 'Material replenishment acceptance letter')
    const key = { Volume: 1, Chapter: 3, ChapterName: 'Chapter3' }
    core.makeFixtureBook(book, 3, { WritingAChapter: [key.Chapter] })
    const put = (target, text) => { fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, text) }
    const contract = path.join(book, 'work contract/contract.md')
    fs.writeFileSync(contract, fs.readFileSync(contract, 'utf8').replace('---', '---\nbookid: supplement-book'))
    put(path.join(book, 'outline/Volume planning/volume01/outline.md'), '# outline\n\n' + ['narrative structure', 'arc', 'Clues advance', 'CashOutAtTheEndOfTheRoll'].map(name => `## ${name}

Chapter3Checkcity gateclues.
`).join('\n'))
    put(path.join(book, 'Draft area/draft/volume01-Chapter3/manuscript1.md'), core.serializeDocument({ Role: 'ManuscriptToBeReviewed', Version: 1 }, 'The protagonist sees an old bronze talisman in front of the city gate.'))
    const source = path.join(workspace, 'study room/author memory/Feed decision.md')
    put(source, '# Author decides\nthis chapterReserveoldBronze TalismanOrigin,Noreveal the truthname.[host feed marker]\n')
    const operation = { Operation: 'settings', No: 'decision', Title: 'early decision', Reason_2: 'Maintain author-determined information boundaries', Nature: 'Suggestions', Source_2: { Domain: 'study room', Path: 'author memory/Feed decision.md' } }
    const call = async extra => {
      const result = await withTurn(main, () => execute(main, 'novel_assemble_materials', { bookId: 'supplement-book', ...key, ...extra }))
      assert.equal(result.isError, false, JSON.stringify(result))
      return result.value
    }
    const dir = path.join(book, 'Draft area/Material package/volume01-Chapter3')
    const preview = await call({ Mode: 'Preview', SupplementaryOperations: [operation] })
    assert.equal(preview.ok, true, JSON.stringify(preview))
    assert.equal(fs.existsSync(dir), false)
    assert.match(preview.SupplementaryPreview[0].OriginalText, /host feed marker/)
    const saveArgs = { Mode: 'save', SupplementaryOperations: preview.SupplementaryPreview.map(item => item.Operation), BillOfMaterialsHash: preview.BillOfMaterialsHash }
    const saved = await call(saveArgs)
    assert.equal(saved.ok, true, JSON.stringify(saved))
    assert.equal((await call(saveArgs)).ok, true)
    for (const material of [core.loadDraftContext(book, key).MaterialSection, core.rebuildResume(book, key).injection.MaterialSection, core.computeReview(book, key).MaterialSection]) assert.match(JSON.stringify(material), /host feed marker/)

    // Exercise the packaged thin entry and its opt-in JSON output for the review handoff.
    const cli = execFileSync(process.execPath, [path.join(root, 'skills/novel-review/scripts/Deterministic check.mjs'), '--book', book, '--volume', '1', '--Chapter', '3', '--Chapter name', 'Chapter3', '--Review materials', 'true'], { cwd: workspace, encoding: 'utf8', windowsHide: true, timeout: 30000, maxBuffer: 2 * 1024 * 1024 })
    const review = JSON.parse(cli)
    assert.equal(review.ok, true)
    assert.match(JSON.stringify(review.MaterialSection), /host feed marker/)
    assert.ok(review.WriteBackPayload.length > 0)
    assert.ok(review.WriteBackPayload.every(item => item.ReadingFingerprints === review.ReadingFingerprints && /^[a-f0-9]{64}$/.test(item.ReadingFingerprints)))
    const oldSnapshot = fs.readFileSync(path.join(dir, 'supplement/decision.md'), 'utf8')
    fs.appendFileSync(source, 'AuthornowinsupplementGot itoneArticleopinion.\n')
    const stale = await call({})
    assert.equal(stale.ok, true)
    assert.equal(stale.Status, 'Expired')
    assert.equal(fs.readFileSync(path.join(dir, 'supplement/decision.md'), 'utf8'), oldSnapshot)
    assert.equal(core.computeReview(book, key).ok, false)
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'Material list.json'), 'utf8'))
    report.materialSupplements = { previewReadOnly: true, saved: true, replayed: true, consumers: ['drafting', 'recovery', 'review', 'review-cli'], sourceDriftDetected: true, oldSnapshotPreserved: true,
      totalChars: saved.TotalWordCount,
      baseChars: manifest.Segment.filter(item => item.Type !== 'Supplement').reduce((sum, item) => sum + item.WordCount, 0),
      supplementChars: manifest.Segment.filter(item => item.Type === 'Supplement').reduce((sum, item) => sum + item.WordCount, 0),
      sourcePreviewCount: 1, externalModelTokens: null,
    }
  })
}
