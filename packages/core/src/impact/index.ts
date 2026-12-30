/**
 * impact analysis(Plug-in specifications §4.1/§6 invariant 3):Only recognize quotes from authentic sources in the library,in reverse directionsidegotransitive closure.
 * The service does not maintain the second set of state;**Current impact reporting,Not placing the order**(Final decision 7,2026-08-29:
 * original markImpacted putdowntravelStatuscoverwritefor「Need to review"ofPlace the orderpassTaoRetired--After the ruling is passed
 * Not affectedFinalizedowntravelSamebatchwholechange,whole batch at onceConfirmonce `design:` Submit;Compensation for traveling downstream to eat books has been finalized).
 * No caching(Final decision D1,2026-09-02):Called once per walkMarkdown Jianzheng/reverse picture,goFinishedclosure,
 * discard--NoneSnapshot,NoneStatusmachine,None watcher,None timer,Noneresident handle,ExpiredinstructuremakeonNoYescan.
 * node key=Normalized relative path within the warehouse(Final decision D2);dangling referenceReport truthfully,NoGuessChange name(Final decision D3).
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { parseDocument } from '../repo/frontmatter'
import { parseSourceRef } from '../repo/sourceRef'

/**
 * node key:Normalized relative path within the warehouse(Final decision D2).branded guard againstNot yetStandardizepathmixed inkey.
 */
declare const nodeKeyBrand: unique symbol
export type NodeKey = string & { readonly [nodeKeyBrand]: 'NodeKey' }

/** Partition(Format specification §2.1/§9.1:The path prefix is the true source area partition). */
export type Partition = 'The true source has not yet been finalized' | 'Draft area' | 'Finalized'

/** Partition decision single function:`Finalize/`→Finalized,`Draft area/`→Draft area,The rest→The true source has not yet been finalized. */
export function zoneOf(key: NodeKey | string): Partition {
  if (key.startsWith('Finalize/')) return 'Finalized'
  if (key.startsWith('Draft area/')) return 'Draft area'
  return 'The true source has not yet been finalized'
}

/**
 * Node key normalization single entry(R10):`\`→`/`,Nofoldsizewrite(git Case sensitive and true source),
 * NFC Standardize(Cross-platform clone Do not split nodes),reject `..`/absolute path/disksymbol,posix.normalize.
 * Illegal return null.
 */
export function normalizeNodeKey(rel: string): NodeKey | null {
  const value = rel.replace(/\\/g, '/').trim().normalize('NFC')
  if (value === '' || value.includes('..') || value.startsWith('/') || /^[a-zA-Z]:/.test(value)) return null
  return path.posix.normalize(value) as NodeKey
}

/** a reference edge:from Quote to.source save original row,takeCertificateuse. */
export interface Edge {
  readonly from: NodeKey
  readonly to: NodeKey
  readonly source: string
  readonly version: string
  readonly field: 'SourceCited' | 'SourceDetailedVersion'
}

/** dangling reference:from Referenced something that does not exist in the warehouse to(R4,Report truthfully,not silent). */
export interface DanglingRef {
  readonly from: NodeKey
  readonly to: NodeKey
  readonly source: string
  readonly version: string
  readonly field: Edge['field']
}

/** Parsing failed:The edges of this file cannot be included in the image(R11,income report,Skip silently). */
export interface ParseFailure {
  readonly rel: string
  readonly detail: string
}

/** The correct image created by one scan/reverse picture + dangling reference + Parsing failed(Final decision D1:Do not cache,The caller creates the). */
export interface RefGraph {
  readonly forward: ReadonlyMap<NodeKey, readonly Edge[]>
  readonly reverse: ReadonlyMap<NodeKey, readonly Edge[]>
  readonly DanglingReference: readonly DanglingRef[]
  readonly ParsingFailed: readonly ParseFailure[]
  readonly Tips: readonly string[]
}

function parseOutlineVersionRef(raw: unknown): { path: string; version: string; raw: string } | null {
  if (typeof raw !== 'string') return null
  const t = raw.trim()
  if (t === '') return null
  const m = /^(.+?)@([^/@]+)$/.exec(t)
  if (m) return { path: m[1]!, version: m[2]!, raw: t }
  return { path: t, version: '', raw: t }
}

/**
 * once walkMarkdown Jianzheng/reverse picture(R1,Algorithm fix:It is forbidden to repeatedly sweep positions when the closure is advanced.).
 * Read two source fields while reading:`Source cited`(Various forms)with `Source detailed version`(R12:final chapter→Confirm details
 * the only side of;missing @version Still builtside,creditedTips;Source snapshot different shapes,Do not read while reading).
 * frontmatter Parsing failed,Source citation syntaxWrong,pathillegalaveragetake in Parsing failed(R11).
 * dangling reference = The referenced key minus the actual file that exists,one by one existsSync(No limit .md)(R4).
 */
