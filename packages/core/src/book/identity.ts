/**
 * bookshelf scan(PRD §7.1 / plugin-spec §12「bibliographyrecordbyscanScope of worksendNow).
 *
 * Scan subdirectories under the root of the working scope:Contains `work contract/contract.md` That isonebook.
 * `bookid` from contract frontmatter read(core repo/readDoc).
 * **Derived data only serves as locator(Criterion four)**--This module only gives path and identity,NoproduceoutConclusion,Nodoauthoritylocation;
 * identitywithcontentuniformlyreturnreadtrue source.NowriteanyRegisterFile(R16 Repealed books/Register.jsonl).
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { authorDocumentPath } from '../revise/document'
import { parseDocument } from '../repo/frontmatter'
import { canonicalizePath, isFullyQualifiedPath } from '../gate/canonical'

/** Directory tree constant countermeasures:Contract Catalog(with core LAYOUT.contract consistent,Prevent string drift). */
const CONTRACT_DIR = 'work contract'
const CONTRACT_FILE = 'contract.md'

/** Identify a book from the actual target's ancestors, regardless of the caller's cwd. */
export function containingBookRoot(target: string): string | undefined {
  if (!isFullyQualifiedPath(target)) return undefined
  let current = canonicalizePath(target)
  for (;;) {
    try {
      if (fs.statSync(path.join(current, CONTRACT_DIR, CONTRACT_FILE)).isFile()) return current
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code !== 'ENOENT' && code !== 'ENOTDIR') throw error
    }
    const parent = path.dirname(current)
    if (parent === current) return undefined
    current = parent
  }
}

export interface WorkspaceBook {
  /** directory name(i.e. the title of the book,Format specification §2.1 `<book title>/`). */
  readonly name: string
  /** contract frontmatter of `bookid`(When missing, it is undefined,Mark for revision). */
  readonly bookId: string | undefined
  /** shucanggenabsolute path. */
  readonly root: string
}

/**
 * ColumnoutScope of workdownAllbook.JudgmentAccording toFour:Read-only true source file structure,outputderivednumberAccording to.
 * A subdirectory containing a contract document is considered a book(Does not rely on registration).
 */
export function scanWorkspaceBooks(workspaceRoot: string): WorkspaceBook[] {
  const root = path.resolve(workspaceRoot)
  const books: WorkspaceBook[] = []
  let entries: fs.Dirent[] = []
  try {
    entries = fs.readdirSync(root, { withFileTypes: true })
  } catch {
    return []
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    let contractPath: string
    try { contractPath = authorDocumentPath(root, path.join(entry.name, CONTRACT_DIR, CONTRACT_FILE)) }
    catch { continue }
    if (!isFile(contractPath)) continue
    books.push({
      name: entry.name,
      bookId: readBookId(contractPath),
      root: path.join(root, entry.name),
    })
  }
  // Sort stable(by directory name),Guarantee overviewoutputOK.
  books.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  return books
}

/** Determine whether there are books under the scope of work(Is the overview empty?/YesNogo"Create a new book"entrance). */
export function hasBooks(workspaceRoot: string): boolean {
  return scanWorkspaceBooks(workspaceRoot).length > 0
}

function isFile(p: string): boolean {
  try {
    return fs.statSync(p).isFile()
  } catch {
    return false
  }
}

/** Read the contract frontmatter of `bookid`;Parsing failed/Missing return undefined(Not authoritative,Target only). */
function readBookId(contractPath: string): string | undefined {
  let text: string
  try {
    text = fs.readFileSync(contractPath, 'utf8')
  } catch {
    return undefined
  }
  const result = parseDocument(text)
  if (!result.ok) return undefined
  const id = result.data.fields['Bookid']
  return typeof id === 'string' && id !== '' ? id : undefined
}

/** IDs select exactly one current book; ambiguous IDs never pick the first. */
export function uniqueBookRoot(workspaceRoot: string, bookId: string): string | undefined {
  const matches = scanWorkspaceBooks(workspaceRoot).filter(book => book.bookId === bookId)
  return matches.length === 1 ? matches[0]!.root : undefined
}
