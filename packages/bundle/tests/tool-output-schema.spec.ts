import { describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { computeReview } from '@webnovel/review'
import { createNovelTools } from '../src/novel-tools'
import { EditorRequestHub } from '../src/study/editor-requests'
import { nativeWriteStub } from './fixtures/native-write-stub'
import { removeFixtureSync } from '../../core/tests/helpers/remove-fixture'

const OUTLINE_LINES = ['# Chapter details', '', '## positioning segment', '', '### Source fields and merge relationships', 'Exploration chapter, single chapter undertaking', '', '### Chapter function', '', '- [Hard〕openingpointnameProtagonist', '', '### perspective and focus', 'Protagonist\'s perspective', '', '### Space-time anchoring', 'city gate, early morning', '', '### start and end boundaries', 'arrival to discovery', '', '### Storyline and Commitment Distribution', 'Advance the main line', '', '### information boundary', 'Disclose only what you see', '', '### Mood and Rhythm Targets', 'tension hook', '', '### Precondition check results', 'Checked, no blanks left', '', '## Detailed outline section', '', '### unit 1', '', '- target: opening', '- characters: Protagonist', '- time and space: city gate', '- action/conflict: Cross-examination', '- Information disclosure: clues', '- status change: calm to alert', '']
const CONCEPT = { Status: 'Confirmed', CoreIdeas: 'x', SubjectMatterAndTargetReaders: 'x', ProtagonistSCoreDesires: 'x', MainConflict: 'x', CoreHighlights: 'x', DifferentiationDirection: 'x', MakeItClearWhatYouDonTWant: 'x' }

describe('Tools output.schema Consistent with the actual return shape(dsh validator)', () => {
  it('All tools schema in dsh supportsonsetwithin,actualReturnvalueconform to schema', async () => {
    const repoRoot = path.resolve(__dirname, '..', '..', '..')
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'probe-'))
    try {
    const editorRequests = new EditorRequestHub()
    const tools = createNovelTools({ nativeWrite: nativeWriteStub, workspaceRoot: () => ws, bookRootOfBookId: () => path.join(ws, 'Exploring books'), testTools: true, editorRequests })
    const sc = { agent: { id: 'a', session: { append: () => {} } } }
    const call = (n: string, a: Record<string, unknown>) => tools.find((t) => t.name === n)!.execute(a, sc as never)
    const shapes: Record<string, string[]> = {}
    const captured = new Map<string, unknown[]>()
    const rec = (n: string, v: unknown) => {
      captured.set(n, [...(captured.get(n) ?? []), v])
      const keys = v && typeof v === 'object' ? Object.keys(v as object) : ['<non-object:' + typeof v + '>']
      shapes[n] = Array.from(new Set([...(shapes[n] ?? []), ...keys])).sort()
    }
    const created = await call('novel_create_book', { bookName: 'Exploring books', concept: CONCEPT }) as { bookId: string }
    rec('novel_create_book', created)
    const bookId = created.bookId
    for (const [n, a] of [
      ['novel_select_book', { bookId }],
      ['novel_seed_min_design', { bookId }],
      ['novel_get_story_status', { bookId }],
      ['novel_check_book', { bookId }],
      ['novel_begin_chapter', { bookId }],
      ['novel_check_book', { bookId, approved: true }],
      ['novel_search_finalized', { bookId, query: 'Lin Zhou' }],
      ['novel_search_finalized', { bookId, query: '' }],
      ['novel_update_contract', { bookId, partName: 'SubjectMatterAndReaderPositioning', state: 'Confirmed', content: 'x' }],
      ['novel_update_skeleton', { bookId, Text_2: '# Story skeleton\n\n- Act 1 [Confirmed〕\n' }],
      ['novel_roll_window', { bookId, Volume: 1, action: 'Append', Name_2: 'Explore the chapter' }],
      ['novel_confirm_worldbook_entry', { bookId, Module: 'Profile', Name_2: 'A', Type: 'Characters', Nature: 'Plan_2', Status: 'Confirmed', Source_2: 'conversation' }],
      ['novel_get_book_progress', { bookId }],
      ['novel_prepare_pack', { bookId, Volume: 1, Chapter: 1, ChapterName: 'Explore the chapter' }],
      ['novel_settle_chapter', { bookId, Volume: 1, Chapter: 1, ChapterName: 'Explore the chapter', summary: 'x', RecordOfDecision: ' ' }],
      ['novel_assemble_materials', { bookId, Volume: 1, Chapter: 1, ChapterName: 'Explore the chapter' }],
      ['novel_note_pending', { bookId, Name_2: 'Tan Liubai', Description_2: 'x' }],
      ['novel_record_memory', { scope: 'book', Operation: 'New', bookId, Name_2: 'Exploration', Description: 'x', Class: 'decision making', Label: ['x'], Source_2: 'conversation', Text_2: 'x' }],
      ['novel_record_review_findings', { bookId, Volume: 1, Chapter: 1, ChapterName: 'Explore the chapter', ModuleName: 'does not exist', Discovery: [] }],
      ['novel_new_outline_draft', { bookId, Volume: 1, Chapter: 1, ChapterName: 'Explore the chapter', Text_2: 'x', SourceCited: ['x@1'] }],
      ['novel_confirm_outline', { bookId, Volume: 1, Chapter: 1, ChapterName: 'Explore the chapter' }],
      ['novel_apply_revision', { bookId, Volume: 1, Chapter: 1, ChapterName: 'Explore the chapter', Text_2: 'x', Basis: 'x' }],
      ['novel_update_volume_layout', { bookId, Text_2: '# Volume layout\n\n- volume01 [Confirmed〕\n' }],
      ['novel_confirm_volume_outline', { bookId, Volume: 1, Text_2: '# Volume Outline\n' }],
    ] as Array<[string, Record<string, unknown>]>) {
      try { rec(n, await call(n, a)) } catch (e) { shapes[n] = ['<throw:' + (e as Error).message.slice(0, 40) + '>'] }
    }
    // successbranch:makeQiprefixafterRun againonewheel outline/pack/settle
    const body = OUTLINE_LINES.join(String.fromCharCode(10))
    rec('novel_new_outline_draft', await call('novel_new_outline_draft', { bookId, Volume: 1, Chapter: 1, ChapterName: 'Explore the chapter2', Text_2: body, SourceCited: ['work contract/contract.md@1'] }))
    rec('novel_confirm_outline', await call('novel_confirm_outline', { bookId, Volume: 1, Chapter: 1, ChapterName: 'Explore the chapter2' }))
    rec('novel_assemble_materials', await call('novel_assemble_materials', { bookId, Volume: 1, Chapter: 1, ChapterName: 'Explore the chapter2' }))
    const reviewKey = { Volume: 1, Chapter: 1, ChapterName: 'Explore the chapter2' }
    const bookRoot = path.join(ws, 'Exploring books')
    const draftDir = path.join(bookRoot, 'Draft area/draft/volume01-Explore the chapter2')
    fs.mkdirSync(draftDir, { recursive: true })
    fs.writeFileSync(path.join(draftDir, 'manuscript1.md'), '---\nrole: Manuscript to be reviewed\n---\n\nProtagonistgoEntering the citydoor.\n')
    const fingerprint = computeReview(bookRoot, reviewKey).record!.ReadingFingerprints
    rec('novel_record_review_findings', await call('novel_record_review_findings', { bookId, ...reviewKey, ModuleName: 'Chapter structure review', Discovery: [], ReadingFingerprints: fingerprint }))
    editorRequests.open(sc.agent, {
      requestId: 'schema1', intent: 'polish', dirty: false, hash: 'abc', ref: { space: 'book:probe', path: 'Draft area/draft/manuscript1.md' },
      document: { owner: 'Exploring books', path: 'Draft area/draft/manuscript1.md', space: 'book:probe', version: 1, absolutePath: path.join(ws, 'Exploring books', 'manuscript1.md') },
      selection: { text: 'Original sentence.', line: 1, before: '', after: '' },
    })
    rec('novel_editor_suggest', await call('novel_editor_suggest', { requestId: 'schema1', kind: 'replace', text: 'Corrected sentences.', note: 'Smoother.' }))
    rec('novel_editor_suggest', await call('novel_editor_suggest', { requestId: 'missing1', kind: 'none' }))
    // Use the installed bundle dependency, never an old copy left in the pnpm store.
    // Node avoids Vite's handling of percent-encoded Windows paths here.
    const bundleRequire = createRequire(path.join(repoRoot, 'packages/bundle/package.json'))
    const library = bundleRequire.resolve('@deepseek-ai/dsh-tools')

    const cases = tools.map((t) => ({
      name: t.name,
      schema: (t as { output?: { schema?: unknown } }).output?.schema,
      values: captured.get(t.name) ?? [],
    }))
    const payload = path.join(ws, 'cases.json')
    fs.writeFileSync(payload, JSON.stringify(cases), 'utf-8')
    const script = [
      'const fs = require("node:fs")',
      'const { pathToFileURL } = require("node:url")',
      'const cases = JSON.parse(fs.readFileSync(process.argv[2], "utf-8"))',
      'async function main() {',
      '  const m = await import(pathToFileURL(process.argv[3]).href)',
      '  if (typeof m.validateJsonSchemaValue !== "function") throw new Error("validator absent")',
      '  if (typeof m.assertSupportedJsonSchema !== "function") throw new Error("subset assertion absent")',
      '  const out = []',
      '  let checked = 0',
      '  for (const c of cases) {',
      '    if (c.schema === undefined) { out.push(c.name + ": missing output.schema"); continue }',
      '    checked++',
      '    try { m.assertSupportedJsonSchema(c.schema) } catch (e) { out.push(c.name + ": schema Out of support subset " + e.message) }',
      '    for (const v of c.values) {',
      '      checked++',
      '      const vio = m.validateJsonSchemaValue(c.schema, v)',
      '      if (Array.isArray(vio) && vio.length > 0) out.push(c.name + ": The return value does not match schema " + vio.join("; "))',
      '    }',
      '  }',
      '  fs.writeFileSync(process.argv[4], JSON.stringify({ checked, out }), "utf-8")',
      '}',
      'main().catch((e) => { console.error(e.message); process.exit(3) })',
    ].join(String.fromCharCode(10))
    const scriptPath = path.join(ws, 'verify.cjs')
    fs.writeFileSync(scriptPath, script, 'utf-8')
    const outPath = path.join(ws, 'out.json')
    const checked = spawnSync(process.execPath, [scriptPath, payload, library, outPath], { encoding: 'utf-8', windowsHide: true })
    expect(checked.status, checked.stderr || checked.stdout).toBe(0)
    const report = JSON.parse(fs.readFileSync(outPath, 'utf-8')) as { checked: number; out: string[] }
    // guard againstemptyturn:MustTrueofVerifypassed(20 a schema + eachsinceReturnvalue)
    console.log('[schema Verify] Number of tools=' + tools.length + ' Number of verification items=' + report!.checked + ' Violation=' + report!.out.length)
    expect(report!.checked, 'The number of verification items should cover all tools').toBeGreaterThan(tools.length)
    const failures: string[] = report!.out

    expect(failures, failures.join(String.fromCharCode(10))).toEqual([])
    } finally {
      removeFixtureSync(ws)
    }
  }, 30_000) // Full tool lifecycle plus Git/Node subprocesses on Windows CI.
})
