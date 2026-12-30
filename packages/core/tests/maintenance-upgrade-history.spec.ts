import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { scaffoldBookFiles } from '../src/book/scaffold'
import { prepareSkeleton, prepareVolumeLayout } from '../src/design/skeleton'
import { prepareRecentWindow } from '../src/design/volume'
import { chapterLengthIdentity, readChapterLength } from '../src/design/chapter-length'
import { writeCandidate, confirmOutline } from '../src/outline/write'
import { LocateSectionSection, UnitField } from '../src/outline/template'
import { computeMaterials } from '../src/assembly/assemble'
import { loadMaterialPackage } from '../src/assembly/read'
import { draftHashOf, reviewInputFingerprintOf, serializeReviewRecord } from '../src/evidence/record'
import { computePack } from '../src/prepare/pack'
import { archiveChapter } from '../src/commit/archive'
import { contentHash } from '../src/commit/receipt'
import { paths } from '../src/repo/paths'
import { parseDocument, serializeDocument } from '../src/repo/frontmatter'
import { serializeMachineJson } from '../src/repo/schema'
import { removeSync } from '../src/repo/remove'
import { scanChapter } from '../src/derive/scan'
import { rebuildResume } from '../src/recovery'
import { previewBookUpgrade } from '../src/maintenance/upgrade-plan'
import { applyBookUpgrade, previewBookUpgradeResume, resumeBookUpgrade } from '../src/maintenance/upgrade'
import { inspectBookDocuments } from '../src/maintenance/inspection'
import { inspectChapterOpening } from '../src/maintenance/opening'
import { createReadonlyBookSnapshot } from '../src/maintenance/snapshot'
import { readUpgradeReceipt, upgradeReceiptPath, upgradeCommitted } from '../src/maintenance/upgrade-receipt'

const temp = fs.realpathSync.native(os.tmpdir())
const roots: string[] = []
const bookId = 'upgrade-history-fixture'
const key = { Volume: 1, Chapter: 1, ChapterName: 'ferry' }
const source = 'world book/Profile/Lin Zhou.md'
const materialDir = paths.MaterialPackageCatalog(key.Volume, key.ChapterName)
const materialManifest = `${materialDir}/Material list.json`
const excerptPath = `${materialDir}/supplement/history-source.md`
const reviewPath = `Draft area/review/volume01-${key.ChapterName}.json`
const packDir = paths.PendingPackageCatalog(key.Volume, key.ChapterName)
const packManifest = `${packDir}/Checklist.json`
const fixtures = fileURLToPath(new URL('./fixtures/maintenance-upgrade/', import.meta.url))
const historicalWorldbook = fs.readFileSync(path.join(fixtures, 'historical-worldbook.md'), 'utf8')
const concept = { Status: 'Confirmed' as const, CoreIdeas: 'Ferry passengers looking for old tickets.', SubjectMatterAndTargetReaders: 'Fantasy stories for adult readers.' }

