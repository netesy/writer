import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { spawnSync } from 'node:child_process'
import { createBook, generateBookId } from '../src/book/create'
import { deriveDesign, scanDesign } from '../src/derive/design'
import type { Concept } from '../src/inspire/concept'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
function mkRoot(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-create-'))
  roots.push(dir)
  return dir
}
afterAll(() => { for (const r of roots) { try { removeFixtureSync(r) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })

function git(cwd: string, args: readonly string[]): ReturnType<typeof spawnSync> {
  return spawnSync('git', args, { cwd, encoding: 'utf-8', windowsHide: true })
}

const sampleConcept: Concept = {
  Status: 'Confirmed',
  CoreIdeas: 'Changes in time and space on a night voyage and immortality cultivation',
  SubjectMatterAndTargetReaders: 'Classical fairy tales, readers who explore strange things',
  ProtagonistSCoreDesires: 'Seeking Immortality and Uncovering the Secret of the Ship',
  MainConflict: 'The remains of ancient cultivators awaken and ship regulations backfire',
  CoreHighlights: 'Weird waters and micro-conflict information gap',
  DifferentiationDirection: 'The rules and strange stories in the confined space of waterway Xianxia',
  MakeItClearWhatYouDonTWant: 'Brainless system slaps in the face and breaks off the engagement',
}

describe('Book building action(PRD §3.2 / R20 / N2 Concept confirmation)', () => {
  it('happy path:scaffolding+Idea Snapshot+First submission,No registration document,Contract includedid→The work sets the tone', () => {
    const ws = mkRoot()
    const r = createBook({ workspaceRoot: ws, BookTitle: 'night boat', concept: sampleConcept })
    expect(r.ok).toBe(true)
    if (!r.ok) return

    const root = r.bookRoot
    expect(fs.existsSync(path.join(root, 'work contract/contract.md'))).toBe(true)
    expect(fs.existsSync(path.join(root, 'Conception/Idea Snapshot.md'))).toBe(true)
    expect(fs.existsSync(path.join(root, 'outline/Story skeleton.md'))).toBe(true)
    expect(fs.existsSync(path.join(root, 'outline/Volume layout.md'))).toBe(true)
    expect(fs.existsSync(path.join(root, 'outline/Volume planning/volume01/outline.md'))).toBe(true)
    expect(fs.existsSync(path.join(root, 'outline/Volume planning/volume01/planning timeline.md'))).toBe(true)
    expect(fs.existsSync(path.join(root, 'outline/Volume planning/volume01/recent window.md'))).toBe(true)
    expect(fs.existsSync(path.join(root, 'world book/module declaration.md'))).toBe(true)
    expect(fs.existsSync(path.join(root, 'Finalize/volume01'))).toBe(true)
    expect(fs.existsSync(path.join(root, 'ledger/timeline.md'))).toBe(true)
    expect(fs.existsSync(path.join(root, 'book memory/inspiration.md'))).toBe(true)
    expect(fs.existsSync(path.join(root, 'Draft area/proposal'))).toBe(true)

    // bookid: b- prefix and written into the contract frontmatter
    expect(r.bookId).toMatch(/^b-[a-z0-9]+$/)
    const contract = fs.readFileSync(path.join(root, 'work contract/contract.md'), 'utf-8')
    expect(contract).toContain(`bookid: ${r.bookId}`)

    // Snapshot includes version and confirmed content
    const snap = fs.readFileSync(path.join(root, 'Conception/Idea Snapshot.md'), 'utf-8')
    expect(snap).toContain('version:')
    expect(snap).toContain('Changes in time and space on a night voyage and immortality cultivation')

    // git First submission
    const log = git(root, ['log', '--oneline'])
    expect(log.status).toBe(0)
    const lines = (log.stdout ?? '').trim().split('\n').filter((l) => l !== '')
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatch(/vol:.*Jianshu/)

    // The draft area is not included in the repository(Final decision 1):.gitignore exclude,None .gitkeep,git status clean
    expect(fs.readFileSync(path.join(root, '.gitignore'), 'utf-8')).toContain('Draft area/')
    const tracked = git(root, ['-c', 'core.quotepath=false', 'ls-files']).stdout ?? ''
    expect(tracked).not.toContain('DraftArea')
    expect(tracked).toContain('Finalize/volume01/.gitkeep')
    expect(git(root, ['status', '--porcelain']).stdout?.trim()).toBe('')
    expect(fs.existsSync(path.join(root, 'Draft area/draft'))).toBe(true)

    // R16:No registration document
    expect(fs.existsSync(path.join(ws, 'books/Register.jsonl'))).toBe(false)

    expect(deriveDesign(scanDesign(root)).Suggestions).toBe('The work sets the tone')
  })

  it('N2: Reject unconfirmed or incomplete ideas and proposals', () => {
    const ws = mkRoot()
    const incompleteConcept: Concept = {
      Status: 'Candidate',
      CoreIdeas: 'Imagination',
      SubjectMatterAndTargetReaders: 'LeaveBlank',
      ProtagonistSCoreDesires: 'LeaveBlank',
      MainConflict: 'LeaveBlank',
      CoreHighlights: 'LeaveBlank',
      DifferentiationDirection: 'LeaveBlank',
      MakeItClearWhatYouDonTWant: 'LeaveBlank',
    }
    const r = createBook({ workspaceRoot: ws, BookTitle: 'Semi-finished products', concept: incompleteConcept })
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.reason).toContain('Idea is not confirmed or incomplete')
    }
  })

  it('Same bookid The prefix is stable and does not drift with the book title(fixed as generated)', () => {
    const a = generateBookId('Book A')
    const b = generateBookId('Book A')
    expect(a).toMatch(/^b-[a-z0-9]+$/)
    expect(a).toBe(b) // Same input, same result(certainty)
    const c = generateBookId('Book Yi')
    expect(c).not.toBe(a) // Different book titles are different id(High probability)
  })

  it('Reject illegal book titles', () => {
    const ws = mkRoot()
    expect(createBook({ workspaceRoot: ws, BookTitle: 'a/b', concept: sampleConcept }).ok).toBe(false)
    expect(createBook({ workspaceRoot: ws, BookTitle: 'CON', concept: sampleConcept }).ok).toBe(false)
  })

  it('Reject directory with the same name,Failure without residue', () => {
    const ws = mkRoot()
    fs.mkdirSync(path.join(ws, 'Already have a book'))
    const r = createBook({ workspaceRoot: ws, BookTitle: 'Already have a book', concept: sampleConcept })
    expect(r.ok).toBe(false)
    expect(fs.existsSync(path.join(ws, 'Already have a book'))).toBe(true) // Keep the original directory
    expect(fs.existsSync(path.join(ws, 'books/Register.jsonl'))).toBe(false)
  })

  it('There is no rejection in the scope of work', () => {
    const r = createBook({ workspaceRoot: path.join(mkRoot(), 'ghost'), BookTitle: 'ghost book', concept: sampleConcept })
    expect(r.ok).toBe(false)
  })
})

// original「bookRegister(registry itself)"describe Blocks follow src/book/registry.ts Delete(2026-09-01,Auditor Ding4):
// spec §12 Mingwrite「original books/Register.jsonl Delete",themodulezeroproducecallSquare,onlyitselftestKeep.
// Book catalog changed to be discovered by scanning job scope,CoveritofassertinonsquareNo registration document"oneArticle.