export function buildRefGraph(bookRoot: string): RefGraph {
  const edges: Edge[] = []
  const ParsingFailed: ParseFailure[] = []
  const Tips: string[] = []
  for (const rel of walkMarkdown(bookRoot)) {
    const text = safeRead(bookRoot, rel)
    if (text === null) {
      ParsingFailed.push({ rel, detail: 'File is not readable' })
      continue
    }
    const doc = parseDocument(text)
    if (!doc.ok) {
      ParsingFailed.push({ rel, detail: doc.detail })
      continue
    }
    const from = normalizeNodeKey(rel)
    if (from === null) {
      ParsingFailed.push({ rel, detail: 'Path cannot be normalized' })
      continue
    }
    const fields = doc.data.fields
    for (const line of sourceLines(fields)) {
      const parsed = parseSourceRef(line.startsWith('Source_2') ? line : `Source:${line}`)
      if (parsed === null) {
        ParsingFailed.push({ rel, detail: `Source citation syntax cannot be parsed: "${line}"` })
        continue
      }
      if (parsed.kind !== 'Inside the warehouse') continue // knowledge base/Author customized/Dialogue and co-creation No inner edge of warehouse
      const to = normalizeNodeKey(parsed.path)
      if (to === null) {
        ParsingFailed.push({ rel, detail: `The source reference path is illegal: "${line}"` })
        continue
      }
      edges.push({ from, to, source: line, version: parsed.version, field: 'SourceCited' })
    }
    if (fields['SourceDetailedVersion'] !== undefined) {
      const ref = parseOutlineVersionRef(fields['SourceDetailedVersion'])
      if (ref === null) {
        Tips.push(`「${rel}"of Source detailed version abnormal shape(should be <path>@<version>),unbuilt border`)
      } else {
        const to = normalizeNodeKey(ref.path)
        if (to === null) {
          ParsingFailed.push({ rel, detail: `Source detailed version pathillegal:「${ref.raw}"` })
        } else {
          if (ref.version === '') Tips.push(`「${rel}"of Source detailed version missing @version,The edge has been built but the version is unknown`)
          edges.push({ from, to, source: ref.raw, version: ref.version, field: 'SourceDetailedVersion' })
        }
      }
    }
  }
  // Sorting ensures cross-platform determinism(walk Sequence dependent file system),Press again (from,to) Remove duplicates:Repeat is
  // Traces of the author's handwriting,Count prompts but don't let the closure go through it more than once
  edges.sort((a, b) =>
    a.from < b.from ? -1 : a.from > b.from ? 1
    : a.to < b.to ? -1 : a.to > b.to ? 1
    : a.field < b.field ? -1 : a.field > b.field ? 1
    : 0)
  const deduped: Edge[] = []
  const seenPairs = new Set<string>()
  for (const edge of edges) {
    const pair = `${edge.from}\u0000${edge.to}`
    if (seenPairs.has(pair)) {
      Tips.push(`「${edge.from}"Repeated quote"${edge.to}",Only one count`)
      continue
    }
    seenPairs.add(pair)
    deduped.push(edge)
  }
  const forward = new Map<NodeKey, Edge[]>()
  const reverse = new Map<NodeKey, Edge[]>()
  for (const edge of deduped) {
    const fwd = forward.get(edge.from)
    if (fwd) fwd.push(edge)
    else forward.set(edge.from, [edge])
    const rev = reverse.get(edge.to)
    if (rev) rev.push(edge)
    else reverse.set(edge.to, [edge])
  }
  const DanglingReference: DanglingRef[] = []
  for (const edge of deduped) {
    if (!fs.existsSync(path.join(bookRoot, edge.to))) {
      DanglingReference.push({ from: edge.from, to: edge.to, source: edge.source, version: edge.version, field: edge.field })
    }
  }
  DanglingReference.sort((a, b) => a.from < b.from ? -1 : a.from > b.from ? 1 : a.to < b.to ? -1 : a.to > b.to ? 1 : 0)
  ParsingFailed.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0))
  return { forward, reverse, DanglingReference, ParsingFailed, Tips }
}

export interface ImpactReference {
  readonly relPath: NodeKey
  readonly source: string
  readonly version: string
  readonly field: Edge['field']
  readonly Partition: Partition
}

/** R1 Discipline falls on return value shape:reportNot inAny "theNothechange"Field,onlyfacts. */
export interface ImpactReport {
  readonly changed: NodeKey
  readonly references: readonly ImpactReference[]
  readonly ClosureHopByHop: readonly (readonly ImpactReference[])[]
  readonly HasBeenFinalizedAndHit: readonly (ImpactReference & { readonly Dispose: 'Compensation for having to go and eat books' })[]
  readonly DanglingReference: readonly DanglingRef[]
  readonly ParsingFailed: readonly ParseFailure[]
  readonly Tips: readonly string[]
  readonly BatchFilesCanBeEntered: readonly NodeKey[]
}