function root(): string {
  const value = fs.mkdtempSync(path.join(temp, 'upgrade-history-'))
  roots.push(value)
  return value
}
afterEach(() => {
  for (const value of roots.splice(0).reverse()) {
    if (path.dirname(value) !== temp || !path.basename(value).startsWith('upgrade-history-')) throw new Error('Unsafe fixture cleanup')
    removeSync(value)
  }
})
const read = (value: string, relative: string): string => fs.readFileSync(path.join(value, relative), 'utf8')
function put(value: string, relative: string, text: string): void {
  const target = path.join(value, relative)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, text)
}
const git = (value: string, ...args: string[]): string => execFileSync('git', args, {
  cwd: value, windowsHide: true, encoding: 'utf8', env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
}).trim()
function gitConfig(value: string): void {
  git(value, 'config', 'user.name', 'Fixture')
  git(value, 'config', 'user.email', 'fixture@example.invalid')
  git(value, 'config', 'commit.gpgsign', 'false')
  git(value, 'config', 'core.autocrlf', 'false')
  git(value, 'config', 'core.hooksPath', '.git/hooks')
}
function initializeGit(value: string): void {
  git(value, 'init', '--quiet'); gitConfig(value)
  git(value, 'add', '.'); git(value, 'commit', '--quiet', '-m', 'vol: historical fixture')
}
function scaffold(value: string): void {
  scaffoldBookFiles(value, concept, { bookId })
  put(value, paths.Contract(), read(value, paths.Contract()).replace('Bookstore format version: 1\n', ''))
  put(value, source, historicalWorldbook)
}
function simpleBook(): string {
  const value = root(); scaffold(value); initializeGit(value); return value
}
function hook(value: string, body: string): void {
  put(value, '.git/hooks/pre-commit', `#!/bin/sh\n${body}\n`)
  if (process.platform !== 'win32') fs.chmodSync(path.join(value, '.git/hooks/pre-commit'), 0o755)
}
function saved(value: string, names: readonly string[]): Readonly<Record<string, string>> {
  return Object.fromEntries(names.map(name => [name, read(value, name)]))
}
function allBytes(value: string): Readonly<Record<string, string>> {
  const result: Record<string, string> = {}
  const visit = (directory: string): void => {
    for (const entry of fs.readdirSync(path.join(value, directory), { withFileTypes: true })) {
      const relative = directory ? `${directory}/${entry.name}` : entry.name
      if (entry.isDirectory()) { result[`${relative}/`] = ''; visit(relative) }
      else result[relative] = contentHash(fs.readFileSync(path.join(value, relative)))
    }
  }
  visit(''); return result
}
function ready(value: string) {
  const preview = previewBookUpgrade(value)
  expect(preview.state, JSON.stringify(preview.issues)).toBe('ready')
  expect(preview.fingerprint).toMatch(/^[a-f0-9]{64}$/)
  return { ...preview, fingerprint: preview.fingerprint! }
}
function apply(value: string, fingerprint: string) { return applyBookUpgrade(value, { bookId, fingerprint }) }
function resume(value: string, operationId: string) {
  const preview = previewBookUpgradeResume(value, operationId)
  expect(preview.ok, preview.reason).toBe(true)
  return resumeBookUpgrade(value, { bookId, operationId, fingerprint: preview.fingerprint! })
}

/** Actual material, preparation and archive producers; review evidence uses its canonical serializer. */
function archivedBook(): string {
  const value = root(); scaffold(value)
  for (const op of [prepareSkeleton(value, '# Story skeleton\n## core proposition [Tentative〕\nlooking formemory.\n'),
    prepareVolumeLayout(value, '# Volume layout\n## story stage assignment [Confirmed〕\n- volume01 [Confirmed〕\n'),
    prepareRecentWindow(1, [{ Name_2: key.ChapterName, Status: 'Confirmed' }])]) put(value, op.relPath, op.content)
  const outline = ['# Chapter details', '## positioning segment', ...LocateSectionSection.flatMap(name => [`### ${name}`, name === 'Chapter function' ? 'Check ferry tickets.\n- [soft〕gentleNarrate.' : 'The premise of this chapter has been checked.']),
    '## Detailed outline section', '### unit 1', ...UnitField.map(name => `- ${name}: Visitors check their tickets at the ferry port.`)].join('\n')
  writeCandidate(value, { ...key, SourceCited: ['Source:Dialogue and co-creation'], body: outline })
  const confirmed = confirmOutline(value, key)
  expect(confirmed, JSON.stringify(confirmed)).toMatchObject({ ok: true })
  const draftPath = `${paths.DraftDirectory(key.Volume, key.ChapterName)}/manuscript1.md`
  put(value, draftPath, serializeDocument({ Identity: key, Role: 'ManuscriptToBeReviewed', Selected: true, Version: 1 }, 'The visitor found the old ticket at the ferry.'))
  const materials = computeMaterials(value, { ...key, PreviewOnly: true, SupplementaryOperations: [{
    Operation: 'settings', No: 'history-source', Title: 'Character old source', Reason_2: 'Keep the original text selected by the author of this chapter', Nature: 'OriginalText',
    Source_2: { Domain: 'book', Path: source, SetOff: 12, FinalTrip: 12 },
  }] })
  expect(materials.ok, JSON.stringify(materials.gaps)).toBe(true)
  for (const op of materials.File ?? []) put(value, op.relPath, op.content)
  const draft = parseDocument(read(value, draftPath))
  if (!draft.ok) throw new Error(draft.detail)
  put(value, reviewPath, serializeReviewRecord({ schemaVersion: 1, Complete: true, Question: [], Module: { FixtureAudit: { Complete: true, Failed: false } },
    ReviewHash: draftHashOf(draft.data.body),
    ReadingFingerprints: reviewInputFingerprintOf({ Text_2: draft.data.body, DetailedOutline: read(value, paths.ConfirmDetails(key.Volume, key.Chapter, key.ChapterName)),
      MaterialList: loadMaterialPackage(value, key).ReviewMaterialIdentification, ChapterLength: chapterLengthIdentity(readChapterLength(value)) }),
  }))
  const pack = computePack(value, key, { ChapterSummary: 'The visitor retrieves the ticket and leaves it at the ferry.' })
  expect(pack.ok, pack.reason).toBe(true)
  for (const op of pack.File ?? []) put(value, op.relPath, op.content)
  put(value, packManifest, serializeMachineJson({ ...JSON.parse(read(value, packManifest)), Ruling: 'Approved' }, 1))
  initializeGit(value)
  const archived = archiveChapter({ bookRoot: value, packageDir: packDir, summary: 'Maintain a composite archive of supplementary sources', settlement: { Chapter_2: key, Approve: true, RecordOfDecision: 'Synthetic Fixture Author Approval' } })
  expect(archived, JSON.stringify(archived)).toMatchObject({ ok: true })
  expect(git(value, 'status', '--porcelain')).toBe('')
  const opening = inspectChapterOpening(value)
  expect(opening.Status, JSON.stringify(opening)).toBe('Boundaries checked')
  expect(scanChapter(value, key).AuditEvidenceExpired).toBe(false)
  return value
}

