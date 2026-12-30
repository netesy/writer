/**
 * smallest Markdown Export(Task 09-06-minimal-markdown-export).
 *
 * Just count but don't write:computeExport readFinalizetrue source,inwithinsaveingenerate「Finalized collection"with「source list"twoportion
 * completeload;inspectExportTarget YesAuthorselectedDirectorydoread onlyCheck.The actual disk writing is done by the master Agent After the original
 * FileToolsComplete(targetUsuallyinbook warehousefenceOutside,genus R20 reservedofElevation of powershape),book warehouseaffairslockNoExpandArrive
 * arbitraryDirectory.Exportcertainty(NonetimeTimestamp),samebook warehouseStatusRepeatCalculateresultwordFestivalSame.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { canonicalizePath, isInsidePath } from '../gate/canonical'
import { parseDocument } from '../repo/frontmatter'
import { chapterNo, pad, validateSegment } from '../repo/paths'
import { extractVersionFields } from '../provenance'
import { materialHash, readMaterialFile } from '../assembly/source'

/** Exportrange:Defaultwhole book;volumeLimited ordervolume;from/stop chapterpressThe whole book is continuousChapter number(Containsendpoint),Yeswithvolumestackadd. */
export interface ExportScope {
  readonly Volume?: number
  readonly StartAChapter?: number
  readonly StopChapter?: number
}

export interface ExportChapter {
  readonly Volume: number
  readonly Chapter: number
  readonly ChapterName: string
  readonly RelativePath: string
  readonly Version: number | null
  readonly ContentHash: string
  readonly WordCount: number
  readonly Text_2: string
}

export interface ComputedExport {
  readonly ok: boolean
  readonly gaps: readonly string[]
  readonly BookTitle: string
  readonly Range: string
  readonly ChapterList: readonly ExportChapter[]
  readonly TotalWordCount: number
  readonly CollectionFile: string
  readonly ManifestFile: string
  readonly Collection: string
  readonly Checklist: string
  readonly CollectionHash: string
}

export interface ExportTargetReport {
  readonly ok: boolean
  readonly TargetDirectory: string
  readonly AlreadyExists: boolean
  readonly problems: readonly string[]
  readonly Conflict: readonly string[]
}

const FINALIZED_RE = /^Finalize\/volume(\d+)\/(\d{4,})-(.+)\.md$/

function walkFinalized(root: string, gaps: string[]): string[] {
  const out: string[] = []
  const walk = (abs: string, rel: string): void => {
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(abs, { withFileTypes: true })
    } catch {
      if (rel !== 'Finalize') gaps.push(`The finalized directory cannot be read:${rel}`)
      return
    }
    for (const entry of entries) {
      const childAbs = path.join(abs, entry.name)
      const childRel = `${rel}/${entry.name}`
      if (entry.isSymbolicLink()) {
        gaps.push(`The final directory contains links or aliases:${childRel}`)
        continue
      }
      if (entry.isDirectory()) {
        walk(childAbs, childRel)
        continue
      }
      if (entry.isFile() && FINALIZED_RE.test(childRel)) out.push(childRel)
    }
  }
  walk(path.join(root, 'Finalize'), 'Finalize')
  return out
}

function scopeLabel(scope: ExportScope): string {
  const parts: string[] = []
  if (scope.Volume !== undefined) parts.push(`Volume${pad(scope.Volume)}`)
  if (scope.StartAChapter !== undefined || scope.StopChapter !== undefined) {
    parts.push(`No.${scope.StartAChapter !== undefined ? chapterNo(scope.StartAChapter) : 'from'}–${scope.StopChapter !== undefined ? chapterNo(scope.StopChapter) : 'Stop'}Chapter`)
  }
  return parts.length === 0 ? 'whole book' : parts.join(',')
}

function safeFileStem(BookTitle: string): string {
  return validateSegment(BookTitle).length === 0 && BookTitle !== '' ? BookTitle : 'Manuscript'
}

