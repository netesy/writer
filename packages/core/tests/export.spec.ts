import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { createHash } from 'node:crypto'
import {
  computeExport, inspectExportTarget, verifyExportTarget, parseDocument, paths, serializeDocument,
} from '../src/index'
import { removeSync } from '../src/repo/remove'
import { makeFixtureBook } from './helpers/fixture-book'

const roots: string[] = []
afterAll(() => roots.forEach((root) => removeSync(root)))

function fixture(chapters = 5, opts?: { NumberOfChaptersPerVolume?: number; BookTitle?: string }) {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-export-'))
  roots.push(workspace)
  const root = path.join(workspace, opts?.BookTitle ?? 'test book')
  makeFixtureBook(root, chapters, { NumberOfChaptersPerVolume: opts?.NumberOfChaptersPerVolume ?? 2 })
  return { workspace, root }
}

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

describe('smallest Markdown Export(Task 13)', () => {
  it('Defaultwhole bookCollection:volume/Chapter titleseparate,evenContinuationNo.sort,Textbyte-for-byte consistencyandOK', () => {
    const { root } = fixture(5, { NumberOfChaptersPerVolume: 2 })
    const result = computeExport(root)
    expect(result.ok, result.gaps.join(';')).toBe(true)
    expect(result.ChapterList.map((c) => c.Chapter)).toEqual([1, 2, 3, 4, 5])
    expect(result.Range).toBe('whole book')
    // volumeTitlepressevenContinuationNo.orderswitch:volume01(1-2Chapter),volume02(3-4Chapter),volume03(No.5Chapter)
    const volumeOrder = [...result.Collection.matchAll(/^## volume(\d+)$/gm)].map((m) => m[1])
    expect(volumeOrder).toEqual(['01', '02', '03'])
    const chapterOrder = [...result.Collection.matchAll(/^### No\.(\d{4})Chapter (.+)$/gm)].map((m) => [m[1], m[2]])
    expect(chapterOrder).toEqual([['0001', 'Chapter1'], ['0002', 'Chapter2'], ['0003', 'Chapter3'], ['0004', 'Chapter4'], ['0005', 'Chapter5']])
    // TextwithFinalizebyte-for-byte consistency(frontmatter NoenterCollection)
    for (const c of result.ChapterList) {
      const source = fs.readFileSync(path.join(root, c.RelativePath), 'utf-8')
      const parsed = parseDocument(source)
      expect(parsed.ok).toBe(true)
      if (parsed.ok) expect(result.Collection).toContain(parsed.data.body.replace(/\n+$/, ''))
      expect(result.Collection).not.toContain('Status: Finalized')
      expect(c.ContentHash).toBe(sha256(source))
      expect(c.Version).toBe(1)
    }
    // certainty:SameStatusRecalculatewordFestivalSame
    const again = computeExport(root)
    expect(again.Collection).toBe(result.Collection)
    expect(again.CollectionHash).toBe(result.CollectionHash)
    expect(again.Checklist).toBe(result.Checklist)
  })

  it('Range selection: single volume, starting and ending chapter numbers, and empty selection', () => {
    const { root } = fixture(5, { NumberOfChaptersPerVolume: 2 })
    const volume = computeExport(root, { Volume: 2 })
    expect(volume.ok).toBe(true)
    expect(volume.ChapterList.map((c) => c.Chapter)).toEqual([3, 4])
    expect(volume.Range).toBe('volume02')
    const span = computeExport(root, { StartAChapter: 2, StopChapter: 3 })
    expect(span.ok).toBe(true)
    expect(span.ChapterList.map((c) => c.Chapter)).toEqual([2, 3])
    expect(span.Range).toBe('No.0002-0003Chapter')
    const combined = computeExport(root, { Volume: 1, StartAChapter: 2 })
    expect(combined.ChapterList.map((c) => c.Chapter)).toEqual([2])
    const empty = computeExport(root, { Volume: 9 })
    expect(empty.ok).toBe(false)
    expect(empty.gaps.join(';')).toContain('Empty selection')
    expect(computeExport(root, { Volume: 0 }).ok).toBe(false)
    expect(computeExport(root, { StartAChapter: 4, StopChapter: 2 }).ok).toBe(false)
    // No final draftofbookAlsoEmpty selection,NoAbnormal
    const blank = fixture(0)
    const none = computeExport(blank.root)
    expect(none.ok).toBe(false)
    expect(none.gaps.join(';')).toContain('Empty selection')
  })

  it('The source list indicates the relative path and version/Hash;ExportbeforeaftersourcewarehousewordFestivalunchanged', () => {
    const { root } = fixture(3)
    const snapshot = new Map<string, string>()
    const walk = (dir: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const abs = path.join(dir, entry.name)
        if (entry.isDirectory()) walk(abs)
        else snapshot.set(abs, sha256(fs.readFileSync(abs, 'utf-8')))
      }
    }
    walk(root)
    const result = computeExport(root)
    expect(result.ok).toBe(true)
    for (const c of result.ChapterList) {
      expect(result.Checklist).toContain(`${c.RelativePath} | ${c.Version ?? 'None'} | ${c.ContentHash}`)
    }
    expect(result.Checklist).toContain(`Collection SHA-256:${result.CollectionHash}`)
    expect(result.Checklist).toContain('final placement')
    expect(sha256(result.Collection)).toBe(result.CollectionHash)
    walk(root)
    for (const [file, hash] of snapshot) expect(sha256(fs.readFileSync(file, 'utf-8')), file).toBe(hash)
  })

  it('English book titles enter the export file name; illegal book titles fall back', () => {
    const { root } = fixture(1, { BookTitle: 'Installation acceptance letter' })
    const result = computeExport(root)
    expect(result.CollectionFile).toBe('Installation acceptance letter-Finalized collection.md')
    expect(result.ManifestFile).toBe('Installation acceptance letter-source list.md')
    expect(result.Collection).toContain('# <Installation acceptance letter>Finalized collection')
    const odd = fixture(1, { BookTitle: 'CON' })
    expect(computeExport(odd.root).CollectionFile).toBe('Manuscript-Finalized collection.md')
  })

  it('Read-only checking of target directories: final directory, file target, link and existing conflicts', () => {
    const { workspace, root } = fixture(2)
    const result = computeExport(root)
    const names = [result.CollectionFile, result.ManifestFile]
    // targetlocated inFinal catalogwithin(Containsitself)reject
    expect(inspectExportTarget(root, path.join(root, 'Finalize'), names).ok).toBe(false)
    expect(inspectExportTarget(root, path.join(root, 'Finalize', 'volume01'), names).ok).toBe(false)
    // The target is an existing file
    const fileTarget = path.join(root, paths.Contract())
    const asFile = inspectExportTarget(root, fileTarget, names)
    expect(asFile.ok).toBe(false)
    expect(asFile.problems.join(';')).toContain('Not a directory')
    // directory that does not existAvailable;Already existsDirectoryColumnoutconflictButNoDefaultCover
    const fresh = inspectExportTarget(root, path.join(workspace, 'Export'), names)
    expect(fresh.ok).toBe(true)
    expect(fresh.AlreadyExists).toBe(false)
    expect(fresh.Conflict).toEqual([])
    const occupied = path.join(workspace, 'Already occupied')
    fs.mkdirSync(occupied)
    fs.writeFileSync(path.join(occupied, result.CollectionFile), 'old export')
    const conflict = inspectExportTarget(root, occupied, names)
    expect(conflict.ok).toBe(false)
    expect(conflict.Conflict).toEqual([result.CollectionFile])
    // link targetparse totruefallpoint:reportDisclosurereal directory,Aliaspoint toFinalizeStillreject
    const link = path.join(workspace, 'link')
    fs.symlinkSync(occupied, link, 'junction')
    const aliased = inspectExportTarget(root, link, names)
    expect(aliased.ok).toBe(false)
    expect(aliased.TargetDirectory).toBe(conflict.TargetDirectory)
    expect(aliased.Conflict).toEqual([result.CollectionFile])
    fs.symlinkSync(path.join(root, 'Finalize'), path.join(workspace, 'Finalize alias'), 'junction')
    expect(inspectExportTarget(root, path.join(workspace, 'Finalize alias'), names).ok).toBe(false)
    // Check self-zero write disk
    expect(fs.existsSync(path.join(workspace, 'Export'))).toBe(false)
  })

  it('Integrity exception fail-closed:bad frontmatter,NotFinalized,Chapter numberhitvolume,linkChapter', () => {
    const { root } = fixture(2)
    // bad frontmatter
    fs.writeFileSync(path.join(root, 'Finalize/volume01/0001-Chapter1.md'), '---\n[bad\n---\nText')
    let result = computeExport(root)
    expect(result.ok).toBe(false)
    expect(result.gaps.join(';')).toContain('frontmatter Parsing failed')
    // The status is not finalized
    fs.writeFileSync(path.join(root, 'Finalize/volume01/0001-Chapter1.md'), serializeDocument({ Status: 'To be reviewed' }, 'Text_2'))
    result = computeExport(root)
    expect(result.ok).toBe(false)
    expect(result.gaps.join(';')).toContain('The status is not finalized')
    // The same chapter number appears in two volumes
    fs.writeFileSync(path.join(root, 'Finalize/volume01/0001-Chapter1.md'), serializeDocument({ Status: 'Finalized', Version: 1 }, 'Text_2'))
    fs.mkdirSync(path.join(root, 'Finalize/volume03'), { recursive: true })
    fs.writeFileSync(path.join(root, 'Finalize/volume03/0001-Collision number.md'), serializeDocument({ Status: 'Finalized', Version: 1 }, 'Another volume with the same chapter number'))
    result = computeExport(root)
    expect(result.ok).toBe(false)
    expect(result.gaps.join(';')).toContain('Chapter numbers are not consecutive throughout the book')
    fs.unlinkSync(path.join(root, 'Finalize/volume03/0001-Collision number.md'))
    fs.rmdirSync(path.join(root, 'Finalize/volume03'))
    // Link Chapter File
    fs.unlinkSync(path.join(root, 'Finalize/volume01/0001-Chapter1.md'))
    if (process.platform === 'win32') {
      // Junctions exercise the real reparse-point guard without Windows file-symlink privileges.
      fs.symlinkSync(path.join(root, 'Finalize/volume01'), path.join(root, 'Finalize/volume03'), 'junction')
    } else {
      fs.symlinkSync(path.join(root, 'Finalize/volume01/0002-Chapter2.md'), path.join(root, 'Finalize/volume01/0001-Chapter1.md'))
    }
    result = computeExport(root)
    expect(result.ok).toBe(false)
  })

  it('The placement acceptance reads two files, rejects missing lists, damaged lists, and old lists and matches them with new collections; reruns will not overwrite them.', () => {
    const { root, workspace } = fixture(2)
    const result = computeExport(root)
    const target = path.join(workspace, 'Acceptance')
    fs.mkdirSync(target)
    const verify = () => verifyExportTarget(root, target, result)
    expect(verify().ok).toBe(false)
    fs.writeFileSync(path.join(target, result.CollectionFile), result.Collection)
    expect(verify().ok).toBe(false)
    fs.writeFileSync(path.join(target, result.ManifestFile), result.Checklist)
    expect(verify().ok).toBe(true)
    fs.writeFileSync(path.join(target, result.CollectionFile), 'Truncate')
    expect(verify().problems.join(';')).toContain('Inconsistent content')
    fs.writeFileSync(path.join(target, result.CollectionFile), result.Collection)
    fs.writeFileSync(path.join(target, result.ManifestFile), computeExport(root, { StopChapter: 1 }).Checklist)
    expect(verify().ok).toBe(false)
    const previous = fs.readFileSync(path.join(target, result.ManifestFile))
    expect(inspectExportTarget(root, target, [result.CollectionFile, result.ManifestFile]).ok).toBe(false)
    expect(fs.readFileSync(path.join(target, result.ManifestFile))).toEqual(previous)
    expect(verifyExportTarget(root, path.join(root, 'Finalize'), result).ok).toBe(false)
  })

  it('Export and round-trip comparison: the text of each chapter in the collection is consistent with the original source, and the total number of words is correct', () => {
    const { root } = fixture(3, { NumberOfChaptersPerVolume: 3 })
    const result = computeExport(root)
    expect(result.ok).toBe(true)
    const bodies = new Map<number, string>()
    for (const c of result.ChapterList) {
      const parsed = parseDocument(fs.readFileSync(path.join(root, c.RelativePath), 'utf-8'))
      if (parsed.ok) bodies.set(c.Chapter, parsed.data.body.replace(/\n+$/, ''))
    }
    const sections = result.Collection.split(/^### No\.(\d{4})Chapter .+$/m).slice(1)
    for (let i = 0; i < sections.length; i += 2) {
      const chapter = Number(sections[i])
      const body = sections[i + 1]!.replace(/^\n+/, '').replace(/\n+$/, '')
      expect(body, `No.${chapter}Chapter`).toBe(bodies.get(chapter))
    }
    expect(result.TotalWordCount).toBe([...bodies.values()].reduce((sum, b) => sum + [...b].length, 0))
  })
})
