import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { activeChapterLine, listConfirmedEmpty, parseVolumeAllocations, renderBookProgress, scanDesign, scanDesignDetail, selectCurrentVolume, seedMinDesign, writePending, serializeDocument } from '../src/index'
import type { LastCommitResult } from '../src/commit/history'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
function mkBook(seed = false): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-progress-'))
  roots.push(dir)
  if (seed) seedMinDesign(dir)
  return dir
}
afterAll(() => { for (const r of roots) { try { removeFixtureSync(r) } catch { /* Windows Handle delayed release */ } } })

describe('scanDesignDetail(Current calculation details)', () => {
  it('seed after:Contract Part Sixfull amount,skeletonninedepartment,world bookcount,windowmargin', () => {
    const root = mkBook(true)
    const d = scanDesignDetail(root)
    expect(d.Contract.Branch).toHaveLength(6)
    expect(d.Contract.Branch.every((p) => p.Status === 'Confirmed')).toBe(true)
    expect(d.Skeleton.Branch).toHaveLength(9)
    expect(d.WorldBook.EachModule).toEqual(expect.arrayContaining([
      expect.objectContaining({ Name_2: 'Profile', NumberOfEntries: 1, NumberOfConfirmed: 1 }),
    ]))
    const v1 = d.VolumePlanning.find((v) => v.RollNumber === 1)
    expect(v1?.RecentWindow.Entry).toEqual([{ Name_2: 'opening mission', Status: 'Confirmed' }])
    expect(v1?.RecentWindow.Margin).toBe(1)
    expect(d.ChapterProgress.ActiveChapter).toEqual({ Volume: 1, Chapter: 0, ChapterName: 'opening mission' })
  })

  it('Create a new empty book warehouse:eachsegmentis empty,world bookModule not declaredYessee', () => {
    const root = mkBook(false)
    fs.mkdirSync(path.join(root, 'world book/Module not declared'), { recursive: true })
    const d = scanDesignDetail(root)
    expect(d.Contract.Branch).toEqual([])
    expect(d.VolumePlanning).toEqual([])
    expect(d.WorldBook.ModuleNotDeclared).toContain('ModuleNotDeclared')
    expect(d.ChapterProgress.Finalized).toEqual([])
  })
})

describe('Notes to be filled(Only those that cannot be calculated will be placed.)', () => {
  it('write,Detailsreadout,Clear;Non-existent section reports clear error', () => {
    const root = mkBook(true)
    const rel = 'outline/Story skeleton.md'
    const r = writePending(root, rel, 'Clues, suspense and foreshadowing', 'Need to make up for the dark line placement before the second volume')
    expect(r.ok).toBe(true)
    expect(fs.readFileSync(path.join(root, rel), 'utf-8')).toContain('To be supplemented: The dark line placement points need to be supplemented before the second volume')
    const d = scanDesignDetail(root)
    const part = d.Skeleton.Branch.find((p) => p.Name_2 === 'Clues, suspense and foreshadowing')
    expect(part?.ToBeReplenished).toEqual(['Need to make up for the dark line placement before the second volume'])

    // Clear
    expect(writePending(root, rel, 'Clues, suspense and foreshadowing', null).ok).toBe(true)
    expect(fs.readFileSync(path.join(root, rel), 'utf-8')).not.toContain('To be added:')
    expect(scanDesignDetail(root).Skeleton.Branch.find((p) => p.Name_2 === 'Clues, suspense and foreshadowing')?.ToBeReplenished).toEqual([])

    // section that does not exist
    const bad = writePending(root, rel, 'section that does not exist', 'x')
    expect(bad.ok).toBe(false)
    if (!bad.ok) expect(bad.reason).toContain('No sectioning')
  })
})

