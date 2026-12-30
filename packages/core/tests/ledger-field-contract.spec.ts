import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {
  ACTIVE_CLUE_STATES, CLUE_FIELDS, CLUE_FIELD_RULES, CLUE_STATES, LEDGER_FIELD_KEYS, LEDGER_FIELD_RULES, LEDGER_STATES,
} from '../src/repo/ledger-field-contract'
import { CLUE_FIELDS as legacyModuleClueFields, hasLegacyClueFields } from '../src/ledger/clue'
import { LEDGER_KINDS, LEDGER_NAMES, paths } from '../src/repo/paths'
import { removeSync } from '../src/repo/remove'
import { checkLedgerSectionFields, parseLedgerSections, planSettlement, type LedgerSection } from '../src/settlement'
import { queryDueLedger, queryLedger } from '../src/ledger'

const temporary = fs.realpathSync.native(os.tmpdir())
const chapter = { Volume: 1, Chapter: 1, ChapterName: 'Field check' }
const packageRelative = paths.PendingPackageCatalog(chapter.Volume, chapter.ChapterName)
let root: string

function put(relative: string, text: string): void {
  const filename = path.join(root, relative)
  fs.mkdirSync(path.dirname(filename), { recursive: true })
  fs.writeFileSync(filename, text, 'utf8')
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(temporary, 'webnovel-ledger-fields-'))
  for (const kind of LEDGER_NAMES) put(paths.Ledger(kind), `# ${kind}\n`)
})
afterEach(() => {
  if (path.dirname(root) !== temporary || !path.basename(root).startsWith('webnovel-ledger-fields-')) throw new Error('Unexpected fixture path')
  removeSync(root)
})

function section(kind: LedgerSection['kind'], state: string): LedgerSection {
  return {
    kind, title: 'matters',
    body: [
      `Status:${state}`, 'Plan source: New to this chapter',
      ...(kind === 'Clues' ? ['embedding point:No.1Chapter', 'Expected redemption range:No.2-3Chapter', ...(state === 'abandoned' ? ['Reason for abandonment: Author termination.'] : [])] : []),
      'Text records.',
    ].join('\n'),
  }
}

const statesFor = (kind: LedgerSection['kind']): readonly string[] => kind === 'Clues' ? CLUE_STATES : LEDGER_STATES
const wrongStatesFor = (kind: LedgerSection['kind']): readonly string[] => kind === 'Clues' ? LEDGER_STATES : CLUE_STATES
const validStates = LEDGER_KINDS.flatMap(kind => statesFor(kind).map(state => [kind, state] as const))
const crossDomainStates = LEDGER_KINDS.flatMap(kind => wrongStatesFor(kind).map(state => [kind, state] as const))

