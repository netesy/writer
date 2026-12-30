import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { scanBooks, hasBooks } from '../src/bookshelf'
import { parseBookPathInput, resolveToBookPath } from '../src/paths'
import { renderOverview, renderCurrentBook, attachStatusToAgent, progressLineOf } from '../src/status-context'
import { validateWorkspacePath, scaffoldStudy, STUDY_DIRS } from '../src/workspace'
import { removeFixtureSync } from '../../core/tests/helpers/remove-fixture'

const roots: string[] = []
function mkTemp(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  roots.push(dir)
  return dir
}
afterAll(() => {
  for (const r of roots) removeFixtureSync(r)
})

/** Temporary scope of work:Book signing+contract. */
function makeWorkspace(): string {
  const dir = mkTemp('webnovel-scan-')
  const book = path.join(dir, 'stars')
  fs.mkdirSync(path.join(book, 'work contract'), { recursive: true })
  fs.writeFileSync(path.join(book, 'work contract', 'contract.md'), '---\nbookid: xingchen-001\n---\nText\n', 'utf8')
  return dir
}

describe('bookshelf bookshelf scan', () => {
  it('Scan the subdirectory containing the contract into a book,bookid from frontmatter read', () => {
    const ws = makeWorkspace()
    const books = scanBooks(ws)
    expect(books).toHaveLength(1)
    expect(books[0]).toMatchObject({ name: 'stars', bookId: 'xingchen-001' })
    expect(books[0].root).toBe(path.join(ws, 'stars'))
    expect(hasBooks(ws)).toBe(true)
  })

  it('Empty working range:no books', () => {
    const ws = mkTemp('webnovel-scan-empty-')
    expect(scanBooks(ws)).toEqual([])
    expect(hasBooks(ws)).toBe(false)
  })

  it('Subdirectories without a contract do not count as books', () => {
    const ws = mkTemp('webnovel-scan-nocontract-')
    fs.mkdirSync(path.join(ws, 'study room'), { recursive: true })
    fs.mkdirSync(path.join(ws, 'Essay'), { recursive: true })
    expect(scanBooks(ws)).toEqual([])
  })

  it('Output in order(by directory name),certainty', () => {
    const ws = mkTemp('webnovel-scan-sort-')
    for (const name of ['Book B', 'Letter A']) {
      fs.mkdirSync(path.join(ws, name, 'work contract'), { recursive: true })
      fs.writeFileSync(path.join(ws, name, 'work contract', 'contract.md'), '---\nbookid: x\n---\n', 'utf8')
    }
    expect(scanBooks(ws).map((b) => b.name)).toEqual(['Book B', 'Letter A'])
  })
})

describe('paths Current book path analysis', () => {
  const roots = new Map([
    ['book-a', 'D:/repo/book warehouse/A'],
    ['book-b', 'D:/repo/book warehouse/B'],
  ])
  const rootOf = (id: string): string | undefined => roots.get(id)

  it('bookid+Relative path within the warehouse → Absolute path within the warehouse', () => {
    const r = resolveToBookPath(rootOf, 'book-a:outline/Story skeleton.md')
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.path).toContain('book warehouse')
  })

  it('Naked relative paths rejected(PRD §4.7)', () => {
    const r = resolveToBookPath(rootOf, 'outline/Story skeleton.md')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toContain('Naked relative paths rejected')
    expect(parseBookPathInput('outline/Story skeleton.md').kind).toBe('bare-relative')
  })

  it('unknown bookid reject', () => {
    const r = resolveToBookPath(rootOf, 'ghost:work contract/contract.md')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toContain('Unknown bibliography')
  })

  it('escape(../)reject', () => {
    const r = resolveToBookPath(rootOf, 'book-a:../../outside.md')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toContain('escape')
  })

  it('absolute path:Direct release and then judgment by the access control', () => {
    const absolute = process.platform === 'win32' ? 'D:/repo/book warehouse/A/outline/skeleton.md' : '/repo/book warehouse/A/outline/skeleton.md'
    const r = resolveToBookPath(rootOf, absolute)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.path).toContain('outline/skeleton.md')
  })
})

