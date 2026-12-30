import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {
  assembleMaterials,
  confirmOutline,
  listChapterDrafts,
  parseDocument,
  seedMinDesign,
  writeCandidate,
} from '@webnovel/core'
import { importAuthorDraft } from '../src/index'
import { removeFixtureSync } from '../../core/tests/helpers/remove-fixture'

const roots: string[] = []
function mkDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  roots.push(dir)
  return dir
}
afterAll(() => { for (const root of roots) { try { removeFixtureSync(root) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })

const key = { Volume: 1, Chapter: 1, ChapterName: 'opening mission' } as const
const HARD = 'The protagonist must be named and appear at the opening'

function readyBook(root: string): void {
  seedMinDesign(root)
  for (const name of ['StoryLine', 'CharacterArc', 'Commitment', 'Clues', 'Timeline'] as const) {
    fs.mkdirSync(path.join(root, 'Ledger'), { recursive: true })
    fs.writeFileSync(path.join(root, 'Ledger', `${name}.md`), `# ${name}\n`, 'utf-8')
  }
  const body = [
    '# Chapter details', '', '## positioning segment', '', '### Source fields and merge relationships', 'The opening task is undertaken in a single chapter', '',
    '### Chapter function', '', `- [Hard〕${HARD}`, '',
    '### perspective and focus', 'Protagonist\'s perspective', '', '### Space-time anchoring', 'City gate, early morning', '',
    '### start and end boundaries', 'From arriving at the city gate to discovering something strange', '', '### Storyline and Commitment Distribution', 'Advance mainline commitments', '',
    '### information boundary', 'Only reveal what the protagonist sees', '', '### Mood and Rhythm Targets', 'Leave a hook after tension', '',
    '### Precondition check results', 'The source and window have been checked, and the preset settings are not blank.', '',
    '## Detailed outline section', '', '### unit 1', '',
    '- target: opening', '- characters: Protagonist', '- time and space: city gate', '- action/conflict: Cross-examination and discovery', '- Information disclosure: Abnormal clues', '- status change: from calm to alert', '',
  ].join('\n')
  writeCandidate(root, { Volume: 1, Chapter: 1, ChapterName: key.ChapterName, SourceCited: ['work contract/contract.md@1'], body })
  const r = confirmOutline(root, key)
  if (!r.ok) throw new Error(`confirm failed:${r.gaps.join(';')}`)
  const a = assembleMaterials(root, key)
  if (!a.ok) throw new Error(`assemble failed:${a.gaps.join(';')}`)
}

describe('Author manuscript import(A9)', () => {
  it('Self-written whole chapter:fall manuscriptN+1.md,Generate module Author\'s handwriting,role draft,Do not overwrite existing manuscripts', () => {
    const root = mkDir('webnovel-import-1-')
    readyBook(root)
    const r1 = importAuthorDraft(root, {
      Volume: 1, Chapter: 1, ChapterName: key.ChapterName,
      Text_2: `The first chapter written by the author himself.${HARD}.

## draft candidate facts

- facts:ProtagonistHolding half a coinBronze Talisman
`,
      Role: 'Draft',
      GenerateModule: 'Author\'s handwriting',
    })
    expect(r1.ok).toBe(true)
    expect(r1.relPath).toBe(`Draft area/draft/volume01-${key.ChapterName}/manuscript1.md`)
    const doc = parseDocument(fs.readFileSync(path.join(root, r1.relPath), 'utf-8'))
    expect(doc.ok).toBe(true)
    if (doc.ok) {
      expect(doc.data.fields['GenerateModule']).toBe('Author\'s handwriting')
      expect(doc.data.fields['Role']).toBe('Draft')
      expect(doc.data.fields['Selected']).toBe(false)
      expect(doc.data.body).toContain('Fact: The protagonist is carrying half a bronze talisman')
    }
    const r2 = importAuthorDraft(root, {
      Volume: 1, Chapter: 1, ChapterName: key.ChapterName,
      Text_2: 'Author\'s manuscript, second edition.',
      Role: 'Draft',
      GenerateModule: 'Author\'s handwriting',
    })
    expect(r2.ok).toBe(true)
    expect(r2.relPath).toBe(`Draft area/draft/volume01-${key.ChapterName}/manuscript2.md`)
    expect(fs.readFileSync(path.join(root, r1.relPath), 'utf-8')).toContain('The first chapter written by the author himself')
  })

  it('Author\'s hand modification:role Manuscript to be reviewed timeoldManuscript to be reviewedDowngrade,parent versionpoint toBechangeofmanuscript,selectedonlyone', () => {
    const root = mkDir('webnovel-import-2-')
    readyBook(root)
    fs.mkdirSync(path.join(root, `Draft area/draft/volume01-${key.ChapterName}`), { recursive: true })
    fs.writeFileSync(
      path.join(root, `Draft area/draft/volume01-${key.ChapterName}/manuscript1.md`),
      `---
role: Manuscript to be reviewed
selected: true
version: 1
parent version: null
Generate module: writing
---
AI first draft.${HARD}.\n`,
      'utf-8',
    )
    const r = importAuthorDraft(root, {
      Volume: 1, Chapter: 1, ChapterName: key.ChapterName,
      Text_2: `Author's modified version.${HARD}.`,
      Role: 'ManuscriptToBeReviewed',
      GenerateModule: 'AuthorSHandModification',
      ParentVersion: 1,
    })
    expect(r.ok).toBe(true)
    const drafts = listChapterDrafts(root, key)
    expect(drafts.filter((d) => d.Role === 'ManuscriptToBeReviewed').map((d) => d.file)).toEqual(['manuscript2.md'])
    expect(drafts.filter((d) => d.Selected).map((d) => d.file)).toEqual(['manuscript2.md'])
    const NewManuscript = drafts.find((d) => d.file === 'manuscript2.md')!
    const doc = parseDocument(NewManuscript.text)
    expect(doc.ok).toBe(true)
    if (doc.ok) {
      expect(doc.data.fields['GenerateModule']).toBe('AuthorSHandModification')
      expect(doc.data.fields['ParentVersion']).toBe(1)
      expect(doc.data.fields['Version']).toBe(2)
    }
    const OldDraft = drafts.find((d) => d.file === 'manuscript1.md')!
    expect(OldDraft.Role).toBe('Draft')
    expect(OldDraft.Selected).toBe(false)
  })

  it('Empty text rejected;No rejection will be made if the details are not confirmed(R1 broadcast)', () => {
    const root = mkDir('webnovel-import-3-')
    readyBook(root)
    expect(importAuthorDraft(root, { Volume: 1, Chapter: 1, ChapterName: key.ChapterName, Text_2: '  ', Role: 'Draft', GenerateModule: 'Author\'s handwriting' }).ok).toBe(false)
    const r = importAuthorDraft(root, { Volume: 2, Chapter: 2, ChapterName: 'Unconfirmed stamp', Text_2: 'Text_2', Role: 'Draft', GenerateModule: 'Author\'s handwriting' })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.Broadcast).toContain('Details not confirmed')
  })
})
