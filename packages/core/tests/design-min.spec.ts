import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { createBook } from '../src/book/create'
import {
  checkContractComplete,
  checkVolumeReady,
  checkWorldbookMinComplete,
  ensureModulesDeclared,
  ingestNote,
  planTimelineBody,
  seedMinDesign,
  writeContract,
  writeEntry,
  writePlanTimeline,
  writeRecentWindow,
  writeVolumeOutline,
} from '../src/index'
import { deriveDesign, scanDesign } from '../src/derive/design'
import { type Concept } from '../src/inspire/concept'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
function mkRoot(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-design-min-'))
  roots.push(dir)
  return dir
}
afterAll(() => { for (const r of roots) { try { removeFixtureSync(r) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })

function confirmed(): Concept {
  return {
    Status: 'Confirmed',
    CoreIdeas: 'Ordinary people selected by the system',
    SubjectMatterAndTargetReaders: 'Urban superpowers to online readers',
  }
}

describe('tone-setting contract', () => {
  it('The blank six parts are not confirmed;Six parts have been confirmed and completed', () => {
    const root = mkRoot()
    writeContract(root)
    expect(checkContractComplete(root).ok).toBe(false)

    writeContract(root, {
      SubjectMatterAndReaderPositioning: { state: 'Confirmed' },
      CoreAspectsAndDifferentiation: { state: 'Confirmed' },
      ReadingExperienceAndEmotionalCommitment: { state: 'Confirmed' },
      ProtagonistPrincipleAndRelationshipBoundaries: { state: 'Confirmed' },
      NarrativeStyleAndWritingStyle: { state: 'Confirmed' },
      CreativeForbiddenAreasAndNonNegotiableItems: { state: 'Confirmed' },
    })
    expect(checkContractComplete(root)).toEqual({ ok: true })
  })
})

describe('WorldBookMinimalModule', () => {
  it('The statement is deduplicated according to the complete list of items, the author\'s content is retained, and read errors are refused to be overwritten.', () => {
    const root = mkRoot()
    fs.mkdirSync(path.join(root, 'WorldBook'))
    const target = path.join(root, 'world book/module declaration.md')
    fs.writeFileSync(target, '# module declaration\n\nDescription of local customs\n- Character profile expansion\n')
    ensureModulesDeclared(root, ['local customs', 'local customs'])
    const text = fs.readFileSync(target, 'utf8')
    expect(text).toContain('Description of local customs')
    expect(text.split('\n').filter(line => line === '- local customs')).toHaveLength(1)
    expect(text.split('\n')).toContain('- Profile')
    ensureModulesDeclared(root, ['local customs'])
    expect(fs.readFileSync(target, 'utf8')).toBe(text)
    expect(() => ensureModulesDeclared(root, ['../illegal'])).toThrow()
    expect(fs.readFileSync(target, 'utf8')).toBe(text)
    fs.unlinkSync(target)
    fs.mkdirSync(target)
    expect(() => ensureModulesDeclared(root)).toThrow()
    expect(fs.statSync(target).isDirectory()).toBe(true)
  })

  it('Missing modules or insufficient confirmed entries;One module for each of the two modules is enough after confirmation.', () => {
    const root = mkRoot()
    expect(checkWorldbookMinComplete(root).ok).toBe(false)

    ensureModulesDeclared(root)
    expect(checkWorldbookMinComplete(root).ok).toBe(false)

    writeEntry(root, 'Profile', 'Protagonist', {
      Type: 'Characters',
      Nature: 'Plan_2',
      Status: 'Confirmed',
      Source_2: 'Dialogue and co-creation',
    })
    expect(checkWorldbookMinComplete(root).ok).toBe(false)

    writeEntry(root, 'world rules', 'basic rules', {
      Type: 'Rules',
      Nature: 'Plan_2',
      Status: 'Confirmed',
      Source_2: 'Dialogue and co-creation',
    })
    expect(checkWorldbookMinComplete(root)).toEqual({ ok: true })
  })
})

describe('Three pieces of volume planning', () => {
  it('Empty window not ready;A confirmed field is ready', () => {
    const root = mkRoot()
    writeVolumeOutline(root, 1, '# outline\n\n## narrative structure [Leave blank〕\n\n## arc [Leave blank〕\n\n## Clues advance [Leave blank〕\n\n## Cash out at the end of the roll [Leave blank〕\n')
    writePlanTimeline(root, 1, planTimelineBody({
      windowEvents: [{ Name_2: 'Beginning', Successively: 'First', Interval: 'same day' }],
      anchors: [{ Name_2: 'Final showdown' }],
    }))
    writeRecentWindow(root, 1, [])
    expect(checkVolumeReady(root).ok).toBe(false)

    writeRecentWindow(root, 1, [{ Name_2: 'Beginning', Status: 'Confirmed' }])
    expect(checkVolumeReady(root)).toEqual({ ok: true })

    const tl = fs.readFileSync(path.join(root, 'outline/Volume planning/volume01/planning timeline.md'), 'utf-8')
    expect(tl).toContain('## window overlay')
    expect(tl).toContain('Beginning')
    expect(tl).toContain('## anchor point outside window')
    expect(tl).toContain('Final showdown')
  })
})

describe('seedMinDesign', () => {
  it('Write the placeholder after creating the book seed Still need to add real design', () => {
    const author = mkRoot()
    ingestNote(author, 'Notes:Want to write system flow')
    const parent = mkRoot()
    const created = createBook({
      workspaceRoot: parent,
      BookTitle: 'Start writing a book',
      concept: {
        Status: 'Confirmed',
        CoreIdeas: 'Brainstorming and creativity',
        SubjectMatterAndTargetReaders: 'fantasy cultivation',
        ProtagonistSCoreDesires: 'Seek Tao and become immortal',
        MainConflict: 'life and death ordeal',
        CoreHighlights: 'Robust layout',
        DifferentiationDirection: 'IQ online',
        MakeItClearWhatYouDonTWant: 'Brainless routine',
      },
    })
    expect(created.ok).toBe(true)
    if (!created.ok) return

    expect(deriveDesign(scanDesign(created.bookRoot)).Suggestions).toBe('The work sets the tone')
    seedMinDesign(created.bookRoot)
    expect(deriveDesign(scanDesign(created.bookRoot)).Suggestions).toBe('The work sets the tone')
    expect(scanDesign(created.bookRoot).ContentIssues?.length).toBeGreaterThan(0)
  })
})
