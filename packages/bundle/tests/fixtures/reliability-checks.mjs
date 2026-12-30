import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export async function checkReliability({ root, book, main, ctx, service, execute, git, check, report, withTurn }) {
  const core = await import(pathToFileURL(path.join(root, 'native-write-core.mjs')).href)
  const key = { Volume: 9, Chapter: 9001, ChapterName: 'reliability sample' }
  const args = { bookId: 'loader-book', ...key }
  const put = (rel, text) => { fs.mkdirSync(path.dirname(path.join(book, rel)), { recursive: true }); fs.writeFileSync(path.join(book, rel), text) }
  const read = rel => fs.readFileSync(path.join(book, rel), 'utf8')
  const call = async (name, arguments_) => {
    const result = await withTurn(main, () => execute(main, name, arguments_))
    assert.equal(result.isError, false, JSON.stringify(result))
    return result.value
  }
  await check('Pure disposal retains evidence, rejects old records and allows upstream retention', async () => {
    const recordRel = 'Draft area/review/volume09-reliability sample.json'
    put('Draft area/draft/volume09-reliability sample/manuscript1.md', core.serializeDocument({ Role: 'ManuscriptToBeReviewed', Version: 1 }, 'English manuscript awaiting review.'))
    core.writeReviewRecord(book, key, {
      schemaVersion: 1, Complete: true, ReviewHash: 'a'.repeat(64), ReadingFingerprints: 'b'.repeat(64), Module: { SetupCheck: { Complete: true, Failed: false } },
      Question: Array.from({ length: 21 }, (_, i) => core.normalizeFinding({ DiscoveryNumber: `reliable-${i}`, ModuleName: 'SetupCheck', ProblemStatement: `English records${i}`, EvidenceLocation: `No.${i}Segment`, ScopeOfInfluence: i === 0 ? 'WorldBook' : 'Text_2', DispositionStatus: 'Pending' })),
    })
    const before = JSON.parse(read(recordRel))
    const beforeHead = git('rev-parse', 'HEAD')
    const status = await call('novel_get_story_status', { bookId: 'loader-book' })
    const hash = status.chapters.find(chapter => chapter.key.ChapterName === key.ChapterName).AuditRecordHash
    assert.equal(hash, core.reviewRecordHashOf(read(recordRel)))
    const result = await call('novel_apply_revision_batch', { ...args, AuditRecordHash: hash, Dispose: [{ DiscoveryNumber: 'reliable-0', Dispose: 'Author reserved', ChangeDescription: 'No change to the upstream this time' }] })
    assert.equal(result.ok, true)
    assert.equal(result.AuditRecordHash, core.reviewRecordHashOf(read(recordRel)))
    const after = JSON.parse(read(recordRel))
    assert.equal(after.ReviewHash, before.ReviewHash)
    assert.equal(after.ReadingFingerprints, before.ReadingFingerprints)
    assert.deepEqual(after.Question.slice(1), before.Question.slice(1))
    assert.deepEqual(after.Module, before.Module)
    assert.equal(git('rev-parse', 'HEAD'), beforeHead)
    const saved = read(recordRel)
    const conflict = await call('novel_apply_revision', { ...args, AuditRecordHash: hash, DiscoveryNumber: 'reliable-1', Dispose: 'Dismissed' })
    assert.equal(conflict.ok, false)
    assert.match(conflict.reason, /changed/)
    const halfPatch = await call('novel_apply_revision', { ...args, DiscoveryNumber: 'reliable-1', Dispose: 'Resolved', PatchOldArticle: 'English' })
    assert.equal(halfPatch.ok, false)
    assert.match(halfPatch.reason, /in pairs/)
    assert.equal(read(recordRel), saved)
    report.dispositionReliability = { findings: 21, sourceUnchanged: true, fingerprintsPreserved: true, staleRejected: true, partialPatchRejected: true }
  })

  await check('Current host English candidate generation editing confirmation and failure recovery', async () => {
    const candidate = 'Draft area/Chapter details/volume09-reliability sample.md'
    put('outline/Volume planning/volume09/recent window.md', '# recent window\n\n- reliability sample [Confirmed〕\n')
    const unit = i => `### unit ${i}\n${core.UnitField.map(field => `- ${field}: English No.${i}item,"quotation marks",brokenNo.--😀 é A1.`).join('\n')}`
    const body = `# Chapter details

## positioning segment
${core.LocateSectionSection.map(name => `### ${name}\n${name === 'Chapter function' ? '- [Hard〕' : ''}The protagonist arrives at the city gate and checks the front.`).join('\n\n')}

## Detailed outline section

${Array.from({ length: 12 }, (_, i) => unit(i + 1)).join('\n\n')}\n`
    const createArgs = { bookId: 'loader-book', Volume: 9, ChapterName: key.ChapterName, Text_2: body, SourceCited: ['work contract/contract.md@1'] }
    assert.equal((await call('novel_new_outline_draft', createArgs)).ok, true)
    const initial = read(candidate)
    assert.equal(core.parseDocument(initial).data.body.trim(), body.trim())
    const file_path = path.join(book, candidate)
    assert.equal((await execute(main, 'read', { file_path })).isError, false)
    const off = ctx.on('approval/request', async () => 'allowed-once')
    const editSizes = []
    let expected = initial
    try {
      for (let i = 1; i <= 5; i++) {
        const old_string = unit(i)
        const new_string = unit(i).replaceAll('Check', 'Review').replaceAll('English No.', 'English revised version')
        const editArgs = { file_path, old_string, new_string }
        const edited = await withTurn(main, () => execute(main, 'edit', editArgs))
        assert.equal(edited.isError, false, JSON.stringify({ step: i, file_path, error: edited.error, content: edited.content }))
        expected = expected.replace(old_string, new_string)
        assert.equal(read(candidate), expected)
        editSizes.push(Buffer.byteLength(JSON.stringify(editArgs)))
      }
      const beforeFailure = read(candidate)
      const failed = await withTurn(main, () => execute(main, 'edit', { file_path, old_string: 'A whole paragraph of English that does not exist', new_string: 'Not writable' }))
      assert.equal(failed.isError, true)
      assert.equal(read(candidate), beforeFailure)
      assert.equal((await execute(main, 'read', { file_path })).isError, false)
      const correction = await withTurn(main, () => execute(main, 'edit', { file_path, old_string: unit(6), new_string: unit(6).replaceAll('English No.', 'English Rereading Chapter') }))
      assert.equal(correction.isError, false, JSON.stringify({ file_path, error: correction.error, content: correction.content }))
      expected = expected.replace(unit(6), unit(6).replaceAll('English No.', 'English Rereading Chapter'))
      assert.equal(read(candidate), expected)
      const confirmArgs = { ...args, summary: 'Reliability Candidate Confirmation' }
      const confirmation = await call('novel_confirm_outline', confirmArgs)
      assert.equal(confirmation.ok, true, JSON.stringify(confirmation))
      assert.equal(fs.existsSync(file_path), false)
      const confirmed = read('outline/Volume planning/volume09/Chapter details/9001-reliability sample.md')
      assert.equal(core.parseDocument(confirmed).data.body.trim(), core.parseDocument(expected).data.body.trim())
      assert.match(git('log', '-1', '--format=%s'), /^design\(ch9001\):/)
      report.englishRoundtrip = { generatedBytes: Buffer.byteLength(body), creationPayloadBytes: Buffer.byteLength(JSON.stringify(createArgs)), maximumEditPayloadBytes: Math.max(...editSizes), confirmationPayloadBytes: Buffer.byteLength(JSON.stringify(confirmArgs)), edits: 6, byteExact: true, failedEditUnchanged: true, backendGeneration: 'not covered by this deterministic Loader test' }
    } finally { off() }
  })
}
