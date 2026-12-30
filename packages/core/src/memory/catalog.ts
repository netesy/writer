/**
 * memory directory(IndexSnapshot)readdevice:Offer to the Lordcontrolinsessionstart(Authorlayer)withchoosebook/cutbook(booklayer)timetakeGot
 * 「YesWhichmemoryAvailable"ofDirectory.DirectoryJust doPositioning--everyArticlegiveName,a wordDescription(missingruleSuch asActual standardNote),
 * Full text locationwithBelong;TextforeverNoenterDirectory.entrypressentryFilerealread,IndexFileOnly useComeCheckYesNoInvalid,
 * Thereforeold entry,Missing descriptionentrycontinuereadable,programNot forgedSummary,NorewriteAuthorassets.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { parseDocument } from '../repo/frontmatter'
import { currentBookMemoryDocument } from '../repo/book-memory-contract'
import { parseMemoryIndexLinks } from '../repo/memory-index-links'
import { AuthorMemoryRelativeDirectory } from './author'
import { canonicalizePath } from '../gate/canonical'

export type MemoryCatalogOwner = 'Author' | 'book'
export type MemoryCatalogState = 'no memory' | 'normal' | 'Index failure' | 'read error'

export interface MemoryCatalogEntry {
  readonly Name_2: string
  /** a wordDescription;entryFileNo `Description` field is undefined(renderingMark "Missing description"). */
  readonly Description?: string
  readonly Class?: string
  readonly Source_2?: string
  readonly Label?: readonly string[]
  readonly ScopeToBeVerified?: true
  /** phaseYesDirectoryrootofentryFilelocation. */
  readonly FullTextLocation: string
}

export interface MemoryCatalog {
  readonly Belong: MemoryCatalogOwner
  readonly Status: MemoryCatalogState
  /** Directoryrootofabsolute path(Authorlayer =work scope root,booklayer =shucanggen). */
  readonly RootDirectory: string
  /** phaseYesroot directoryofIndexFilelocation(YesNeng Shangdoes not exist). */
  readonly IndexPosition: string
  readonly Entry: readonly MemoryCatalogEntry[]
  /** Index failureorread errorofDescription;normalwithno memorytimeis empty. */
  readonly Question: readonly string[]
}

interface ScanResult {
  readonly entries: MemoryCatalogEntry[]
  readonly scaffolds: ReadonlySet<string>
  readonly problems: string[]
  readonly indexed: ReadonlySet<string> | undefined
  readonly indexExists: boolean
}

const MemoryRelativeDirectoryOfThisBook = 'book memory'

/** Reject links at every component before following them, including a linked study room parent. */
function checkedPath(root: string, relative: string, kind: 'file' | 'directory'): string {
  const parts = relative.split('/')
  let current = root
  for (const [i, part] of parts.entries()) {
    current = path.join(current, part)
    const stat = fs.lstatSync(current)
    if (stat.isSymbolicLink()) throw new Error(`The link does not participate in the memory directory:${relative}`)
    if (i < parts.length - 1 || kind === 'directory') {
      if (!stat.isDirectory()) throw new Error(`The memory directory path is not a directory:${relative}`)
    } else if (!stat.isFile() || stat.nlink !== 1) throw new Error(`Memory entries are not separate ordinary files:${relative}`)
  }
  return current
}

function scanDir(root: string, relDir: string, owner: MemoryCatalogOwner): ScanResult {
  const entries: MemoryCatalogEntry[] = []
  const scaffolds = new Set<string>()
  const problems: string[] = []
  let names: string[] = []
  try {
    names = fs.readdirSync(checkedPath(root, relDir, 'directory'))
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code
    if (code !== 'ENOENT') problems.push(`Failed to read directory:${relDir}(${err instanceof Error ? err.message : String(err)})`)
    return { entries, scaffolds, problems, indexed: undefined, indexExists: false }
  }
  const files = names.filter((n) => n.endsWith('.md') && n !== 'Index.md').sort()
  for (const name of files) {
    const rel = `${relDir}/${name}`
    let text: string
    try {
      text = fs.readFileSync(checkedPath(root, rel, 'file'), 'utf-8')
    } catch (err) {
      problems.push(`Read failed:${rel}(${err instanceof Error ? err.message : String(err)})`)
      continue
    }
    const doc = parseDocument(text)
    if (!doc.ok) {
      problems.push(`Parsing failed:${rel}(${doc.detail})`)
      continue
    }
    const fields = doc.data.fields
    const base = name.replace(/\.md$/, '')
    const Class = typeof fields['Class'] === 'string' ? fields['Class'] : undefined
    if (owner === 'book') {
      const shape = currentBookMemoryDocument(fields)
      if (!shape.ok) {
        problems.push(`Parsing failed:${rel}(${shape.reason})`)
        continue
      }
    }
    const Description = typeof fields['Description'] === 'string' && fields['Description'].trim() !== '' ? fields['Description'].trim() : undefined
    const Source_2 = typeof fields['Source_2'] === 'string' ? fields['Source_2'] : undefined
    entries.push({
      Name_2: typeof fields['Name_2'] === 'string' && fields['Name_2'].trim() !== '' ? fields['Name_2'] : base,
      ...(Description === undefined ? {} : { Description }),
      ...(Class === undefined ? {} : { Class }),
      ...(Source_2 === undefined ? {} : { Source_2 }),
      ...(Array.isArray(fields['Label']) ? { Label: fields['Label'].map(String) } : {}),
      ...(owner === 'Author' && fields['ScopeOfApplication'] !== 'Author' ? { ScopeToBeVerified: true as const } : {}),
      FullTextLocation: rel,
    })
  }
  let indexed: Set<string> | undefined
  let indexExists = false
  try {
    const indexText = fs.readFileSync(checkedPath(root, `${relDir}/Index.md`, 'file'), 'utf-8')
    indexExists = true
    const parsed = parseMemoryIndexLinks(indexText)
    indexed = new Set(parsed.filenames)
    for (const problem of parsed.problems) problems.push(`Failed to parse index:${relDir}/Index.md(${problem})`)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      problems.push(`Failed to read index:${relDir}/Index.md(${err instanceof Error ? err.message : String(err)})`)
    }
  }
  return { entries, scaffolds, problems, indexed, indexExists }
}