describe('Confirmed but no content(#165,Tags preserved and content participation suggested)', () => {
  it('Unmarked sibling titles also truncate the text range,Empty subtitles and comments do not pretend to be design content', () => {
    const root = mkBook()
    fs.mkdirSync(path.join(root, 'Outline_2'), { recursive: true })
    fs.writeFileSync(path.join(root, 'outline/Story skeleton.md'), [
      '# Story skeleton', '',
      '## Protagonist\'s goals and growth trajectory [Confirmed〕', '',
      '## Discussion notes', 'This remark does not belong to the previous part.', '',
      '## Core Conflicts and Antagonistic Forces [Confirmed〕', '### opponent', '',
      '## Information disclosure [Confirmed〕', '<!--', 'Add this part later', '-->', '',
      '## Reader promises and fulfillment [Confirmed〕', '### Cash out at the end of the roll', 'The protagonist retrieves the lost letter.', '',
    ].join('\n'), 'utf-8')
    expect(listConfirmedEmpty(scanDesignDetail(root))).toEqual([
      'Story skeleton·Protagonist\'s goals and growth trajectory', 'Story skeleton·Core Conflicts and Antagonistic Forces', 'Story skeleton·Information disclosure',
    ])
  })

  it('Only marked confirmed segments are marked;TitlebranchdownlevelvolumeOK,listOKwithinDescription,Follow-upTextIt all countscontent;Notes to be filled do not count', () => {
    const root = mkBook()
    fs.mkdirSync(path.join(root, 'Outline_2'), { recursive: true })
    fs.writeFileSync(path.join(root, 'outline/Story skeleton.md'), [
      '# Story skeleton', '',
      '## Protagonist\'s goals and growth trajectory [Confirmed〕', '', 'From handyman to patriarch.', '',
      '## Core Conflicts and Antagonistic Forces [Confirmed〕', '', 'To be added: Opponent\'s motivation', '',
      '## Story Stages and Key Turns [Leave blank〕', '',
      '- Main line and branch line:RevengeforLord,Shimenforauxiliary [Confirmed〕',
      '- Clues, suspense and foreshadowing [Confirmed〕',
      '  The mystery of life experience runs throughout the book',
      '- Information disclosure [Confirmed〕',
      '',
    ].join('\n'), 'utf-8')
    fs.writeFileSync(path.join(root, 'outline/Volume layout.md'), ['# Volume layout', '', '## story stage assignment [Confirmed〕', '', '- volume01:Getting Startedestablish a foothold [Confirmed〕', ''].join('\n'), 'utf-8')
    const d = scanDesignDetail(root)
    const empty = (parts: readonly { Name_2: string; NoContent?: true }[]) => parts.filter((p) => p.NoContent === true).map((p) => p.Name_2)
    expect(empty(d.Skeleton.Branch)).toEqual(['Core Conflicts and Antagonistic Forces', 'Information disclosure'])
    expect(empty(d.DivideIntoVolumes.Branch)).toEqual([])
    expect(listConfirmedEmpty(d)).toEqual(['Story skeleton·Core Conflicts and Antagonistic Forces', 'Story skeleton·Information disclosure'])
  })

  it('seed placeholder design:contract,skeleton,emptyvolumeOKwithNo textworld book entryAll columnsout;The label is retained but ready. It is recommended to reject the empty shell.', () => {
    const root = mkBook(true)
    const empty = listConfirmedEmpty(scanDesignDetail(root))
    expect(empty).toHaveLength(18)
    expect(empty).toEqual(expect.arrayContaining(['contract·Narrative style and writing style', 'Volume layout·volume01', 'world book·world rules/basic rules']))
    // outline「narrative structure"downYesoneOKDescription,Not empty
    expect(empty.some((e) => e.startsWith('volume01outline'))).toBe(false)
    expect(scanDesign(root).TheCurrentStageOfTheSkeletonHasBeenConfirmed).toBe(true)
  })
})

describe('Book-level progress card rendering(pure function,fixed input fixed output)', () => {
  const never: LastCommitResult = { ok: false, kind: 'never', detail: 'x' }
  const scoped: LastCommitResult = { ok: true, prefix: 'design(ch0007)', summary: 'ConfirmDetails', hash: 'abc', chapter: { Volume: null, Chapter: 7 } }

  it('Produce fixed output based on fixed input;margin≤2 The mark has bottomed out;Never submitted shows not submitted', () => {
    const root = mkBook(true)
    const detail = scanDesignDetail(root)
    const out = renderBookProgress(detail, { 'outline/Story skeleton.md': never, 'work contract/contract.md': scoped }, ['End of volume anchor not honored'])
    expect(out).toContain('[Book level progress card]')
    // seed Write only placeholder confirmation state:onlymarkNoteNoTextofbranchchaseOKMark "No content",Number of card header entries
    expect(out).toContain('Confirmed but no content:18 at')
    expect(out).toContain('Subject matter and reader positioning[Confirmed〕(No content)|No.0007Chapter')
    expect(out).toContain('Protagonist\'s goal and growth trajectory [Confirmed] (No content) | Not submitted yet')
    expect(out).toContain('Profile:1Article(Confirmed 1;No text:Protagonist)')
    expect(out).toContain('Recent window margin 1(seeBottom,Needrolling supplement)')
    expect(out).toContain('Benvolumepending deviation:1 Article(End of volume anchor not honored)')
    expect(out).not.toMatch(/\d{4}-\d{2}-\d{2}/)
    // fixed input fixed output
    const again = renderBookProgress(detail, { 'outline/Story skeleton.md': never, 'work contract/contract.md': scoped }, ['End of volume anchor not honored'])
    expect(again).toBe(out)
  })
})

