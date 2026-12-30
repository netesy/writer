import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { LEDGER_KINDS, LEDGER_NAMES, paths } from '../src/repo/paths'
import { serializeDocument } from '../src/repo/frontmatter'
import { writeBatchAtomic } from '../src/repo/atomic'
import { removeSync } from '../src/repo/remove'
import { planSettlement, type LedgerSection } from '../src/settlement'
import { queryLedger } from '../src/ledger'
import { preparePack } from '../src/prepare/pack'

const temporary = fs.realpathSync.native(os.tmpdir())
const chapter = { Volume: 1, Chapter: 1, ChapterName: 'Identity check' }
const packageRelative = paths.PendingPackageCatalog(chapter.Volume, chapter.ChapterName)
const title = 'ledger entries'
let root: string

function put(relative: string, content: string): void {
  const filename = path.join(root, relative)
  fs.mkdirSync(path.dirname(filename), { recursive: true })
  fs.writeFileSync(filename, content, 'utf8')
}

function files(): Record<string, string> {
  const result: Record<string, string> = {}
  const walk = (directory: string) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (entry.name === '.webnovel') continue
      const filename = path.join(directory, entry.name)
      if (entry.isDirectory()) walk(filename)
      else result[path.relative(root, filename)] = fs.readFileSync(filename, 'utf8')
    }
  }
  walk(root)
  return result
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(temporary, 'webnovel-ledger-identity-'))
  for (const kind of LEDGER_NAMES) put(paths.Ledger(kind), `# ${kind}\n`)
})
afterEach(() => {
  if (path.dirname(root) !== temporary || !path.basename(root).startsWith('webnovel-ledger-identity-')) throw new Error('Unexpected fixture path')
  removeSync(root)
})

function candidate(kind: LedgerSection['kind'], name?: string, prose = 'This chapter makes it clear what happened.', status?: string): string {
  return [
    '# Ledger changes', `## ${kind}`, `### ${title}`,
    ...(name === undefined ? [] : [`Name:${name}`]),
    `Status:${status ?? (kind === 'Clues' ? 'Buried' : 'In progress')}`, 'Plan source: New to this chapter',
    ...(kind === 'Clues' ? ['embedding point:No.1Chapter', 'Expected redemption range:No.2-3Chapter'] : []), prose, '',
  ].join('\n')
}

function plan(text: string, mode: 'Append' | 'Correction' = 'Append', key = chapter) {
  put(`${packageRelative}/Ledger changes.md`, text)
  return planSettlement(root, path.join(root, packageRelative), { Chapter_2: key, Approve: true, RecordOfDecision: 'Approval of this precipitation' }, key, mode)
}