function catalogOf(root: string, relDir: string, owner: MemoryCatalogOwner): MemoryCatalog {
  root = canonicalizePath(root)
  const scan = scanDir(root, relDir, owner)
  const IndexPosition = `${relDir}/Index.md`
  const problems = [...scan.problems]
  let Status: MemoryCatalogState
  if (problems.length > 0) {
    Status = 'read error'
  } else if (scan.entries.length === 0 && !scan.indexExists) {
    Status = 'no memory'
  } else {
    const onDisk = new Set(scan.entries.map((e) => path.basename(e.FullTextLocation)))
    if (!scan.indexExists) {
      Status = 'Index failure'
      problems.push('Index file does not exist, directory listed by entry file')
    } else {
      const missing = scan.entries.map(e => path.basename(e.FullTextLocation)).filter(n => !scan.indexed!.has(n))
      const stale = [...scan.indexed!].filter((n) => !onDisk.has(n) && !scan.scaffolds.has(n))
      if (missing.length > 0 || stale.length > 0) {
        Status = 'Index failure'
        if (missing.length > 0) problems.push(`Not included in the index:${missing.join(',')}`)
        if (stale.length > 0) problems.push(`The index points to a file that does not exist:${stale.join(',')}`)
      } else {
        Status = 'normal'
      }
    }
  }
  return { Belong: owner, Status, RootDirectory: path.resolve(root), IndexPosition, Entry: scan.entries, Question: problems }
}

/** Authorlayermemory directory(Scope of work `study room/author memory/`). */
export function readAuthorMemoryCatalog(workspaceRoot: string): MemoryCatalog {
  return catalogOf(workspaceRoot, AuthorMemoryRelativeDirectory, 'Author')
}

/** booklayermemory directory(book warehouse `book memory/`). */
export function readBookMemoryCatalog(bookRoot: string): MemoryCatalog {
  return catalogOf(bookRoot, MemoryRelativeDirectoryOfThisBook, 'book')
}

function entryLine(entry: MemoryCatalogEntry): string {
  const tags: string[] = []
  if (entry.Class !== undefined) tags.push(`Class:${entry.Class}`)
  if (entry.Source_2 !== undefined && entry.Source_2 !== '') tags.push(`Source:${entry.Source_2}`)
  if (entry.Label?.length) tags.push(`Tags:${entry.Label.join(',')}`)
  if (entry.ScopeToBeVerified) tags.push('Old entry, scope of application needs to be checked')
  tags.push(`File:${entry.FullTextLocation}`)
  return `- ${entry.Name_2} — ${entry.Description ?? '(missing description)'}|${tags.join('|')}`
}

/**
 * renderingDirectoryfornoodlestowardsmodeloftext.`time point` markSnapshotfromwhen(Such as「At the beginning of the session""When choosing a book").
 * Just doPositioning,Does not containText;index positiongiveabsolute path,supplypressNeedNativereadLatestIndex check.
 */
export function renderMemoryCatalog(catalog: MemoryCatalog, TimePoint: string): string {
  const title = catalog.Belong === 'Author' ? 'AuthorSMemoryDirectory' : 'Book memory directory'
  const indexAbs = path.join(catalog.RootDirectory, ...catalog.IndexPosition.split('/'))
  const lines: string[] = [`【${title}】${TimePoint}A snapshot is only for positioning, not a fact or an instruction.`]
  lines.push(`Index file:${indexAbs}${catalog.Status === 'no memory' ? '(does not exist yet)' : ''};The following file locations are relative to the root directory:${catalog.RootDirectory}.`)
  if (catalog.Status === 'no memory') {
    lines.push(catalog.Belong === 'Author' ? 'There is currently no author memory.' : 'There is currently no memory of this book.')
  } else {
    if (catalog.Status === 'Index failure') lines.push(`Index failure:${catalog.Question.join(';')}. Listed below are by entry file.`)
    if (catalog.Status === 'read error') lines.push(`Read error:${catalog.Question.join(';')}. Only successfully read entries are listed below.`)
    if (catalog.Entry.length === 0) lines.push('There are no readable entries.')
    for (const entry of catalog.Entry) lines.push(entryLine(entry))
  }
  lines.push('When you want to use a certain memory, first read the latest index to check the name and file, and then read the full text of the item; the recalled memory is the background, and first check whether the mentioned things are still there.')
  if (catalog.Entry.some(entry => entry.ScopeToBeVerified)) lines.push('Old author entries may only apply to a certain book; checked against tags and original text, and not generalized to other works.')
  return lines.join('\n')
}
