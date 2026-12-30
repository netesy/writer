import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { syncBuiltinESMExports } from 'node:module'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  assertDraftRetentionAnchor, assertDraftRetentionBinding, captureDraftRetention, draftRetentionDigest,
  parseDraftRetention, verifyDraftRetention, type DraftRetentionManifest,
} from '../src/repo/draft-retention'
import { computePack, preparePack } from '../src/prepare/pack'
import { createReadonlyBookSnapshot } from '../src/maintenance/snapshot'
import { parseDocument, serializeDocument } from '../src/repo/frontmatter'
import { paths } from '../src/repo/paths'
import { removeSync } from '../src/repo/remove'

const temporary = fs.realpathSync.native(os.tmpdir())
const roots: string[] = []
const chapter = { Volume: 2, Chapter: 17, ChapterName: 'Night talk on the bridge' }
const bookId = 'retention-fixture'
const directory = paths.DraftDirectory(chapter.Volume, chapter.ChapterName)
const sourceDraft = `${directory}/manuscript4.md`
const retained = `${directory}/manuscript9.md`
const staging = `${directory}/manuscript4.Under drafting.txt`
const prose = '# Night talk on the bridge\n\ncopper bellringpassed,publicpeoplestayinbridgeon.'
const sha = (value: string | Buffer) => createHash('sha256').update(value).digest('hex')

function put(root: string, relative: string, text: string | Buffer): void {
  const file = path.join(root, relative)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
}

function fixture(sourceIdentity = true): string {
  const root = fs.mkdtempSync(path.join(temporary, 'draft-retention-'))
  roots.push(root)
  put(root, paths.Contract(), serializeDocument({ Bookid: bookId }, '# contract\n'))
  const source = serializeDocument({ ...(sourceIdentity ? { Identity: chapter } : {}), Version: 4, ParentVersion: 3,
    Role: 'ManuscriptToBeReviewed', Selected: true, FidelityRisk: [] }, `${prose}

## draft candidate facts
- facts:publicpeoplestayinbridgeon.`)
  put(root, sourceDraft, '\uFEFF' + source.replace(/\n/g, '\r\n'))
  put(root, retained, serializeDocument({ Identity: chapter, Version: 9, ParentVersion: 4, Role: 'Draft', Selected: false, FidelityRisk: ['Changed trading conditions'] }, 'Another expression not chosen.'))
  put(root, staging, 'copper bellringpassed,halfmanuscriptnot yetwriteFinished.\r\n')
  return root
}

function capture(root: string) {
  return captureDraftRetention(root, { bookId, chapter, sourceDraft })
}

function finalText(manifest: DraftRetentionManifest, body = prose): string {
  return serializeDocument({ Identity: chapter, ChapterNumber: chapter.Chapter, DraftSummary: draftRetentionDigest(manifest) }, body)
}

function bytes(root: string): Record<string, string> {
  const result: Record<string, string> = {}
  const walk = (relative: string): void => {
    for (const entry of fs.readdirSync(path.join(root, relative), { withFileTypes: true })) {
      const file = path.posix.join(relative, entry.name)
      if (entry.isSymbolicLink()) result[file] = `link:${fs.readlinkSync(path.join(root, file))}`
      else if (entry.isDirectory()) { result[`${file}/`] = ''; walk(file) }
      else result[file] = sha(fs.readFileSync(path.join(root, file)))
    }
  }
  walk('')
  return result
}

afterEach(() => {
  vi.restoreAllMocks()
  syncBuiltinESMExports()
  for (const root of roots.splice(0)) {
    if (path.dirname(path.resolve(root)) !== temporary || !path.basename(root).startsWith('draft-retention-')) throw new Error('Unsafe retention fixture cleanup')
    removeSync(root)
  }
})

