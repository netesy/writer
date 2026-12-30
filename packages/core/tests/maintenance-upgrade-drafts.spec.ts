import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'
import { scaffoldBookFiles } from '../src/book/scaffold'
import { paths } from '../src/repo/paths'
import { parseDocument, serializeDocument } from '../src/repo/frontmatter'
import { removeSync } from '../src/repo/remove'
import { LocateSectionSection, UnitField } from '../src/outline/template'
import { planDraftIdentity } from '../src/maintenance/upgrade-rule-draft'
import { previewBookUpgrade } from '../src/maintenance/upgrade-plan'
import { applyBookUpgrade, previewBookUpgradeResume, resumeBookUpgrade } from '../src/maintenance/upgrade'
import { inspectBookDocuments } from '../src/maintenance/inspection'
import { inspectChapterOpening } from '../src/maintenance/opening'
import { confirmDraftRetention, previewDraftRetention } from '../src/maintenance/draft-retention'
import { writeFileAtomic } from '../src/repo/atomic'
import { readUpgradeReceipt, upgradeReceiptPath, upgradeCommitted, serializeUpgradeReceipt, parseUpgradeReceipt } from '../src/maintenance/upgrade-receipt'
import { createReadonlyBookSnapshot } from '../src/maintenance/snapshot'
import { assembleMaterials, computeMaterials } from '../src/assembly'
import { rebuildResume } from '../src/recovery'

const key = { Volume: 1, Chapter: 5, ChapterName: 'Letter from the ferry' }
const draft = 'Draft area/draft/volume01-Letter from the ferry/manuscript8.md'
const outline = paths.ConfirmDetails(1, 5, key.ChapterName)
const oldText = '﻿---\r\nidentity: "volume01-Letter from the ferry" # Original remarks\r\nversion: 8\r\nparent version: 7\r\nrole: Manuscript to be reviewed\r\nselected: true\r\nAuthor extension: Reserve\r\n---\r\n# Letter from the ferry\r\n\r\n  original manuscriptunchanged.  \r\nidentity:TextSample\r\n'
const outlineText = serializeDocument({ Identity: key, Status: 'Confirmed', Version: 2 }, ['# Chapter details', '## positioning segment', ...LocateSectionSection.flatMap(name => [`### ${name}`, 'Synthesize the confirmation content.']), '## Detailed outline section', '### unit 1', ...UnitField.map(name => `- ${name}: Synthesize the confirmation content.`)].join('\n'))
let root: string | undefined
afterEach(() => {
  if (root) {
    if (path.dirname(root) !== fs.realpathSync.native(os.tmpdir()) || !path.basename(root).startsWith('upgrade-drafts-')) throw new Error('Unsafe fixture cleanup')
    removeSync(root)
  }
  root = undefined
})
const put = (file: string, text: string) => { const full = path.join(root!, file); fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, text) }
const read = (file: string) => fs.readFileSync(path.join(root!, file), 'utf8')
const git = (...args: string[]) => execFileSync('git', ['--no-optional-locks', ...args], { cwd: root, windowsHide: true, encoding: 'utf8' }).trim()
const plan = () => { const value = previewBookUpgrade(root!); expect(value.state, JSON.stringify(value.issues)).toBe('ready'); return value }
const apply = (fingerprint: string) => applyBookUpgrade(root!, { bookId: 'draft-transition', fingerprint })
function init(markerMissing = true): void {
  root = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'upgrade-drafts-'))
  scaffoldBookFiles(root, { Status: 'Confirmed', CoreIdeas: 'Synthetic old manuscript migration.', SubjectMatterAndTargetReaders: 'test' }, { bookId: 'draft-transition' })
  put(outline, outlineText); put(draft, oldText)
  if (markerMissing) put(paths.Contract(), read(paths.Contract()).replace('Bookstore format version: 1\n', ''))
  git('init', '--quiet'); git('config', 'user.name', 'Fixture'); git('config', 'user.email', 'fixture@example.invalid')
  git('config', 'commit.gpgsign', 'false'); git('config', 'core.autocrlf', 'false'); git('config', 'core.hooksPath', '.git/hooks')
  git('add', '.'); git('commit', '--quiet', '-m', 'fixture: paused chapter')
}

