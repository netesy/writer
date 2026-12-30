import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { spawnSync } from 'node:child_process'
import { analyzeImpact, buildRefGraph, normalizeNodeKey, paths, serializeDocument, writeFileAtomic, zoneOf } from '../src/index'
import type { RefGraph } from '../src/index'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
afterAll(() => { for (const root of roots) { try { removeFixtureSync(root) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })

function mkRoot(prefix = 'webnovel-impact-'): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  roots.push(root)
  return root
}

function doc(fields: Record<string, unknown>, body = 'Text\n'): string {
  return serializeDocument(fields, body)
}

function write(root: string, rel: string, content: string): void {
  writeFileAtomic(root, rel, content)
}

/**
 * benchmark fixture:contract ← outline ← {Confirm details,Candidate outline};contract ← final chapter(by Source cited Copy
 * with Source detailed version two sides);Detailed outline → The final chapter is only Source detailed version oneArticleside.expected 7 Articleside.
 */
function seedChainFixture(root: string): void {
  write(root, paths.Contract(), doc({}, 'Contract text\n'))
  write(root, paths.Outline(1), doc({ SourceCited: ['work contract/contract.md@1'] }, 'outline\n'))
  write(root, paths.ConfirmDetails(1, 1, 'Beginning'), doc({ SourceCited: ['work contract/contract.md@1', `${paths.Outline(1)}@2`] }, 'Detailed outline\n'))
  write(root, paths.FinalChapter(1, 1, 'Beginning'), doc({
    Status: 'Finalized',
    SourceCited: ['work contract/contract.md@1', `${paths.Outline(1)}@2`],
    SourceDetailedVersion: `${paths.ConfirmDetails(1, 1, 'Beginning')}@3`,
  }, 'Text\n'))
  write(root, paths.CandidateOutline(1, 'Beginning'), doc({ SourceCited: [`${paths.Outline(1)}@2`] }, 'candidate\n'))
}

function edgeCount(graph: RefGraph): { forward: number; reverse: number } {
  let forward = 0
  for (const list of graph.forward.values()) forward += list.length
  let reverse = 0
  for (const list of graph.reverse.values()) reverse += list.length
  return { forward, reverse }
}

/** Naive total sweep closure(Reference implementation,with BFS No shared code):RepeatexpandArriveNomovepointforStop. */
function naiveClosure(graph: RefGraph, changed: string, stopAtFinalized: boolean): Set<string> {
  const edges = [...graph.forward.values()].flat()
  const seen = new Set<string>([changed])
  const expandable = new Set<string>([changed])
  let grew = true
  while (grew) {
    grew = false
    for (const edge of edges) {
      if (!expandable.has(edge.to) || seen.has(edge.from)) continue
      seen.add(edge.from)
      grew = true
      if (!(stopAtFinalized && zoneOf(edge.from) === 'Finalized')) expandable.add(edge.from)
    }
  }
  return seen
}

function closureNodes(report: ReturnType<typeof analyzeImpact>): Set<string> {
  return new Set([report.changed, ...report.ClosureHopByHop.flat().map((ref) => ref.relPath)])
}

function snapshotFiles(root: string): Map<string, string> {
  const out = new Map<string, string>()
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(abs)
      else out.set(path.relative(root, abs).replace(/\\/g, '/'), fs.readFileSync(abs, 'utf8'))
    }
  }
  walk(root)
  return out
}

describe('Affect closure:Mapping and normalization', () => {
  it('normalizeNodeKey five rules:delimiter,Nofoldsizewrite,NFC,reject .. withabsolute path,posix.normalize', () => {
    expect(normalizeNodeKey('outline\\Story skeleton.md')).toBe('outline/Story skeleton.md')
    expect(normalizeNodeKey('./outline/Story skeleton.md')).toBe('outline/Story skeleton.md')
    expect(normalizeNodeKey('outline/skeleton.MD')).toBe('outline/skeleton.MD')
    expect(normalizeNodeKey('outline/skeleton.MD')).not.toBe(normalizeNodeKey('outline/skeleton.md'))
    expect(normalizeNodeKey('outline/café.md')).toBe(normalizeNodeKey('outline/café.md'))
    expect(normalizeNodeKey('settings/../skeleton.md')).toBeNull()
    expect(normalizeNodeKey('/outline/skeleton.md')).toBeNull()
    expect(normalizeNodeKey('C:/outline/skeleton.md')).toBeNull()
    expect(normalizeNodeKey('')).toBeNull()
  })

  it('fixture probe:RightAntisidesetnumberquantityconsistentandWaitatexpected,hangingempty 0,Parsing failed 0,Throw if inconsistent(A2)', () => {
    const root = mkRoot()
    seedChainFixture(root)
    const graph = buildRefGraph(root)
    const counts = edgeCount(graph)
    const expected = 7 // outline→contract;Detailed outline→contract,Detailed outline→outline;Finalize→contract,Finalize→outline,Finalize→Detailed outline;candidate→outline
    expect(counts.forward).toBe(expected)
    expect(counts.reverse).toBe(expected)
    expect(graph.DanglingReference).toEqual([])
    expect(graph.ParsingFailed).toEqual([])
    expect(graph.Tips).toEqual([])
  })

  it('Source details version missing @version Edges are still built and included in the prompt(R12)', () => {
    const root = mkRoot()
    write(root, paths.ConfirmDetails(1, 1, 'Beginning'), doc({}, 'Detailed outline\n'))
    write(root, paths.FinalChapter(1, 1, 'Beginning'), doc({ SourceDetailedVersion: paths.ConfirmDetails(1, 1, 'Beginning') }, 'Text\n'))
    const graph = buildRefGraph(root)
    expect(edgeCount(graph).forward).toBe(1)
    expect(graph.Tips.join('\n')).toMatch(/missing @version/)
    const report = analyzeImpact(root, paths.ConfirmDetails(1, 1, 'Beginning'))
    expect(report.references.map((ref) => ref.relPath)).toContain(paths.FinalChapter(1, 1, 'Beginning'))
  })
})

