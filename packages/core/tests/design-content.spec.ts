import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { deriveDesign, scanDesign, StorySkeletonNineParts, parseVolumeAllocations } from '../src/derive/design'
import { scanDesignDetail, renderBookProgress } from '../src/progress'
import { seedMinDesign } from '../src/design/seed'
import { isLegacySeedPlan } from '../src/design/legacy-seed'
import { LEDGER_NAMES, paths } from '../src/repo/paths'
import { serializeDocument } from '../src/repo/frontmatter'
import { reconcileBookLedger, reconcileLedger } from '../src/ledger'
import { removeSync } from '../src/repo/remove'
import { writeReadyDesign } from './fixtures/ready-design'
import { computePack } from '../src/prepare/pack'

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'design-content-'))
afterAll(() => removeSync(scratch))
function put(root: string, file: string, text: string): void {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
  fs.writeFileSync(path.join(root, file), text)
}
function emptyBook(): string {
  const root = fs.mkdtempSync(path.join(scratch, 'book-'))
  seedMinDesign(root)
  put(root, paths.IdeaSnapshot(), '# Conception\ncopper bellleadoutoldcase.\n')
  for (const name of LEDGER_NAMES) put(root, paths.Ledger(name), `# ${name}\n`)
  return root
}
function readyBook(): string {
  const root = emptyBook()
  writeReadyDesign(root)
  return root
}

describe('old seed Plan to identify by complete text', () => {
  const seed = '# planning timeline\n\n## window overlay\n\n- opening mission(successively:First)\n\n## anchor point outside window\n\n- End of volume anchor point'
  const versioned = serializeDocument({
    Version: 2, ParentVersion: 1, Status: 'Confirmed', GenerateModule: 'Plan timeline confirmation',
    SourceSnapshot: { Contract: 'work contract/contract.md@1' }, Customize: ['Reserve'],
  }, seed)

  it.each([
    seed,
    `\n${seed}\n\n`.replace(/\n/g, '\r\n'),
    versioned,
    `\uFEFF${versioned}`.replace(/\n/g, '\r\n'),
  ])('Metadata-free and legal versioned documents maintain the same complete template determination (%#)', text => {
    expect(isLegacySeedPlan(text)).toBe(true)
  })

  it.each([
    `---
version: [damaged
---
${seed}`,
    `---
version: 2
${seed}`,
    `---
- non-field mapping
---
${seed}`,
    `---
version: 1
version: 2
---
${seed}`,
  ])('Corrupted metadata is not ignored and is determined to be a template. (%#)', text => {
    expect(isLegacySeedPlan(text)).toBe(false)
  })

  it.each([
    `${seed}

## Author's note
opening missionYesProtagonistactualacceptofentrust.`,
    `Author confirmedofplan.

${seed}`,
    seed.replace('opening mission', 'opening commission'),
    seed.replace('End of volume anchor point', 'The truth at the end of the volume'),
    seed.replace('successively:First', 'successively:next day'),
    seed.replace('## window overlay\n\n', '## window overlay\n'),
    `\`\`\`markdown\n${seed}\n\`\`\``,
    `---
Source: Text example
---
${seed}`,
  ])('Metadata cannot disguise modified or nested text with the same name as a complete template (%#)', body => {
    expect(isLegacySeedPlan(serializeDocument({ GenerateModule: 'Plan timeline confirmation' }, body))).toBe(false)
  })
})