/** read onlyCalculateExportplanwithtwoportioncompleteload;Not placing the order,Nochangebook warehouse. */
export function computeExport(bookRoot: string, scope: ExportScope = {}): ComputedExport {
  const gaps: string[] = []
  const fail = (extra?: readonly string[]): ComputedExport => ({
    ok: false, gaps: [...gaps, ...(extra ?? [])], BookTitle: '', Range: '', ChapterList: [], TotalWordCount: 0,
    CollectionFile: '', ManifestFile: '', Collection: '', Checklist: '', CollectionHash: '',
  })
  if (scope.Volume !== undefined && (!Number.isSafeInteger(scope.Volume) || scope.Volume < 1)) return fail(['The export range volume number must be a positive integer'])
  if (scope.StartAChapter !== undefined && (!Number.isSafeInteger(scope.StartAChapter) || scope.StartAChapter < 1)) return fail(['The beginning of the export range must be a positive integer'])
  if (scope.StopChapter !== undefined && (!Number.isSafeInteger(scope.StopChapter) || scope.StopChapter < 1)) return fail(['The end of the export range must be a positive integer'])
  if (scope.StartAChapter !== undefined && scope.StopChapter !== undefined && scope.StartAChapter > scope.StopChapter) return fail(['The starting chapter of the export range cannot be later than the ending chapter'])
  const root = canonicalizePath(bookRoot)
  if (root === '') return fail(['Bookstore path is invalid'])
  const BookTitle = path.basename(root)

  const chapters: ExportChapter[] = []
  const seenChapterNo = new Map<number, string>()
  for (const rel of walkFinalized(root, gaps)) {
    const m = FINALIZED_RE.exec(rel)!
    const Volume = Number(m[1])
    const Chapter = Number(m[2])
    const ChapterName = m[3]!
    let read: ReturnType<typeof readMaterialFile>
    try {
      read = readMaterialFile(root, rel)
    } catch (err) {
      gaps.push(`Final read failed:${rel}(${err instanceof Error ? err.message : String(err)})`)
      continue
    }
    const parsed = parseDocument(read.text)
    if (!parsed.ok) {
      gaps.push(`Finalize frontmatter Parsing failed:${rel}(${parsed.detail})`)
      continue
    }
    const Status = parsed.data.fields['Status']
    if (Status !== undefined && Status !== 'Finalized') {
      gaps.push(`The document status in the finalization directory is not finalized:${rel}`)
      continue
    }
    const occupied = seenChapterNo.get(Chapter)
    if (occupied !== undefined) {
      gaps.push(`Chapter numbers are not consecutive throughout the book: Chapter${chapterNo(Chapter)}Chapter also appears in ${occupied} with ${rel}`)
      continue
    }
    seenChapterNo.set(Chapter, rel)
    const Text_2 = parsed.data.body.replace(/\n+$/, '')
    chapters.push({
      Volume, Chapter, ChapterName, RelativePath: rel, Version: extractVersionFields(parsed.data.fields).Version,
      ContentHash: read.hash, WordCount: [...Text_2].length, Text_2,
    })
  }
  if (gaps.length > 0) return fail()
  const selected = chapters
    .filter((c) => (scope.Volume === undefined || c.Volume === scope.Volume)
      && (scope.StartAChapter === undefined || c.Chapter >= scope.StartAChapter)
      && (scope.StopChapter === undefined || c.Chapter <= scope.StopChapter))
    .sort((a, b) => a.Chapter - b.Chapter)
  if (selected.length === 0) return fail([`Empty selection: There are no finalized chapters in the range (${scopeLabel(scope)})`])

  const stem = safeFileStem(BookTitle)
  const CollectionFile = `${stem}-Finalized collection.md`
  const ManifestFile = `${stem}-source list.md`
  const Range = scopeLabel(scope)
  const TotalWordCount = selected.reduce((sum, c) => sum + c.WordCount, 0)

  const compendium: string[] = [
    `# 《${BookTitle}>Finalized Collection`,
    '',
    `> range:${Range};total ${selected.length} Chapter,total ${TotalWordCount} word.Source pathwithversionHashseeSameDirectory「${ManifestFile}”.`,
    '',
  ]
  let currentVolume = 0
  for (const c of selected) {
    if (c.Volume !== currentVolume) {
      currentVolume = c.Volume
      compendium.push(`## volume${pad(c.Volume)}`, '')
    }
    compendium.push(`### No.${chapterNo(c.Chapter)}Chapter ${c.ChapterName}`, '', c.Text_2, '')
  }
  const Collection = `${compendium.join('\n').replace(/\n+$/, '')}\n`
  const CollectionHash = materialHash(Collection)

  const manifest: string[] = [
    `# 《${BookTitle}>Final source list`,
    '',
    `- Exportrange:${Range}`,
    `- Chapter number:${selected.length};Total word count:${TotalWordCount}`,
    `- Collection file:${CollectionFile}`,
    `- Collection SHA-256:${CollectionHash}`,
    '- mouthdiameter:read onlyExport;sourceIn the book warehouseCapacitywith Git HEAD Not because ofBenExportchangechange.',
    '- CompleteAcceptance:BenList final placement;MustreadCollectionandChecklistVerifyactualcontent,onlyChecklistsaveinNorepresentComplete.',
    '',
    '| Chapter | volume | Source path | version | content SHA-256 | word count |',
    '| --- | --- | --- | --- | --- | --- |',
  ]
  for (const c of selected) {
    manifest.push(`| No.${chapterNo(c.Chapter)}Chapter ${c.ChapterName} | volume${pad(c.Volume)} | ${c.RelativePath} | ${c.Version ?? 'None'} | ${c.ContentHash} | ${c.WordCount} |`)
  }
  const Checklist = `${manifest.join('\n')}\n`

  return {
    ok: true, gaps: [], BookTitle, Range, ChapterList: selected, TotalWordCount,
    CollectionFile, ManifestFile, Collection, Checklist, CollectionHash,
  }
}

