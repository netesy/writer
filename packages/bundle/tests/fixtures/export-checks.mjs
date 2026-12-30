import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'

const sha256 = (text) => createHash('sha256').update(text).digest('hex')

export async function checkMinimalExport({ root, workspace, check, report }) {
  const core = await import(pathToFileURL(path.join(root, 'native-write-core.mjs')).href)
  await check('Minimum export collection list, scope conflicts and determined reruns', async () => {
    const book = path.join(workspace, 'Export acceptance letter')
    core.makeFixtureBook(book, 3, { NumberOfChaptersPerVolume: 2 })
    const snapshot = () => {
      const out = {}
      const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const abs = path.join(dir, entry.name)
          if (entry.isDirectory()) walk(abs)
          else out[abs] = sha256(fs.readFileSync(abs))
        }
      }
      walk(book)
      return out
    }
    const before = snapshot()
    // Exercise the standalone CLI built beside the Host fixture.
    const script = path.join(root, 'skills/novel-export/scripts/minimal export.mjs')
    const run = (args, options = {}) => execFileSync(process.execPath, [script, '--book', book, ...args], { cwd: workspace, encoding: 'utf8', windowsHide: true, timeout: 30000, maxBuffer: 5 * 1024 * 1024, ...options })

    const whole = JSON.parse(run([]))
    assert.equal(whole.ok, true)
    assert.equal(whole.ChapterNumber_2, 3)
    assert.equal(whole.BookTitle, 'Export acceptance letter')
    assert.deepEqual(whole.File.map((f) => f.Name_2), ['Export acceptance letter-Finalized collection.md', 'Export acceptance letter-source list.md'])
    const compendium = whole.File[0].content
    const manifest = whole.File[1].content
    assert.deepEqual([...compendium.matchAll(/^### No\.(\d{4})Chapter /gm)].map((m) => m[1]), ['0001', '0002', '0003'])
    assert.deepEqual([...compendium.matchAll(/^## volume(\d+)$/gm)].map((m) => m[1]), ['01', '02'])
    assert.ok(!compendium.includes('Status: Finalized'))
    for (const entry of whole.ChapterList) {
      const source = fs.readFileSync(path.join(book, entry.RelativePath), 'utf8')
      const parsed = core.parseDocument(source)
      assert.equal(parsed.ok, true)
      assert.ok(compendium.includes(parsed.data.body.replace(/\n+$/, '')), entry.RelativePath)
      assert.equal(entry.ContentHash, sha256(source))
      assert.ok(manifest.includes(`${entry.RelativePath} | ${entry.Version} | ${entry.ContentHash}`))
    }
    assert.ok(manifest.includes(`Collection SHA-256:${whole.CollectionHash}`))
    assert.equal(sha256(compendium), whole.CollectionHash)

    const scoped = JSON.parse(run(['--volume', '2']))
    assert.deepEqual(scoped.ChapterList.map((c) => c.Chapter), [3])
    assert.throws(() => run(['--volume', '9'], { stdio: 'pipe' }), /exit code 1|Command failed/)
    const rerun = JSON.parse(run([]))
    assert.equal(rerun.CollectionHash, whole.CollectionHash)
    assert.equal(rerun.File[1].content, manifest)
    assert.equal(rerun.File[0].content, compendium)

    const target = path.join(workspace, 'Read through export')
    const withTarget = JSON.parse(run(['--target', target]))
    assert.equal(withTarget.Target.ok, true)
    assert.equal(withTarget.Target.AlreadyExists, false)
    assert.ok(!fs.existsSync(target))
    assert.throws(() => run(['--target', path.join(book, 'Finalize')], { stdio: 'pipe' }))

    // Author-confirmed write: compendium first, manifest last; rerun verifies hash.
    fs.mkdirSync(target)
    fs.writeFileSync(path.join(target, whole.CollectionFile), compendium)
    fs.writeFileSync(path.join(target, whole.ManifestFile), manifest)
    assert.throws(() => run(['--target', target], { stdio: 'pipe' }))
    const verify = JSON.parse(run(['--target', target, '--Verify', 'true']))
    assert.equal(verify.ok, true)
    assert.equal(verify.Verify.ok, true)
    assert.ok(verify.Verify.File.every(file => file.ActualHash === file.ExpectedHash))
    assert.equal(verify.CollectionHash, whole.CollectionHash)
    assert.deepEqual(verify.Target.Conflict, [whole.CollectionFile, whole.ManifestFile])
    fs.writeFileSync(path.join(target, whole.CollectionFile), 'Truncated temporary copy')
    assert.throws(() => run(['--target', target, '--Verify', 'true'], { stdio: 'pipe' }))
    fs.writeFileSync(path.join(target, whole.CollectionFile), compendium)
    fs.unlinkSync(path.join(target, whole.ManifestFile))
    assert.throws(() => run(['--target', target, '--Verify', 'true'], { stdio: 'pipe' }))
    fs.writeFileSync(path.join(target, whole.ManifestFile), manifest)
    for (const flag of ['--volume', '--Start a chapter', '--stop chapter', '--target', '--Verify']) {
      assert.throws(() => run([flag], { stdio: 'pipe' }))
    }
    assert.throws(() => run(['--stop chapter', '--volume', '1'], { stdio: 'pipe' }))

    const after = snapshot()
    assert.deepEqual(after, before)
    report.minimalExport = {
      chapters: whole.ChapterNumber_2, volumes: 2, totalChars: whole.TotalWordCount, compendiumBytes: Buffer.byteLength(compendium),
      manifestListed: true, deterministicRerun: true, targetChecks: true, bookUnchanged: true, externalModelTokens: null,
    }
  })
}
