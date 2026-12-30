import { writeReadyDesign } from '../../core/tests/fixtures/ready-design'
import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { spawnSync } from 'node:child_process'
import { createNovelTools } from '../src/novel-tools'
import { computeReview, listChecks, registerDefaultChecks } from '@webnovel/review'
import { nativeWriteStub } from './fixtures/native-write-stub'
import { paths, serializeDocument } from '@webnovel/core'
import { removeFixtureSync } from '../../core/tests/helpers/remove-fixture'

const roots: string[] = []
function mkWs(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-chain-'))
  roots.push(dir)
  return dir
}
afterAll(() => { for (const r of roots) { try { removeFixtureSync(r) } catch { /* Windows Handle delayed release */ } } })

function makeTools(ws: string) {
  const tools = createNovelTools({
    nativeWrite: nativeWriteStub,
    workspaceRoot: () => ws,
    bookRootOfBookId: (id) => path.join(ws, 'Link book'),
    testTools: true,
  })
  const call = async (name: string, args: Record<string, unknown>) => {
    const tool = tools.find((t) => t.name === name)!
    expect(tool, `Tools ${name} Should have been registered`).toBeDefined()
    return (await tool.execute(args, { agent: { id: 'agent-1', session: { append: () => {} } } })) as Record<string, unknown> & { ok: boolean }
  }
  return { call }
}

const CONCEPT = {
  Status: 'Confirmed',
  CoreIdeas: 'x', SubjectMatterAndTargetReaders: 'x', ProtagonistSCoreDesires: 'x', MainConflict: 'x',
  CoreHighlights: 'x', DifferentiationDirection: 'x', MakeItClearWhatYouDonTWant: 'x',
}

function candidateBody(): string {
  return [
    '# Chapter details', '',
    '## positioning segment', '',
    '### Source fields and merge relationships', 'The opening task is undertaken in a single chapter', '',
    '### Chapter function', '', '- [Hard〕The protagonist must be named and appear at the opening', '',
    '### perspective and focus', 'Protagonist\'s perspective', '',
    '### Space-time anchoring', 'City gate, early morning', '',
    '### start and end boundaries', 'From arriving at the city gate to discovering something strange', '',
    '### Storyline and Commitment Distribution', 'Advance mainline commitments', '',
    '### information boundary', 'Only reveal what the protagonist sees', '',
    '### Mood and Rhythm Targets', 'Leave a hook after tension', '',
    '### Precondition check results', 'The source and window have been checked, and the preset settings are not blank.', '',
    '## Detailed outline section', '',
    '### unit 1', '',
    '- target: opening', '- characters: Protagonist', '- time and space: city gate', '- action/conflict: Cross-examination and discovery', '- Information disclosure: Abnormal clues', '- status change: from calm to alert', '',
  ].join('\n')
}

function git(root: string, args: string[]) {
  return spawnSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: root, encoding: 'utf-8' })
}

async function makeBook(ws: string, call: (name: string, args: Record<string, unknown>) => Promise<Record<string, unknown> & { ok: boolean }>) {
  const created = await call('novel_create_book', { bookName: 'Link book', concept: CONCEPT })
  expect(created.ok).toBe(true)
  const bookId = (created as { bookId: string }).bookId
  await call('novel_select_book', { bookId })
  const seeded = await call('novel_seed_min_design', { bookId })
  expect(seeded.ok).toBe(true)
  writeReadyDesign(path.join(ws, 'Link book'))
  return { ...created, bookId }
}

