import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { deriveDesign, scanDesign, type DesignFacts } from '../src/derive/design'
import { serializeDocument } from '../src/repo/frontmatter'
import { writeReadyDesign } from './fixtures/ready-design'
import { removeFixtureSync } from './helpers/remove-fixture'

function facts(over: Partial<DesignFacts> = {}): DesignFacts {
  return {
    BookstoreExists: true,
    IdeaFreeze: true,
    ContractPart6HasBeenConfirmed: true,
    TheMinimumModuleOfWorldBookIsEnough: true,
    TheCurrentStageOfTheSkeletonHasBeenConfirmed: true,
    CurrentVolumeAllocationIsComplete: true,
    TheOutlineExists: true,
    PlanningTimelineExists: true,
    RecentWindowExists: true,
    TheWindowHasAccessibleEntries: true,
    ...over,
  }
}

describe('Design Fact List and Recommendations(Format specification §8;R1:Suggestions without authority)', () => {
  it('inspiration stage:no books', () => {
    expect(deriveDesign(facts({ BookstoreExists: false })).Suggestions).toBe('inspiration stage')
  })
  it('inspiration stage:Idea is not frozen', () => {
    expect(deriveDesign(facts({ IdeaFreeze: false })).Suggestions).toBe('inspiration stage')
  })
  it('The work sets the tone:Six parts of the contract are not complete', () => {
    expect(deriveDesign(facts({ ContractPart6HasBeenConfirmed: false })).Suggestions).toBe('The work sets the tone')
  })
  it('world building:Not enough minimum modules', () => {
    expect(deriveDesign(facts({ TheMinimumModuleOfWorldBookIsEnough: false })).Suggestions).toBe('world building')
  })
  it('Story skeleton:Not confirmed at this stage', () => {
    expect(deriveDesign(facts({ TheCurrentStageOfTheSkeletonHasBeenConfirmed: false })).Suggestions).toBe('StorySkeleton')
  })
  it('Volume layout:The current volume allocation is incomplete', () => {
    expect(deriveDesign(facts({ CurrentVolumeAllocationIsComplete: false })).Suggestions).toBe('VolumeLayout')
  })
  it('Current volume plan:Three pieces missing', () => {
    expect(deriveDesign(facts({ TheOutlineExists: false })).Suggestions).toBe('Current volume plan')
    expect(deriveDesign(facts({ PlanningTimelineExists: false })).Suggestions).toBe('Current volume plan')
    expect(deriveDesign(facts({ RecentWindowExists: false })).Suggestions).toBe('Current volume plan')
  })
  it('Current volume plan:The window has no entries→rolling supplement', () => {
    expect(deriveDesign(facts({ TheWindowHasAccessibleEntries: false })).Suggestions).toBe('Current volume plan')
  })
  it('Ready to write:The design chain satisfies,Submit chapter derivation table', () => {
    expect(deriveDesign(facts()).Suggestions).toBe('Ready to write')
  })
})

const roots: string[] = []
function mkBook(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-design-'))
  roots.push(dir)
  return dir
}
function put(root: string, rel: string, content: string): void {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
  fs.writeFileSync(path.join(root, rel), content, 'utf-8')
}
afterAll(() => { for (const r of roots) { try { removeFixtureSync(r) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })

function seedReady(root: string): void { writeReadyDesign(root) }

describe('Design side scan(Document facts)', () => {
  it('Empty directory→inspiration stage', () => {
    const root = mkBook()
    expect(deriveDesign(scanDesign(root)).Suggestions).toBe('inspiration stage')
  })

  it('The window has no entries→Current volume plan', () => {
    const root = mkBook()
    seedReady(root)
    put(root, 'outline/Volume planning/volume01/recent window.md', '- first meeting [Tentative〕\n')
    expect(deriveDesign(scanDesign(root)).Suggestions).toBe('Current volume plan')
  })

  it('The minimum module is missing confirmed entries→world building', () => {
    const root = mkBook()
    seedReady(root)
    put(root, 'world book/world rules/basic rules.md', serializeDocument({ Status: 'Tentative' }, 'Rules'))
    expect(deriveDesign(scanDesign(root)).Suggestions).toBe('world building')
  })

  it('Design chain→Ready to write', () => {
    const root = mkBook()
    seedReady(root)
    expect(deriveDesign(scanDesign(root)).Suggestions).toBe('Ready to write')
  })
})
