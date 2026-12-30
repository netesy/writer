import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { spawnSync } from 'node:child_process'
import { createNovelTools, NOVEL_TEST_TOOL_NAMES, NOVEL_TOOL_NAMES } from '../src/novel-tools'
import { EDITOR_CANCELLED_REASON, EDITOR_DUPLICATE_REASON, EDITOR_UNKNOWN_REASON, EditorRequestHub, type EditorIntent, type EditorRequestSnapshot } from '../src/study/editor-requests'
import { createBook, parseDocument, parseWorldbookHistory, scanDesign, serializeDocument, writeContract, ContractPartSix } from '@webnovel/core'
import { nativeWriteStub } from './fixtures/native-write-stub'
import { removeFixtureSync } from '../../core/tests/helpers/remove-fixture'

const roots: string[] = []
function mkRoot(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-tools-'))
  roots.push(dir)
  return dir
}
afterAll(() => { for (const r of roots) { try { removeFixtureSync(r) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })

describe('Lord Agent dedicated Tools (Plan A)', () => {
  it('When the contract length is illegal, native writing will not be called, and legal sub-items will be saved with the original contract tool.', async () => {
    const ws = mkRoot()
    const root = path.join(ws, 'SpaceAgreement')
    let writes = 0
    const tools = createNovelTools({ workspaceRoot: () => ws, bookRootOfBookId: () => root,
      nativeWrite: async (...args) => { writes++; await nativeWriteStub(...args) } })
    const created = await tools.find(t => t.name === 'novel_create_book')!.execute({ bookName: 'SpaceAgreement', concept: { Status: 'Confirmed', CoreIdeas: 'Shop management', SubjectMatterAndTargetReaders: 'Xianxia' } }) as { ok: boolean; bookId: string }
    expect(created.ok).toBe(true)
    const contract = path.join(root, 'work contract/contract.md')
    const before = fs.readFileSync(contract, 'utf8')
    const initialWrites = writes
    const tool = tools.find(t => t.name === 'novel_update_contract')!
    const args = { bookId: created.bookId, partName: 'ReadingExperienceAndEmotionalCommitment', state: 'Confirmed', content: '### Chapter length\n- Target number of English characters: 2000\n- Minimum number of English characters: 1600\n- Maximum number of English characters: 2400' }
    expect(await tool.execute({ ...args, content: args.content.replace('1600', '2600') })).toMatchObject({ ok: false, reason: expect.stringContaining('lower limit') })
    expect(writes).toBe(initialWrites)
    expect(fs.readFileSync(contract, 'utf8')).toBe(before)
    expect(await tool.execute(args)).toMatchObject({ ok: true, commitState: 'committed' })
    expect(writes).toBe(initialWrites + 1)
    expect(fs.readFileSync(contract, 'utf8')).toContain(args.content)
  })

  it.each(['# module declaration\n', null])('used book statement %s:ConfirmafterRegister,Statusclosed loop,SametimesSubmitandRerun idempotent', async (initial) => {
    const ws = mkRoot()
    const bookRoot = path.join(ws, 'old books')
    const tools = createNovelTools({ nativeWrite: nativeWriteStub, workspaceRoot: () => ws, bookRootOfBookId: () => bookRoot })
    const call = async (name: string, args: Record<string, unknown>) => tools.find(t => t.name === name)!.execute(args) as Promise<any>
    const created = await call('novel_create_book', { bookName: 'old books', concept: { Status: 'Confirmed', CoreIdeas: 'Searching for missing family members', SubjectMatterAndTargetReaders: 'Suspense' } })
    expect(created.ok).toBe(true)
    writeContract(bookRoot, Object.fromEntries(ContractPartSix.map(name => [name, { state: 'Confirmed' as const, body: 'The suspenseful story revolves around Pei Xiao\'s search for his sister.' }])))
    const declaration = path.join(bookRoot, 'world book/module declaration.md')
    if (initial === null) fs.unlinkSync(declaration)
    else fs.writeFileSync(declaration, initial)
    expect(spawnSync('git', ['add', '--', 'world book/module declaration.md'], { cwd: bookRoot, windowsHide: true }).status).toBe(0)
    expect(spawnSync('git', ['commit', '-m', 'test: legacy declaration'], { cwd: bookRoot, windowsHide: true }).status).toBe(0)
    const args = { bookId: created.bookId, Module: 'Profile', Name_2: 'Pei Xiao', Type: 'Characters', Nature: 'Plan_2', Status: 'Confirmed', Source_2: 'Author confirmed', Text_2: 'Pei Xiao searches for his missing sister.' }
    const failing = createNovelTools({ nativeWrite: async () => { throw new Error('FS_STALE_VERSION') }, workspaceRoot: () => ws, bookRootOfBookId: () => bookRoot })
    expect(await failing.find(t => t.name === 'novel_confirm_worldbook_entry')!.execute(args)).toMatchObject({ ok: false })
    expect(fs.existsSync(declaration) ? fs.readFileSync(declaration, 'utf8') : null).toBe(initial)
    expect(await call('novel_confirm_worldbook_entry', args)).toMatchObject({ ok: true })
    const committed = spawnSync('git', ['-c', 'core.quotepath=false', 'show', '--pretty=', '--name-only', 'HEAD'], { cwd: bookRoot, encoding: 'utf8', windowsHide: true }).stdout
    expect(committed).toContain('world book/module declaration.md')
    expect(committed).toContain('world book/Profile/Pei Xiao.md')
    expect((await call('novel_get_story_status', { bookId: created.bookId })).design.FactualItem).toContainEqual({ Name_2: 'TheMinimumModuleOfWorldBookIsEnough', Facts: false })
    expect(await call('novel_confirm_worldbook_entry', { ...args, Module: 'world rules', Name_2: 'spiritual power', Type: 'Rules', Text_2: 'Spiritual power can only be restored through sleep.' })).toMatchObject({ ok: true })
    expect((await call('novel_get_story_status', { bookId: created.bookId })).design.FactualItem).toContainEqual({ Name_2: 'TheMinimumModuleOfWorldBookIsEnough', Facts: true })
    expect((await call('novel_get_story_status', { bookId: created.bookId })).design.Suggestions).toBe('StorySkeleton')
    fs.appendFileSync(declaration, '\nAuthor\'s note:Reservelocal customs.\n')
    const custom = { ...args, Module: 'local customs', Name_2: 'festival' }
    expect(await call('novel_confirm_worldbook_entry', custom)).toMatchObject({ ok: true })
    const text = fs.readFileSync(declaration, 'utf8')
    expect(text).toContain('Author\'s note: Preserve local customs.')
    expect(text).toContain('- local customs')
    expect(await call('novel_confirm_worldbook_entry', custom)).toMatchObject({ ok: true, commitState: 'unchanged' })
    expect(fs.readFileSync(declaration, 'utf8')).toBe(text)
  })

  it('#167 contractNo changesYesCompletestate,Submission failedTalentallowmake-up test,rerunNosystemmakeSubmit', async () => {
    const ws = mkRoot()
    const bookRoot = path.join(ws, 'circular regression')
    const tools = createNovelTools({ nativeWrite: nativeWriteStub, workspaceRoot: () => ws, bookRootOfBookId: () => bookRoot })
    const created = await tools.find(t => t.name === 'novel_create_book')!.execute({
      bookName: 'circular regression', concept: { Status: 'Confirmed', CoreIdeas: 'x', SubjectMatterAndTargetReaders: 'x', ProtagonistSCoreDesires: 'x', MainConflict: 'x', CoreHighlights: 'x', DifferentiationDirection: 'x', MakeItClearWhatYouDonTWant: 'x' },
    }) as { ok: boolean; bookId: string }
    expect(created.ok).toBe(true)
    const update = tools.find(t => t.name === 'novel_update_contract')!
    const args = { bookId: created.bookId, partName: 'CreativeForbiddenAreasAndNonNegotiableItems', state: 'Confirmed', content: 'No extraneous branches will be added.' }
    expect(await update.execute(args)).toMatchObject({ ok: true, commitState: 'committed', retryable: false })
    const head = () => spawnSync('git', ['rev-parse', 'HEAD'], { cwd: bookRoot, encoding: 'utf8', windowsHide: true }).stdout.trim()
    const committed = head()
    expect(await update.execute(args)).toMatchObject({ ok: true, commitState: 'unchanged', retryable: false })
    expect(head()).toBe(committed)
    fs.writeFileSync(path.join(bookRoot, '.git/index.lock'), '')
    const next = { ...args, content: 'No extraneous branches will be added, and the principle of the protagonist will not be changed.' }
    try {
      expect(await update.execute(next)).toMatchObject({ ok: false, commitState: 'failed', retryable: true })
      expect(head()).toBe(committed)
    } finally { fs.unlinkSync(path.join(bookRoot, '.git/index.lock')) }
    expect(await update.execute(next)).toMatchObject({ ok: true, commitState: 'committed', retryable: false })
    expect(head()).not.toBe(committed)
    expect(await update.execute({ ...next, state: 'Tentative' })).toMatchObject({ ok: true, commitState: 'not-required', retryable: false })
  })

  it('novel_create_book & novel_select_book & novel_seed_min_design & novel_update_contract & novel_get_story_status closed loop', async () => {
    const ws = mkRoot()
    const tools = createNovelTools({
      nativeWrite: nativeWriteStub,
      workspaceRoot: () => ws,
      bookRootOfBookId: (id) => path.join(ws, 'Immortality'),
      testTools: true,
    })

    const createTool = tools.find((t) => t.name === 'novel_create_book')!
    const selectTool = tools.find((t) => t.name === 'novel_select_book')!
    const seedTool = tools.find((t) => t.name === 'novel_seed_min_design')!
    const contractTool = tools.find((t) => t.name === 'novel_update_contract')!
    const statusTool = tools.find((t) => t.name === 'novel_get_story_status')!

    // 1. Jianshu
    const createRes = (await createTool.execute({
      bookName: 'Immortality',
      concept: {
        Status: 'Confirmed',
        CoreIdeas: 'Mortals become immortals and the remnant souls of ancient times',
        SubjectMatterAndTargetReaders: 'Classical Xianxia',
        ProtagonistSCoreDesires: 'Seek longevity and have a firm mind',
        MainConflict: 'Sect conflict and demon cultivator disaster',
        CoreHighlights: 'Steady development and success step by step',
        DifferentiationDirection: 'Unsystematic pure IQ game',
        MakeItClearWhatYouDonTWant: 'Mindless betrayal and collapse of combat power',
      },
    }, { agent: { id: 'agent-1', session: { append: () => {} } } })) as { ok: boolean; bookId: string }

    expect(createRes.ok).toBe(true)
    expect(createRes.bookId).toMatch(/^b-/)

    // 2. updatecontract(Subject matter and reader positioning)
    const contractRes = (await contractTool.execute({
      bookId: createRes.bookId,
      partName: 'SubjectMatterAndReaderPositioning',
      state: 'Confirmed',
      content: 'The ninth level of Qi training, the third level of foundation building, and the ninth level of golden elixir.',
    })) as { ok: boolean }
    expect(contractRes.ok).toBe(true)

    // Verify contract contents and documentsidnot lost
    const contractContent = fs.readFileSync(path.join(ws, 'Immortality', 'work contract/contract.md'), 'utf-8')
    expect(contractContent).toContain(`bookid: ${createRes.bookId}`)
    expect(contractContent).toContain('The ninth level of Qi training, the third level of foundation building, and the ninth level of golden elixir.')

    // 3. minimal design
    const seedRes = (await seedTool.execute({ bookId: createRes.bookId })) as { ok: boolean }
    expect(seedRes.ok).toBe(true)

    // 4. Read true source status
    const statusRes = (await statusTool.execute({ bookId: createRes.bookId })) as { ok: boolean; chapters: any[] }
    expect(statusRes.ok).toBe(true)
    expect(statusRes.chapters.length).toBeGreaterThan(0)
    // seed Write only placeholder confirmation state:NoAgainSuggestionsReady to write,At the same timeColumnoutmissingTextofbranch(#165)
    const design = (statusRes as unknown as { design: { Suggestions: string; ConfirmedNoContent?: string[] } }).design
    expect(design.Suggestions).toBe('The work sets the tone')
    expect(design.ConfirmedNoContent).toEqual(expect.arrayContaining(['Story skeleton·Protagonist\'s goals and growth trajectory', 'world book·Profile/Protagonist']))
  })

  it('seed For testing only/Walkthrough:DefaultNoRegister,Noenter NOVEL_TOOL_NAMES,testTools Register before opening', () => {
    const deps = { nativeWrite: nativeWriteStub, workspaceRoot: () => undefined, bookRootOfBookId: () => undefined }
    const names = createNovelTools(deps).map((t) => t.name)
    expect(names).toEqual([...NOVEL_TOOL_NAMES])
    for (const name of NOVEL_TEST_TOOL_NAMES) {
      expect(names).not.toContain(name)
      expect(NOVEL_TOOL_NAMES).not.toContain(name)
    }
    const withTest = createNovelTools({ ...deps, testTools: true }).map((t) => t.name)
    expect(withTest).toEqual(expect.arrayContaining([...NOVEL_TOOL_NAMES, ...NOVEL_TEST_TOOL_NAMES]))
    expect(withTest).toHaveLength(NOVEL_TOOL_NAMES.length + NOVEL_TEST_TOOL_NAMES.length)
  })

  it('JianshuThat isRegistersmallestmodule:without experience seed,world bookToolsConfirm entryafterThat ispassed「world building"', async () => {
    const ws = mkRoot()
    const bookRoot = path.join(ws, 'reference book')
    const tools = createNovelTools({ nativeWrite: nativeWriteStub, workspaceRoot: () => ws, bookRootOfBookId: () => bookRoot })
    const call = async (name: string, args: Record<string, unknown>) =>
      (await tools.find((t) => t.name === name)!.execute(args, { agent: { id: 'agent-1', session: { append: () => {} } } })) as { ok: boolean; bookId?: string }
    const created = await call('novel_create_book', {
      bookName: 'reference book',
      concept: { Status: 'Confirmed', CoreIdeas: 'x', SubjectMatterAndTargetReaders: 'x', ProtagonistSCoreDesires: 'x', MainConflict: 'x', CoreHighlights: 'x', DifferentiationDirection: 'x', MakeItClearWhatYouDonTWant: 'x' },
    })
    expect(created.ok).toBe(true)
    const declared = fs.readFileSync(path.join(bookRoot, 'world book/module declaration.md'), 'utf-8')
    expect(declared).toContain('- Profile')
    expect(declared).toContain('- world rules')
    expect(scanDesign(bookRoot).TheMinimumModuleOfWorldBookIsEnough).toBe(false)
    for (const [Module, Name_2, Type] of [['Profile', 'Protagonist', 'Characters'], ['world rules', 'Cultivation system', 'Rules']] as const) {
      const r = await call('novel_confirm_worldbook_entry', {
        bookId: created.bookId, Module, Name_2, Type, Nature: 'Plan_2', Status: 'Confirmed', Source_2: 'Dialogue and co-creation', Text_2: `# ${Name_2}

settingsText.
`,
      })
      expect(r.ok, Module).toBe(true)
    }
    expect(scanDesign(bookRoot).TheMinimumModuleOfWorldBookIsEnough).toBe(true)
  })

  it('novel_prepare_pack & novel_settle_chapter guard:No manuscripts awaiting reviewReport an error,NoneJudgment channelRefuse to settle', async () => {
    const ws = mkRoot()
    const tools = createNovelTools({
      nativeWrite: nativeWriteStub,
      workspaceRoot: () => ws,
      bookRootOfBookId: () => path.join(ws, 'guard book'),
    })
    const createTool = tools.find((t) => t.name === 'novel_create_book')!
    const prepareTool = tools.find((t) => t.name === 'novel_prepare_pack')!
    const settleTool = tools.find((t) => t.name === 'novel_settle_chapter')!

    const createRes = (await createTool.execute({
      bookName: 'guard book',
      concept: {
        Status: 'Confirmed',
        CoreIdeas: 'x', SubjectMatterAndTargetReaders: 'x', ProtagonistSCoreDesires: 'x', MainConflict: 'x',
        CoreHighlights: 'x', DifferentiationDirection: 'x', MakeItClearWhatYouDonTWant: 'x',
      },
    }, { agent: { id: 'agent-1', session: { append: () => {} } } })) as { ok: boolean; bookId: string }

    // No manuscripts awaiting review:Assemblefinal packagefailed
    const prepareRes = (await prepareTool.execute({ bookId: createRes.bookId, Volume: 1, Chapter: 1, ChapterName: 'Chapter 1' })) as { ok: boolean; reason?: string }
    expect(prepareRes.ok).toBe(false)
    expect(prepareRes.reason).toContain('ManuscriptToBeReviewed')

    // Not injectedJudgment channel:Refuse to settle(ruling 14:ApprovalNoYesbymodelself-certification,Detailedsee settle-approval.spec.ts)
    const noChannel = (await settleTool.execute({ bookId: createRes.bookId, Volume: 1, Chapter: 1, ChapterName: 'Chapter 1', summary: 'x' })) as { ok: boolean; reason?: string }
    expect(noChannel.ok).toBe(false)
    expect(noChannel.reason).toContain('Judgment channel')
  })

  it('Follow the author to confirm the submission point(Final decision 1/2/7):contractConfirmed→design: Submit;Tentative→NoSubmit;seed→Submit the entire batch at once and re-run idempotent', async () => {
    const ws = mkRoot()
    const tools = createNovelTools({
      nativeWrite: nativeWriteStub,
      workspaceRoot: () => ws,
      bookRootOfBookId: (id) => path.join(ws, 'Submit disciplinary letter'),
      testTools: true,
    })
    const createTool = tools.find((t) => t.name === 'novel_create_book')!
    const seedTool = tools.find((t) => t.name === 'novel_seed_min_design')!
    const contractTool = tools.find((t) => t.name === 'novel_update_contract')!

    const createRes = (await createTool.execute({
      bookName: 'Submit disciplinary letter',
      concept: {
        Status: 'Confirmed',
        CoreIdeas: 'x', SubjectMatterAndTargetReaders: 'x', ProtagonistSCoreDesires: 'x', MainConflict: 'x',
        CoreHighlights: 'x', DifferentiationDirection: 'x', MakeItClearWhatYouDonTWant: 'x',
      },
    }, { agent: { id: 'agent-1', session: { append: () => {} } } })) as { ok: boolean; bookId: string }

    const git = (args: string[]) => spawnSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: path.join(ws, 'Submit disciplinary letter'), encoding: 'utf-8' })
    const count = () => git(['rev-list', '--count', 'HEAD']).stdout?.trim()

    // Tentativestate:onlywriteFile,No submission is generated
    const tentative = (await contractTool.execute({
      bookId: createRes.bookId,
      partName: 'SubjectMatterAndReaderPositioning', state: 'Tentative', content: 'Tentative content',
    })) as { ok: boolean }
    expect(tentative.ok).toBe(true)
    const afterTentative = count()
    expect(git(['log', '-1', '--pretty=%s', '--', 'work contract/contract.md']).stdout?.trim()).not.toMatch(/^design:/)

    // Confirmed:produce design: Submit
    const confirmed = (await contractTool.execute({
      bookId: createRes.bookId,
      partName: 'SubjectMatterAndReaderPositioning', state: 'Confirmed', content: 'There are nine levels of Qi training and three levels of foundation building.',
    })) as { ok: boolean }
    expect(confirmed.ok).toBe(true)
    const confirmedLog = git(['log', '-1', '--pretty=%s', '--', 'work contract/contract.md']).stdout?.trim()
    expect(confirmedLog).toMatch(/^design: /)
    expect(Number(count())).toBe(Number(afterTentative) + 1)

    // seed:whole batch at once design: Submit
    const beforeSeed = count()
    const seedRes = (await seedTool.execute({ bookId: createRes.bookId })) as { ok: boolean }
    expect(seedRes.ok).toBe(true)
    expect(Number(count())).toBe(Number(beforeSeed) + 1)
    const seedShow = git(['show', '--name-only', '--pretty=format:', 'HEAD']).stdout?.split('\n').map((l) => l.trim()).filter((l) => l !== '')
    expect(seedShow?.length).toBeGreaterThan(1)
    expect(seedShow).toContain('outline/Story skeleton.md')

    // rerun seed:Idempotent,No new commits
    const seedReplay = (await seedTool.execute({ bookId: createRes.bookId })) as { ok: boolean }
    expect(seedReplay.ok).toBe(true)
    expect(Number(count())).toBe(Number(beforeSeed) + 1)
  })
})