/**
 * read onlyCheckAuthorselectedDirectory:fall onsourceFinal catalog(Containsitswithin)reject;The target already exists and is not a directoryreject;
 * Already existsofSame nameExportFileincludedconflict(firstDescription,NoDefaultCover).NowriteanyFile.
 * target path first canonical ization:bylink/AliasentertimereportwithComparativelyusetruefallpoint,AuthorlookArriveofJustYes
 * actualwritelocation;Aliaspoint toFinal catalogtimeSamelikehitreject.
 */
export function inspectExportTarget(bookRoot: string, targetDir: string, fileNames: readonly string[]): ExportTargetReport {
  const problems: string[] = []
  const Conflict: string[] = []
  const root = canonicalizePath(bookRoot)
  const target = canonicalizePath(targetDir)
  if (root === '' || target === '') {
    return { ok: false, TargetDirectory: targetDir, AlreadyExists: false, problems: ['The bookstore or target directory path is invalid'], Conflict }
  }
  const finalizedRoot = path.join(root, 'Finalize')
  if (target === finalizedRoot || isInsidePath(finalizedRoot, target)) {
    problems.push('The target is located in the source final directory. Exporting will contaminate the real source: please choose another directory.')
  }
  let stat: fs.Stats | null = null
  try {
    stat = fs.lstatSync(target)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') problems.push(`The target directory cannot be read:${err instanceof Error ? err.message : String(err)}`)
  }
  const AlreadyExists = stat !== null
  if (stat !== null) {
    if (!stat.isDirectory()) problems.push('The target already exists and is not a directory')
    else {
      for (const name of fileNames) {
        if (validateSegment(name).length > 0) {
          problems.push(`The export file name is illegal:${name}`)
          continue
        }
        try {
          fs.accessSync(path.join(target, name))
          Conflict.push(name)
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code !== 'ENOENT') problems.push(`Target file cannot be checked:${name}`)
        }
      }
    }
  }
  return { ok: problems.length === 0 && Conflict.length === 0, TargetDirectory: target, AlreadyExists, problems, Conflict }
}

export interface ExportVerification {
  readonly ok: boolean
  readonly TargetDirectory: string
  readonly problems: readonly string[]
  readonly File: readonly { Name_2: string; ExpectedHash: string; ActualHash: string | null; Consistent: boolean }[]
}

/** read onlyAcceptanceactualPlace the orderoftwoaFile;ChecklistsaveinitselfNorepresentThis batchCompleted. */
export function verifyExportTarget(bookRoot: string, targetDir: string, computed: ComputedExport): ExportVerification {
  const expected = [{ Name_2: computed.CollectionFile, content: computed.Collection }, { Name_2: computed.ManifestFile, content: computed.Checklist }]
  const target = inspectExportTarget(bookRoot, targetDir, computed.ok ? expected.map(f => f.Name_2) : [])
  const problems = [...target.problems, ...computed.gaps]
  const File: Array<{ Name_2: string; ExpectedHash: string; ActualHash: string | null; Consistent: boolean }> = []
  if (computed.ok && problems.length === 0) {
    for (const file of expected) {
      const ExpectedHash = materialHash(file.content)
      let ActualHash: string | null = null
      try { ActualHash = readMaterialFile(target.TargetDirectory, file.Name_2).hash }
      catch (err) { problems.push(`The export file is not readable:${file.Name_2}(${err instanceof Error ? err.message : String(err)})`) }
      const Consistent = ActualHash === ExpectedHash
      if (ActualHash !== null && !Consistent) problems.push(`The contents of the export file are inconsistent:${file.Name_2}`)
      File.push({ Name_2: file.Name_2, ExpectedHash, ActualHash, Consistent })
    }
  }
  return { ok: computed.ok && problems.length === 0 && File.length === 2 && File.every(f => f.Consistent), TargetDirectory: target.TargetDirectory, problems, File }
}
