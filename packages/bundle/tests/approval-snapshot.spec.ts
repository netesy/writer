import { afterAll, describe, it, expect } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { removeSync } from '../../core/src/repo/remove'
import { createNovelTools } from '../src/novel-tools'
import { APPROVE_LABEL, seedMinDesign, serializeDocument, paths, scanChapter, loadReviewRecord } from '../../core/src/index'
import { computeReview, listChecks, resetChecks, registerDefaultChecks } from '../../review/src/index'

const fixtures = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-approval-snapshot-'))
afterAll(() => removeSync(fixtures))
fs.mkdirSync(fixtures, { recursive: true })
const key = { Volume: 1, Chapter: 1, ChapterName: 'opening mission' }
function pending(root: string, text: string) {
  const dir = path.join(root, paths.DraftDirectory(1, key.ChapterName))
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'manuscript1.md'), serializeDocument({ Role: 'ManuscriptToBeReviewed', Selected: true }, text))
}

describe('Adversarial workflow probes', () => {
  it('F04 rejects a replacement package generated while the author approval is pending', async () => {
    const ws = fs.mkdtempSync(path.join(fixtures, 'approval-'))
    const root = path.join(ws, 'censorship')
    let bookId = ''
    let requests = 0
    const agent = { agent: { id: 'audit-agent', session: { append() {} } } }
    const tools = createNovelTools({
      workspaceRoot: () => ws,
      bookRootOfBookId: () => root,
      askFn: async () => {
        requests++
        // Another valid writer regenerates the pack after approval was requested.
        expect((await call('novel_import_draft', { bookId, ...key, Text_2: 'version B:Authornot yettrialreadthe text of.', Role: 'ManuscriptToBeReviewed' })).ok).toBe(true)
        expect((await call('novel_prepare_pack', { bookId, ...key })).ok).toBe(true)
        return { answers: [{ id: 'FinalizedAndArchived', selected: [APPROVE_LABEL] }] }
      },
    })
    const call = async (name: string, args: Record<string, unknown>) => await tools.find(t => t.name === name)!.execute(args, agent) as any
    const created = await call('novel_create_book', { bookName: 'censorship', concept: {
      Status: 'Confirmed', CoreIdeas: 'x', SubjectMatterAndTargetReaders: 'x', ProtagonistSCoreDesires: 'x', MainConflict: 'x', CoreHighlights: 'x', DifferentiationDirection: 'x', MakeItClearWhatYouDonTWant: 'x',
    } })
    expect(created.ok, JSON.stringify(created)).toBe(true)
    bookId = created.bookId
    expect((await call('novel_import_draft', { bookId, ...key, Text_2: 'version A:AuthorAlreadybytrialreadthe text of.', Role: 'ManuscriptToBeReviewed' })).ok).toBe(true)
    expect((await call('novel_prepare_pack', { bookId, ...key })).ok).toBe(true)
    const result = await call('novel_settle_chapter', { bookId, ...key, summary: 'Author approval A' })
    expect(result.ok, JSON.stringify(result)).toBe(false)
    expect(result.reason).toContain('Changes pending author\'s decision')
    expect(fs.existsSync(path.join(root, paths.FinalChapter(1, 1, key.ChapterName)))).toBe(false)
    expect(requests).toBe(1)
  })

  it('F10 distinguishes module completion from unresolved review findings', async () => {
    resetChecks(); registerDefaultChecks()
    const root = fs.mkdtempSync(path.join(fixtures, 'review-message-'))
    seedMinDesign(root)
    pending(root, 'Text.')
    const tools = createNovelTools({ workspaceRoot: () => path.dirname(root), bookRootOfBookId: () => root })
    const recordTool = tools.find(t => t.name === 'novel_record_review_findings')!
    const names = listChecks().filter(c => c.ExecutionForm !== 'Author').map(c => c.Name_2)
    const fingerprint = computeReview(root, key).record!.ReadingFingerprints!
    let result: any
    for (const [i, name] of names.entries()) result = await recordTool.execute({ bookId: 'audit', ...key, ReadingFingerprints: fingerprint, ModuleName: name, Discovery: i === 0 ? [{ ProblemStatement: 'The protagonist\'s death violates the non-negotiable clause', IsItRecommendedToBlock: true, Severity: 'serious', DispositionStatus: 'Pending' }] : [] }, {})
    expect(result.ok, JSON.stringify(result)).toBe(true)
    expect(result).toMatchObject({ Complete: true, Approved: false, NumberToBeDisposed: 1 })
    expect(result.message).toContain('The review has not been passed yet')
    expect(loadReviewRecord(root, key)!.Question[0]!.DispositionStatus).toBe('Pending')
    expect(scanChapter(root, key).ReviewCompleted).toBe(false)
  })
})
