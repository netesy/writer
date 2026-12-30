import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { seedMinDesign, serializeDocument, computePack, parseDocument, writeContract } from '@webnovel/core'
import { computeReview, ingestFindings, resetChecks } from '@webnovel/review'
import { removeSync } from '../../core/src/repo/remove'
import { runChecksCli } from '../src/scripts/deterministic-checks'

const roots: string[] = []
const key = { Volume: 1, Chapter: 1, ChapterName: 'Write back acceptance' }
beforeEach(() => resetChecks())
afterEach(() => {
  vi.restoreAllMocks()
  roots.splice(0).forEach(root => removeSync(root))
})

describe('Deterministic check of official writeback payload', () => {
  it.each([false, true])('Review materials=%s:rangeCheckwithOrdinarytext specificationDiscoveryoneandoutput', (materials) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-review-cli-'))
    roots.push(root)
    seedMinDesign(root)
    writeContract(root, { ReadingExperienceAndEmotionalCommitment: { state: 'Confirmed', body: '### Chapter length\n- Target number of English characters: 2000\n- Minimum number of English characters: 1600\n- Maximum number of English characters: 2400' } })
    const draft = path.join(root, 'Draft area/draft/volume01-Write back acceptance/manuscript1.md')
    fs.mkdirSync(path.dirname(draft), { recursive: true })
    fs.writeFileSync(draft, serializeDocument({ Role: 'ManuscriptToBeReviewed', Version: 1 }, 'A'.repeat(2401)))
    const output = vi.spyOn(console, 'log').mockImplementation(() => {})
    expect(runChecksCli(['--book', root, '--volume', '1', '--Chapter', '1', '--Chapter name', key.ChapterName,
      ...(materials ? ['--Review materials', 'true'] : [])])).toBe(0)
    const data = JSON.parse(String(output.mock.calls.find(call => String(call[0]).startsWith('{'))![0]))
    expect(data.LengthCheck).toMatchObject({ ActualMeasuredNumberOfEnglishCharacters: data.TextStatistics.NumberOfEnglishCharacters, Result: 'Longer', Difference: 1, Agreement: { Status: 'configured', Range: { MaximumNumberOfEnglishCharacters: 2400 } } })
    const payloads = materials ? data.WriteBackPayload : JSON.parse(String(output.mock.calls.at(-1)![0]))
    expect(payloads.find((p: { ModuleName: string }) => p.ModuleName === 'TextSpecificationCheck').Discovery).toEqual(expect.arrayContaining([expect.objectContaining({ IsItRecommendedToBlock: false, ProblemStatement: expect.stringContaining('Exceed the upper limit 1 English characters') })]))
  })

  it.each([false, true])('Review materials=%s:eachLoad bindingactualinput,As isYeswrite back,Changemanuscriptafterrejectheavyput', (materials) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-review-cli-'))
    roots.push(root)
    seedMinDesign(root)
    const draft = path.join(root, 'Draft area/draft/volume01-Write back acceptance/manuscript1.md')
    fs.mkdirSync(path.dirname(draft), { recursive: true })
    fs.writeFileSync(draft, serializeDocument({ Role: 'ManuscriptToBeReviewed', Version: 3, Remarks: 'Metadata is not text' }, 'ProtagonistgoEntering the citydoor.\n\n## draft candidate facts\n- facts:NocreditedTextword count.'))
    const expectedFingerprint = computeReview(root, key).record!.ReadingFingerprints
    const output = vi.spyOn(console, 'log').mockImplementation(() => {})
    expect(runChecksCli(['--book', root, '--volume', '1', '--Chapter', '1', '--Chapter name', key.ChapterName,
      ...(materials ? ['--Review materials', 'true'] : [])])).toBe(0)
    const result = JSON.parse(String(output.mock.calls.at(-1)![0]))
    const stats = materials ? result.TextStatistics : JSON.parse(String(output.mock.calls.find(call => String(call[0]).startsWith('{'))![0])).TextStatistics
    expect(stats).toMatchObject({
      Manuscript: 'Draft area/draft/volume01-Write back acceptance/manuscript1.md', Version: 3,
      ReadingFingerprints: expectedFingerprint, ReviewHash: computeReview(root, key).record!.ReviewHash,
      NumberOfCharacters: 7, NumberOfNonWhitespaceCharacters: 7, NumberOfEnglishCharacters: 6,
    })
    expect(stats.StatisticalCaliber).toContain('Does not contain frontmatter and draft candidate facts')
    expect(computeReview(root, key).TextStatistics).toEqual(stats)
    const packed = computePack(root, key)
    expect(packed.ok).toBe(true)
    const finalized = parseDocument(packed.File!.find(op => op.relPath.endsWith('/Text.md'))!.content)
    expect(finalized.ok && finalized.data.fields['WordCount_2']).toEqual({ NumberOfCharacters: stats.NumberOfCharacters, NumberOfEnglishCharacters: stats.NumberOfEnglishCharacters })
    const payloads = (materials ? result.WriteBackPayload : result) as Array<{ ModuleName: string; ReadingFingerprints: string; Discovery: unknown[] }>
    expect(payloads.length).toBeGreaterThan(0)
    expect(fs.existsSync(path.join(root, 'Draft area/review'))).toBe(false)
    for (const payload of payloads) {
      expect(payload.ReadingFingerprints).toBe(expectedFingerprint)
      expect(ingestFindings(root, key, payload.ModuleName, payload.Discovery, payload.ReadingFingerprints).ok).toBe(true)
    }
    const recordPath = path.join(root, 'Draft area/review/volume01-Write back acceptance.json')
    const before = fs.readFileSync(recordPath, 'utf8')
    fs.writeFileSync(draft, serializeDocument({ Role: 'ManuscriptToBeReviewed' }, 'The protagonist walks out of the city gate and finds another clue.'))
    const fresh = computeReview(root, key).TextStatistics!
    expect(fresh.ReadingFingerprints).not.toBe(stats.ReadingFingerprints)
    expect(fresh.NumberOfEnglishCharacters).toBe(14)
    for (const payload of payloads) {
      expect(ingestFindings(root, key, payload.ModuleName, payload.Discovery, payload.ReadingFingerprints).ok).toBe(false)
    }
    expect(fs.readFileSync(recordPath, 'utf8')).toBe(before)
  })

  it.each([0, 2])('%s manuscripts awaiting reviewtimereject,Nooutputcan beWronguseofstatistics', (drafts) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-review-cli-'))
    roots.push(root)
    const dir = path.join(root, 'Draft area/draft/volume01-Write back acceptance')
    fs.mkdirSync(dir, { recursive: true })
    for (let i = 1; i <= drafts; i++) fs.writeFileSync(path.join(dir, `manuscript${i}.md`), serializeDocument({ Role: 'ManuscriptToBeReviewed' }, 'Text_2'))
    const output = vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(runChecksCli(['--book', root, '--volume', '1', '--Chapter', '1', '--Chapter name', key.ChapterName, '--Review materials', 'true'])).toBe(1)
    expect(output).not.toHaveBeenCalled()
    expect(computeReview(root, key).TextStatistics).toBeUndefined()
  })
})