describe('versioned draft retention evidence', () => {
  it('captures source, higher unselected draft and partial staging without writing or confusing draft and chapter numbers', () => {
    const root = fixture(), before = bytes(root), result = capture(root)
    expect(result.manifest).toMatchObject({ schema: 1, bookId, chapter, directory, sourceDraft, sourceProseSha256: sha(prose) })
    expect(result.pendingDrafts).toEqual([sourceDraft])
    expect(result.manifest.files).toEqual([
      { relPath: sourceDraft, kind: 'draft', sha256: sha(fs.readFileSync(path.join(root, sourceDraft))) },
      { relPath: staging, kind: 'staging', sha256: sha(fs.readFileSync(path.join(root, staging))) },
      { relPath: retained, kind: 'draft', sha256: sha(fs.readFileSync(path.join(root, retained))) },
    ].sort((left, right) => left.relPath < right.relPath ? -1 : 1))
    expect(result.sourceText.startsWith('\uFEFF')).toBe(true)
    expect(result.sourceText).toContain('\r\n')
    expect(verifyDraftRetention(root, result.manifest)).toEqual({ ok: true, issues: [], missingRetained: [] })
    expect(bytes(root)).toEqual(before)
  })

  it('allows wholly absent draft identity using the explicit chapter, without filling source metadata', () => {
    const root = fixture(false), original = fs.readFileSync(path.join(root, sourceDraft))
    expect(capture(root).manifest.chapter).toEqual(chapter)
    expect(fs.readFileSync(path.join(root, sourceDraft))).toEqual(original)
  })

  it('canonicalizes key and member order but binds every declared value', () => {
    const root = fixture(), { manifest } = capture(root)
    const reordered = { files: [...manifest.files].reverse().map(file => ({ sha256: file.sha256, kind: file.kind, relPath: file.relPath })),
      sourceProseSha256: manifest.sourceProseSha256, sourceDraft, directory, chapter: { ChapterName: chapter.ChapterName, Chapter: chapter.Chapter, Volume: chapter.Volume }, bookId, schema: 1 as const }
    expect(draftRetentionDigest(reordered)).toBe(draftRetentionDigest(manifest))
    for (const changed of [{ ...manifest, bookId: 'another-book' }, { ...manifest, chapter: { ...chapter, Chapter: 18 } },
      { ...manifest, sourceProseSha256: 'a'.repeat(64) }, { ...manifest, files: manifest.files.map(file => ({ ...file, sha256: 'b'.repeat(64) })) }]) {
      expect(draftRetentionDigest(changed)).not.toBe(draftRetentionDigest(manifest))
    }
  })

  it('validates an anchor in pure text independently of current prose after a retcon', () => {
    const root = fixture(), { manifest } = capture(root), text = finalText(manifest)
    expect(() => assertDraftRetentionBinding(text.replace(/\n/g, '\r\n'), manifest)).not.toThrow()
    const retcon = finalText(manifest, 'Text subsequently corrected with author\'s approval.')
    expect(() => assertDraftRetentionAnchor(retcon, manifest)).not.toThrow()
    expect(() => assertDraftRetentionBinding(retcon, manifest)).toThrow('The main text is inconsistent with the archived source manuscript')
    expect(() => assertDraftRetentionAnchor(text.replace(draftRetentionDigest(manifest), 'c'.repeat(64)), manifest)).toThrow('Summary does not match list')
    const wrongChapter = serializeDocument({ Identity: { ...chapter, Chapter: 18 }, DraftSummary: draftRetentionDigest(manifest) }, prose)
    expect(() => assertDraftRetentionAnchor(wrongChapter, manifest)).toThrow('Chapter identity is inconsistent')
    expect(() => assertDraftRetentionAnchor(text, { ...manifest, bookId: 'another-book' })).toThrow('Summary does not match list')
  })

  it.each([
    ['missing', (_manifest: DraftRetentionManifest) => undefined],
    ['future schema', (manifest: DraftRetentionManifest) => ({ ...manifest, schema: 2 })],
    ['extra field', (manifest: DraftRetentionManifest) => ({ ...manifest, approved: true })],
    ['outside source', (manifest: DraftRetentionManifest) => ({ ...manifest, sourceDraft: '../manuscript4.md' })],
    ['wrong directory', (manifest: DraftRetentionManifest) => ({ ...manifest, directory: 'Draft area/draft/volume01-Night talk on the bridge' })],
    ['duplicate alias', (manifest: DraftRetentionManifest) => ({ ...manifest, files: [...manifest.files, { ...manifest.files[0]!, relPath: manifest.files[0]!.relPath.toUpperCase() }] })],
    ['missing source', (manifest: DraftRetentionManifest) => ({ ...manifest, files: manifest.files.filter(file => file.relPath !== sourceDraft) })],
    ['wrong kind', (manifest: DraftRetentionManifest) => ({ ...manifest, files: manifest.files.map(file => ({ ...file, kind: 'staging' })) })],
  ] as const)('rejects %s rather than treating malformed evidence as legacy', (_name, change) => {
    const root = fixture(), { manifest } = capture(root)
    expect(() => parseDraftRetention(change(manifest))).toThrow()
  })

  it.each(['volume02-Night talk on the bridge', null, [], { Volume: 2, Chapter: '17', ChapterName: 'Night talk on the bridge' },
    { Volume: 2, Chapter: 0, ChapterName: 'Night talk on the bridge' }, { Volume: 2, Chapter: 17, ChapterName: 'Other chapters' }, { Volume: 2, ChapterName: 'Night talk on the bridge' }])('rejects conflicting or malformed existing identity: %j', identity => {
    const root = fixture()
    put(root, retained, serializeDocument({ Identity: identity, Role: 'Draft' }, 'The original text remains.'))
    const before = bytes(root)
    expect(() => capture(root)).toThrow('Existing identity is invalid')
    expect(bytes(root)).toEqual(before)
  })

  it('does not omit unknown files or unreadable documents from a candidate', () => {
    const root = fixture()
    put(root, `${directory}/Description.txt`, 'Notes.')
    expect(() => capture(root)).toThrow('unknown file')
    fs.unlinkSync(path.join(root, directory, 'Description.txt'))
    put(root, retained, '---\nidentity: [\n---\nOriginal text.\n')
    expect(() => capture(root)).toThrow('Unable to parse')
  })

  it.each(['directory', 'junction', 'hardlink'] as const)('rejects a %s masquerading as a numbered draft', kind => {
    const root = fixture(), file = path.join(root, directory, 'manuscript10.md')
    if (kind === 'directory') fs.mkdirSync(file)
    else if (kind === 'hardlink') fs.linkSync(path.join(root, retained), file)
    else {
      const target = path.join(root, 'link target')
      fs.mkdirSync(target)
      fs.symlinkSync(target, file, process.platform === 'win32' ? 'junction' : 'dir')
    }
    const before = bytes(root)
    expect(() => capture(root)).toThrow()
    expect(bytes(root)).toEqual(before)
  })

  it('uses the existing Finder exemption without granting it to unknown names or directories', () => {
    const root = fixture(), first = capture(root).manifest
    const metadata = path.join(root, directory, '.DS_Store')
    fs.writeFileSync(metadata, Buffer.from([255, 254, 0, 1]))
    expect(draftRetentionDigest(capture(root).manifest)).toBe(draftRetentionDigest(first))
    expect(verifyDraftRetention(root, first).ok).toBe(true)
    fs.unlinkSync(metadata)
    fs.mkdirSync(metadata)
    expect(() => capture(root)).toThrow('Finder')
  })
})