describe('activeChapterLine(every round context lose weight)', () => {
  it('A row of fixed shapes;Two consecutive evaluations are exactly the same', () => {
    const root = mkBook(true)
    const first = activeChapterLine(root)
    expect(first.ok).toBe(true)
    if (!('OK' in first)) return
    expect(first.OK).toBe('volume01 No.0000Chapter opening mission · Chapter details(To be positioned)')
    const second = activeChapterLine(root)
    expect(second).toEqual(first)
  })

  it('When there are multiple volumes active, the current volume takes the volume that has been finalized recently.', () => {
    const root = mkBook(true)
    fs.mkdirSync(path.join(root, 'Finalize/volume02'), { recursive: true })
    fs.writeFileSync(path.join(root, 'Finalize/volume02/0009-Troubles.md'), serializeDocument({ Status: 'Finalized' }, 'Text\n'), 'utf-8')
    fs.mkdirSync(path.join(root, 'outline/Volume planning/volume02'), { recursive: true })
    fs.writeFileSync(path.join(root, 'outline/Volume planning/volume02/recent window.md'), '# recent window\n\n- Chapter 10 [Confirmed〕\n\n', 'utf-8')
    const r = activeChapterLine(root)
    if (!('ok' in r) || !r.ok || !('OK' in r)) return
    expect(r.OK).toContain('volume02')
  })
})