describe('RW09 World Book field patching and historical preservation', () => {
  async function setup() {
    const ws = mkRoot()
    const root = path.join(ws, 'World Book Returns')
    const writes: string[] = []
    const tools = createNovelTools({ workspaceRoot: () => ws, bookRootOfBookId: () => root,
      nativeWrite: async (...args) => { writes.push(args[1].content); await nativeWriteStub(...args) } })
    const created = await tools.find(t => t.name === 'novel_create_book')!.execute({
      bookName: 'World Book Returns', concept: { Status: 'Confirmed', CoreIdeas: 'Searching for missing family members', SubjectMatterAndTargetReaders: 'Suspense' },
    }) as { ok: boolean; bookId: string }
    expect(created.ok).toBe(true)
    const tool = tools.find(t => t.name === 'novel_confirm_worldbook_entry')!
    const identity = { bookId: created.bookId, Module: 'Profile', Name_2: 'Pei Xiao' }
    const fields = { Name_2: 'Pei Xiao', Type: 'Characters', Nature: 'Plan_2', Status: 'Confirmed', Source_2: 'Author conversation' }
    const relative = 'world book/Profile/Pei Xiao.md'
    const file = path.join(root, relative)
    const git = (...args: string[]) => {
      const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true })
      expect(result.status, result.stderr).toBe(0)
      return result.stdout.trim()
    }
    const put = (text: string) => {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, text)
      git('add', '--', relative)
      git('commit', '-m', 'test: worldbook source fixture')
    }
    return { root, tool, identity, fields, relative, file, writes, put, head: () => git('rev-parse', 'HEAD') }
  }

  const tail = '### facts@No.0001Chapter\r\nSource:Finalize/volume01/0001-ferry.md\r\n\r\nPei XiaoArriveferry.  \r\n\r\n```md\r\n### facts@No.0999Chapter\r\nSource:noteinoriginalwords\r\n```\r\n\r\n### facts@No.0002Chapter\r\nSource:Finalize/volume01/0002-old house.md\r\n\r\nhimFindArriveGot itold house.\r\n\r\n'

  it('NewConnectstringAlias,updateOmitReserveField/Text,planfirst paragraphNot coveredAppendfacts', async () => {
    const { tool, identity, fields, file, writes, put, head } = await setup()
    expect(tool.parameters.required).toEqual(['bookId', 'Module', 'Name_2'])
    expect(tool.parameters.properties).toHaveProperty('Alias', expect.objectContaining({ type: 'string' }))
    expect(await tool.execute({ ...identity, ...fields, Alias: 'Axiao', Text_2: '# Pei Xiao\n\nlooking for sister.\n' })).toMatchObject({ ok: true })
    const created = parseDocument(fs.readFileSync(file, 'utf8'))
    expect(created.ok && created.data.fields['Alias']).toBe('Axiao')

    const preserved = { ...fields, Alias: ['Axiao', 'old name'], Version: 7, ParentVersion: 6, SourceSnapshot: null,
      SourceCited: ['work contract/contract.md@1'], AuthorExtension: { LeaveBlank: '', EmptyList: [], Details: { Label: 'Reserve' } } }
    put(`${serializeDocument(preserved, '# old plan\n\noriginal planText.\n').replace(/\n/g, '\r\n')}\r\n${tail}`)
    expect(await tool.execute({ ...identity, Text_2: '# new plan\n\nstill looking for sister,Nochangehas occurredthe fact.\n' })).toMatchObject({ ok: true, commitState: 'committed' })
    const changed = fs.readFileSync(file, 'utf8')
    expect(changed.endsWith(tail)).toBe(true)
    const history = parseWorldbookHistory(changed)
    expect(history.ok).toBe(true)
    if (!history.ok) throw new Error(history.detail)
    expect(history.data.Field).toEqual(preserved)
    expect(history.data.FirstParagraph).toBe('# new plan\n\nstill looking for sister,Nochangehas occurredthe fact.')
    expect(history.data.Append.map(item => item.Chapter)).toEqual([1, 2])

    const beforeAlias = parseDocument(changed)
    expect(await tool.execute({ ...identity, Alias: 'Brother Xiao' })).toMatchObject({ ok: true, commitState: 'committed' })
    const saved = fs.readFileSync(file, 'utf8')
    const parsed = parseDocument(saved)
    expect(parsed.ok && parsed.data.fields).toEqual({ ...preserved, Alias: 'Brother Xiao' })
    expect(parsed.ok && parsed.data.body).toBe(beforeAlias.ok && beforeAlias.data.body)
    expect(saved.endsWith(tail)).toBe(true)
    const count = writes.length
    const committed = head()
    expect(await tool.execute(identity)).toMatchObject({ ok: true, commitState: 'unchanged' })
    expect(writes).toHaveLength(count + 1)
    expect(writes.at(-1)).toBe(saved)
    expect(fs.readFileSync(file, 'utf8')).toBe(saved)
    expect(head()).toBe(committed)
  })

  it('NewmissingField,illegalvalueanddirectfactsRequestAll in native Write with Git Rejected before', async () => {
    const { tool, identity, fields, file, writes, root, head } = await setup()
    const beforeHead = head()
    const declaration = fs.readFileSync(path.join(root, 'world book/module declaration.md'), 'utf8')
    const initialWrites = writes.length
    const required = ['Type', 'Nature', 'Status', 'Source_2']
    const inputs: Record<string, unknown>[] = required.map(missing =>
      Object.fromEntries(Object.entries(fields).filter(([key]) => key !== missing)))
    inputs.push({ ...fields, Nature: 'Facts' }, { ...fields, Nature: 'Already a fact' })
    for (const key of [...required, 'Alias', 'Text_2']) {
      inputs.push({ ...fields, [key]: null }, { ...fields, [key]: 123 })
    }
    for (const input of inputs) {
      expect(await tool.execute({ ...identity, ...input }), JSON.stringify(input)).toMatchObject({ ok: false })
      expect(writes).toHaveLength(initialWrites)
      expect(fs.existsSync(file)).toBe(false)
      expect(head()).toBe(beforeHead)
      expect(fs.readFileSync(path.join(root, 'world book/module declaration.md'), 'utf8')).toBe(declaration)
    }
  })

  it('planNocanchangeintofacts;BothYesfactsFieldwithTextread only,ButNo changesstillpassed native', async () => {
    const { tool, identity, fields, file, writes, put, head } = await setup()
    put(serializeDocument(fields, '# original plan\n'))
    const plan = fs.readFileSync(file, 'utf8')
    const initialWrites = writes.length
    expect(await tool.execute({ ...identity, Nature: 'Facts' })).toMatchObject({ ok: false })
    expect(fs.readFileSync(file, 'utf8')).toBe(plan)
    expect(writes).toHaveLength(initialWrites)

    const fact = serializeDocument({ ...fields, Nature: 'Facts', Status: 'Already a fact', Source_2: 'Finalize/volume01/0001-ferry.md', SourceSnapshot: { Chapter: 1 } }, '# Pei Xiao\n\nPei XiaoArriveferry.\n')
    put(fact)
    const beforeHead = head()
    for (const patch of [{ Text_2: 'Replace existing facts.' }, { Alias: 'new name' }, { Status: 'Deprecated' }, { Source_2: 'rewrite source' }, { Nature: 'Plan_2' }]) {
      expect(await tool.execute({ ...identity, ...patch })).toMatchObject({ ok: false })
      expect(fs.readFileSync(file, 'utf8')).toBe(fact)
      expect(writes).toHaveLength(initialWrites)
      expect(head()).toBe(beforeHead)
    }
    expect(await tool.execute(identity)).toMatchObject({ ok: true, commitState: 'unchanged' })
    expect(writes).toHaveLength(initialWrites + 1)
    expect(writes.at(-1)).toBe(fact)
    expect(head()).toBe(beforeHead)
  })

  it('The world book was written successfully but Git failedafteroriginalparametersTry again,historyonlyReserveoneportionandAgaintimes no-op still write native', async () => {
    const { root, tool, identity, fields, file, writes, put, head } = await setup()
    const metadata = { ...fields, Version: 3, SourceSnapshot: { Original: ['Not clear'] }, AuthorExtension: null }
    put(`${serializeDocument(metadata, '# original plan\n\nlooking forclues.\n')}\n${tail}`)
    const args = { ...identity, Alias: 'Axiao', Text_2: '# Adjusted plan\n\nfollow upold houseclues.\n' }
    const beforeHead = head()
    const count = writes.length
    const lock = path.join(root, '.git/index.lock')
    fs.writeFileSync(lock, '', { flag: 'wx' })
    try {
      expect(await tool.execute(args)).toMatchObject({ ok: false, commitState: 'failed', retryable: true })
      expect(head()).toBe(beforeHead)
    } finally { fs.unlinkSync(lock) }
    const saved = fs.readFileSync(file, 'utf8')
    expect(saved.endsWith(tail)).toBe(true)
    expect(saved.split('### facts@No.0001Chapter')).toHaveLength(2)
    const parsed = parseDocument(saved)
    expect(parsed.ok && parsed.data.fields).toEqual({ ...metadata, Alias: 'Axiao' })
    expect(writes).toHaveLength(count + 1)
    expect(await tool.execute(args)).toMatchObject({ ok: true, commitState: 'committed', retryable: false })
    expect(fs.readFileSync(file, 'utf8')).toBe(saved)
    expect(writes.at(-1)).toBe(saved)
    const committed = head()
    expect(committed).not.toBe(beforeHead)
    expect(await tool.execute(args)).toMatchObject({ ok: true, commitState: 'unchanged', retryable: false })
    expect(writes).toHaveLength(count + 3)
    expect(writes.at(-1)).toBe(saved)
    expect(head()).toBe(committed)
  })
})