const evidencePaths = [excerptPath, materialManifest, reviewPath, packManifest]

describe('whole-source upgrade with retained historical evidence', { timeout: 120_000 }, () => {
  it('upgrades an archived book while preserving excerpts, hashes and author decisions and exposing real reader staleness', () => {
    const value = archivedBook(), evidence = saved(value, evidencePaths)
    const plan = ready(value)
    expect(plan.inspectionAfter?.Question).toEqual([expect.objectContaining({ Code: 'EVIDENCE_STALE', Path: excerptPath })])
    expect(plan.effects.map(effect => effect.path)).toEqual(expect.arrayContaining(evidencePaths))
    expect(plan.inspectionAfter?.Conclusion).toBe('Need processing')
    expect(plan.inspectionBefore?.Question.some(issue => issue.Code === 'EVIDENCE_STALE')).toBe(false)
    expect(plan.expectedStaleIssues).toEqual(plan.inspectionAfter?.Question)
    expect(plan.issues).toEqual([])
    const result = apply(value, plan.fingerprint)
    expect(result, JSON.stringify(result)).toMatchObject({ ok: true, state: 'committed', effects: plan.effects })
    expect(saved(value, evidencePaths)).toEqual(evidence)
    for (const change of plan.changes) expect(read(value, change.relPath)).toBe(change.after)
    expect(git(value, 'status', '--porcelain')).toBe('')
    expect(inspectChapterOpening(value).Status).toBe('Boundaries checked')
    expect(inspectBookDocuments(value).Question).toEqual([expect.objectContaining({ Code: 'EVIDENCE_STALE', Path: excerptPath })])
    const materials = loadMaterialPackage(value, key)
    expect(materials.Question.join(' ')).toContain('Supplementary source has expired')
    const recovery = rebuildResume(value, key)
    expect(recovery.facts).toMatchObject({ MaterialPackageStatus: 'Expired', AuditEvidenceExpired: true, ReviewCompleted: false, Ruling: 'Approved' })
    expect(recovery.injection.MaterialSection['Material read warning']).toContain('Supplementary source has expired')
    expect(saved(value, evidencePaths)).toEqual(evidence)
  })

  it('persists the same effects across Git failure, rejects a copied same-id receipt, then resumes without refreshing history', () => {
    const value = archivedBook(), evidence = saved(value, evidencePaths), plan = ready(value)
    hook(value, 'exit 1')
    expect(apply(value, plan.fingerprint)).toMatchObject({ ok: false, state: 'written-pending-commit' })
    const receipt = readUpgradeReceipt(createReadonlyBookSnapshot(value), plan.fingerprint)!
    expect(receipt.effects).toEqual(plan.effects)
    const copy = root(); fs.cpSync(value, copy, { recursive: true })
    const copied = allBytes(copy)
    expect(previewBookUpgradeResume(copy, plan.fingerprint)).toMatchObject({ ok: false, state: 'blocked' })
    expect(allBytes(copy)).toEqual(copied)
    fs.unlinkSync(path.join(value, '.git/hooks/pre-commit'))
    const continuation = previewBookUpgradeResume(value, plan.fingerprint)
    expect(continuation).toMatchObject({ ok: true, state: 'pending-commit', effects: plan.effects })
    expect(resume(value, plan.fingerprint)).toMatchObject({ ok: true, state: 'committed', effects: plan.effects })
    expect(saved(value, evidencePaths)).toEqual(evidence)
    const completed = git(value, 'rev-parse', 'HEAD')
    expect(resume(value, plan.fingerprint)).toMatchObject({ ok: true, state: 'already-committed', effects: plan.effects })
    expect(git(value, 'rev-parse', 'HEAD')).toBe(completed)
    expect(rebuildResume(value, key).facts.AuditEvidenceExpired).toBe(true)
  })

  it('never waives preexisting stale sources, damaged excerpts or out-of-scope supplemental sources', () => {
    for (const kind of ['preexisting', 'damaged', 'external']) {
      const value = archivedBook()
      if (kind === 'preexisting') {
        put(value, source, read(value, source) + '\nAuthorafterComeAppend.\n')
        git(value, 'add', source); git(value, 'commit', '--quiet', '-m', 'fix: fixture later source')
      } else if (kind === 'damaged') put(value, excerptPath, read(value, excerptPath) + 'The attachment was later modified.')
      else {
        const manifest = JSON.parse(read(value, materialManifest))
        const row = manifest.Segment.find((item: { Type?: string }) => item.Type === 'Supplement')
        row.SourceSnapshot.Domain = 'study room'
        row.Source_2 = [`study room/${source}:12-12`]
        put(value, materialManifest, JSON.stringify(manifest))
      }
      const before = allBytes(value), preview = previewBookUpgrade(value)
      expect(preview.state, `${kind}: ${JSON.stringify(preview.issues)}`).toBe('blocked')
      expect(preview.fingerprint).toBeUndefined()
      expect(allBytes(value)).toEqual(before)
    }
  })

  it('upgrades a fresh local clone whose ignored draft directory never existed', () => {
    const original = simpleBook(), cloned = root()
    execFileSync('git', ['-c', 'core.autocrlf=false', 'clone', '--quiet', '--no-hardlinks', '--config', 'core.autocrlf=false', original, cloned], { windowsHide: true, encoding: 'utf8' })
    gitConfig(cloned)
    expect(fs.existsSync(path.join(cloned, 'DraftArea'))).toBe(false)
    const plan = ready(cloned)
    expect(apply(cloned, plan.fingerprint)).toMatchObject({ ok: true, state: 'committed' })
    expect(fs.existsSync(path.join(cloned, upgradeReceiptPath(plan.fingerprint)))).toBe(true)
    expect(git(cloned, 'status', '--porcelain')).toBe('')
    expect(resume(cloned, plan.fingerprint)).toMatchObject({ ok: true, state: 'already-committed' })
  })

  it('does not mistake separately committed subsets for one approved maintenance commit', () => {
    const value = simpleBook(), plan = ready(value)
    expect(plan.changes.length).toBeGreaterThan(1)
    hook(value, 'exit 1')
    expect(apply(value, plan.fingerprint)).toMatchObject({ ok: false, state: 'written-pending-commit' })
    fs.unlinkSync(path.join(value, '.git/hooks/pre-commit'))
    const [first, ...rest] = plan.changes.map(change => change.relPath)
    git(value, 'commit', '--only', '--quiet', '-m', 'fix: fixture partial one', '--', first!)
    git(value, 'commit', '--only', '--quiet', '-m', 'fix: fixture partial two', '--', ...rest)
    const head = git(value, 'rev-parse', 'HEAD'), bytes = saved(value, plan.changes.map(change => change.relPath))
    const receipt = readUpgradeReceipt(createReadonlyBookSnapshot(value), plan.fingerprint)!
    expect(upgradeCommitted(value, receipt)).toBeUndefined()
    expect(previewBookUpgradeResume(value, plan.fingerprint).state).not.toBe('committed')
    expect(resume(value, plan.fingerprint).ok).toBe(false)
    expect(git(value, 'rev-parse', 'HEAD')).toBe(head)
    expect(saved(value, plan.changes.map(change => change.relPath))).toEqual(bytes)
  })

  it('reports an unverified result when a commit hook modifies another source after the approved transaction', () => {
    const value = simpleBook(), plan = ready(value), unrelated = paths.StorySkeleton()
    hook(value, `printf '\\nfixture hook source change\\n' >> '${unrelated}'`)
    const result = apply(value, plan.fingerprint)
    expect(result, JSON.stringify(result)).toMatchObject({ ok: false, state: 'written-pending-commit', code: 'UPGRADE_COMMIT_UNVERIFIED' })
    expect(read(value, unrelated)).toContain('fixture hook source change')
    for (const change of plan.changes) expect(read(value, change.relPath)).toBe(change.after)
    expect(git(value, 'status', '--porcelain')).not.toBe('')
  })
})
