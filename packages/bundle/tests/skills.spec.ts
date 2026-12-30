import { describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { parse as parseYaml } from 'yaml'

/**
 * master control+node+aggregationSkills(fulllife cycle 12 portion).
 * The directory name is frontmatter name(Agent Skills normativeHardrequest:name Mustwithfatherdirectory nameconsistent).
 */
const EXPECTED_SKILLS: ReadonlyArray<{ readonly name: string; readonly EnglishName: string }> = [
  { name: 'novel-director', EnglishName: 'Workbench master control' },
  { name: 'novel-inspiration', EnglishName: 'Inspiration and project establishment' },
  { name: 'novel-design', EnglishName: 'Tone-setting design' },
  { name: 'novel-outline', EnglishName: 'Detailed outline preparation' },
  { name: 'novel-drafting', EnglishName: 'Text drafting' },
  { name: 'novel-review', EnglishName: 'comprehensive review' },
  { name: 'novel-polish', EnglishName: 'Refinement and polishing' },
  { name: 'novel-revision', EnglishName: 'Revise the manuscript' },
  { name: 'novel-settle', EnglishName: 'Final draft precipitation' },
  { name: 'novel-export', EnglishName: 'minimal export' },
  { name: 'novel-analyze', EnglishName: 'Dismantling of reference novels' },
  { name: 'novel-maintenance', EnglishName: 'Book warehouse maintenance' },
]

const BLACKLIST = ['family position', 'Gating', 'closed loop', 'gripper', 'generations']

function skillPath(name: string): string {
  return path.join(__dirname, '..', 'skills', name, 'SKILL.md')
}

function readSkill(name: string): string {
  return fs.readFileSync(skillPath(name), 'utf8')
}

const SKILL_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/**
 * parse SKILL.md frontmatter,goTrue YAML parseAndNotchaseOKRightrule.
 *
 * MustTrueparse(2026-09-01 Real machine evidence):novel-settle of description Contains without quotation marks
 * `ch: Submit`,YAML readintoNestedmappingdirectthrow error,dsh of parseSkillFile Can't get it name/description
 * convenient warn-and-drop -- SkillssilenceNoload,Real machineonfromNot effective.AndchaseOKRightruleNot herealmost YAML legalsex,
 * onegreen light,placetothisamissingTrapped herebeforetestCompletely testedNooutCome.
 */
function readFrontmatter(text: string): Record<string, unknown> {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  if (m === null) throw new Error('missing frontmatter')
  const parsed: unknown = parseYaml(m[1]!)
  if (parsed === null || typeof parsed !== 'object') throw new Error('frontmatter Not a mapping')
  return parsed as Record<string, unknown>
}

describe('aggregation skills System(progressive disclosurewith Subagent associationSame)', () => {
  it('The handover between drafting and polishing must clearly identify the identity of the object and source, and prevent the manuscript version from impersonating the chapter number.', () => {
    for (const name of ['novel-drafting', 'novel-polish']) {
      const text = readSkill(name)
      expect(text).toContain('identity: { volume: <Current roll number>, Chapter: <Current chapter number>, Chapter name: "<Current chapter name>" }')
      expect(text).toContain('The manuscript version is not the chapter number')
      expect(text).toContain('IdentityCheck')
      expect(text).toContain('master control')
    }
    expect(readSkill('novel-polish')).toContain('Do not bring the wrong fields directly into the new manuscript')
  })

  it('Delivery 12 portion SKILL.md,file nameoneoneCorrespond', () => {
    for (const s of EXPECTED_SKILLS) {
      expect(fs.existsSync(skillPath(s.name)), `${s.name}/SKILL.md should exist`).toBe(true)
    }
    // reverseCheck:MagneticdiskonNot allowedMuchoutNot yetRegisterofSkills.thisbefore<Revise the manuscript>indiskonButNot heretablewithin,
    // <Techniqueroadby>RetiredafterResiduealsotestNooutCome,allBecauseforonlydoone-wayCheck.
    const onDisk = fs
      .readdirSync(path.join(__dirname, '..', 'skills'), { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort()
    expect(onDisk).toEqual([...EXPECTED_SKILLS.map((s) => s.name)].sort())
  })

  it('Workbench master control:Containsstatus calibration + control boundary + Node routing + Subagent handover + Continued within chapter', () => {
    const text = readSkill('novel-director')
    expect(text).toContain('novel_get_story_status')
    expect(text).toContain('First law of state calibration')
    expect(text).toContain('Master six major boundaries')
    expect(text).toContain('It is strictly prohibited to ghostwrite the text.')
    expect(text).toContain('Node routing')
    expect(text).toContain('novel_create_book')
    expect(text).toContain('subagent')
    expect(text).toContain('self contained')
    expect(text).toContain('Discovery')
    expect(text).toContain('Proposal draft')
    // Continued within chapter:mechanical stepsdirectdoNext step;decidepoint(DiscoveryDispose/finalize ruling/newChoose)Still stopped
    expect(text).toContain('Continued within chapter')
    expect(text).toContain('Just do the next step without ending the round and wait for "continue".')
    expect(text).toContain('Do not automatically open the next chapter')
  })

  it('The new chapter is read-only and the replacement status is called. Restoration and revision are not automatically changed to the opening chapter.', () => {
    const director = readSkill('novel-director'), outline = readSkill('novel-outline'), revision = readSkill('novel-revision')
    expect(director).toContain('novel_begin_chapter({ bookId })` Replace original status query')
    expect(director).toContain('No more adjustments before and after `novel_get_story_status`')
    expect(director).toContain('restoreSameChapter,Revise the manuscriptandOrdinaryQueryStilluse `novel_get_story_status`')
    expect(director).toContain('No additional maintenance skills are loaded when opening a chapter normally.')
    expect(director).toContain('File tools cannot be used to perform repairs and local repairs will not be performed.')
    expect(director).not.toContain('Tune first at the opening `novel_get_story_status`')
    expect(outline).toContain('Undertake overall control this time `novel_begin_chapter` Returned status and inspection results')
    expect(outline).toContain('The same chapter restoration, re-confirmation of existing details and general inquiries will still use the original state tools')
    expect(revision).toContain('novel_get_story_status')
    expect(revision).not.toContain('novel_begin_chapter')
  })
  it('maintenancepresswholewarehousePreviewapprove,RenewwithSemantics/Text/Memory writes are handled separately', () => {
    const maintenance = readSkill('novel-maintenance')
    for (const text of ['novel_preview_book_upgrade', 'novel_apply_book_upgrade', 'novel_resume_book_upgrade', 'Must complete the warehouse and can be upgraded', 'Git clean', 'Author Q&A Approval', 'novel_record_memory', 'novel_apply_retcon', 'novel-revision', 'before', 'after', 'effects']) expect(maintenance).toContain(text)
    expect(maintenance).toContain('Return `recovered` It only means that the interrupted file batch has been restored')
    expect(maintenance).toContain('Must re-preview and request new upgrade approval')
    expect(maintenance).toContain('Do not overwrite subsequent changes by the author')
    expect(maintenance).toContain('There is currently no active undo tool')
    expect(maintenance).toContain('Changing the content of clue redemption is a semantic modification')
    expect(maintenance).toContain('Adding a new decision is still a memory write')
  })

  it('The English route title corresponds to the loadable frontmatter name,NocanuseEnglishTitlecall skill', () => {
    const director = readSkill('novel-director')
    const routes = [...director.matchAll(/^\| ([^|]+) \| `(novel-[a-z-]+)` \|$/gm)]
    expect(routes).toHaveLength(EXPECTED_SKILLS.length)
    for (const [, title, name] of routes) {
      expect(EXPECTED_SKILLS).toContainEqual({ name, EnglishName: title })
      expect(SKILL_NAME_RE.test(name!)).toBe(true)
      expect(readFrontmatter(readSkill(name!)).name).toBe(name)
    }
    expect(director).toContain('{"name":"novel-director"}')
  })

  it('Inspiration and project establishment:Containsthreefootwork + seven elements + Threshold for building a book', () => {
    const text = readSkill('novel-inspiration')
    expect(text).toContain('Notes')
    expect(text).toContain('seven elements')
    expect(text).toContain('CoreIdeas')
    expect(text).toContain('Differentiation')
    expect(text).toContain('restricted area')
    expect(text).toContain('novel_create_book')
    expect(text).toContain('Start writing quickly')
    expect(text).not.toContain('novel_seed_min_design')
    expect(text).toContain('Access to the book is strictly prohibited without the express approval of the author')
  })

  it('Tone-setting design:ContainsContract Part Six + dual path + Division update discipline + Force multiple directions', () => {
    const text = readSkill('novel-design')
    expect(text).toContain('ContractPartSix')
    // Quickly start writing and confirm drafting,seed For testing only/Walkthrough,Does not appear in author interface skills
    expect(text).toContain('path A:Start writing quickly')
    expect(text).not.toContain('novel_seed_min_design')
    expect(text).toContain('novel_update_contract')
    expect(text).toContain('SubjectMatterAndReaderPositioning')
    expect(text).toContain('CreativeForbiddenAreasAndNonNegotiableItems')
    expect(text).toContain('LeaveBlank')
    expect(text).toContain('Division update')
    expect(text).toContain('Force multiple directions')
    expect(text).toContain('Not involved in divergence')
    expect(text).toContain('Typical version')
    expect(text).toContain('Considerations and waivers')
    expect(text).toContain('Direction selection')
  })

  it('Detailed outline preparation:Containspositioning segment/Detailed outline section + Ten sections of material package + factual reporting', () => {
    const text = readSkill('novel-outline')
    expect(text).toContain('positioning segment')
    expect(text).toContain('Detailed outline section')
    expect(text).toContain('RecentWindow')
    expect(text).toContain('Material list.json')
    expect(text).toContain('Item slice')
    expect(text).toContain('Source and version')
    expect(text).toContain('It\'s not a threshold for writing')
    expect(text).toContain('The shape of this chapter')
    expect(text).toContain('Direction excluded')
    // Task19:Candidates for corrections to the finalized chapter outline→Confirm again,Only the design workpiece is modified without any compensation.
    expect(text).toContain('Detailed errata of the final chapter')
    expect(text).toContain('The window entry has been consumed and does not affect the confirmation.')
    expect(text).toContain('No compensation for eating books')
  })

  it('Text drafting:ContainsSelf-contained task package + Subagent distribution + single point retry', () => {
    const text = readSkill('novel-drafting')
    expect(text).toContain('Drafting subagent')
    expect(text).toContain('self contained')
    expect(text).toContain('Confirm the full text of the outline')
    expect(text).toContain('Material package slices')
    expect(text).toContain('Benchmarks of writing style')
    expect(text).toContain('single point retry')
    expect(text).toContain('Never write the text yourself')
    expect(text).toContain('Direction excluded')
  })

  it('Final draft precipitation:Containsthreestep process + seven pieces + Author\'s verdict + Atomic precipitation', () => {
    const text = readSkill('novel-settle')
    expect(text).toContain('novel_prepare_pack')
    expect(text).toContain('novel_settle_chapter')
    expect(text).toContain('Pending package')
    expect(text).toContain('VolumeReconciliation')
    expect(text).toContain('AuthorSVerdict')
    expect(text).toContain('Not expressly approved by the author')
    expect(text).toContain('Only increase but not change')
    expect(text).toContain('CompensationForEatingBooks')
    // Task21 Piece one:End of volume and summary section(candidatescript+Confirm order+To be verifiedNowriteNo deviation)
    expect(text).toContain('Volume Abstract Candidates.mjs')
    expect(text).toContain('target: Volume summary')
    expect(text).toContain('ToBeVerified')
    expect(text).toContain('No upper limit or truncation')
  })

  it('Final draft precipitation:red linewritten as WARNING block,andpointname novel_settle_chapter', () => {
    const text = readSkill('novel-settle')
    const warning = text.split('\n').filter((line) => line.startsWith('> ')).join('\n')
    expect(warning).toContain('[!WARNING]')
    expect(warning).toContain('novel_settle_chapter')
    expect(warning).toContain('Not expressly approved by the author')
    expect(warning).toContain('Strictly prohibited from filing')
  })

  it('comprehensive review:Contains 8 Dimensional standard + Subagent Distribution Guidelines + Discovery specification', () => {
    const text = readSkill('novel-review')
    expect(text).toContain('Chapter structure')
    expect(text).toContain('Characters and Relationships')
    expect(text).toContain('plot and cause and effect')
    expect(text).toContain('Information disclosure')
    expect(text).toContain('clues and foreshadowing')
    expect(text).toContain('rhythm and tension')
    expect(text).toContain('reader commitment')
    expect(text).toContain('style and expression')
    expect(text).toContain('subagent')
    expect(text).toContain('Discovery')
    expect(text).toContain('Never modify the text directly')
  })

  it('Comprehensive review: write-back times are in separate rows', () => {
    const text = readSkill('novel-review')
    expect(text).toMatch(/^\s*- \*\*A full report needs to be written back 8 times.\*\*$/m)
    expect(text).toContain('**It is strictly forbidden to use general writing tools to handwrite audit records JSON.**')
  })

  it('Detailed outline preparation: the nine sections of the positioning paragraph are written in an ordered list; revised draft: the upstream scope words are listed separately', () => {
    const outline = readSkill('novel-outline')
    const sections = [...outline.matchAll(/^ {5}(\d)\. /gm)].map((match) => Number(match[1]))
    expect(sections.slice(0, 9)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(outline).toContain('**Precondition check results**')
    const revision = readSkill('novel-revision')
    for (const word of ['WorldBook', 'Outline_2', 'work contract', 'Conception', 'Ledger', 'BookMemory']) expect(revision).toContain(`\`${word}\``)
    expect(revision).toContain('Reportable to upstream')
  })

  it('Refinement and polishing:Contains 7 process + Fidelity red line + Lane-by-lane fallback mechanism', () => {
    const text = readSkill('novel-polish')
    expect(text).toContain('go AI traces')
    expect(text).toContain('language naturalization')
    expect(text).toContain('Segment rhythm adjustment')
    expect(text).toContain('dialogue polish')
    expect(text).toContain('Suitable writing style')
    expect(text).toContain('Redundancy and Streamlining')
    expect(text).toContain('Rhetoric and Image Adjustment')
    expect(text).toContain('Only change the expression, not the facts')
    expect(text).toContain('Can be rolled back')
  })

  it('The polishing process protects the meaning according to the context, and the negative examples and two review manuscripts do not mislead or delete.', () => {
    const refs = ['1-expression cleanup.md', '2-Rhythm and reinvention.md'].map((file) =>
      fs.readFileSync(path.join(__dirname, '../skills/novel-polish/process', file), 'utf8'))
    for (const text of refs) {
      const guard = text.split('## On-demand fidelity verification')[1]?.split('## Section 1')[0]
      expect(guard).toBeDefined()
      for (const item of ['Information sources and degree of certainty', 'Reference, negation and temporal relations', 'dialogue speech act', 'What is protected is the meaning, not freezing the words', 'No modifications in this batch', 'Unresolved Fidelity Risks']) {
        expect(guard).toContain(item)
      }
    }
    const negation = refs[0]!.split('\n').find((line) => line.startsWith('| double negative'))!
    expect(negation).toContain('It has to be said that he did not consider')
    expect(negation).not.toMatch(/he thought|He really didn't consider it/)
    expect(refs[0]).toContain('What the reader knows does not mean what the other party knows')
    expect(refs[1]).toContain('Reasonable changes in narrative distance and speed between scenes')
    for (const file of ['Full review.md', 'Review of style and expression.md']) {
      const text = fs.readFileSync(path.join(__dirname, '../skills/novel-review/original', file), 'utf8')
      expect(text).not.toMatch(/5\s*[~~–-]\s*15/)
      expect(text).toContain('Not available')
    }
  })

  it('Polished distribution carries zero modification rules, and there are clear delivery agreements for mixed batches, risks and reuse sources.', () => {
    const text = readSkill('novel-polish')
    expect(text).toContain('Bring the following completely**Zero modification and delivery rules**and return format')
    for (const rule of ['batch 1 No batch skipping without modification 2', 'No modification/No modification→Reuse source manuscript', 'No modification/There are modifications→Only write batch 2 manuscript', 'There are modifications/No modification→Only write batch 1 manuscript', 'There are modifications/There are modifications→Two batches and two editions', 'Do not write the file when the pending review mark is correct', 'Not forged"Generate module: polish"', 'Risk of not clearing', 'If the existing audit evidence is still valid, the disposition will still be used.', 'No modifications in this round']) {
      expect(text).toContain(rule)
    }
    expect(text).not.toMatch(/One edition for each|One version per batch/)
    const director = readSkill('novel-director')
    expect(director).toContain('Zero modification and delivery rules')
    expect(director).toContain('Only the batches that were actually modified will remain in the new version.')
    expect(director).not.toContain('batch 1+batch 2 Produced in two editions')
  })

  it('minimal export:ContainsRange selection + Conflicts not covered + List final placement + byte-for-byte consistency', () => {
    const text = readSkill('novel-export')
    expect(text).toContain('minimal export.mjs')
    expect(text).toContain('Finalized')
    expect(text).toContain('--Verify true')
    expect(text).toContain('Does not support in-situ coverage')
    expect(text).toContain('Verify.ok:true')
    expect(text).toContain('Not covered')
    expect(text).toContain('byte-for-byte consistency')
    expect(text).toContain('SHA-256')
  })

  it('author intervention:five servingsChapternodeSkillseachContains「author intervention"SectionwithAuthormanuscriptpassTao', () => {
    for (const name of ['novel-drafting', 'novel-polish', 'novel-review', 'novel-revision', 'novel-settle']) {
      const text = readSkill(name)
      expect(text, `${name}: Contains「author intervention"Section`).toContain('## author intervention')
    }
    expect(readSkill('novel-drafting')).toContain('Author\'s handwriting')
    expect(readSkill('novel-revision')).toContain('novel_apply_revision_batch')
    expect(readSkill('novel-settle')).toContain('original/Precipitation reconciliation.md')
  })

  it('Zero machine flavor: no black-named words included', () => {
    for (const s of EXPECTED_SKILLS) {
      const text = readSkill(s.name)
      for (const w of BLACKLIST) {
        expect(text, `${s.EnglishName}: NoShouldContains「${w}"`).not.toContain(w)
      }
    }
  })

  it('frontmatter:name Legal and consistent with the parent directory name + non-air language description', () => {
    for (const s of EXPECTED_SKILLS) {
      const text = readSkill(s.name)
      // illegal YAML inthisdirectthrow error,with dsh of warn-and-drop silent discard contrast
      const fm = readFrontmatter(text)
      const name = fm['name']
      const description = fm['description']
      expect(typeof name, `${s.EnglishName}: name Should be a string`).toBe('string')
      expect(typeof description, `${s.EnglishName}: description Should be a string`).toBe('string')
      if (typeof name === 'string' && typeof description === 'string') {
        expect(SKILL_NAME_RE.test(name), `${s.EnglishName}: name Should be in English kebab-case`).toBe(true)
        expect(name, `${s.EnglishName}: name Should be consistent with the parent directory name`).toBe(s.name)
        expect(name.length, `${s.EnglishName}: name ≤64`).toBeLessThanOrEqual(64)
        expect(description.trim().length, `${s.EnglishName}: description Not empty`).toBeGreaterThan(0)
        expect(description.length, `${s.EnglishName}: description ≤1024`).toBeLessThanOrEqual(1024)
        expect(description, `${s.EnglishName}: description English`).toMatch(/[one-Yi]/)
      }
    }
  })
})

describe('The ban is consistent with the actual process', () => {
  it('smallBuild a fast road:persona,Revise the manuscriptSkillswithToolsDescriptionAll limitedforAuthorchasewordchangelaw,Generate modulerememberAuthor\'s hand modification', async () => {
    const { personaText } = await import('../src/persona')
    const tools = fs.readFileSync(path.join(__dirname, '../src/novel-tools.ts'), 'utf8')
    expect(personaText).toMatch(/Replacements or explicit deletions given verbatim by the author.*novel_apply_revision/)
    expect(personaText).toContain('AuthorSHandModification')
    expect(readSkill('novel-revision')).toMatch(/The author only gives direction[^\n]*Dispatch manuscript editing agent/)
    expect(tools).toMatch(/The new patch text can only be the modification of the original text given by the author\./)
  })
  it('The final draft area is read-only, and the compensation for taking away books is corrected; the "redirected proposal" is written into the review and revision skills', async () => {
    const { personaText } = await import('../src/persona')
    expect(personaText).toMatch(/Finalization area read only.*novel_apply_retcon/)
    expect(readSkill('novel-director')).toMatch(/Finalization area read only,CorrectiononlygoCompensation for eating books/)
    expect(readSkill('novel-review')).toContain('`Proposal forwarded` six')
    expect(readSkill('novel-revision')).toMatch(/remember `Proposal forwarded`/)
  })
})
