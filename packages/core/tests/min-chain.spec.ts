import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import {
  applyRevision,
  assembleMaterials,
  computeMaterials,
  confirmOutline,
  deriveChapterFacts,
  preparePack,
  scanChapter,
  seedMinDesign,
  writeCandidate,
} from '../src/index'
import { writeDraft } from '@webnovel/drafting'
import { polishDraft } from '@webnovel/polish'
import { ingestFindings, registerDefaultChecks, resetChecks, runReview } from '@webnovel/review'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
afterAll(() => { for (const r of roots) { try { removeFixtureSync(r) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })

const key = { Volume: 1, Chapter: 1, ChapterName: 'opening mission' } as const
const refs = ['work contract/contract.md@1', 'world book/Profile/Protagonist.md@1'] as const
const HARD = 'The protagonist must be named and appear at the opening'

describe('minimal chain e2e', () => {
  it('seedMinDesign → confirm → assemble → writeDraft → polish → review → preparePack → Author\'s final verdict', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-minchain-'))
    roots.push(root)
    seedMinDesign(root)

    const body = [
      '# Chapter details',
      '',
      '## positioning segment',
      '',
      '### Source fields and merge relationships',
      'The opening task is undertaken in a single chapter',
      '',
      '### Chapter function',
      '',
      `- [Hard〕${HARD}`,
      '',
      '### perspective and focus',
      'Protagonist\'s perspective',
      '',
      '### Space-time anchoring',
      'City gate, early morning',
      '',
      '### start and end boundaries',
      'From arriving at the city gate to discovering something strange',
      '',
      '### Storyline and Commitment Distribution',
      'Advance mainline commitments',
      '',
      '### information boundary',
      'Only reveal what the protagonist sees',
      '',
      '### Mood and Rhythm Targets',
      'Leave a hook after tension',
      '',
      '### Precondition check results',
      'The source and window have been checked, and the preset settings are not blank.',
      '',
      '## Detailed outline section',
      '',
      '### unit 1',
      '',
      '- target: opening',
      '- characters: Protagonist',
      '- time and space: city gate',
      '- action/conflict: Cross-examination and discovery',
      '- Information disclosure: Abnormal clues',
      '- status change: from calm to alert',
      '',
    ].join('\n')
    writeCandidate(root, { Volume: 1, Chapter: 1, ChapterName: 'opening mission', SourceCited: refs, body })
    expect(confirmOutline(root, key)).toEqual({ ok: true })
    const candidates = computeMaterials(root, key).OutlineReference!.Candidate
    const preview = computeMaterials(root, { ...key, PreviewOnly: true, SupplementaryOperations: [{
      Operation: 'settings', No: 'volume', Title: 'The basis for the outline of this chapter', Reason_2: 'Checked opening tasks',
      Nature: 'OriginalText', Purpose: 'References to this chapter\'s outline', Source_2: candidates[0]!.Source_2,
    }] })
    expect(assembleMaterials(root, { ...key, BillOfMaterialsHash: preview.AlreadyHasAManifestHash, SupplementaryOperations: preview.SupplementaryPreview!.map(item => item.Operation) }).ok).toBe(true)
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('writing')

    const drafted = writeDraft(root, {
      ...key,
      body: `The wind is strong at the entrance of the alley.${HARD}. He didn't look back.`,
      Selected: true,
    })
    expect(drafted.ok).toBe(true)
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Polish')

    const polished = polishDraft(root, key)
    expect(polished.ok).toBe(true)
    expect(polished.Role).toBe('ManuscriptToBeReviewed')
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Review')

    resetChecks()
    registerDefaultChecks()
    const reviewed = runReview(root, key)
    expect(reviewed.ok).toBe(true)
    // empty trial fail-closed:Isolator Agent Module is not writing back,The review is not completed
    expect(reviewed.record?.Complete).toBe(false)
    const pendingModules = Object.entries(reviewed.record?.Module ?? {}).filter(([, st]) => st.ToBeWrittenBack === true)
    expect(pendingModules.length).toBeGreaterThan(0)
    let ingested = reviewed.record
    for (const [name] of pendingModules) {
      const ing = ingestFindings(root, key, name, [], reviewed.record!.ReadingFingerprints)
      expect(ing.ok).toBe(true)
      ingested = ing.record
    }
    expect(ingested?.Complete).toBe(true)
    // F1:Semantic class hard constraintsproduceout「Requires review"Discovery--Deal with it according to the real process(Author reserved)push forward later
    for (const finding of ingested?.Question ?? []) {
      const d = finding.Dispose ?? finding.DispositionStatus ?? ''
      if (d === '' || d === 'Pending') {
        const applied = applyRevision(root, key, { DiscoveryNumber: finding.DiscoveryNumber, Dispose: 'Author reserved' })
        expect(applied.ok).toBe(true)
      }
    }
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Final draft preparation and precipitation')
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Final draft preparation and precipitation')

    expect(preparePack(root, key).ok).toBe(true)
    expect(deriveChapterFacts(scanChapter(root, key)).Suggestions.Link).toBe('Author\'s final verdict')
  })
})
