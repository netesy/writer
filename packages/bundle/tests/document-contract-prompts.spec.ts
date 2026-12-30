import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { parseDocument, serializeDocument } from '../../core/src/repo/frontmatter'
import { DOCUMENT_FIELDS, WORLDBOOK_INPUT_FIELDS } from '../../core/src/repo/document-fields'
import { CLUE_STATES, LEDGER_STATES } from '../../core/src/repo/ledger-field-contract'
import { LEDGER_KINDS, LEDGER_NAMES, paths } from '../../core/src/repo/paths'
import { preparePlanTimeline, prepareVolumeOutline } from '../../core/src/design/volume'
import { prepareEntry } from '../../core/src/design/worldbook'
import { checkLedgerSectionFields, parseLedgerSections, parseTimelineSections, planSettlement } from '../../core/src/settlement'
import { queryLedger } from '../../core/src/ledger'
import { writeBatchAtomic } from '../../core/src/repo/atomic'
import { removeSync } from '../../core/src/repo/remove'

const design = fs.readFileSync(path.join(__dirname, '../skills/novel-design/SKILL.md'), 'utf8')
const settle = fs.readFileSync(path.join(__dirname, '../skills/novel-settle/original/Precipitation reconciliation.md'), 'utf8')
const protocol = /```markdown\r?\n([\s\S]*?)\r?\n```/.exec(settle)![1]!
const temporary = fs.realpathSync.native(os.tmpdir())
const key = { Volume: 1, Chapter: 1, ChapterName: 'Protocol verification' }
let root: string

function protocolSection(title: string): string {
  const section = protocol.split(/(?=^# )/m).find(value => value.startsWith(`# ${title}\n`))
  if (section === undefined) throw new Error(`Missing protocol section: ${title}`)
  return section.trim()
}

function put(relative: string, content: string): void {
  fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true })
  fs.writeFileSync(path.join(root, relative), content, 'utf8')
}

beforeEach(() => { root = fs.mkdtempSync(path.join(temporary, 'webnovel-prompt-contract-')) })
afterEach(() => {
  if (path.dirname(root) !== temporary || !path.basename(root).startsWith('webnovel-prompt-contract-')) throw new Error('Unexpected fixture path')
  removeSync(root)
})