describe('C7 conservative draft identity mapping', () => {
  it('replaces only the YAML scalar with a proved chapter identity and preserves BOM/CRLF/comment/body', () => {
    const change = planDraftIdentity(draft, oldText, new Map([[outline, outlineText]]))!
    expect(change.rules).toEqual(['C7-v1'])
    expect(change.after).toBe(oldText.replace('"volume01-Letter from the ferry"', '{ volume: 1, Chapter: 5, Chapter name: "Letter from the ferry" }'))
    expect(parseDocument(change.after)).toMatchObject({ ok: true, data: { fields: { Identity: key, Version: 8, ParentVersion: 7, AuthorExtension: 'Reserve' } } })
    expect(change.evidence.join('\n')).toContain('UTF-8Byte range')
    expect(planDraftIdentity(draft, change.after, new Map([[outline, outlineText]]))).toBeUndefined()
  })
  it.each(['missing', 'wrong-scope', 'duplicate-number', 'unconfirmed', 'wrong-metadata', 'multiline', 'bad-yaml'])('refuses %s without guessing from draft version or title', kind => {
    const files = new Map([[outline, outlineText]])
    let text = oldText
    if (kind === 'missing') files.clear()
    if (kind === 'wrong-scope') text = text.replace('volume01-Letter from the ferry', 'volume02-Letter from the ferry')
    if (kind === 'duplicate-number') files.set(outline.replace('0005', '0006'), outlineText.replace('Chapter: 5', 'Chapter: 6'))
    if (kind === 'unconfirmed') files.set(outline, outlineText.replace('Status: Confirmed', 'Status: Tentative'))
    if (kind === 'wrong-metadata') files.set(outline, outlineText.replace('Chapter: 5', 'Chapter: 6'))
    if (kind === 'multiline') text = text.replace('"volume01-Letter from the ferry" # Original remarks', '>\r\n  volume01-Letter from the ferry')
    if (kind === 'bad-yaml') text = text.replace('version: 8', 'version: [')
    expect(() => planDraftIdentity(draft, text, files)).toThrow()
    expect(files.get(outline) ?? '').not.toContain('Chapter: 8')
  })
})

