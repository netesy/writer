import { performance } from 'node:perf_hooks'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { register } from 'node:module'
// Node ≥22.6 Type stripping and running source code directly:No reliance on build artifacts,`pnpm build` It is a pure type access control(dsh Same style:
// tsc Only do aggregate type checking,The product is produced by the packager--see 08-22 Locally integrated trap record #12).
// The source code in the warehouse is relatively imported without extension.,Node ESM Unable to parse,Pay first .ts ofparsehooksonUpdate againimport.
register('./strip-types-loader.mjs', import.meta.url)
const { buildRefGraph, analyzeImpact } = await import('../packages/core/src/impact/index.ts')

// ── fixture:1000 Chapter + 200 bar settings(4 layer tree)= 1200 File ─────────────────────────
// settings tree:`settings/classX/sonY/ArticleN.md`,Each item refers to its previous item(ArticleN-5),each floor 5 Tie Cheng 40 level chain;
// 1000 ChaptereachQuoteonebar settings.expectedtotalsidenumber = 195(Setting chain)+ 1000(Chapter→settings)= 1195.
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-benchmark-impact-'))
const SETTING_COUNT = 200
const CHAPTER_COUNT = 1000
const doc = (fields, body) => {
  const fm = Object.entries(fields)
    .map(([k, v]) => (Array.isArray(v) ? `${k}:\n${v.join('\n')}` : `${k}: ${v}`))
    .join('\n')
  return fm === '' ? `${body}\n` : `---\n${fm}\n---\n${body}\n`
}
const ref = (p) => `  - Source:${p}@1`
const settingRel = (i) => `settings/class${i % 5}/son${Math.floor(i / 5) % 5}/Article${i}.md`
for (let i = 0; i < SETTING_COUNT; i++) {
  const rel = settingRel(i)
  const fields = i >= 5 ? { SourceCited: [ref(settingRel(i - 5))] } : {}
  fs.mkdirSync(path.join(root, path.dirname(rel)), { recursive: true })
  fs.writeFileSync(path.join(root, rel), doc(fields, `settings ${i}\n`))
}
for (let i = 0; i < CHAPTER_COUNT; i++) {
  const rel = `Finalize/volume01/${String(i + 1).padStart(4, '0')}-Chapter.md`
  const fields = { Status: 'Finalized', SourceCited: [ref(settingRel(i % SETTING_COUNT))] }
  fs.mkdirSync(path.join(root, path.dirname(rel)), { recursive: true })
  fs.writeFileSync(path.join(root, rel), doc(fields, `No. ${i + 1} Zhang Zhengwen
`))
}
const EXPECTED_EDGES = SETTING_COUNT - 5 + CHAPTER_COUNT

// ── fixture probe(You must run before taking the number,If it is not satisfied, the number cannot be thrown)──────────────────────────
// proposal §1.1 The number of was wrongly measured the first two times:fixture of Source cited Missed @version cause parseSourceRef
// Return all null,WaitYu Na "validIndex” than “found nothing.”Arriveofscan".thisprobeguard againstRepeat offender.
function probe(graph) {
  let forward = 0
  for (const list of graph.forward.values()) forward += list.length
  let reverse = 0
  for (const list of graph.reverse.values()) reverse += list.length
  if (forward !== EXPECTED_EDGES || reverse !== EXPECTED_EDGES) {
    throw new Error(`Probe failed:Right/Negative number ${forward}/${reverse} ≠ expected ${EXPECTED_EDGES}(Check fixture Is it leaking? @version or parsing failed)`)
  }
  if (graph.DanglingReference.length !== 0) throw new Error(`Probe failed:dangling reference ${graph.DanglingReference.length} ≠ 0(fixture Should be self-consistent)`)
  if (graph.ParsingFailed.length !== 0) throw new Error(`Probe failed:Parsing failed ${graph.ParsingFailed.length} ≠ 0`)
}

// one,oncescanJianzheng/reverse picture(R1 income,Also D1 premise of establishment)
let start = performance.now()
const graph = buildRefGraph(root)
const buildMs = performance.now() - start
probe(graph)

// two,Figure constructiongoodaftergo BFS closure(Prove that closures themselves are not a bottleneck)
start = performance.now()
analyzeImpact(root, 'settings/class0/son0/Article0.md', { graph })
const closureMs = performance.now() - start

// three,chasejumpScan again(Scarecrow comparison)--no one would write that,For comparison only
function naiveOneHop(dir = root, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue
    const abs = path.join(dir, entry.name)
    if (entry.isDirectory()) naiveOneHop(abs, acc)
    else if (entry.isFile() && entry.name.endsWith('.md')) acc.push(path.relative(root, abs).replace(/\\/g, '/'))
  }
  return acc
}
function naiveRescan(changed) {
  // The scarecrow of skip-by-hop rescanning:Every time the expansion jumps, the entire position will be scanned again.,Take the front edge of this round as the hit set
  const seen = new Set([changed])
  for (let grew = true; grew;) {
    grew = false
    const frontier = new Set(seen)
    for (const rel of naiveOneHop()) {
      if (seen.has(rel)) continue
      const text = fs.readFileSync(path.join(root, rel), 'utf8')
      const m = /^---\n([\s\S]*?)\n---/.exec(text)
      if (m === null) continue
      const refs = [...m[1].matchAll(/Source:([^@\n]+)@\d+/g)].map((x) => x[1])
      if (refs.some((r) => frontier.has(r))) {
        seen.add(rel)
        grew = true
      }
    }
  }
  return seen
}
start = performance.now()
const naiveSize = naiveRescan('settings/class0/son0/Article0.md').size
const naiveMs = performance.now() - start

fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
console.log(JSON.stringify({
  files: SETTING_COUNT + CHAPTER_COUNT,
  edges: EXPECTED_EDGES,
  naiveClosureNodes: naiveSize,
  buildGraphMs: Number(buildMs.toFixed(3)),
  closureMs: Number(closureMs.toFixed(3)),
  naiveRescanMs: Number(naiveMs.toFixed(1)),
  note: 'naiveRescanMs It\'s a scarecrow comparison of skip-by-hop rescanning.,no one would write that;ADR Trigger condition:Real call point delay exceeds 300ms Or a hot path consumer may appear,Then go back to the snapshot layer(Final decision D1)',
}))