describe('bundled prompts match the executable document contracts', () => {
  it('keeps the exact five settlement sections and leaves program-owned timeline fields out of the example', () => {
    expect([...protocol.matchAll(/^# (.+)$/gm)].map(match => match[1])).toEqual([
      'TimelineChanges', 'LedgerChanges', 'Book layer memory candidate', 'ChapterSummary', 'ChangeOfFacts',
    ])
    const timeline = protocolSection('TimelineChanges')
    expect([...timeline.matchAll(/^- ([^:]+):/gm)].map(match => match[1])).toEqual([
      DOCUMENT_FIELDS.timelineEvent.name, DOCUMENT_FIELDS.storyTime.name,
    ])
    const timeHint = /^- time point:(.+)$/m.exec(timeline)?.[1]
    expect(timeHint).toContain(DOCUMENT_FIELDS.storyTime.unknown)
  })

  it.each(['early morning', 'three days later', DOCUMENT_FIELDS.storyTime.unknown])('the timeline example roundtrips story time %s without creating a new approval gate', time => {
    const candidate = protocolSection('TimelineChanges')
      .replace('<event name>', 'Arriving at the city gate')
      .replace('<a word>', 'A arrives at the city gate.')
      .replace(/^- time point:.+$/m, `- time point:${time}`)
    expect(parseTimelineSections(candidate)).toHaveLength(1)
    for (const name of LEDGER_NAMES) put(paths.Ledger(name), `# ${name}\n`)
    const packageDir = 'Draft area/Final preparation/Protocol verification'
    put(`${packageDir}/Timeline changes.md`, candidate)
    const plan = planSettlement(root, path.join(root, packageDir), { Chapter_2: key, Approve: true, RecordOfDecision: 'Approved' }, key)
    expect(plan.ok, !plan.ok ? plan.reason : '').toBe(true)
    if (!plan.ok) throw new Error(plan.reason)
    writeBatchAtomic(root, plan.ops)
    expect(queryLedger(root, { Classification: 'Timeline' }).entries[0]?.Field).toMatchObject({
      Event: 'A arrives at the city gate.', TimePoint: time, ChapterNumber: 'No.0001Chapter', Source_2: paths.FinalChapter(1, 1, key.ChapterName), RecordOfDecision: 'Approved',
    })
  })

  it('the event name in the template does not replace its required event description', () => {
    const candidate = protocolSection('TimelineChanges').replace('<event name>', 'Arriving at the city gate').replace(/^- event:.+\n/m, '').replace(/^- time point:.+$/m, '- time point:unknown')
    expect(() => parseTimelineSections(candidate)).toThrow(/Missing event field/)
  })

  it('the template state menus exactly match the separate clue and ordinary ledger state sets', () => {
    const ledger = protocolSection('LedgerChanges')
    const menus = [...ledger.matchAll(/^- Status:(.+)$/gm)].map(match => match[1]!.split('|').map(value => value.trim()))
    expect(menus).toEqual([CLUE_STATES, LEDGER_STATES])
  })

  it.each(LEDGER_KINDS)('the %s template has valid states without borrowing another domain state', kind => {
    const states = kind === 'Clues' ? CLUE_STATES : LEDGER_STATES
    for (const status of states) {
      const candidate = `# Ledger changes
## ${kind}
### token
- Status:${status}
- Plan source:New to this chapter
`
        + (kind === 'Clues' ? '- embedding point:No.0001Chapter\n- Expected redemption range:No.2-3Chapter\n' + (status === 'abandoned' ? '- Reason for giving up:AuthorAbandonedthisclues.\n' : '') : '')
        + 'DescriptionOriginal text.\n'
      const [section] = parseLedgerSections(candidate)
      expect(() => checkLedgerSectionFields(section!)).not.toThrow()
      const wrongDomain = kind === 'Clues' ? LEDGER_STATES[0] : CLUE_STATES[0]
      const [wrong] = parseLedgerSections(candidate.replace(`Status:${status}`, `Status:${wrongDomain}`))
      expect(() => checkLedgerSectionFields(wrong!)).toThrow(/Illegal status/)
    }
  })

  it('requires agreement only for an explicitly supplied ledger metadata name, not prose', () => {
    expect(settle).toMatch(/Not empty.*`Name`.*Entry title.*consistent/)
    const candidate = '# Ledger changes\n## Commitment\n### token\n- Status:In progress\n- Plan source:New to this chapter\n'
    for (const metadata of ['', '- Name:token\n', '- Name:\n']) {
      const [section] = parseLedgerSections(candidate + metadata + 'noteOriginal text:\nName:AnotheroneName\n')
      expect(() => checkLedgerSectionFields(section!)).not.toThrow()
    }
    const [conflict] = parseLedgerSections(candidate + '- Name:AnotheroneName\nDescriptionOriginal text.\n')
    expect(() => checkLedgerSectionFields(conflict!)).toThrow(/Ambiguity between name and title/)
  })

  it.each([
    ['Outline', paths.Outline(1), prepareVolumeOutline],
    ['PlanningTimeline', paths.PlanningTimeline(1), preparePlanTimeline],
  ] as const)('%s body input preserves metadata and an exact retry preserves bytes', (_kind, relative, prepare) => {
    const row = design.split('\n').find(line => line.startsWith('| outline/planning timeline |'))!
    expect(row).not.toContain('None frontmatter')
    expect(design).not.toContain('The volume outline covers the entire file')
    expect(row).toContain('`version`')
    const fields = { Status: 'Confirmed', Version: 3, ParentVersion: 2, SourceSnapshot: { Basis: 'original source' }, AuthorExtension: ['OriginalValue'] }
    put(relative, serializeDocument(fields, 'Original text.'))
    const prepared = prepare(root, 1, 'Keep the complete new text after each paragraph.')
    expect(parseDocument(prepared.content)).toMatchObject({ ok: true, data: { fields: {
      SourceSnapshot: fields.SourceSnapshot, AuthorExtension: fields.AuthorExtension, Version: 4, ParentVersion: 3,
    }, body: 'ReserveeachsegmentafterofcompleteNew text.\n' } })
    put(relative, prepared.content)
    expect(prepare(root, 1, 'Keep the complete new text after each paragraph.').content).toBe(prepared.content)
  })

  it('the worldbook input table lists exactly the closed writable field set with conditional create requirements', () => {
    const table = design.split('### world book field')[1]?.split(/^## /m)[0]
    expect(table).toBeDefined()
    const rows = [...table!.matchAll(/^\| `([^`]+)` \| (.+) \| (.+) \|$/gm)]
    expect(rows.map(row => row[1])).toEqual(Object.keys(WORLDBOOK_INPUT_FIELDS))
    expect(rows.filter(row => row[2]!.includes('Required')).map(row => row[1])).toEqual(
      Object.entries(WORLDBOOK_INPUT_FIELDS).filter(([, field]) => field.requiredOnCreate).map(([field]) => field),
    )
  })

  it('worldbook field-only input preserves author fields, raw prose and exact empty-alias retry', () => {
    const relative = 'world book/Profile/A.md'
    const fields = { Name_2: 'A', Type: 'Characters', Nature: 'Plan_2', Status: 'Confirmed', Source_2: 'Dialogue and co-creation', Alias: 'old alias', SourceSnapshot: { AsIs: true }, AuthorExtension: ['Reserve'] }
    const body = '# A\nplanfirst paragraph.\n\n### facts@No.0001Chapter\nSource:Finalize/volume01/0001-Protocol verification.md\nhas occurredthe fact.\n'
    put(relative, serializeDocument(fields, body))
    const op = prepareEntry(root, 'Profile', 'A', { Alias: '' })
    expect(parseDocument(op.content)).toEqual({ ok: true, data: { fields: { ...fields, Alias: '' }, body } })
    put(relative, op.content)
    expect(prepareEntry(root, 'Profile', 'A', { Alias: '' }).content).toBe(op.content)
    expect(() => prepareEntry(root, 'Profile', 'A', { Nature: 'Facts' })).toThrow(/cannot be confirmed by design/)
  })
})