describe('shared current ledger fields', () => {
  it('keeps the current key order, field ownership and separate state domains explicit', () => {
    expect(LEDGER_FIELD_KEYS).toEqual(['Name_2', 'Type', 'Status', 'PlanSource', 'ActualLandingPoint', 'Source_2', 'RecordOfDecision'])
    expect(Object.keys(LEDGER_FIELD_RULES)).toEqual([...LEDGER_FIELD_KEYS])
    expect(LEDGER_FIELD_RULES.Name_2).toMatchObject({ owner: 'heading', empty: 'use-heading' })
    expect(LEDGER_FIELD_RULES.Status).toMatchObject({ owner: 'candidate', candidate: 'required-domain-state', empty: 'reject' })
    expect(LEDGER_FIELD_RULES.Source_2).toMatchObject({ owner: 'settlement', candidate: 'overwritten' })
    expect(CLUE_FIELDS).toEqual(['EmbeddingPoint', 'ExpectedRedemptionRange', 'ReasonForGivingUp'])
    expect(Object.keys(CLUE_FIELD_RULES)).toEqual([...CLUE_FIELDS])
    expect(CLUE_FIELD_RULES.ReasonForGivingUp).toMatchObject({ candidate: 'required-when-abandoned', empty: 'allowed-unless-abandoned' })
    expect(legacyModuleClueFields).toBe(CLUE_FIELDS)
    expect(LEDGER_STATES).toEqual(['In progress', 'Cashed', 'ended', 'Abandoned'])
    expect(CLUE_STATES).toEqual(['Buried', 'Shown', 'Received', 'abandoned'])
    expect(ACTIVE_CLUE_STATES).toEqual(['Buried', 'Shown'])
  })

  it.each(validStates)('accepts the current %s state %s', (kind, state) => {
    expect(() => checkLedgerSectionFields(section(kind, state))).not.toThrow()
  })

  it.each(crossDomainStates)('rejects another domain state for %s: %s', (kind, state) => {
    expect(() => checkLedgerSectionFields(section(kind, state))).toThrow(`Status is illegal"${state}"`)
  })

  for (const conflicting of [false, true]) {
    it.each(LEDGER_FIELD_KEYS)(`rejects duplicate leading %s (conflicting=${conflicting})`, field => {
      const base = section('Commitment', 'In progress')
      const values = { Name_2: 'matters', Type: 'Commitment', Status: 'In progress', PlanSource: 'New to this chapter', ActualLandingPoint: 'Candidate location', Source_2: 'candidate source', RecordOfDecision: 'candidate ruling' }
      const lines = base.body.split('\n').filter(line => !line.startsWith(`${field}:`))
      const body = [`${field}:${values[field]}`, `${field}:${conflicting ? 'different values' : values[field]}`, ...lines].join('\n')
      expect(() => checkLedgerSectionFields({ ...base, body })).toThrow(`${field}Duplicate fields`)
    })
  }

  it.each(CLUE_FIELDS)('rejects duplicate clue %s before its prose', field => {
    const base = section('Clues', 'abandoned')
    const body = base.body.replace('Text records.', `${field}:AnotheroneArticlevalue
Textrememberload.`)
    expect(() => checkLedgerSectionFields({ ...base, body })).toThrow(`${field}Repeat`)
  })

  it('requires a reason only for abandoned clues and preserves the non-abandoned empty line as prose', () => {
    const abandoned = section('Clues', 'abandoned')
    expect(() => checkLedgerSectionFields({ ...abandoned, body: abandoned.body.replace('Reason for giving up:AuthorendStop.\n', '') })).toThrow('Abandoned but lacks reason for abandonment')
    expect(() => checkLedgerSectionFields({ ...abandoned, body: abandoned.body.replace('Reason for abandonment: Author termination.', 'Reason for abandonment:') })).toThrow('Abandoned but lacks reason for abandonment')
    const active = section('Clues', 'Shown')
    expect(() => checkLedgerSectionFields({ ...active, body: active.body.replace('Text records.', 'Reason for giving up:\nTextrememberload.') })).not.toThrow()
  })

  it.each(LEDGER_KINDS)('serializes %s with the same field ordering and approved source values', kind => {
    const item = section(kind, kind === 'Clues' ? 'Buried' : 'In progress')
    const body = `Name:matters
Type:${kind}
Actual landing point:ignorelocation
Source:ignoreSource
record of decision:ignoreruling
${item.body}`
    put(`${packageRelative}/Ledger changes.md`, `# Ledger changes
## ${kind}
### matters
${body}\n`)
    const plan = planSettlement(root, path.join(root, packageRelative), { Chapter_2: chapter, Approve: true, RecordOfDecision: 'This approval' }, chapter)
    expect(plan.ok).toBe(true)
    if (!plan.ok) return
    const source = paths.FinalChapter(chapter.Volume, chapter.Chapter, chapter.ChapterName)
    expect(plan.ops).toEqual([{
      relPath: paths.Ledger(kind),
      content: [`# ${kind}`, '', '## matters', 'Name: Matter', `Type:${kind}`, `Status:${kind === 'Clues' ? 'Buried' : 'In progress'}`, 'Plan source: New to this chapter',
        ...(kind === 'Clues' ? ['embedding point:No.1Chapter', 'Expected redemption range:No.2-3Chapter'] : []),
        `Actual landing point:${source}`, `Source:${source}`, 'Ruling Record: This Approval', '### Text', 'Text records.', ''].join('\n'),
    }])
  })

  it.each(LEDGER_NAMES)('keeps the legacy accepted reader field set for %s without requiring candidate states', kind => {
    const accepted = ['Name_2', 'Type', 'Status', 'PlanSource', 'ActualLandingPoint', 'Source_2', 'RecordOfDecision', 'EmbeddingPoint', 'ExpectedRedemptionRange', 'ReasonForGivingUp', 'Event', 'ChapterNumber', 'Class']
    const text = [`# ${kind}`, '## matters', ...accepted.map(field => `${field}:original value-${field}`), 'Time: original value of old text', '### Text', 'Original description.'].join('\n')
    put(paths.Ledger(kind), text)
    const read = queryLedger(root, { Classification: kind })
    expect(read.ok).toBe(true)
    const entry = read.entries[0]!
    expect(Object.keys(entry.Field).sort()).toEqual([...accepted, ...(kind === 'Timeline' ? ['TimePoint'] : [])].sort())
    expect(entry.Field['Status']).toBe('original value-Status')
    expect(entry.Text_2).toBe(kind === 'Timeline' ? 'Original description.' : 'time point:old textoriginal value\noriginalDescription.')
    expect(fs.readFileSync(path.join(root, paths.Ledger(kind)), 'utf8')).toBe(text)
  })

  it('does not make historical missing states invalid merely because candidate states are required', () => {
    put(paths.Ledger('Commitment'), '# Commitment\n## old matters\n### Text\nmissingStatusbut stillMustreadableofoldOriginal text.\n')
    const result = queryLedger(root, { Classification: 'Commitment' })
    expect(result.ok).toBe(true)
    expect(result.entries[0]).toMatchObject({ Name_2: 'old matters', Field: {}, Text_2: 'Old original text that lacks status but must still be readable.' })
    expect(() => checkLedgerSectionFields({ kind: 'Commitment', title: 'old matters', body: 'Plan source:New to this chapter\nOriginal text.' })).toThrow('Missing status field')
  })

  it('uses only the active clue-state subset for due queries', () => {
    const text = ['# clues', ...[...CLUE_STATES, 'Other status'].flatMap((state, index) => [
      `## matters${index}`, `Status:${state}`, 'embedding point:No.1Chapter', 'Expected redemption range:No.2-3Chapter', '### Text', 'Original text.',
    ])].join('\n')
    put(paths.Ledger('Clues'), text)
    const result = queryDueLedger(root, { Volume: 1, Chapter: 4 })
    expect(result.ok).toBe(true)
    expect(result.Expiration.map(entry => entry.Status)).toEqual([...ACTIVE_CLUE_STATES])
    expect(result.Overdue_2).toHaveLength(2)
  })

  it('retains the original seven-field legacy detector independently of current contracts', () => {
    const oldHeader = { Name_2: 'old matters', Type: 'Clues', Status: 'Buried', PlanSource: 'New to this chapter', ActualLandingPoint: 'Finalize/volume01/0001-old chapter.md', Source_2: 'Finalize/volume01/0001-old chapter.md', RecordOfDecision: 'old approval' }
    const prose = 'embedding point:No.1Chapter\nExpected redemption range:No.2-3Chapter\noldOriginal text.'
    expect(hasLegacyClueFields(oldHeader, prose)).toBe(true)
    for (const omitted of ['Name_2', 'Type', 'Status', 'PlanSource', 'ActualLandingPoint', 'Source_2', 'RecordOfDecision']) {
      const partial = Object.fromEntries(Object.entries(oldHeader).filter(([key]) => key !== omitted))
      expect(hasLegacyClueFields(partial, prose)).toBe(false)
    }
    const modern = { ...oldHeader, EmbeddingPoint: 'No.8Chapter', ExpectedRedemptionRange: 'No.9Chapter' }
    expect(hasLegacyClueFields(modern, prose)).toBe(false)
  })

  it('retains parsed title-line diagnostics for a conflicting identity', () => {
    const [item] = parseLedgerSections('# Ledger changes\n\n## Commitment\n### matters\nName:Another matter\nStatus:In progress\nPlan source:New to this chapter\nDescription.')
    expect(() => checkLedgerSectionFields(item!)).toThrow('Account book changes No. 4 OK:entry「Commitment/matters"Ambiguity between name and title')
  })
})