describe('Affect closure:transitive closure', () => {
  it('Closure and naive full sweep reference achieve node-by-node equality,Run against each other in both modes: Stop and More(A1)', () => {
    const root = mkRoot()
    seedChainFixture(root)
    const graph = buildRefGraph(root)

    const full = analyzeImpact(root, paths.Contract(), { StopAt: null })
    expect(closureNodes(full)).toEqual(naiveClosure(graph, paths.Contract(), false))

    const stopped = analyzeImpact(root, paths.Contract())
    expect(closureNodes(stopped)).toEqual(naiveClosure(graph, paths.Contract(), true))
  })

  it('Hit is finalized:markNoteCompensation for having to go and eat books,hitThat isstopNoPastdownexpand,Not yetwriteanyFile(A3)', () => {
    const root = mkRoot()
    write(root, 'world book/Northern Territory.md', doc({}, 'Northern setting\n'))
    write(root, paths.FinalChapter(1, 1, 'Beginning'), doc({ Status: 'Finalized', SourceCited: ['world book/Northern Territory.md@1'] }, 'Text\n'))
    // Only the final chapter cites the Northern Territory;Chapter abstract cites the final chapter--If the hit is to stop, the chapter summary must not be included in the closure.
    write(root, paths.ChapterSummary(1, 1, 'Beginning'), doc({ SourceCited: [`${paths.FinalChapter(1, 1, 'Beginning')}@1`] }, 'Summary\n'))
    const before = snapshotFiles(root)
    const report = analyzeImpact(root, 'world book/Northern Territory.md')
    const after = snapshotFiles(root)
    expect(report.HasBeenFinalizedAndHit.map((ref) => ref.relPath)).toEqual([paths.FinalChapter(1, 1, 'Beginning')])
    expect(report.HasBeenFinalizedAndHit[0]!.Dispose).toBe('Compensation for having to go and eat books')
    expect(report.ClosureHopByHop).toHaveLength(1)
    expect(report.ClosureHopByHop.flat().map((ref) => ref.relPath)).not.toContain(paths.ChapterSummary(1, 1, 'Beginning'))
    expect(after.size).toBe(before.size)
    for (const [rel, text] of before) expect(after.get(rel)).toBe(text)
  })

  it('ring,Self-loop,Repeat edgeallDamnSeencollectionYesboundaryreceiveconverge(A4)', () => {
    const root = mkRoot()
    // ring:A ↔ B Reference to each other
    write(root, 'settings/A.md', doc({ SourceCited: ['settings/B.md@1'] }, 'A\n'))
    write(root, 'settings/B.md', doc({ SourceCited: ['settings/A.md@1'] }, 'B\n'))
    const cycle = analyzeImpact(root, 'settings/A.md')
    expect(closureNodes(cycle)).toEqual(new Set(['settings/A.md', 'settings/B.md']))
    // Self-loop:C quotes himself
    write(root, 'settings/C.md', doc({ SourceCited: ['settings/C.md@1'] }, 'C\n'))
    const selfLoop = analyzeImpact(root, 'settings/C.md')
    expect(selfLoop.references).toEqual([])
    // Repeat edge:same (from,to) Only one count,Repeat itself to prompt
    write(root, 'settings/Ding.md', doc({ SourceCited: ['settings/A.md@1', 'settings/A.md@2'] }, 'Ding\n'))
    const graph = buildRefGraph(root)
    const rev = graph.reverse.get('settings/A.md') ?? []
    expect(rev.filter((edge) => edge.from === 'settings/Ding.md')).toHaveLength(1)
    expect(graph.Tips.join('\n')).toMatch(/Duplicate references/)
  })

  it('Dangling references are reported explicitly:Single column when a file that does not exist is referenced,Skip silently(A5)', () => {
    const root = mkRoot()
    write(root, 'settings/E.md', doc({ SourceCited: ['settings/does not exist.md@1'] }, 'E\n'))
    const report = analyzeImpact(root, 'settings/Nothing to do.md')
    expect(report.DanglingReference).toHaveLength(1)
    expect(report.DanglingReference[0]!.from).toBe('settings/E.md')
    expect(report.DanglingReference[0]!.to).toBe('settings/does not exist.md')
  })

  it('frontmatter Report failed parsing instead of silently skipping,Bad files even referenced changed Not included in closure(A10)', () => {
    const root = mkRoot()
    write(root, 'settings/self.md', doc({}, 'self\n'))
    // frontmatter not closed → parse-error;it references changed,must appear in Parsing failed
    fs.writeFileSync(path.join(root, 'settings/Geng.md'), '---\nSource cited: Source:settings/self.md@1\n')
    const report = analyzeImpact(root, 'settings/self.md')
    expect(report.ParsingFailed).toHaveLength(1)
    expect(report.ParsingFailed[0]!.rel).toBe('settings/Geng.md')
    expect(report.ParsingFailed[0]!.detail).toMatch(/not closed/)
    expect(report.references.map((ref) => ref.relPath)).not.toContain('settings/Geng.md')
  })

  it('git checkout The results change after replacing the working tree--proveNonecache,NoneExpired(A6)', () => {
    const root = mkRoot('webnovel-impact-git-')
    const git = (args: readonly string[]): void => {
      const r = spawnSync('git', args, { cwd: root, encoding: 'utf-8', windowsHide: true })
      expect(r.status).toBe(0)
    }
    git(['init'])
    git(['config', 'user.email', 'test@example.com'])
    git(['config', 'user.name', 'test'])
    git(['config', 'commit.gpgsign', 'false'])
    write(root, 'settings/sword manual.md', doc({}, 'sword manual\n'))
    write(root, 'outline/Story skeleton.md', doc({ SourceCited: ['settings/sword manual.md@1'] }, 'skeleton\n'))
    git(['add', '-A'])
    git(['commit', '-m', 'ch: There is an edge'])
    expect(analyzeImpact(root, 'settings/sword manual.md').references.map((ref) => ref.relPath)).toEqual(['outline/Story skeleton.md'])
    write(root, 'outline/Story skeleton.md', doc({}, 'Skeleton modification\n'))
    git(['add', '-A'])
    git(['commit', '-m', 'ch: Boundless'])
    expect(analyzeImpact(root, 'settings/sword manual.md').references).toEqual([])
    git(['checkout', 'HEAD~1', '--', 'outline/Story skeleton.md'])
    expect(analyzeImpact(root, 'settings/sword manual.md').references.map((ref) => ref.relPath)).toEqual(['outline/Story skeleton.md'])
  })

  it('No new additions are made before and after the call watcher/timer/Handles and other resident resources(A7)', () => {
    const root = mkRoot()
    seedChainFixture(root)
    const before = [...process.getActiveResourcesInfo()].sort()
    analyzeImpact(root, paths.Contract())
    analyzeImpact(root, paths.Contract())
    const after = [...process.getActiveResourcesInfo()].sort()
    expect(after).toEqual(before)
  })

  it('The lower reaches of the fine line can be reached:only Source detailed version Point to it\'s finalized chapter on the first jump and drop Has been finalized and hit(A11)', () => {
    const root = mkRoot()
    seedChainFixture(root)
    const report = analyzeImpact(root, paths.ConfirmDetails(1, 1, 'Beginning'))
    expect(report.references.map((ref) => ref.relPath)).toEqual([paths.FinalChapter(1, 1, 'Beginning')])
    expect(report.references[0]!.field).toBe('SourceDetailedVersion')
    expect(report.HasBeenFinalizedAndHit.map((ref) => ref.relPath)).toEqual([paths.FinalChapter(1, 1, 'Beginning')])
  })

  it('Partition labeling:Draft area/The true source has not yet been finalized/The three categories of co-occurrences have been finalized and are correct one by one,The files that can be entered into batches only contain the true source and have not yet been finalized.(A12)', () => {
    const root = mkRoot()
    write(root, paths.Contract(), doc({}, 'Contract text\n'))
    write(root, paths.Outline(1), doc({ SourceCited: ['work contract/contract.md@1'] }, 'outline\n'))
    write(root, paths.CandidateOutline(1, 'Beginning'), doc({ SourceCited: ['work contract/contract.md@1'] }, 'candidate\n'))
    write(root, paths.FinalChapter(1, 1, 'Beginning'), doc({ Status: 'Finalized', SourceCited: ['work contract/contract.md@1'] }, 'Text\n'))
    const report = analyzeImpact(root, paths.Contract())
    const byRel = new Map(report.references.map((ref) => [ref.relPath, ref.Partition]))
    expect(byRel.get(paths.CandidateOutline(1, 'Beginning'))).toBe('DraftArea')
    expect(byRel.get(paths.Outline(1))).toBe('The true source has not yet been finalized')
    expect(byRel.get(paths.FinalChapter(1, 1, 'Beginning'))).toBe('Finalized')
    expect(report.BatchFilesCanBeEntered).toEqual([paths.Outline(1)])
    expect(report.BatchFilesCanBeEntered.every((rel) => zoneOf(rel) === 'The true source has not yet been finalized')).toBe(true)
  })
})
