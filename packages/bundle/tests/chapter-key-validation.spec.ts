import { describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { createNovelTools } from '../src/novel-tools'
import { nativeWriteStub } from './fixtures/native-write-stub'
import { removeFixtureSync } from '../../core/tests/helpers/remove-fixture'

/**
 * Real machine defectsReturn(20Chapter Continuous Chapter2Chapter,D-004):modelmissed passRequiredof volume parameters,Number(undefined)=NaN
 * fightout「volumeNaN-Chapter name"path,ErrorBeReport success "No manuscripts awaiting review"--ToolsNoVerifyChapterkeyparameters,trueReasonBecover up.
 * Repair:ChapterkeyToolsfirstVerify volume/Chapter/Chapter name,ReturnspecifyMissingparametersofclearReason.
 */
function makeBook(): { ws: string; bookRoot: string } {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-keycheck-'))
  const bookRoot = path.join(ws, 'Exploring books')
  fs.mkdirSync(path.join(bookRoot, 'work contract'), { recursive: true })
  fs.writeFileSync(path.join(bookRoot, 'work contract', 'contract.md'), '---\nbookid: probe-key\n---\nText\n', 'utf-8')
  return { ws, bookRoot }
}

describe('ChapterkeyparametersVerify(D-004 Return)', () => {
  it('missed pass volume/Chapter oremptyChapter nametimegivenspecifyparametersofclearReason,NoReport "No manuscripts awaiting review"', async () => {
    const { ws, bookRoot } = makeBook()
    try {
      const tools = createNovelTools({ nativeWrite: nativeWriteStub, workspaceRoot: () => ws, bookRootOfBookId: () => bookRoot })
      const call = (name: string, a: Record<string, unknown>) => tools.find((t) => t.name === name)!.execute(a)
      for (const name of ['novel_prepare_pack', 'novel_confirm_outline', 'novel_assemble_materials', 'novel_record_review_findings']) {
        const Missingvolume = await call(name, { bookId: 'probe-key', Chapter: 1, ChapterName: 'Explore the chapter', ModuleName: 'Chapter structure review', Discovery: [] }) as { ok: boolean; reason?: string }
        expect(Missingvolume.ok, name).toBe(false)
        expect(Missingvolume.reason, name).toContain('Volume')
        expect(Missingvolume.reason, name).not.toContain('No manuscripts awaiting review')
        const MissingChapter = await call(name, { bookId: 'probe-key', Volume: 1, ChapterName: 'Explore the chapter', ModuleName: 'Chapter structure review', Discovery: [] }) as { ok: boolean; reason?: string }
        expect(MissingChapter.ok, name).toBe(false)
        expect(MissingChapter.reason, name).toContain('Chapter')
        const BlankChapterName = await call(name, { bookId: 'probe-key', Volume: 1, Chapter: 1, ChapterName: ' ', ModuleName: 'Chapter structure review', Discovery: [] }) as { ok: boolean; reason?: string }
        expect(BlankChapterName.ok, name).toBe(false)
        expect(BlankChapterName.reason, name).toContain('ChapterName')
      }
      const float = await call('novel_prepare_pack', { bookId: 'probe-key', Volume: 1.5, Chapter: 1, ChapterName: 'Explore the chapter' }) as { ok: boolean; reason?: string }
      expect(float.ok).toBe(false)
      expect(float.reason).toContain('positive integer')
    } finally {
      removeFixtureSync(ws)
    }
  })
})