describe('novel_editor_suggest', () => {
  function setup(intent: EditorIntent, text = 'Lin Zhou stopped at the ferry.', requestId = 'polish1') {
    const hub = new EditorRequestHub()
    const agent = { id: 'main' }
    const snapshot: EditorRequestSnapshot = {
      requestId, intent, dirty: false, hash: 'abc', ref: { space: 'book:fog', path: 'Draft area/draft/manuscript1.md' },
      document: { owner: 'Fog Harbor', path: 'Draft area/draft/manuscript1.md', space: 'book:fog', version: 1, absolutePath: 'D:/Fog Harbor/manuscript1.md' },
      selection: { text, line: 2, before: 'before', after: 'after' },
    }
    hub.open(agent, snapshot)
    const tool = createNovelTools({
      workspaceRoot: () => { throw new Error('Bookstore should not be read') },
      bookRootOfBookId: () => { throw new Error('Bookstore should not be read') },
      editorRequests: hub,
    }).find(item => item.name === 'novel_editor_suggest')!
    const run = (args: Record<string, unknown>) => tool.execute({ requestId, ...args }, { agent })
    return { hub, agent, tool, run }
  }

  it('Restrict reply types by intent, annotated citations must appear verbatim, overlong and empty text are rejected', async () => {
    const polish = setup('polish')
    expect(polish.tool.description).toContain('Do not rewrite the file directly')
    expect(polish.tool.description).toContain('No new actors, positions, actions or facts may be added')
    expect(polish.tool.description).toContain('Verbatim excerpt from the original request')
    expect(polish.tool.description).not.toContain('10-04')
    expect(await polish.run({ kind: 'insert', text: 'Continue writing.' })).toMatchObject({ ok: false, reason: 'This intent can only reply to replace or none.' })
    expect(await polish.run({ kind: 'comments', comments: [{ quote: 'Lin Zhou stopped at the ferry.', note: 'Question' }] })).toMatchObject({ ok: false, reason: 'This intent can only reply to replace or none.' })
    const replaced = await polish.run({ kind: 'replace', text: 'Lin Zhou stopped at the ferry.', note: 'More stable.' }) as { ok: boolean; message: string }
    expect(replaced).toMatchObject({ ok: true, delivered: true })
    expect(JSON.stringify(polish.tool.output.render({}, replaced))).toContain('Sent to editor')

    const same = setup('polish', 'Lin Zhou stopped at the ferry.', 'same001')
    expect(await same.run({ kind: 'replace', text: 'Lin Zhou stopped at the ferry.' })).toMatchObject({ ok: true })
    expect(same.hub.view(same.agent, ['same001']).items[0]?.reply).toMatchObject({ kind: 'none', note: 'It is the same as the original text without any changes.' })
    expect(await setup('polish', 'There are words', 'empty1').run({ kind: 'replace', text: '' })).toMatchObject({ ok: false, reason: expect.stringContaining('cannot be empty') })

    const original = 'short'
    const limit = Math.min(original.length * 4 + 2000, 20000)
    expect(await setup('polish', original, 'long001').run({ kind: 'replace', text: 'long'.repeat(limit) })).toMatchObject({ ok: true })
    expect(await setup('polish', original, 'long002').run({ kind: 'replace', text: 'long'.repeat(limit + 1) })).toMatchObject({ ok: false, reason: expect.stringContaining('Replacement text too long') })
    const capped = 'original'.repeat(6000)
    expect(await setup('polish', capped, 'cap0002').run({ kind: 'replace', text: 'change'.repeat(20001) })).toMatchObject({ ok: false, reason: expect.stringContaining('20000') })

    const review = setup('review', 'Lin Zhou stopped at the ferry. The sound of the tide was very close.', 'rev001')
    expect(await review.run({ kind: 'replace', text: 'Rewrite the entire paragraph.' })).toMatchObject({ ok: false, reason: 'Reviewers can only reply comments or none.' })
    expect(await review.run({ kind: 'comments', comments: [{ quote: 'The sound of the tide was very close.', note: 'The sound is too full' }] })).toMatchObject({ ok: true })
    expect(await setup('review', 'Lin Zhou stopped at the ferry.', 'rev002').run({ kind: 'comments', comments: [{ quote: 'The sound of the tide was far away.', note: 'There is no such sentence' }] })).toMatchObject({ ok: false, reason: expect.stringContaining('appear verbatim') })
    expect(await setup('review', 'Lin Zhou stopped at the ferry.', 'rev003').run({ kind: 'comments', comments: [] })).toMatchObject({ ok: false, reason: 'Need to review comments 1 Arrive 12 Article.' })
    expect(await setup('review', 'Lin Zhou stopped at the ferry.', 'rev004').run({ kind: 'comments', comments: Array.from({ length: 13 }, () => ({ quote: 'Lin Zhou', note: 'Much' })) })).toMatchObject({ ok: false, reason: 'Need to review comments 1 Arrive 12 Article.' })
    expect(await setup('review', 'Lin Zhou stopped at the ferry.', 'rev005').run({ kind: 'comments', comments: [{ quote: 'Lin Zhou', note: 'Ah'.repeat(301) }] })).toMatchObject({ ok: false, reason: expect.stringContaining('300') })
    expect(await setup('polish', 'Lin Zhou stopped at the ferry.', 'note001').run({ kind: 'none', note: 'Ah'.repeat(201) })).toMatchObject({ ok: false, reason: expect.stringContaining('200') })

    const continued = setup('continue', '', 'cont001')
    expect(await continued.run({ kind: 'replace', text: 'Change the previous text.' })).toMatchObject({ ok: false, reason: 'Continuation can only reply insert or none.' })
    expect(await continued.run({ kind: 'insert', text: 'He kept walking.' })).toMatchObject({ ok: true })
    expect(await setup('continue', '', 'cont002').run({ kind: 'none' })).toMatchObject({ ok: true })
    expect(NOVEL_TOOL_NAMES).toContain('novel_editor_suggest')
  })

  it('Canceled, duplicate and unknown number returns with clear reason', async () => {
    const { hub, agent, run } = setup('polish')
    expect(await run({ requestId: 'missing', kind: 'none' })).toMatchObject({ ok: false, reason: EDITOR_UNKNOWN_REASON })
    hub.cancel(agent, ['polish1'])
    expect(await run({ kind: 'replace', text: 'Changed.' })).toMatchObject({ ok: false, reason: EDITOR_CANCELLED_REASON })
    const second = setup('polish', 'Lin Zhou stopped at the ferry.', 'again01')
    expect(await second.run({ kind: 'replace', text: 'Changed.' })).toMatchObject({ ok: true })
    expect(await second.run({ kind: 'none' })).toMatchObject({ ok: false, reason: EDITOR_DUPLICATE_REASON })
  })
})
