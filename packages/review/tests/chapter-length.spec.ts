import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { syncBuiltinESMExports } from 'node:module'
import { computeMaterials, contractTemplate, loadReviewRecord, scanChapter, seedMinDesign, serializeDocument, writeContract } from '@webnovel/core'
import { computeReview, ingestFindings, listChecks, resetChecks, runReview } from '../src/index'
import { removeSync } from '../../core/src/repo/remove'

const roots: string[] = []
const key = { Volume: 1, Chapter: 1, ChapterName: 'opening mission' }
const rule = (max = 2400) => `### Chapter length
- Target number of English characters: 2000
- Minimum number of English characters: 1600
- Maximum number of English characters: ${max}`
const source = (max = 2400) => contractTemplate({ ReadingExperienceAndEmotionalCommitment: { state: 'Confirmed', body: rule(max) } })
beforeEach(resetChecks)
afterEach(() => { vi.restoreAllMocks(); syncBuiltinESMExports(); roots.splice(0).forEach(removeSync) })
function book() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'review-length-'))
  roots.push(root)
  seedMinDesign(root)
  writeContract(root, { ReadingExperienceAndEmotionalCommitment: { state: 'Confirmed', body: rule() } })
  const dir = path.join(root, 'Draft area/draft/volume01-opening mission')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'manuscript1.md'), serializeDocument({ Role: 'ManuscriptToBeReviewed', Version: 1 }, 'A'.repeat(2500) + '\n\n## draft candidate facts\n- facts:Nocredited'))
  fs.mkdirSync(path.join(root, 'outline/Volume planning/volume01/Chapter details'), { recursive: true })
  fs.writeFileSync(path.join(root, 'outline/Volume planning/volume01/Chapter details/0001-opening mission.md'), serializeDocument({ Status: 'Confirmed', Version: 1 }, '# Chapter details\n\n## positioning segment\n\n### Chapter function\nCompleteoneConfrontation.'))
  return root
}

describe('The existing review process will be used for the length of the article.', () => {
  it('Only the common discovery items of the original text specification module are given. The author retains and reuses them. The preparation contains the same convention.', () => {
    const root = book()
    const result = computeReview(root, key)
    expect(result.LengthCheck).toMatchObject({ Result: 'Longer', ActualMeasuredNumberOfEnglishCharacters: 2500, Difference: 100 })
    const finding = result.record!.Question.find(f => f.ProblemStatement.startsWith('Text length'))!
    expect(finding).toMatchObject({ ModuleName: 'TextSpecificationCheck', IsItRecommendedToBlock: false, DispositionStatus: 'Pending' })
    expect(listChecks().filter(c => c.ExecutionForm === 'deterministic code')).toHaveLength(2)
    expect(ingestFindings(root, key, 'TextSpecificationCheck', [{ ...finding, DispositionStatus: 'Author reserved', Dispose: 'Author reserved', DisposalInstructions: 'This encounter remains intact.' }], result.record!.ReadingFingerprints).ok).toBe(true)
    expect(computeReview(root, key).record!.Question.find(f => f.ProblemStatement.startsWith('Text length'))).toMatchObject({ DispositionStatus: 'Author reserved', DisposalInstructions: 'This encounter remains intact.' })
    const material = computeMaterials(root, key)
    expect(material.File?.some(op => op.content.includes('Target number of English characters:2000') && op.content.includes('Maximum number of English characters:2400'))).toBe(true)
    expect(scanChapter(root, key).AuditEvidenceExpired).toBe(false)
  })

  it('After changing the contract, both the recovery scan and the writeback reject the old range evidence; rerun the new upper limit.', () => {
    const root = book()
    const old = runReview(root, key)
    expect(scanChapter(root, key).AuditEvidenceExpired).toBe(false)
    writeContract(root, { ReadingExperienceAndEmotionalCommitment: { state: 'Confirmed', body: rule(2600) } })
    expect(scanChapter(root, key).AuditEvidenceExpired).toBe(true)
    expect(ingestFindings(root, key, 'TextSpecificationCheck', [], old.record!.ReadingFingerprints).ok).toBe(false)
    const fresh = runReview(root, key)
    expect(fresh.LengthCheck?.Result).toBe('within range')
    expect(fresh.record!.Question.some(f => f.ProblemStatement.startsWith('Text length'))).toBe(false)
    expect(scanChapter(root, key).AuditEvidenceExpired).toBe(false)
  })

  it('If the contract is modified after being read, check with the same snapshot that the fingerprint is still bound to read.', () => {
    const root = book()
    const target = path.join(root, 'work contract/contract.md')
    const original = fs.readFileSync
    let changed = false
    vi.spyOn(fs, 'readFileSync').mockImplementation((...args: Parameters<typeof fs.readFileSync>) => {
      const content = original(...args)
      if (!changed && path.normalize(String(args[0])) === path.normalize(target)) {
        changed = true
        fs.writeFileSync(target, source(2600))
      }
      return content
    })
    syncBuiltinESMExports()
    const old = computeReview(root, key)
    expect(changed).toBe(true)
    expect(old.LengthCheck?.Result).toBe('Longer')
    expect(ingestFindings(root, key, 'TextSpecificationCheck', [], old.record!.ReadingFingerprints).ok).toBe(false)
    expect(loadReviewRecord(root, key)).toBeNull()
  })

  it.each(['Not configured', 'Not confirmed', 'Configuration error'] as const)('%s Express,Not forgedMeet the standardorTextExtra long', (state) => {
    const root = book()
    const content = state === 'Not configured' ? contractTemplate() : state === 'Not confirmed'
      ? contractTemplate({ ReadingExperienceAndEmotionalCommitment: { state: 'Tentative', body: rule() } }) : source().replace('1600', '-1')
    fs.writeFileSync(path.join(root, 'work contract/contract.md'), content)
    const result = computeReview(root, key)
    expect(result.LengthCheck?.Result).toBe(state)
    expect(result.record!.Question.some(f => f.ProblemStatement.startsWith('Text length'))).toBe(false)
    if (state === 'Configuration error') expect(result.record!.Question.some(f => f.ProblemStatement.startsWith('The work contract chapter length configuration is wrong'))).toBe(true)
  })
})