describe('status-context state injection', () => {
  it('renderOverview:Empty workspace gives new entry', () => {
    const ws = mkTemp('webnovel-status-')
    const text = renderOverview(ws)
    expect(text).toContain('[Workspace Overview]')
    expect(text).toContain('There are no books yet')
    expect(text).toContain('Create a new book')
  })

  it('renderOverview:There are books listed with book titles and booksid', () => {
    const ws = makeWorkspace()
    const text = renderOverview(ws)
    expect(text).toContain('"Stars"')
    expect(text).toContain('xingchen-001')
    expect(text).toContain('continue writing this book')
  })

  it('renderCurrentBook:choosebookreturncomplexcontainsbook title,bookid and current situation', () => {
    const text = renderCurrentBook('stars', 'xingchen-001', 'Current advancement:No.1volume·No.2Chapter Final draft preparation and precipitation')
    expect(text).toContain('What I am writing now is "Stars"')
    expect(text).toContain('xingchen-001')
    expect(text).toContain('Current advancement')
  })

  it('attach:bookrackfactsevery timefromFileread,Noneedsessionrecord', () => {
    let registered: { name: string; order: number; text: (a: unknown) => string } | null = null
    const fakeCtx = {
      systemPrompt: {
        context: (c: unknown) => {
          const entry = c as NonNullable<typeof registered>
          if (entry.name === 'webnovel.status') registered = entry
        },
      },
      inject: (_deps: unknown, cb: (scope: unknown) => void) => {
        cb(fakeCtx)
        return { dispose: () => Promise.resolve() }
      },
    }
    const ws = makeWorkspace()
    const deps = {
      workspaceRoot: () => ws,
    }
    const dispose = attachStatusToAgent(fakeCtx as never, deps)
    expect(dispose).toBeDefined()
    expect(registered).not.toBeNull()
    expect(registered!.name).toBe('webnovel.status')
    expect(registered!.text({})).toContain('[Workspace Overview]')
    fs.mkdirSync(path.join(ws, 'Night flight', 'work contract'), { recursive: true })
    fs.writeFileSync(path.join(ws, 'Night flight', 'work contract', 'contract.md'), '---\nbookid: yehang-002\n---\n')
    expect(registered!.text({})).toContain('"Night Flight"')
    expect(dispose).toBeDefined()
  })
})

describe('workspace Installation', () => {
  it('Verify:Ordinary directory passes', () => {
    const dir = mkTemp('webnovel-ws-')
    const r = validateWorkspacePath(dir, () => undefined, () => false)
    expect(r.ok).toBe(true)
  })

  it('Verify:itself is git Warehouse rejected', () => {
    const dir = mkTemp('webnovel-wsgit-')
    fs.mkdirSync(path.join(dir, '.git'))
    const r = validateWorkspacePath(dir, () => undefined, () => false)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toContain('git warehouse')
  })

  it('Verify:fall on others git Rejected inside the warehouse', () => {
    const outer = mkTemp('webnovel-outer-')
    fs.mkdirSync(path.join(outer, '.git'))
    const inner = path.join(outer, 'child')
    fs.mkdirSync(inner)
    const r = validateWorkspacePath(inner, () => undefined, () => false)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toContain('git Inside the warehouse')
  })

  it('Verify:Already workspace or be rejected below', () => {
    const dir = mkTemp('webnovel-wsowned-')
    expect(validateWorkspacePath(dir, () => ({ owned: true }), () => false).ok).toBe(false)
    const inner = path.join(dir, 'sub')
    fs.mkdirSync(inner)
    expect(validateWorkspacePath(inner, () => undefined, () => true).ok).toBe(false)
  })

  it('Study scaffolding:Create four directories and make them idempotent', () => {
    const dir = mkTemp('webnovel-study-')
    const created = scaffoldStudy(dir)
    expect(created.length).toBe(STUDY_DIRS.length)
    for (const d of STUDY_DIRS) {
      expect(fs.statSync(path.join(dir, 'study room', d)).isDirectory()).toBe(true)
    }
    // Idempotent:Calling again does not throw and the directory is still there
    scaffoldStudy(dir)
    for (const d of STUDY_DIRS) {
      expect(fs.statSync(path.join(dir, 'study room', d)).isDirectory()).toBe(true)
    }
  })
})

describe('progressLineOf Current status of book selection(A row of fixed shapes,Scan only the current volume)', () => {
  it('When there is chapter activity, a fixed shape line is output.;Two consecutive evaluations are exactly the same', () => {
    const dir = mkTemp('webnovel-progress-')
    // Structure has a recent window+Minimum library of candidate outlines
    fs.mkdirSync(path.join(dir, 'Outline_2', 'VolumePlanning', 'volume01'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'Outline_2', 'VolumePlanning', 'volume01', 'recent window.md'), '# recent window\n\n- Chapter 1 [Confirmed〕\n\n', 'utf8')
    fs.mkdirSync(path.join(dir, 'DraftArea', 'Chapter details'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'DraftArea', 'Chapter details', 'volume01-Chapter 1.md'), '---\nStatus: candidate\n---\n', 'utf8')
    const line = progressLineOf(dir)
    expect(line).toBe('volume01 No.0000Chapter Chapter 1 · Chapter details(To be confirmed)')
    expect(progressLineOf(dir)).toBe(line)
  })

  it('Provide advancement tips when there is no chapter planning', () => {
    const dir = mkTemp('webnovel-progress-empty-')
    const line = progressLineOf(dir)
    expect(line).toContain('No chapters planned yet')
  })
})