describe('frozen set revalidation', () => {
  it('separates stable missing retained files, including the source, from strict approval checks', () => {
    const root = fixture(), { manifest } = capture(root)
    fs.unlinkSync(path.join(root, staging))
    expect(verifyDraftRetention(root, manifest).ok).toBe(false)
    expect(verifyDraftRetention(root, manifest, { allowMissingRetained: true })).toEqual({ ok: true, issues: [], missingRetained: [staging] })
    fs.unlinkSync(path.join(root, sourceDraft))
    expect(verifyDraftRetention(root, manifest).issues).toContainEqual(expect.objectContaining({ Code: 'DRAFT_RETENTION_MISSING', Path: sourceDraft }))
    const checked = verifyDraftRetention(root, manifest, { allowMissingRetained: true })
    expect(checked).toEqual({ ok: true, issues: [], missingRetained: expect.arrayContaining([staging, sourceDraft]) })
    removeSync(path.join(root, directory))
    expect(verifyDraftRetention(root, manifest).issues).toContainEqual(expect.objectContaining({ Code: 'DRAFT_RETENTION_DIRECTORY', Path: directory }))
    const gone = verifyDraftRetention(root, manifest, { allowMissingRetained: true })
    expect(gone.ok, JSON.stringify(gone.issues)).toBe(true)
    expect([...gone.missingRetained].sort()).toEqual(manifest.files.map(file => file.relPath).sort())
  })

  it('rejects changed bytes, new files and same-content renames without extending the frozen set', () => {
    const root = fixture(), { manifest } = capture(root), digest = draftRetentionDigest(manifest)
    fs.appendFileSync(path.join(root, retained), '\nnew content.')
    expect(verifyDraftRetention(root, manifest).issues).toContainEqual(expect.objectContaining({ Code: 'DRAFT_RETENTION_CHANGED', Path: retained }))
    fs.renameSync(path.join(root, staging), path.join(root, directory, 'manuscript10.Under drafting.txt'))
    const checked = verifyDraftRetention(root, manifest, { allowMissingRetained: true })
    expect(checked.issues).toContainEqual(expect.objectContaining({ Code: 'DRAFT_RETENTION_NEW_FILE', Path: `${directory}/manuscript10.Under drafting.txt` }))
    expect(draftRetentionDigest(manifest)).toBe(digest)
  })

  it('rejects a forged prose hash even if full source bytes still match', () => {
    const root = fixture(), { manifest } = capture(root)
    expect(verifyDraftRetention(root, { ...manifest, sourceProseSha256: sha('another text') }).issues)
      .toContainEqual(expect.objectContaining({ Code: 'DRAFT_RETENTION_SOURCE_CHANGED' }))
  })

  it('includes current members and missing paths in a caller-owned read set', () => {
    const root = fixture(), { manifest } = capture(root)
    fs.unlinkSync(path.join(root, staging))
    const reader = createReadonlyBookSnapshot(root)
    const checked = verifyDraftRetention(root, manifest, { reader, allowMissingRetained: true })
    expect(checked).toEqual({ ok: true, issues: [], missingRetained: [staging] })
    put(root, staging, 'Reappears after verification.')
    expect(reader.finish().Stable).toBe(false)
    expect(reader.issues.some(item => item.Code === 'SNAPSHOT_CHANGED' && item.Path === staging)).toBe(true)
    expect(checked.issues).toEqual([])
  })

  it('does not borrow a snapshot belonging to another book', () => {
    const root = fixture(), other = fixture(), { manifest } = capture(root)
    expect(verifyDraftRetention(root, manifest, { reader: createReadonlyBookSnapshot(other) }).issues)
      .toContainEqual(expect.objectContaining({ Code: 'DRAFT_RETENTION_BOOK' }))
  })

  it('keeps earlier caller issues separate from each retention result', () => {
    const root = fixture(), { manifest } = capture(root), reader = createReadonlyBookSnapshot(root)
    reader.readFile('irrelevant directory/../old files.md')
    const unrelated = [...reader.issues]
    expect(unrelated).toHaveLength(1)
    for (let pass = 0; pass < 3; pass++) {
      const checked = verifyDraftRetention(root, manifest, { reader })
      expect(checked).toEqual({ ok: true, issues: [], missingRetained: [] })
      reader.issues.push(...checked.issues)
    }
    expect(reader.issues).toEqual(unrelated)

    fs.writeFileSync(path.join(root, retained), Buffer.from([0xff]))
    const checked = verifyDraftRetention(root, manifest, { reader, allowMissingRetained: true })
    expect(checked.ok).toBe(false)
    expect(checked.issues).toContainEqual(expect.objectContaining({ Code: 'READ_FAILED', Path: retained }))
    expect(checked.issues).not.toContainEqual(unrelated[0])
    expect(reader.issues).toContainEqual(unrelated[0])
  })

  it('does not downgrade disappearance during enumeration to an informational missing file', () => {
    const root = fixture(), { manifest } = capture(root), readdir = fs.readdirSync
    let removed = false
    vi.spyOn(fs, 'readdirSync').mockImplementation(((...args: Parameters<typeof fs.readdirSync>) => {
      const result = Reflect.apply(readdir, fs, args)
      if (!removed && args[0] === path.join(root, directory)) {
        removed = true
        fs.unlinkSync(path.join(root, staging))
      }
      return result
    }) as typeof fs.readdirSync)
    syncBuiltinESMExports()
    const checked = verifyDraftRetention(root, manifest, { allowMissingRetained: true })
    expect(removed).toBe(true)
    expect(checked.ok).toBe(false)
    expect(checked.issues.some(item => item.Code === 'SNAPSHOT_CHANGED')).toBe(true)
  })
})