describe('#165 Content and readiness recommendations come from the same source', () => {
  it('currentnecessaryskeletonConfirm,farperiodsevendepartmentLeave blank/Tentativewithlife cyclesonentryNohinder openingwrite,QueryNowritedisk', () => {
    const root = readyBook()
    const text = StorySkeletonNineParts.map((name, index) => `## ${name} [${index < 2 ? 'Confirmed' : index % 2 ? 'Tentative' : 'LeaveBlank'}〕\n${index < 2 ? 'ProtagonistWant to findreturnaeronautical chart,boatLordrejectpeers.\n- chart clues [Buried〕\n' : ''}`).join('\n')
    put(root, paths.StorySkeleton(), text)
    expect(deriveDesign(scanDesign(root)).Suggestions).toBe('Ready to write')
    const progress = renderBookProgress(scanDesignDetail(root), {}, [])
    expect(progress).toContain('LeaveBlank')
    expect(progress).toContain('Tentative')
    expect(fs.readFileSync(path.join(root, paths.StorySkeleton()), 'utf8')).toBe(text)
  })

  it.each([
    ['## Ending direction and long-term anchor point [Confirmed〕\n', 'Missing content'],
    ['## Ending direction and long-term anchor point [guess]\nunknown.', 'Invalid status'],
    ['## Ending direction and long-term anchor point [Leave blank〕\n\n## Ending direction and long-term anchor point [Confirmed〕\npublictruth.', 'status conflict'],
    ['', 'Missing branch'],
  ])('farperiodputKuan stillrejectdamagedStatuswithemptyConfirm:%s', (replacement, issue) => {
    const root = readyBook(), file = path.join(root, paths.StorySkeleton())
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/## Ending direction and long-term anchor point[\s\S]*$/, replacement))
    const result = deriveDesign(scanDesign(root))
    expect(result.Suggestions).toBe('StorySkeleton')
    expect(result.ContentIssues).toContainEqual(expect.objectContaining({ Branch: 'Ending direction and long-term anchor point', Question: issue }))
  })
  it('The placeholder confirmation state retains the original label fact, but it is no longer recommended to be ready for writing.', () => {
    const root = emptyBook()
    const facts = scanDesign(root)
    expect(facts.ContractPart6HasBeenConfirmed).toBe(true)
    expect(facts.TheCurrentStageOfTheSkeletonHasBeenConfirmed).toBe(true)
    expect(parseVolumeAllocations(fs.readFileSync(path.join(root, paths.VolumeLayout()), 'utf8'))).toMatchObject([{ ValidStatus: 'Confirmed' }])
    expect(facts.ContentIssues?.some(issue => issue.Question === 'status conflict' && issue.Path === paths.VolumeLayout())).toBe(false)
    expect(deriveDesign(facts).Suggestions).not.toBe('Ready to write')
    expect(facts.ContentIssues).toEqual(expect.arrayContaining([expect.objectContaining({ Path: paths.Contract(), Branch: 'NarrativeStyleAndWritingStyle' })]))
    const detail = scanDesignDetail(root)
    expect(detail.ContentIssues).toEqual(facts.ContentIssues)
    expect(renderBookProgress(detail, {}, [])).not.toContain('Derivation as usual')
  })

  it('True short design is open for writing, allowing the forward portion of white space to remain unobstructed', () => {
    const root = readyBook()
    expect(deriveDesign(scanDesign(root)).Suggestions).toBe('Ready to write')
    expect(scanDesign(root).ContentIssues).toEqual([])
  })

  it.each([
    [paths.Contract(), '## Narrative style and writing style [Confirmed〕\n<!-- Not filled in yet -->\n### Empty subtitle\nTo be replenished:style of writing\n', 'The work sets the tone'],
    [paths.StorySkeleton(), '# skeleton\n- Protagonist\'s goals and growth trajectory [Confirmed〕\n', 'StorySkeleton'],
    ['world book/Profile/Protagonist.md', serializeDocument({ Status: 'Confirmed' }, '# Protagonist\n<!-- empty -->'), 'world building'],
    [paths.VolumeLayout(), '# Volume layout\n## story stage assignment\n- volume01 [Confirmed〕\n', 'VolumeLayout'],
    [paths.Outline(1), '# outline\n## narrative structure [Confirmed〕\n### Empty subtitle\n## arc [Leave blank〕\n## Clues advance [Leave blank〕\n## Cash out at the end of the roll [Leave blank〕\n', 'Current volume plan'],
    [paths.PlanningTimeline(1), '# planning timeline\n## window overlay\n- [Leave blank〕\n', 'Current volume plan'],
  ])('Necessary documents %s If the text is missing, the corresponding stage and document basis will be given.', (file, text, stage) => {
    const root = readyBook()
    put(root, file!, text!)
    const result = deriveDesign(scanDesign(root))
    expect(result.Suggestions).toBe(stage)
    expect(result.ContentIssues?.some(issue => issue.Path === file)).toBe(true)
    expect(scanDesignDetail(root).ContentIssues).toEqual(result.ContentIssues)
  })

  it('Line-level and section-level conflicts are reported explicitly, and one cannot be silently picked and released.', () => {
    const root = readyBook()
    put(root, paths.VolumeLayout(), '# Volume layout\n## story stage assignment [Leave blank〕\n- volume01:tracecopper bell [Confirmed〕\n')
    const result = deriveDesign(scanDesign(root))
    expect(result.Suggestions).toBe('VolumeLayout')
    expect(result.ContentIssues).toEqual(expect.arrayContaining([expect.objectContaining({ Question: 'status conflict' })]))
  })

  it('Repeated formal sections are checked, and fenced examples do not create assignments or conflicts.', () => {
    const text = '# Volume layout\n## story stage assignment\n- volume01:Set off [Confirmed〕\n## story stage assignment\n- volume01:Anotheronedirection [Tentative〕\n'
    expect(parseVolumeAllocations(text)).toMatchObject([{ Volume: 1, Conflict: true }, { Volume: 1, Conflict: true }])
    const real = '## story stage assignment\n- volume02:farperiod direction [Tentative〕\n'
    expect(parseVolumeAllocations(`\`\`\`markdown\n${text}\`\`\`\n${real}`)).toMatchObject([{ Volume: 2, ValidStatus: 'Tentative' }])
    expect(parseVolumeAllocations(`~~~markdown\n${text}~~~\n${real}`)).toHaveLength(1)
    expect(parseVolumeAllocations(`<!--\n${text}-->\n${real}`)).toMatchObject([{ Volume: 2, ValidStatus: 'Tentative' }])
    expect(parseVolumeAllocations(text.replace('volume01:Anotheronedirection', 'volume02:Anotheronedirection'))).toMatchObject([{ Volume: 1, ValidStatus: 'Confirmed' }, { Volume: 2, ValidStatus: 'Tentative' }])
  })

  it.each([
    '# Volume layout\n## story stage assignment [Confirmed〕\n- Volume 1·copper belloldcase:Protagonisttracefatherdearmissing.\n',
    '# Volume layout\n## old plan [Leave blank〕\n- volume01:Protagonisttracefatherdearmissing [Confirmed〕\n',
    '# Volume layout\n## story stage assignment\n- volume01 [Confirmed〕\n  Protagonisttracecopper bellOrigin.\n',
  ])('Contained volume lines are compatible with explicit, inherited, and legacy formats', text => {
    const root = readyBook()
    put(root, paths.VolumeLayout(), text)
    expect(deriveDesign(scanDesign(root)).Suggestions).toBe('Ready to write')
  })

  it('old seed completeplanStyle entryTo be verified,Summary of the whole bookconsistentandOriginal textNochange', () => {
    const root = emptyBook()
    const file = path.join(root, paths.PlanningTimeline(1))
    const original = fs.readFileSync(file, 'utf8')
    const result = reconcileLedger(root, 1)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.report.Status).toBe('ToBeVerified')
    expect(result.report.ThePlanDidNotMaterialize).toEqual([])
    expect(result.report.SuspectedSpaceOccupancyAwaitsVerification?.map(item => item.Name_2)).toEqual(['opening mission', 'End of volume anchor point'])
    const book = reconcileBookLedger(root)
    expect(book.ok && book.report.Status).toBe('ToBeVerified')
    expect(fs.readFileSync(file, 'utf8')).toBe(original)
    const key = { Volume: 1, Chapter: 1, ChapterName: 'opening mission' }
    put(root, `${paths.DraftDirectory(1, key.ChapterName)}/manuscript1.md`, serializeDocument({ Role: 'ManuscriptToBeReviewed', Selected: true }, 'The boy heard the bell in the rain.'))
    const pack = computePack(root, key)
    expect(pack.ok, pack.reason).toBe(true)
    const report = pack.File?.find(file => file.relPath.endsWith('/volume reconciliation.md'))?.content
    expect(report).toContain('Suspected template placeholder needs to be checked')
    expect(report).not.toContain('Unfulfilled plan: opening mission')
    expect(report).not.toContain('No deviation')
    const rendered = renderBookProgress(scanDesignDetail(root), {}, [], 0, result.report.SuspectedSpaceOccupancyAwaitsVerification)
    expect(rendered).toContain('Suspected template placeholder needs to be checked: opening task')
    expect(fs.existsSync(path.join(root, pack.dir))).toBe(false)
  })

  it('Do not filter by name when the real project with the same name has an author description.', () => {
    const root = emptyBook()
    const file = path.join(root, paths.PlanningTimeline(1))
    fs.appendFileSync(file, '\n## Author\'s note\nopening missionYesProtagonistactualacceptofentrust;End of volume anchor pointpoint toentrustcash out.\n')
    const result = reconcileLedger(root, 1)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.report.ThePlanDidNotMaterialize.map(item => item.Name_2)).toEqual(['opening mission', 'End of volume anchor point'])
    expect(result.report.SuspectedSpaceOccupancyAwaitsVerification ?? []).toEqual([])
  })
})