describe('paused chapter upgrade with local drafts', { timeout: 90000 }, () => {
  it.each([false, true])('only an unsigned historical draft may migrate under exact C7 approval (signed=%s)', signed => {
    init(false)
    const final = paths.FinalChapter(key.Volume, key.Chapter, key.ChapterName)
    const old = parseDocument(oldText)
    if (!old.ok) throw new Error(old.detail)
    put(final, serializeDocument({ Identity: key, ChapterNumber: key.Chapter, Status: 'Finalized', Version: 1, GenerateModule: 'FinalizedAndArchived', SourceSnapshot: { SourceDraft: draft } }, old.data.body))
    put(paths.ChapterSummary(key.Volume, key.Chapter, key.ChapterName), '# Chapter summary\n\nLetter from the ferry.\n')
    git('add', '.'); git('commit', '--quiet', '-m', 'ch: historical source')
    expect(() => writeFileAtomic(root!, draft, oldText)).toThrow(/Leave a file/)
    if (signed) {
      put(draft, serializeDocument({ ...old.data.fields, Identity: key }, old.data.body))
      const retention = previewDraftRetention(root!, key)
      expect(retention.state, JSON.stringify(retention.issues)).toBe('ready')
      expect(confirmDraftRetention(root!, { bookId: 'draft-transition', chapter: key, fingerprint: retention.fingerprint! })).toMatchObject({ ok: true })
      put(draft, oldText)
    }
    const before = read(final), head = git('rev-parse', 'HEAD')
    const preview = previewBookUpgrade(root!)
    if (signed) {
      expect(preview.state).toBe('blocked')
      expect(preview.issues).toContainEqual(expect.objectContaining({ Code: 'UPGRADE_CHAPTER_SEALED' }))
      expect(apply('0'.repeat(64))).toMatchObject({ ok: false })
      expect(git('rev-parse', 'HEAD')).toBe(head)
      expect(read(draft)).toBe(oldText)
    } else {
      expect(preview.state, JSON.stringify(preview.issues)).toBe('ready')
      expect(apply(preview.fingerprint!)).toMatchObject({ ok: true, state: 'committed' })
      expect(read(draft)).toBe(oldText.replace('"volume01-Letter from the ferry"', '{ volume: 1, Chapter: 5, Chapter name: "Letter from the ferry" }'))
    }
    expect(read(final)).toBe(before)
  }, 120_000)

  it.each([true, false])('upgrades a paused draft, backs it locally and proves one commit (markerMissing=%s)', markerMissing => {
    init(markerMissing)
    const head = git('rev-parse', 'HEAD'), before = read(draft), preview = plan()
    expect(read(draft)).toBe(before)
    expect(git('rev-parse', 'HEAD')).toBe(head)
    expect(preview.activeWork).toEqual(expect.arrayContaining([expect.objectContaining({ Path: draft, Kind: 'draft document' })]))
    expect(preview.ruleVersion).toBe(2)
    const result = apply(preview.fingerprint!)
    expect(result, JSON.stringify(result)).toMatchObject({ ok: true, state: 'committed' })
    expect(git('rev-list', '--count', `${head}..HEAD`)).toBe('1')
    expect(git('status', '--porcelain')).toBe('')
    expect(git('ls-files', '--', 'DraftArea')).toBe('')
    expect(git('-c', 'core.quotepath=false', 'diff-tree', '--no-commit-id', '--name-only', '-r', 'HEAD')).toBe(markerMissing ? paths.Contract() : '')
    const receipt = readUpgradeReceipt(createReadonlyBookSnapshot(root!), preview.fingerprint!)!
    expect(receipt).toMatchObject({ schema: 2, ruleVersion: 2, drafts: [{ relPath: draft, before, after: read(draft) }] })
    expect(git('log', '-1', '--format=%B')).toContain('Writer-Maintenance: ')
    const tampered = { ...receipt, drafts: receipt.drafts!.map(item => ({ ...item, before: item.before + 'fake backup' })) }
    expect(upgradeCommitted(root!, tampered)).toBeUndefined()
    expect(() => parseUpgradeReceipt(serializeUpgradeReceipt({ ...receipt, drafts: receipt.drafts!.map(item => ({ ...item, relPath: 'Draft area/any file.md' })) }), preview.fingerprint!)).toThrow()
    expect(inspectBookDocuments(root!).Conclusion).toBe('No known issues found')
    expect(inspectChapterOpening(root!).Status).toBe('Need to restore')
    const repeat = previewBookUpgradeResume(root!, preview.fingerprint!)
    expect(resumeBookUpgrade(root!, { bookId: 'draft-transition', operationId: preview.fingerprint!, fingerprint: repeat.fingerprint! })).toMatchObject({ state: 'already-committed' })
    expect(previewBookUpgrade(root!).state).toBe('unchanged')
    put(draft, read(draft) + '\r\nAuthorafterComenewwrite.\r\n')
    expect(upgradeCommitted(root!, receipt)).toBe(result.commit)
    expect(inspectBookDocuments(root!).Conclusion).toBe('No known issues found')
    expect(previewBookUpgradeResume(root!, preview.fingerprint!).state).toBe('blocked')
    expect(git('rev-list', '--count', `${head}..HEAD`)).toBe('1')
  })

  it('preserves current drafts and real materials while removing the old-format/unfinished-chapter cycle', () => {
    init()
    put(draft, serializeDocument({ Identity: key, Version: 8, Role: 'ManuscriptToBeReviewed', Selected: true }, 'The manuscript is currently unfinished.'))
    put('ledger/timeline.md', '# timeline\n## Letter\nChapter number:No.0001Chapter\nSource:conversation\nrecord of decision:originalapprove\n### Text\nevent:Lin ZhoureceiveArriveletters\ntime point:early morning\nReserveDescription.\n')
    git('add', '.'); git('commit', '--quiet', '-m', 'fixture: old timeline with current draft')
    expect(assembleMaterials(root!, key).ok).toBe(true)
    const material = paths.MaterialPackageCatalog(key.Volume, key.ChapterName)
    const before = new Map([draft, ...fs.readdirSync(path.join(root!, material)).map(file => `${material}/${file}`)].map(file => [file, read(file)]))
    const preview = plan()
    expect(preview.activeWork?.some(item => item.Kind === 'Material package')).toBe(true)
    expect(preview.changes.some(change => change.rules.includes('C2-v1'))).toBe(true)
    expect(apply(preview.fingerprint!)).toMatchObject({ ok: true, state: 'committed' })
    for (const [file, content] of before) expect(read(file)).toBe(content)
    expect(computeMaterials(root!, { ...key, PreviewOnly: true }).ok).toBe(true)
    expect(rebuildResume(root!, key).memory.ok).toBe(true)
    expect(inspectChapterOpening(root!).Status).toBe('Need to restore')
  })

  it('detects ignored draft drift between preview and apply, without writing any target', () => {
    init(); const preview = plan(), contract = read(paths.Contract())
    put(draft, oldText + '\r\nnewwritetext.')
    expect(apply(preview.fingerprint!)).toMatchObject({ ok: false, code: 'UPGRADE_STALE' })
    expect(read(paths.Contract())).toBe(contract)
    expect(read(draft)).toBe(oldText + '\r\nnewwritetext.')
  })

  it('failed commit preserves local backups and resumes without rewriting; post-failure edits block', () => {
    init(false); const preview = plan(), head = git('rev-parse', 'HEAD')
    put('.git/hooks/pre-commit', '#!/bin/sh\nexit 1\n')
    if (process.platform !== 'win32') fs.chmodSync(path.join(root!, '.git/hooks/pre-commit'), 0o755)
    expect(apply(preview.fingerprint!)).toMatchObject({ ok: false, state: 'written-pending-commit' })
    const current = read(draft), receipt = read(upgradeReceiptPath(preview.fingerprint!))
    expect(git('rev-parse', 'HEAD')).toBe(head)
    put(draft, current + '\r\nConcurrencyModify.')
    expect(previewBookUpgradeResume(root!, preview.fingerprint!).state).toBe('blocked')
    expect(read(draft)).toBe(current + '\r\nConcurrencyModify.')
    put(draft, current); fs.unlinkSync(path.join(root!, '.git/hooks/pre-commit'))
    const resume = previewBookUpgradeResume(root!, preview.fingerprint!)
    expect(resume.drafts).toHaveLength(1)
    expect(resumeBookUpgrade(root!, { bookId: 'draft-transition', operationId: preview.fingerprint!, fingerprint: resume.fingerprint! })).toMatchObject({ ok: true, state: 'committed' })
    expect(read(draft)).toBe(current)
    expect(read(upgradeReceiptPath(preview.fingerprint!))).toBe(receipt)
  })

  it('preserves numbered staging drafts with the same evidence and refuses stale approvals', () => {
    init()
    const staging = draft.replace('.md', '.Under drafting.txt')
    put(staging, oldText)
    const preview = plan()
    expect(preview.changes.filter(change => change.rules.includes('C7-v1'))).toHaveLength(2)
    expect(preview.activeWork?.some(item => item.Kind === 'drafting temporary')).toBe(true)
    expect(apply(preview.fingerprint!)).toMatchObject({ ok: true, state: 'committed' })
    expect(parseDocument(read(staging))).toMatchObject({ ok: true, data: { fields: { Identity: key } } })
    expect(read(staging)).toBe(read(draft))
    expect(git('ls-files', '--', 'DraftArea')).toBe('')
    expect(apply(preview.fingerprint!)).toMatchObject({ ok: false, code: 'UPGRADE_STALE' })
  })

  it.each(['lock', 'transaction', 'dirty', 'tracked-draft', 'unknown', 'symlink', 'hardlink'])('does not waive %s when allowing paused work', kind => {
    init()
    if (kind === 'lock') put('.webnovel/book.lock', '{}')
    if (kind === 'transaction') put('.webnovel/transactions/unknown/manifest.json', '{}')
    if (kind === 'dirty') put(paths.Contract(), read(paths.Contract()) + '\nnewModify.')
    if (kind === 'tracked-draft') { git('add', '-f', '--', draft); git('commit', '--quiet', '-m', 'fixture: forbidden tracked draft') }
    if (kind === 'unknown') put('Draft area/batch/unknown/batch.json', '{}')
    if (kind === 'symlink') { const full = path.join(root!, draft); fs.unlinkSync(full); fs.rmdirSync(path.dirname(full)); fs.symlinkSync(path.join(root!, 'Outline_2'), path.dirname(full), process.platform === 'win32' ? 'junction' : 'dir') }
    if (kind === 'hardlink') { const full = path.join(root!, draft); fs.unlinkSync(full); fs.linkSync(path.join(root!, outline), full) }
    const head = git('rev-parse', 'HEAD'), contract = read(paths.Contract())
    const result = previewBookUpgrade(root!)
    expect(result.state, JSON.stringify(result)).toBe('blocked')
    expect(result.fingerprint).toBeUndefined()
    expect(git('rev-parse', 'HEAD')).toBe(head)
    expect(read(paths.Contract())).toBe(contract)
  })
})