describe('preparation freezes the inventory and anchor together', () => {
  it('puts the same complete inventory and digest into the package before approval, without rewriting drafts', () => {
    const root = fixture(), before = bytes(root), result = computePack(root, chapter)
    expect(result.ok, result.reason).toBe(true)
    expect(result.File).toHaveLength(8)
    const manifestText = result.File!.find(file => file.relPath.endsWith('/Checklist.json'))!.content
    const preparedText = result.File!.find(file => file.relPath.endsWith('/Text.md'))!.content
    const packageManifest = JSON.parse(manifestText)
    const retainedFiles = parseDraftRetention(packageManifest.SaveDraft)
    expect(retainedFiles.files).toHaveLength(3)
    expect(() => assertDraftRetentionBinding(preparedText, retainedFiles)).not.toThrow()
    expect(packageManifest.File.find((file: { Source_3: string }) => file.Source_3 === 'Text.md').sha256).toBe(sha(preparedText))
    expect(bytes(root)).toEqual(before)
    const written = preparePack(root, chapter)
    expect(written.ok, written.reason).toBe(true)
    const persisted = JSON.parse(fs.readFileSync(path.join(root, written.dir, 'Checklist.json'), 'utf8'))
    expect(draftRetentionDigest(persisted.SaveDraft)).toBe(draftRetentionDigest(retainedFiles))
    for (const file of retainedFiles.files) expect(sha(fs.readFileSync(path.join(root, file.relPath)))).toBe(file.sha256)
  })

  it('prepares a modern book with completely absent draft identity using the explicit chapter', () => {
    const root = fixture(false), result = computePack(root, chapter)
    expect(result.ok, result.reason).toBe(true)
    const manifest = JSON.parse(result.File!.find(file => file.relPath.endsWith('/Checklist.json'))!.content)
    expect(manifest.SaveDraft.chapter).toEqual(chapter)
    const source = parseDocument(fs.readFileSync(path.join(root, sourceDraft), 'utf8'))
    expect(source.ok && source.data.fields['Identity']).toBeUndefined()
  })

  it.each(['no-contract', 'no-book-id'] as const)('preserves the low-level legacy package for %s', mode => {
    const root = fixture()
    if (mode === 'no-contract') fs.unlinkSync(path.join(root, paths.Contract()))
    else put(root, paths.Contract(), '# Low level fixture with no book identity\n')
    const result = computePack(root, chapter)
    expect(result.ok, result.reason).toBe(true)
    const manifest = JSON.parse(result.File!.find(file => file.relPath.endsWith('/Checklist.json'))!.content)
    const document = parseDocument(result.File!.find(file => file.relPath.endsWith('/Text.md'))!.content)
    expect(manifest).not.toHaveProperty('SaveDraft')
    expect(document.ok && document.data.fields['DraftSummary']).toBeUndefined()
  })

  it.each([null, '', 42, [], '  book  '])('does not fall back when a declared book identity is invalid: %j', invalid => {
    const root = fixture()
    put(root, paths.Contract(), serializeDocument({ Bookid: invalid }, '# contract'))
    const before = bytes(root), result = computePack(root, chapter)
    expect(result).toMatchObject({ ok: false, reason: expect.stringContaining('bookidInvalid') })
    expect(result).not.toHaveProperty('File')
    expect(bytes(root)).toEqual(before)
  })

  it('does not treat a malformed or non-file contract as missing legacy identity', () => {
    const root = fixture()
    put(root, paths.Contract(), '---\nbookid: [\n---\nbadcontract.\n')
    expect(computePack(root, chapter)).toMatchObject({ ok: false, reason: expect.stringContaining('The work contract cannot be parsed') })
    fs.unlinkSync(path.join(root, paths.Contract()))
    fs.mkdirSync(path.join(root, paths.Contract()))
    expect(computePack(root, chapter).ok).toBe(false)
  })

  it('rejects draft changes occurring after capture but before preparation completes', () => {
    const root = fixture(), read = fs.readFileSync
    put(root, paths.PlanningTimeline(chapter.Volume), '# planning timeline\n')
    let changed = false
    vi.spyOn(fs, 'readFileSync').mockImplementation(((...args: Parameters<typeof fs.readFileSync>) => {
      const result = Reflect.apply(read, fs, args)
      if (!changed && args[0] === path.join(root, paths.PlanningTimeline(chapter.Volume))) {
        changed = true
        put(root, `${directory}/manuscript10.Under drafting.txt`, 'New manuscripts added during preparation.')
      }
      return result
    }) as typeof fs.readFileSync)
    syncBuiltinESMExports()
    const result = computePack(root, chapter)
    expect(changed).toBe(true)
    expect(result).toMatchObject({ ok: false, reason: expect.stringContaining('Changes in draft archived evidence during preparation') })
    expect(result).not.toHaveProperty('File')
    expect(fs.existsSync(path.join(root, paths.PendingPackageCatalog(chapter.Volume, chapter.ChapterName)))).toBe(false)
  })
})