describe('Running link wiring(Tool face acceptance)', () => {
  it('#165 Status,Progresscardwithfinal packageconsistentreportemptySetplanandTemplateTo be verified', async () => {
    const ws = mkWs()
    const { call } = makeTools(ws)
    const { bookId } = await makeBook(ws, call)
    const root = path.join(ws, 'Link book')
    const seeded = await call('novel_seed_min_design', { bookId })
    expect(seeded.ok).toBe(true)
    expect(seeded.message).not.toContain('Ready to start writing')
    const status = await call('novel_get_story_status', { bookId })
    const design = status.design as { Suggestions: string; ContentIssues: unknown[] }
    expect(design.Suggestions).not.toBe('Ready to write')
    const progress = await call('novel_get_book_progress', { bookId })
    expect(progress.ContentIssues).toEqual(design.ContentIssues)
    expect(progress.PendingDeviation).toEqual([])
    expect(progress.SuspectedSpaceOccupancyAwaitsVerification).toHaveLength(2)
    expect(progress.Rendering).toContain('Suspected template placeholder needs to be checked')
    const key = { Volume: 1, Chapter: 1, ChapterName: 'opening mission' }
    const dir = path.join(root, paths.DraftDirectory(1, key.ChapterName))
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'manuscript1.md'), serializeDocument({ Role: 'ManuscriptToBeReviewed', Selected: true }, 'The boy heard the bell in the rain.'))
    const pack = await call('novel_prepare_pack', { bookId, ...key })
    expect(pack.ok, JSON.stringify(pack)).toBe(true)
    const report = fs.readFileSync(path.join(root, paths.PendingPackageCatalog(1, key.ChapterName), 'volume reconciliation.md'), 'utf8')
    expect(report).toContain('Suspected template placeholder needs to be checked')
    expect(report).not.toContain('Unfulfilled plan: opening mission')
    expect(report).not.toContain('No deviation')
  })

  it('Confirm details:design(chNNNN): Submit;Batch documents are submitted with;Idempotent replay, no rewriting, no duplication of submissions', async () => {
    const ws = mkWs()
    const { call } = makeTools(ws)
    const { bookId } = await makeBook(ws, call)
    const bookRoot = path.join(ws, 'Link book')
    const count = () => git(bookRoot, ['rev-list', '--count', 'HEAD']).stdout?.trim()

    // Candidate outline(Draft area,But tool submission)
    const draft = await call('novel_new_outline_draft', { bookId, Volume: 1, Chapter: 1, ChapterName: 'opening mission', Text_2: candidateBody(), SourceCited: ['work contract/contract.md@1', 'world book/Profile/Protagonist.md@1'] })
    expect(draft.ok).toBe(true)
    const candidateCount = count()

    // Correction documents in the same batch:First change the volume layout(Downstream rectification of upstream proposals),Submit the entire batch at once with confirmation
    const layout = path.join(bookRoot, 'outline/Volume layout.md')
    fs.writeFileSync(layout, `${fs.readFileSync(layout, 'utf-8')}- volume02 [Leave blank〕
`, 'utf-8')

    const confirmed = await call('novel_confirm_outline', {
      bookId, Volume: 1, Chapter: 1, ChapterName: 'opening mission', BatchFile: ['outline/Volume layout.md'],
    })
    expect(confirmed.ok).toBe(true)
    const subject = git(bookRoot, ['log', '-1', '--pretty=%s', '--', 'outline/Volume planning/volume01/Chapter details/0001-opening mission.md']).stdout?.trim()
    expect(subject).toBe('design(ch0001): Confirm details·opening mission')
    const names = git(bookRoot, ['-c', 'core.quotepath=false', 'show', '--name-only', '--pretty=format:', 'HEAD']).stdout?.split('\n').map((l) => l.trim())
    expect(names).toContain('outline/Volume layout.md')
    expect(Number(count())).toBe(Number(candidateCount) + 1)

    // Idempotent replay:candidateAlreadydelete,true sourceAlreadyfallBit → Run the supplementary submission channel once,No changes, no new commits
    const replay = await call('novel_confirm_outline', { bookId, Volume: 1, Chapter: 1, ChapterName: 'opening mission' })
    expect(replay.ok).toBe(true)
    expect(String(replay.message)).toMatch(/Idempotent replay|No changes/)
    expect(count()).toBe(String(Number(candidateCount) + 1))
    expect(fs.existsSync(path.join(bookRoot, 'Draft area/Chapter details/volume01-opening mission.md'))).toBe(false)
  })

  it('Window scrolling and design side update generation design: Submit;The new book status includes design segment', async () => {
    const ws = mkWs()
    const { call } = makeTools(ws)
    const { bookId } = await makeBook(ws, call)
    const bookRoot = path.join(ws, 'Link book')

    const status = await call('novel_get_story_status', { bookId })
    expect(status.ok).toBe(true)
    // R1:get_story_status Return fact list shape--design Paragraph containing itemized facts and recommendations
    const design = status.design as { FactualItem?: ReadonlyArray<{ Name_2: string; Facts: boolean }>; Suggestions?: string }
    expect(Array.isArray(design.FactualItem)).toBe(true)
    expect(design.FactualItem!.length).toBeGreaterThan(0)
    expect(typeof design.Suggestions).toBe('string')

    const roll = await call('novel_roll_window', { bookId, Volume: 1, action: 'Mark has been consumed', Name_2: 'opening mission' })
    expect(roll.ok).toBe(true)
    const log = git(bookRoot, ['log', '-1', '--pretty=%s', '--', 'outline/Volume planning/volume01/recent window.md']).stdout?.trim()
    expect(log).toMatch(/^design: recent window·Mark has been consumed/)

    const append = await call('novel_roll_window', { bookId, Volume: 1, action: 'Append', Name_2: 'Chapter 2 Storm' })
    expect(append.ok).toBe(true)

    const skeleton = await call('novel_update_skeleton', { bookId, Text_2: '# Story skeleton\n\n- Act 1 [Confirmed〕\n' })
    expect(skeleton.ok).toBe(true)
    expect(git(bookRoot, ['log', '-1', '--pretty=%s', '--', 'outline/Story skeleton.md']).stdout?.trim()).toMatch(/^design: Story skeleton/)

    const worldbook = await call('novel_confirm_worldbook_entry', {
      bookId, Module: 'Profile', Name_2: 'Supporting Role', Type: 'Characters', Nature: 'Plan_2', Status: 'Confirmed', Source_2: 'Dialogue and co-creation',
    })
    expect(worldbook.ok).toBe(true)
    expect(git(bookRoot, ['log', '-1', '--pretty=%s', '--', 'world book/Profile/Supporting Role.md']).stdout?.trim()).toMatch(/^design: world book entry·Supporting Role/)
  })

  it('novel_record_review_findings Writeback and unregistered module rejection', async () => {
    const ws = mkWs()
    const { call } = makeTools(ws)
    const { bookId } = await makeBook(ws, call)

    const bad = await call('novel_record_review_findings', { bookId, Volume: 1, Chapter: 1, ChapterName: 'opening mission', ModuleName: 'module that does not exist', Discovery: [] })
    expect(bad.ok).toBe(false)

    // Review evidence must have a current manuscript to bind to.
    const draftDir = path.join(ws, 'Link book', 'Draft area/draft/volume01-opening mission')
    fs.mkdirSync(draftDir, { recursive: true })
    fs.writeFileSync(path.join(draftDir, 'manuscript1.md'), '---\nrole: Manuscript to be reviewed\n---\n\nProtagonistgoEntering the citydoor.\n', 'utf-8')

    const r = await call('novel_record_review_findings', {
      bookId, Volume: 1, Chapter: 1, ChapterName: 'opening mission', ModuleName: 'Chapter structure review',
      ReadingFingerprints: computeReview(path.join(ws, 'Link book'), { Volume: 1, Chapter: 1, ChapterName: 'opening mission' }).record!.ReadingFingerprints,
      Discovery: [{ Severity: 'in', EvidenceLocation: 'Draft area/draft/volume01-opening mission/manuscript1.md:1', ProblemStatement: 'The protagonist is not named in the opening scene', BasedOnMaterialsAndVersions: 'manuscript1@1', ScopeOfInfluence: 'this chapter', ModificationSuggestions: 'Make up for roll call', SuggestedReturnNode: 'Revise the manuscript', SuggestionReviewModule: '', UncertaintyStatement: '', MaterialIntegrity: 'complete' }],
    })
    expect(r.ok).toBe(true)
    // Write back only one module:The remaining modules are not written back,The review is not completed
    expect(r.Complete).toBe(false)
    const chapter = { bookId, Volume: 1, Chapter: 1, ChapterName: 'opening mission' }
    const append = (ProblemStatement: string) => call('novel_record_review_findings', {
      ...chapter, ModuleName: 'AuthorSOpinion', WriteBackMode: 'Append', Discovery: [{ ProblemStatement, EvidenceLocation: 'opening' }],
    })
    expect((await append('hand over flag order')).DiscoveryNumber).toEqual(['trial-01-0001-Author\'s opinion-1'])
    expect((await append('Explain perspective')).DiscoveryNumber).toEqual(['trial-01-0001-Author\'s opinion-2'])
    expect((await append('hand over flag order')).DiscoveryNumber).toEqual(['trial-01-0001-Author\'s opinion-1'])
    expect(await call('novel_record_review_findings', { ...chapter, ModuleName: 'Chapter structure review', WriteBackMode: 'Append', Discovery: [] }))
      .toMatchObject({ ok: false, reason: expect.stringContaining('Author\'s opinion only') })
  })

  it('Review write-back:The module to be written back has the same source as the completed module;After reset, report the number of dispositions temporarily stored to be inherited.(#162)', async () => {
    const ws = mkWs()
    const { call } = makeTools(ws)
    const { bookId } = await makeBook(ws, call)
    const bookRoot = path.join(ws, 'Link book')
    const draft = path.join(bookRoot, 'Draft area/draft/volume01-opening mission/manuscript1.md')
    fs.mkdirSync(path.dirname(draft), { recursive: true })
    fs.writeFileSync(draft, '---\nrole: Manuscript to be reviewed\n---\n\nProtagonistgoEntering the citydoor.\n', 'utf-8')
    registerDefaultChecks()
    const all = listChecks().filter((c) => c.ExecutionForm !== 'Author').map((c) => c.Name_2)
    const chapter = { Volume: 1, Chapter: 1, ChapterName: 'opening mission' }
    const kept = { ProblemStatement: 'Slow start', EvidenceLocation: 'FirstParagraph', ScopeOfInfluence: 'Text_2', Dispose: 'Author reserved' }
    const firstFingerprint = computeReview(bookRoot, chapter).record!.ReadingFingerprints

    for (const [i, ModuleName] of all.entries()) {
      const r = await call('novel_record_review_findings', { bookId, ...chapter, ModuleName, Discovery: ModuleName === 'Chapter structure review' ? [kept] : [], ReadingFingerprints: firstFingerprint })
      expect(r.ok, ModuleName).toBe(true)
      expect(r.ModuleToBeWrittenBack).toEqual(all.slice(i + 1))
      expect(r.Complete).toBe(i === all.length - 1)
      if (i === 0) expect(r.message).toContain(`Pending write-back module:${all.slice(1).join(',')}`)
    }

    // After revising the manuscript, write back the first module with the fingerprint of the current round:Old round reset,All remaining modules are listed as pending writeback,The last round of disposal is temporarily stored for inheritance
    fs.writeFileSync(draft, '---\nrole: Manuscript to be reviewed\n---\n\nProtagonistgoEntering the citydoor,lookseeNotice.\n', 'utf-8')
    const fingerprint = computeReview(bookRoot, chapter).record!.ReadingFingerprints
    const reset = await call('novel_record_review_findings', { bookId, ...chapter, ModuleName: all[0], Discovery: [], ReadingFingerprints: fingerprint })
    expect(reset.ok).toBe(true)
    expect(reset.Complete).toBe(false)
    expect(reset.ModuleToBeWrittenBack).toEqual(all.slice(1))
    expect(reset.NumberOfDisposalsToBeInherited).toBe(1)
    expect(reset.message).toContain('Disposed of in the last round 1 Articles are temporarily stored to be inherited')
  })

  it('The single book is decided to be saved in the book memory and submitted. The author prefers to save it independently; the progress of the book is read and processed.', async () => {
    const ws = mkWs()
    const { call } = makeTools(ws)
    const { bookId } = await makeBook(ws, call)
    const bookRoot = path.join(ws, 'Link book')

    const r = await call('novel_record_memory', {
      scope: 'book', Operation: 'New', bookId, Name_2: 'villain motivation-sword-breaker', Description: 'Author\'s decision:The man who broke the sword destroyed the sword to prevent the sword disaster', Class: 'decision making',
      Label: ['Link book', 'volume01', 'character motivation'], Source_2: 'conversation', Text_2: '[[Protagonist]] withsword-breakerofconflictrootsource.',
    })
    expect(r.ok).toBe(true)
    const entry = path.join(bookRoot, 'book memory/villain motivation-sword-breaker.md')
    expect(fs.existsSync(entry)).toBe(true)
    const index = fs.readFileSync(path.join(bookRoot, 'book memory/Index.md'), 'utf-8')
    expect(index).toContain('villain motivation-sword-breaker')
    expect(index).toContain('Author\'s decision:The man who broke the sword destroyed the sword to prevent the sword disaster')
    expect(fs.existsSync(path.join(ws, 'study room/author memory/villain motivation-sword-breaker.md'))).toBe(false)
    expect(git(bookRoot, ['ls-files']).stdout).toContain('book memory/villain motivation-sword-breaker.md')
    expect(await call('novel_record_memory', { scope: 'author', Operation: 'New', Name_2: 'Habits of cooperation', Description: 'Common suggestions across books', Class: 'dialogue', Source_2: 'The author explicitly requests', Text_2: 'Give specific suggestions first.' })).toMatchObject({ ok: true, scope: 'author' })
    expect(fs.existsSync(path.join(ws, 'study room/author memory/Habits of cooperation.md'))).toBe(true)
    // Author layer assets are not in the book warehouse work tree state
    const status = git(bookRoot, ['status', '--porcelain']).stdout ?? ''
    expect(status).not.toContain('study room')
    expect(git(bookRoot, ['ls-files']).stdout ?? '').not.toContain('author memory')

    // Progresscard:current bookofDisposeTake effect.
    const progress1 = await call('novel_get_book_progress', { bookId })
    expect(progress1.ok).toBe(true)
    const before = (progress1.PendingDeviation as string[]).length
    expect(before).toBeGreaterThan(0)
    const devName = (progress1.PendingDeviation as string[])[0]!
    // oldAuthorrecordfirstindependenteliminateitem,AgainusebookSame nameConclusionmakeitsInvalid,mostafterclearupdated tonewDispose.
    const decisionName = 'deviation from disposition decision'
    const legacy = path.join(ws, 'study room/author memory', `${decisionName}.md`)
    fs.writeFileSync(legacy, serializeDocument({ Name_2: decisionName, Description: 'early disposal', Class: 'decision making', Label: [bookId], Source_2: 'conversation' }, `accept ${devName}`))
    expect((await call('novel_get_book_progress', { bookId })).PendingDeviation).not.toContain(devName)
    expect(await call('novel_record_memory', { scope: 'book', Operation: 'New', bookId, Name_2: decisionName, Description: 'Early decision revoked', Class: 'decision making', Source_2: 'Author confirmed', Text_2: 'The previous disposal has expired, please check again.' })).toMatchObject({ ok: true })
    expect((await call('novel_get_book_progress', { bookId })).PendingDeviation).toContain(devName)
    const originalDecision = fs.readFileSync(path.join(bookRoot, 'BookMemory', `${decisionName}.md`), 'utf8')
    expect(await call('novel_record_memory', {
      scope: 'book', Operation: 'update', OriginalText: originalDecision, bookId, Name_2: decisionName, Description: `Author accepts deviation:${devName}`, Class: 'decision making',
      Label: ['Link book', 'volume01'], Source_2: 'conversation', Text_2: `Deviation item "${devName}"Dispose:accept deviation,NochangeFollow-upplan.`,
    })).toMatchObject({ ok: true, changed: true })
    const progress2 = await call('novel_get_book_progress', { bookId }) as { ok: boolean; PendingDeviation: string[] }
    expect(progress2.ok).toBe(true)
    expect(progress2.PendingDeviation).not.toContain(devName)
    expect(progress2.PendingDeviation.length).toBe(before - 1)
    const rendered = String(progress1.Rendering)
    expect(rendered).toContain('[Book level progress card]')
    expect(rendered).toContain('Unbound chapter')
  })

  it('Task21:Volume summary confirmation(design:/version agreement)+ProgresscardTo be verified/planning volume+SetplanCheckplanning volume', async () => {
    const ws = mkWs()
    const { call } = makeTools(ws)
    const { bookId } = await makeBook(ws, call)
    const bookRoot = path.join(ws, 'Link book')

    // Piece one:Volume summary first time v1→design: Submit;Rerun and reuse as is;change v2 parent version 1
    const body1 = '# Volume summary\n\n## Chapter summary compilation\n\n### No.0001Chapter opening mission\n\nSummary:opening.\n'
    const c1 = await call('novel_confirm_volume_outline', { bookId, Volume: 1, Target: 'VolumeSummary', Text_2: body1, summary: 'Volume summary·volume01' })
    expect(c1.ok).toBe(true)
    const sumRel = 'outline/Volume planning/volume01/Volume summary.md'
    const sum1 = fs.readFileSync(path.join(bookRoot, sumRel), 'utf-8')
    expect(sum1).toMatch(/version:\s*1/)
    expect(sum1).toMatch(/Status:\s*Confirmed/)
    expect(sum1).toMatch(/Generate module:\s*Volume summary confirmation/)
    expect(git(bookRoot, ['log', '-1', '--pretty=%s', '--', sumRel]).stdout?.trim()).toMatch(/^design: Volume summary·volume01/)
    const c2 = await call('novel_confirm_volume_outline', { bookId, Volume: 1, Target: 'VolumeSummary', Text_2: body1 })
    expect(c2.ok).toBe(true)
    const c3 = await call('novel_confirm_volume_outline', { bookId, Volume: 1, Target: 'VolumeSummary', Text_2: `${body1}
supplementoneOKrevision.
` })
    expect(c3.ok).toBe(true)
    const sum3 = fs.readFileSync(path.join(bookRoot, sumRel), 'utf-8')
    expect(sum3).toMatch(/version:\s*2/)
    expect(sum3).toMatch(/parent version:\s*1/)

    // B3 consumption mapping:volume1Certificate completed(3Chapter finalized)→ planning(1,2);B1:Chapter plan has no facts→To be verified
    fs.writeFileSync(path.join(bookRoot, 'outline/Volume planning/volume01/outline.md'), ['# outline', '', 'volume01|1 case/3 Chapter,Single chapterapprox. 100 word', '', '## narrative structure [Confirmed〕', '', 'x', '', '## arc [Leave blank〕', '', '## Clues advance [Leave blank〕', '', '## Cash out at the end of the roll [Leave blank〕', ''].join('\n'), 'utf-8')
    for (let n = 1; n <= 3; n += 1) {
      const fin = path.join(bookRoot, `Finalize/volume01/${String(n).padStart(4, '0')}-No.${n}Chapter.md`)
      fs.mkdirSync(path.dirname(fin), { recursive: true })
      fs.writeFileSync(fin, `---
Status: Finalized
---
No.${n}Zhang Zhengwen
`, 'utf-8')
    }
    fs.writeFileSync(path.join(bookRoot, 'outline/Volume planning/volume01/planning timeline.md'), '# planning timeline\n\n## window overlay\n- Chapter 3 ferry\n', 'utf-8')

    const progress = await call('novel_get_book_progress', { bookId }) as { ok: boolean; Volume: number; PlanningVolume?: number; ToBeVerified?: { Name_2: string; ChapterNumber: number; ChapterFacts: string[] }[]; Rendering: string }
    expect(progress.ok).toBe(true)
    expect(progress.Volume).toBe(1) // Default reconciliation retains completed volumes
    expect(progress.PlanningVolume).toBe(2) // Submit planning target volume
    expect(progress.ToBeVerified).toEqual([{ Name_2: 'Chapter 3 ferry', ChapterNumber: 3, ChapterFacts: [] }])
    expect(progress.Rendering).toContain('Chapter level to be verified:1 Article')
    expect(progress.Rendering).not.toContain('No deviation')

    // scanDesign consumption planning volume(2):volume2 Not assigned → It is recommended to stop at the volume layout;If you use the wrong roll1 Report on current volume planning
    const status = await call('novel_get_story_status', { bookId })
    expect(status.ok).toBe(true)
    const design = status.design as { Suggestions?: string }
    expect(design.Suggestions).toBe('VolumeLayout')
  })
})