describe('activeChapterLine Window bottoms out(Task19, F-002)', () => {
  /** buildwindowAllConsumed+bookvolumeFinalize N Chapter"ofseeBottomOn site;outlinemass linepressNeedStatementBenvolumeChapter number. */
  function mkBottomedBook(input: { Volume?: number; MassLine: string | null; FinalChapterNumber: number[]; Timeline?: string }): string {
    const Volume = input.Volume ?? 1
    const root = mkBook(true)
    const VolumeNN = String(Volume).padStart(2, '0')
    const VolumeDirectory = path.join(root, `outline/Volume planning/volume${VolumeNN}`)
    fs.mkdirSync(VolumeDirectory, { recursive: true })
    const outline = ['# outline', '']
    if (input.MassLine !== null) outline.push(input.MassLine, '')
    outline.push('## narrative structure [Confirmed〕', '', 'Placeholder', '')
    fs.writeFileSync(path.join(VolumeDirectory, 'outline.md'), outline.join('\n'), 'utf-8')
    fs.writeFileSync(path.join(VolumeDirectory, 'recent window.md'), '# recent window\n\n- Chapters that have been written [Consumed〕\n', 'utf-8')
    if (input.Timeline !== undefined) {
      fs.writeFileSync(path.join(VolumeDirectory, 'planning timeline.md'), input.Timeline, 'utf-8')
    }
    for (const n of input.FinalChapterNumber) {
      const dir = path.join(root, `Finalize/volume${VolumeNN}`)
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(path.join(dir, `${String(n).padStart(4, '0')}-No.${n}Chapter.md`), serializeDocument({ Status: 'Finalized' }, 'Text\n'), 'utf-8')
    }
    return root
  }
  const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i)

  it('The outline of the volume is clearly written17Chapter,Finalize11Chapter,windowexhausted → rolling supplement(11/17),The two evaluations are the same', () => {
    const root = mkBottomedBook({ MassLine: 'volume01·changewordNoneseal(clearHe County)|4 case/17 Chapter,Single chapterapprox. 2000 word', FinalChapterNumber: range(1, 11) })
    const r = activeChapterLine(root)
    expect(r.ok).toBe(true)
    if (!('OK' in r)) return
    expect(r.OK).toContain('rolling supplement')
    expect(r.OK).toContain('11')
    expect(r.OK).toContain('17')
    expect(r.OK).toBe('volume01 Finalized 11 Chapter,There are no entries in the recent window,firstrolling supplement(outline 17 Chapter)')
    expect(activeChapterLine(root)).toEqual(r)
  })

  it('The final draft reaches the number of chapters in the volume outline → All completed', () => {
    const root = mkBottomedBook({ MassLine: 'volume01·changewordNoneseal(clearHe County)|4 case/17 Chapter,Single chapterapprox. 2000 word', FinalChapterNumber: range(1, 17) })
    const r = activeChapterLine(root)
    if (!('OK' in r)) return
    expect(r.OK).toContain('All completed')
  })

  it('outlineNoneChapter numberStatement,windowexhausted → Completion status unknown(without numbers)', () => {
    const root = mkBottomedBook({ MassLine: 'volume01·changewordNoneseal(clearHe County)|4 case,Single chapterapprox. 2000 word', FinalChapterNumber: range(1, 11) })
    const r = activeChapterLine(root)
    if (!('OK' in r)) return
    expect(r.OK).toBe('volume01 There are no entries in the recent window,BenvolumeCompletion status unknown,pleaseCheckoutlineafterrolling supplement')
    expect(r.OK).not.toContain('Finalized')
    expect(r.OK).not.toContain('17')
  })

  it('Counterexample:Volume 2 clearly written15Chapter,Chapter number18-32The whole book is continuous,Benvolume15Chapter finalized → Judgment completed(Do not take the largest chapter number)', () => {
    const root = mkBottomedBook({ Volume: 2, MassLine: 'volume02·copyRight(Jiangzhou Fucheng)|3 case/15 Chapter,Single chapterapprox. 2000 word', FinalChapterNumber: range(18, 32) })
    const r = activeChapterLine(root)
    if (!('OK' in r)) return
    expect(r.OK).toContain('volume02')
    expect(r.OK).toContain('All completed')
  })

  it('Counterexample:Only timeline local anchor points and volume chaptersNChaptermention,NoneclearChapter number → Not completed,Report unknown', () => {
    const root = mkBottomedBook({
      MassLine: 'volume01·changewordNoneseal(clearHe County)|4 case,end of volumeNo.17The chapter ends',
      Timeline: '# planning timeline\n\n- No.17Chapter End of volume anchor point\n',
      FinalChapterNumber: range(1, 11),
    })
    const r = activeChapterLine(root)
    if (!('OK' in r)) return
    expect(r.OK).toContain('Completion status unknown')
    expect(r.OK).not.toContain('All completed')
    expect(r.OK).not.toContain('17')
  })

  it('Counterexample:Chapter statement conflict → Report unknown', () => {
    const root = mkBottomedBook({ MassLine: 'volume01|4 case/17 Chapter,afterchangepress 15 The chapter ends', FinalChapterNumber: range(1, 17) })
    const r = activeChapterLine(root)
    if (!('OK' in r)) return
    expect(r.OK).toContain('Completion status unknown')
    expect(r.OK).not.toContain('All completed')
  })

  // 2026-09-20 No.twoRotation of certificates(bringspace「No. N Chapter"form,distinguishold/eventuallyexcludeRightrule):
  // oldRightruleOnly search "No."Next tobeforeonecharacter,Exclude when spaces are included;final rule /No.\s*$/ Coverbringspace.
  it('Counterexample:only「end of volumeNo. 17 The chapter ends"bringspaceQuote,NoneBenvolumeChapter number → Report unknown(No17The number of chapters)', () => {
    const root = mkBottomedBook({ MassLine: 'volume01·changewordNoneseal(clearHe County)|4 case,end of volumeNo. 17 The chapter ends', FinalChapterNumber: range(1, 11) })
    const r = activeChapterLine(root)
    if (!('OK' in r)) return
    expect(r.OK).toContain('Completion status unknown')
    expect(r.OK).not.toContain('All completed')
    expect(r.OK).not.toContain('17')
  })

  it('Counterexample:clear15ChapterAt the same timeQuote「No. 32 Chapter"bringspace → press15Chapter judgment(Noconflict,Notake32)', () => {
    const root = mkBottomedBook({ Volume: 2, MassLine: 'volume02·copyRight(Jiangzhou Fucheng)|3 case/15 Chapter,end of volumeNo. 32 The chapter ends', FinalChapterNumber: range(18, 32) })
    const r = activeChapterLine(root)
    if (!('OK' in r)) return
    expect(r.OK).toContain('volume02')
    expect(r.OK).toContain('All completed')
    expect(r.OK).not.toContain('unknown')
    expect(r.OK).not.toContain('32 Chapter')
  })
})