/** Change the path and normalize the input parameters:Compatible strap `Source:` Prefix with `@version` afterembellishedofWriting method. */
function normalizeChangedPath(changedPath: string): NodeKey | null {
  const value = changedPath.replace(/\\/g, '/').replace(/^Source\s*:\s*/, '').trim()
  return normalizeNodeKey(value.replace(/@[^/@]+$/, ''))
}

function walkMarkdown(root: string, dir = root): string[] {
  let entries: fs.Dirent[]
  try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return [] }
  const out: string[] = []
  for (const entry of entries) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue
    const abs = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walkMarkdown(root, abs))
    else if (entry.isFile() && entry.name.endsWith('.md')) out.push(path.relative(root, abs).replace(/\\/g, '/'))
  }
  return out
}

function sourceLines(fields: Readonly<Record<string, unknown>>): string[] {
  const raw = fields['SourceCited']
  if (typeof raw === 'string') return raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  if (Array.isArray(raw)) return raw.filter((line): line is string => typeof line === 'string').map((line) => line.trim()).filter(Boolean)
  return []
}

function safeRead(root: string, rel: string): string | null {
  try { return fs.readFileSync(path.join(root, rel), 'utf8') } catch { return null }
}

/**
 * Transitive closure for taking the opposite edge(R2).`Seen` Set is a ring/Self-loop/Uniform convergent solution for repeated edges;
 * `stop at:'Finalized'`(Default)= Hit and stop is not hit and miss:This node enters `Has been finalized and hit` and mark
 * 「Compensation for having to go and eat books",but do not continue to expand from it--The finalized chapter is not a communication source for design-side rectification.,it goes
 * Compensation for eating booksAnotheroneArticleroad.`Maximum number of hops` No limit by default,Damn `Seen` naturalreceiveconverge.
 * `graph` Can be passed in for reuse(D1 of ADR Leave a message:In the future, you only need to wrap the snapshot layer buildRefGraph).
 */
export function analyzeImpact(
  bookRoot: string,
  changedPath: string,
  options?: {
    readonly MaximumNumberOfHops?: number
    readonly StopAt?: 'Finalized' | null
    readonly graph?: RefGraph
  },
): ImpactReport {
  const changed = normalizeChangedPath(changedPath) ?? (changedPath.replace(/\\/g, '/').trim().normalize('NFC') as NodeKey)
  const graph = options?.graph ?? buildRefGraph(bookRoot)
  const StopAt = options?.StopAt === undefined ? 'Finalized' : options.StopAt
  const MaximumNumberOfHops = options?.MaximumNumberOfHops
  const Seen = new Set<NodeKey>([changed])
  const ClosureHopByHop: ImpactReference[][] = []
  const HasBeenFinalizedAndHit: (ImpactReference & { readonly Dispose: 'Compensation for having to go and eat books' })[] = []
  let Frontier: NodeKey[] = [changed]
  let Jump = 0
  while (Frontier.length > 0 && (MaximumNumberOfHops === undefined || Jump < MaximumNumberOfHops)) {
    Jump += 1
    const ThisJump: ImpactReference[] = []
    const NextLevel: NodeKey[] = []
    for (const Node of Frontier) {
      for (const Side of graph.reverse.get(Node) ?? []) {
        if (Seen.has(Side.from)) continue
        Seen.add(Side.from)
        const ref: ImpactReference = {
          relPath: Side.from,
          source: Side.source,
          version: Side.version,
          field: Side.field,
          Partition: zoneOf(Side.from),
        }
        ThisJump.push(ref)
        if (ref.Partition === 'Finalized') {
          HasBeenFinalizedAndHit.push({ ...ref, Dispose: 'Compensation for having to go and eat books' })
          if (StopAt === 'Finalized') continue
        }
        NextLevel.push(Side.from)
      }
    }
    ClosureHopByHop.push(ThisJump)
    Frontier = NextLevel
  }
  const references = ClosureHopByHop[0] ?? []
  const BatchFilesCanBeEntered = [...new Set(ClosureHopByHop.flat().filter((ref) => ref.Partition === 'The true source has not yet been finalized').map((ref) => ref.relPath))].sort()
  return {
    changed,
    references,
    ClosureHopByHop,
    HasBeenFinalizedAndHit,
    DanglingReference: graph.DanglingReference,
    ParsingFailed: graph.ParsingFailed,
    Tips: graph.Tips,
    BatchFilesCanBeEntered,
  }
}