describe('ledger candidate identity uses its heading', () => {
  it.each(LEDGER_KINDS)('rejects a conflicting leading name before planning %s writes', kind => {
    put(`${packageRelative}/Ledger changes.md`, candidate(kind, 'another entry'))
    const before = files()
    const result = planSettlement(root, path.join(root, packageRelative), { Chapter_2: chapter, Approve: true, RecordOfDecision: 'Approval of this precipitation' }, chapter)
    expect(result).toMatchObject({ ok: false, reason: expect.stringContaining('Ambiguity between name and title') })
    if (!result.ok) {
      expect(result.reason).toContain(title)
      expect(result.reason).toContain('another entry')
    }
    expect(files()).toEqual(before)
  })

  it.each(LEDGER_KINDS)('rejects the same identity conflict in preparePack for %s without creating a package', kind => {
    put(`${paths.DraftDirectory(chapter.Volume, chapter.ChapterName)}/manuscript1.md`, serializeDocument({ Role: 'ManuscriptToBeReviewed', Selected: true, Version: 1 }, 'Text of the original manuscript.'))
    const before = files()
    const result = preparePack(root, chapter, { LedgerChanges: candidate(kind, 'another entry') })
    expect(result).toMatchObject({ ok: false, reason: expect.stringContaining('Ambiguity between name and title') })
    expect(fs.existsSync(path.join(root, packageRelative))).toBe(false)
    expect(files()).toEqual(before)
  })

  for (const kind of LEDGER_KINDS) {
    it.each([undefined, '', title])('retains one heading identity through preparation and correction for ' + kind + ': %j', name => {
      const initial = plan(candidate(kind, title, 'original facts.'))
      expect(initial.ok).toBe(true)
      if (!initial.ok) return
      writeBatchAtomic(root, initial.ops)
      put(`${paths.DraftDirectory(chapter.Volume, chapter.ChapterName)}/manuscript1.md`, serializeDocument({ Role: 'ManuscriptToBeReviewed', Selected: true, Version: 1 }, 'Corrected text.'))
      expect(preparePack(root, chapter, { LedgerChanges: candidate(kind, name, 'Corrected facts.') })).toMatchObject({ ok: true })
      const corrected = plan(candidate(kind, name, 'Corrected facts.'), 'Correction')
      expect(corrected).toMatchObject({ ok: true })
      if (!corrected.ok) return
      writeBatchAtomic(root, corrected.ops)
      expect(queryLedger(root, { Classification: kind }).entries).toMatchObject([{ Name_2: title, Field: { Name_2: title }, Text_2: 'Corrected facts.' }])
    })

    it('rejects a conflicting correction name without altering ' + kind, () => {
      const initial = plan(candidate(kind, title))
      expect(initial.ok).toBe(true)
      if (!initial.ok) return
      writeBatchAtomic(root, initial.ops)
      put(`${packageRelative}/Ledger changes.md`, candidate(kind, 'another entry'))
      const before = files()
      expect(planSettlement(root, path.join(root, packageRelative), { Chapter_2: chapter, Approve: true, RecordOfDecision: 'Approval of this precipitation' }, chapter, 'Correction'))
        .toMatchObject({ ok: false, reason: expect.stringContaining('Ambiguity between name and title') })
      expect(files()).toEqual(before)
    })

    it('still refuses an ambiguous existing target with an empty name for ' + kind, () => {
      const original = `# ${kind}\n## ${title}
Name:
Type:${kind}
Status:oldStatus
### Text
oldfacts.
`
      put(paths.Ledger(kind), original)
      expect(plan(candidate(kind, ''), 'Correction')).toMatchObject({ ok: false, reason: expect.stringContaining('Ambiguity between name and title') })
      expect(fs.readFileSync(path.join(root, paths.Ledger(kind)), 'utf8')).toBe(original)
    })

    it.each([undefined, '', title])('keeps omitted, empty or matching names for ' + kind + ': %j', name => {
      const result = plan(candidate(kind, name))
      expect(result.ok).toBe(true)
      if (!result.ok) return
      writeBatchAtomic(root, result.ops)
      expect(queryLedger(root, { Classification: kind }).entries[0]).toMatchObject({ Name_2: title, Field: { Name_2: title, Type: kind } })
    })

    it.each([
      'noteonofDepartmentnameSuch asdown.\nName:another entry',
      '```text\nName:another entry\n```',
    ])('preserves a different name inside ' + kind + ' prose: %s', prose => {
      const result = plan(candidate(kind, title, prose))
      expect(result.ok).toBe(true)
      if (!result.ok) return
      writeBatchAtomic(root, result.ops)
      expect(queryLedger(root, { Classification: kind }).entries[0]).toMatchObject({ Name_2: title, Field: { Name_2: title }, Text_2: prose })
    })
  }

  it('does not reinterpret legacy contradictory identity and still refuses an ambiguous correction', () => {
    const original = '# Commitment\r\n## ledger entries\r\nName:another entry\r\nStatus:In progress\r\n### Text\r\noldOriginal text.\r\n'
    put(paths.Ledger('Commitment'), original)
    expect(queryLedger(root, { Classification: 'Commitment' }).entries[0]).toMatchObject({ Name_2: title, Field: { Name_2: 'another entry' } })
    expect(plan(candidate('Commitment', title), 'Correction')).toMatchObject({ ok: false, reason: expect.stringContaining('Ambiguity between name and title') })
    expect(fs.readFileSync(path.join(root, paths.Ledger('Commitment')), 'utf8')).toBe(original)
  })

  it('retains one identity across append, historical query and correction while preserving other entries', () => {
    const initial = plan(candidate('Commitment', title, 'A promise made for the first time.'))
    expect(initial.ok).toBe(true)
    if (!initial.ok) return
    writeBatchAtomic(root, initial.ops)
    const original = fs.readFileSync(path.join(root, paths.Ledger('Commitment')), 'utf8')
    const other = '\n## Another matter\nName:Another matter\nType:Commitment\nStatus:In progress\nPlan source:New to this chapter\n### Text\nAnother matterofOriginal text.\n'
    put(paths.Ledger('Commitment'), original + other)
    const second = { Volume: 1, Chapter: 2, ChapterName: 'Keep promises' }
    const appended = plan(candidate('Commitment', title, 'The promise has been fulfilled.', 'Cashed'), 'Append', second)
    expect(appended.ok).toBe(true)
    if (!appended.ok) return
    writeBatchAtomic(root, appended.ops)
    expect(queryLedger(root, { Classification: 'Commitment', Name_2: title }).entries).toHaveLength(1)
    expect(queryLedger(root, { Classification: 'Commitment', Name_2: title }).entries[0]?.Field).toMatchObject({ Name_2: title, Status: 'Cashed', Source_2: paths.FinalChapter(1, 2, second.ChapterName), RecordOfDecision: 'Approval of this precipitation' })
    expect(queryLedger(root, { Classification: 'Commitment', Name_2: title, ChapterCap: 1 }).entries[0]?.Field['Status']).toBe('In progress')
    const corrected = plan(candidate('Commitment', title, 'Corrected complete record.', 'ended'), 'Correction', second)
    expect(corrected.ok).toBe(true)
    if (!corrected.ok) return
    writeBatchAtomic(root, corrected.ops)
    expect(queryLedger(root, { Classification: 'Commitment', Name_2: title }).entries[0]).toMatchObject({ Field: { Name_2: title, Status: 'ended' }, Text_2: 'Corrected complete record.' })
    expect(fs.readFileSync(path.join(root, paths.Ledger('Commitment')), 'utf8')).toContain(other.trimEnd())
  })
})