describe('Volume line confirmation threshold(Task21, B2)', () => {
  function mkLayoutBook(DividedIntoVolumes: string): string {
    const root = mkBook(false)
    fs.mkdirSync(path.join(root, 'Outline_2'), { recursive: true })
    fs.writeFileSync(path.join(root, 'outline/Volume layout.md'), DividedIntoVolumes, 'utf-8')
    return root
  }
  const layout = (sectionState: string | null, rows: string[]): string => [
    '# Volume layout', '',
    `## story stage assignment${sectionState === null ? '' : ` [${sectionState}〕`}`, '',
    ...rows, '',
  ].join('\n')

  it('row level/bar level/Missing/Conflict eight rows input expectation table;English roll number;The first volume line to appear takes effect.', () => {
    // 1. Formal section versus row level contradiction→explicit conflict
    let root = mkLayoutBook(layout('LeaveBlank', ['- volume01 [Confirmed〕']))
    expect(scanDesign(root, 1).CurrentVolumeAllocationIsComplete).toBe(false)
    expect(scanDesign(root, 1).ContentIssues?.some(issue => issue.Question === 'status conflict')).toBe(true)
    // 2. Row level tentative(Section confirmed)→ Tentative
    root = mkLayoutBook(layout('Confirmed', ['- volume01 [Tentative〕']))
    expect(scanDesign(root, 1).CurrentVolumeAllocationIsComplete).toBe(false)
    // 3. Row level blank → Leave blank
    root = mkLayoutBook(layout('Confirmed', ['- volume01 [Leave blank〕']))
    expect(scanDesign(root, 1).CurrentVolumeAllocationIsComplete).toBe(false)
    // 4. Original book form:Section confirmed,Unlabeled volume line(English roll number)→ inheritance
    root = mkLayoutBook(layout('Confirmed', ['- Volume 1·changewordNoneseal(clearHe County,4 case/17 Chapter):local.', '- Volume 2·copyRight(Jiangzhou Fucheng,3 case/15 Chapter):middle.']))
    expect(scanDesign(root, 1).CurrentVolumeAllocationIsComplete).toBe(true)
    expect(scanDesign(root, 2).CurrentVolumeAllocationIsComplete).toBe(true)
    // 5. Same as above,Section tentatively → Tentative
    root = mkLayoutBook(layout('Tentative', ['- Volume 2·copyRight(Jiangzhou Fucheng,3 case/15 Chapter):middle.']))
    expect(scanDesign(root, 2).CurrentVolumeAllocationIsComplete).toBe(false)
    // 6. Same as above,Sections are not marked → Missing,No confirmation by default
    root = mkLayoutBook(layout(null, ['- Volume 2·copyRight(Jiangzhou Fucheng,3 case/15 Chapter):middle.']))
    expect(scanDesign(root, 2).CurrentVolumeAllocationIsComplete).toBe(false)
    // 7. conflict:row level confirmed+Section tentatively → Don't pick one silently
    root = mkLayoutBook(layout('Tentative', ['- volume01 [Confirmed〕']))
    expect(scanDesign(root, 1).CurrentVolumeAllocationIsComplete).toBe(false)
    // 8. conflict:Row level tentative+Section confirmed → Not counted as confirmed
    root = mkLayoutBook(layout('Confirmed', ['- volume01 [Tentative〕']))
    expect(scanDesign(root, 1).CurrentVolumeAllocationIsComplete).toBe(false)
    // analytical surface:row level/Complete section-level fields;Duplicate rows with mutually exclusive valid status for the same volume report conflicts(Not releasing files in order)
    const allocs = parseVolumeAllocations(layout('Tentative', ['- volume01 [Confirmed〕', '- volume01 [Leave blank〕', '- Volume 2·copyRight(Jiangzhou Fucheng,3 case/15 Chapter):middle.']))
    expect(allocs).toHaveLength(3)
    expect(allocs.filter((a) => a.Volume === 1)).toEqual([
      expect.objectContaining({ RowLevelStatus: 'Confirmed', SectionStatus: 'Tentative', ValidStatus: null, Conflict: true }),
      expect.objectContaining({ RowLevelStatus: 'LeaveBlank', SectionStatus: 'Tentative', ValidStatus: null, Conflict: true }),
    ])
    expect(allocs.find((a) => a.Volume === 2)).toMatchObject({ RowLevelStatus: null, SectionStatus: 'Tentative', ValidStatus: 'Tentative' })
  })

  it('Counterexamples for mistakenly releasing other sections(F21-3):Only recognize the story stage allocation subsections;The formal segment is missing and the status is not borrowed;Legal old format compatible;conflict reporting', () => {
    // ①OthersSection confirmedinbefore,formalsegmentTentativeinafter → Not allowed(Other subsections do not override the officially allocated section.)
    let root = mkLayoutBook(['# Volume layout', '', '## Volume target and end-of-volume status [Confirmed〕', '', '- Volume 2·Goal description', '', '## story stage assignment [Tentative〕', '', '- Volume 2·In preparation', ''].join('\n'))
    expect(scanDesign(root, 2).CurrentVolumeAllocationIsComplete).toBe(false)
    // ②The other subsections that follow also do not affect the formal paragraph determination.
    root = mkLayoutBook(['# Volume layout', '', '## story stage assignment [Tentative〕', '', '- Volume 2·In preparation', '', '## Volume target and end-of-volume status [Confirmed〕', '', '- Volume 2·Goal description', ''].join('\n'))
    expect(scanDesign(root, 2).CurrentVolumeAllocationIsComplete).toBe(false)
    // ③formalsegmentsaveinButempty,OthersSectionYesexplicitConfirmedvolumeOK → Still not confirmed(Do not borrow status from other sections)
    root = mkLayoutBook(['# Volume layout', '', '## story stage assignment [Confirmed〕', '', '## Volume target and end-of-volume status [Leave blank〕', '', '- volume01 [Confirmed〕', ''].join('\n'))
    expect(scanDesign(root, 1).CurrentVolumeAllocationIsComplete).toBe(false)
    // ④No story stage assignment sections(legacy):Explicit row-level confirmed volume rows are still compatible
    root = mkLayoutBook(['# Volume layout', '', '## Volume target and end-of-volume status [Leave blank〕', '', '- volume01 [Confirmed〕', ''].join('\n'))
    expect(scanDesign(root, 1).CurrentVolumeAllocationIsComplete).toBe(true)
    // ⑤Mutually exclusive duplicate rows in the same volume valid status → Report a conflict,No confirmation by default
    root = mkLayoutBook(layout('Confirmed', ['- volume01 [Confirmed〕', '- volume01 [Tentative〕']))
    expect(scanDesign(root, 1).CurrentVolumeAllocationIsComplete).toBe(false)
    expect(scanDesignDetail(root).DivideIntoVolumes.Volumes_2).toEqual([{ RollNumber: 1, Status: 'Conflict' }])
  })

  it('scanDesignDetail Each volume is related to scanDesign The same analytical caliber(Missing→Missing,No confirmation by default)', () => {
    const root = mkLayoutBook(layout('Confirmed', ['- Volume 1·changewordNoneseal(clearHe County,4 case/17 Chapter):local.', '- Volume 2·copyRight(Jiangzhou Fucheng,3 case/15 Chapter):middle.', '- Volume 3·finger painting(Fucheng·returnclearriver,3 case/14 Chapter):turning point.']))
    const d = scanDesignDetail(root)
    expect(d.DivideIntoVolumes.Volumes_2).toEqual([
      { RollNumber: 1, Status: 'Confirmed' },
      { RollNumber: 2, Status: 'Confirmed' },
      { RollNumber: 3, Status: 'Confirmed' },
    ])
    const missing = mkLayoutBook(layout(null, ['- Volume 1·changewordNoneseal(clearHe County,4 case/17 Chapter):local.']))
    expect(scanDesignDetail(missing).DivideIntoVolumes.Volumes_2).toEqual([{ RollNumber: 1, Status: 'Missing' }])
    expect(scanDesign(missing, 1).CurrentVolumeAllocationIsComplete).toBe(false)
  })
})

describe('Current volume selection(Task21, B3 decision table15OK)', () => {
  const Volume = (n: number) => String(n).padStart(2, '0')
  interface VolSpec {
    readonly MassLine?: string | null
    readonly ThereIsAVolumeOutline?: boolean
    readonly FinalChapterNumber?: number[]
    readonly Window?: readonly (readonly [string, string])[]
    readonly EmptyDirectory?: boolean
  }
  function mkVolBook(specs: Readonly<Record<number, VolSpec>>, CandidatePapers?: number): string {
    const root = mkBook(false)
    for (const [v, spec] of Object.entries(specs)) {
      const n = Number(v)
      const dir = path.join(root, `outline/Volume planning/volume${Volume(n)}`)
      fs.mkdirSync(dir, { recursive: true })
      if (spec.EmptyDirectory === true) continue
      if (spec.ThereIsAVolumeOutline !== false) {
        const outline = ['# outline', '']
        if (spec.MassLine !== undefined && spec.MassLine !== null) outline.push(spec.MassLine, '')
        outline.push('## narrative structure [Confirmed〕', '', 'x', '')
        fs.writeFileSync(path.join(dir, 'outline.md'), outline.join('\n'), 'utf-8')
      }
      if (spec.Window !== undefined) {
        fs.writeFileSync(path.join(dir, 'recent window.md'), ['# recent window', '', ...spec.Window.map(([name, state]) => `- ${name} [${state}〕`), ''].join('\n'), 'utf-8')
      }
      for (const c of spec.FinalChapterNumber ?? []) {
        const fd = path.join(root, `Finalize/volume${Volume(n)}`)
        fs.mkdirSync(fd, { recursive: true })
        fs.writeFileSync(path.join(fd, `${String(c).padStart(4, '0')}-No.${c}Chapter.md`), serializeDocument({ Status: 'Finalized' }, 'Text\n'), 'utf-8')
      }
    }
    if (CandidatePapers !== undefined) {
      const cd = path.join(root, 'Draft area/Chapter details')
      fs.mkdirSync(cd, { recursive: true })
      fs.writeFileSync(path.join(cd, `Volume${Volume(CandidatePapers)}-No.${CandidatePapers === 2 ? 'eighteen' : 'One'}Chapter new case.md`), serializeDocument({ Status: 'Candidate' }, 'candidate\n'), 'utf-8')
    }
    return root
  }
  const Chapter17 = 'volume01·changewordNoneseal(clearHe County)|4 case/17 Chapter,Single chapterapprox. 2000 word'
  const Chapter15 = 'volume02·copyRight(Jiangzhou Fucheng)|3 case/15 Chapter,Single chapterapprox. 2000 word'

  it('15Full decision table', () => {
    // 1. empty book(Contains only empty directories)
    expect(selectCurrentVolume(mkVolBook({ 1: { EmptyDirectory: true } }))).toEqual({ kind: 'empty' })
    // 2. cold start ready
    expect(selectCurrentVolume(mkVolBook({ 1: { MassLine: Chapter17, Window: [['Chapter 1', 'Confirmed']] } }))).toEqual({ kind: 'active', Volume: 1 })
    // 3. Cold start only prepares(Only tentative)
    expect(selectCurrentVolume(mkVolBook({ 1: { MassLine: Chapter17, Window: [['Chapter 1', 'Tentative']] } }))).toEqual({ kind: 'planning', CompletedVolume: null, PlanningVolume: 1 })
    // 4. Cold start future preemption counterexample:volume1Candidates only(Prepare roll),volume2Confirmed windows must not be crossed
    expect(selectCurrentVolume(mkVolBook({ 1: { Window: [['Chapter 1', 'Tentative']] }, 2: { Window: [['Chapter 18', 'Confirmed']] } }, 1))).toEqual({ kind: 'planning', CompletedVolume: null, PlanningVolume: 1 })
    // 5. non-volume1starting old books
    expect(selectCurrentVolume(mkVolBook({ 2: { MassLine: Chapter15, Window: [['Chapter 18', 'Confirmed']] } }))).toEqual({ kind: 'active', Volume: 2 })
    // 6. Current volume completion unknown(volume2It has been confirmed that the window will not be grabbed)
    expect(selectCurrentVolume(mkVolBook({ 1: { ThereIsAVolumeOutline: true, FinalChapterNumber: [1, 2, 3] }, 2: { Window: [['Chapter 18', 'Confirmed']] } }))).toEqual({ kind: 'active', Volume: 1 })
    // 7. The current volume is not finished(11/17,volume2It has been confirmed that the window will not be grabbed)
    expect(selectCurrentVolume(mkVolBook({ 1: { MassLine: Chapter17, FinalChapterNumber: Array.from({ length: 11 }, (_, i) => i + 1) }, 2: { Window: [['Chapter 18', 'Confirmed']] } }))).toEqual({ kind: 'active', Volume: 1 })
    // 8. Only tentative window after completion
    expect(selectCurrentVolume(mkVolBook({ 1: { MassLine: Chapter17, FinalChapterNumber: Array.from({ length: 17 }, (_, i) => i + 1) }, 2: { MassLine: Chapter15, Window: [['Chapter 18', 'Tentative']] } }))).toEqual({ kind: 'planning', CompletedVolume: 1, PlanningVolume: 2 })
    // 9. After completion, only the details can be selected(Volumeless planning directory)
    expect(selectCurrentVolume(mkVolBook({ 1: { MassLine: Chapter17, FinalChapterNumber: Array.from({ length: 17 }, (_, i) => i + 1) } }, 2))).toEqual({ kind: 'planning', CompletedVolume: 1, PlanningVolume: 2 })
    // 10. After completion, there will be only the outline and no window.
    expect(selectCurrentVolume(mkVolBook({ 1: { MassLine: Chapter17, FinalChapterNumber: Array.from({ length: 17 }, (_, i) => i + 1) }, 2: { MassLine: Chapter15 } }))).toEqual({ kind: 'planning', CompletedVolume: 1, PlanningVolume: 2 })
    // 11. Ready when completed
    expect(selectCurrentVolume(mkVolBook({ 1: { MassLine: Chapter17, FinalChapterNumber: Array.from({ length: 17 }, (_, i) => i + 1) }, 2: { MassLine: Chapter15, Window: [['Chapter 18', 'Confirmed']] } }))).toEqual({ kind: 'active', Volume: 2 })
    // 12. Multiple future volumes are ready in volume order
    expect(selectCurrentVolume(mkVolBook({ 1: { MassLine: Chapter17, FinalChapterNumber: Array.from({ length: 17 }, (_, i) => i + 1) }, 2: { MassLine: Chapter15, Window: [['Chapter 18', 'Confirmed']] }, 3: { MassLine: 'volume03|3 case/14 Chapter', Window: [['Chapter 33', 'Confirmed']] } }))).toEqual({ kind: 'active', Volume: 2 })
    // 13. If the intermediate volume is not ready, the volume will not be skipped.3
    expect(selectCurrentVolume(mkVolBook({ 1: { MassLine: Chapter17, FinalChapterNumber: Array.from({ length: 17 }, (_, i) => i + 1) }, 3: { MassLine: 'volume03|3 case/14 Chapter', Window: [['Chapter 33', 'Confirmed']] } }))).toEqual({ kind: 'planning', CompletedVolume: 1, PlanningVolume: 2 })
    // 14. Completed without next volume
    expect(selectCurrentVolume(mkVolBook({ 1: { MassLine: Chapter17, FinalChapterNumber: Array.from({ length: 17 }, (_, i) => i + 1) } }))).toEqual({ kind: 'planning', CompletedVolume: 1, PlanningVolume: 2 })
    // 15. Old books that have entered the second volume(volume2Unknown if the final version has been completed,volume1Lack of information will not lead to regression)
    expect(selectCurrentVolume(mkVolBook({ 2: { ThereIsAVolumeOutline: true, MassLine: null, FinalChapterNumber: [18, 19] } }))).toEqual({ kind: 'active', Volume: 2 })
  })

  it('consumption mapping:activeChapterLine planning/empty row shape;Two consecutive evaluations are the same', () => {
    const planningBook = mkVolBook({ 1: { MassLine: Chapter17, FinalChapterNumber: Array.from({ length: 17 }, (_, i) => i + 1) }, 2: { MassLine: Chapter15, Window: [['Chapter 18', 'Tentative']] } })
    const r1 = activeChapterLine(planningBook)
    expect(r1.ok && 'OK' in r1 && r1.OK).toBe('volume01 All completed;volume02 Waitplanning(window not readyorShangNoneMaterial).')
    expect(activeChapterLine(planningBook)).toEqual(r1)

    const coldBook = mkVolBook({ 1: { MassLine: Chapter17, Window: [['Chapter 1', 'Tentative']] } })
    const r2 = activeChapterLine(coldBook)
    expect(r2.ok && 'OK' in r2 && r2.OK).toBe('volume01 Not open yetwrite,WaitCompleteplanningandConfirmwindow.')

    const emptyBook = mkVolBook({ 1: { EmptyDirectory: true } })
    const r3 = activeChapterLine(emptyBook)
    expect(r3.ok && 'OK' in r3 && r3.OK).toContain('No chapters planned yet')
  })
})
