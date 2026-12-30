import { describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { createNovelTools } from '../src/novel-tools'
import { nativeWriteStub } from './fixtures/native-write-stub'
import { removeFixtureSync } from '../../core/tests/helpers/remove-fixture'

/**
 * Real machine defectsReturn(20Chapter Continuous Chapter1Chapterbefore):novel_assemble_materials mode=Preview before material preparation
 * Return when not ready ok:false,But bill of materials hash/Total word count/Supplementary preview Three optional keys absent--host
 * tool boundary rejection undefined value,wholearesultBeReport successinternalError「value is not lossless JSON".
 * Repair:PreviewwithSave failedbranchuniformlyreturnfill innull value,ReturnvalueMustNoneloss JSON round trip.
 */
function makeBook(): { ws: string; bookRoot: string } {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-preview-'))
  const bookRoot = path.join(ws, 'Exploring books')
  fs.mkdirSync(path.join(bookRoot, 'work contract'), { recursive: true })
  fs.writeFileSync(path.join(bookRoot, 'work contract', 'contract.md'), '---\nbookid: probe-preview\n---\nText\n', 'utf-8')
  return { ws, bookRoot }
}

function lossless(value: unknown): boolean {
  try {
    return JSON.stringify(value) === JSON.stringify(JSON.parse(JSON.stringify(value)))
  } catch {
    return false
  }
}

describe('Material preview returns lossless JSON border', () => {
  it('Preview returns when the front-end is not ready ok:false and does not contain undefined value', async () => {
    const { ws, bookRoot } = makeBook()
    try {
      const tools = createNovelTools({ nativeWrite: nativeWriteStub, workspaceRoot: () => ws, bookRootOfBookId: () => bookRoot })
      const tool = tools.find((t) => t.name === 'novel_assemble_materials')!
      const preview = await tool.execute({ bookId: 'probe-preview', Volume: 1, Chapter: 1, ChapterName: 'Explore the chapter', Mode: 'Preview' }) as Record<string, unknown>
      expect(preview.ok).toBe(false)
      expect(String(preview.gaps)).toContain('DetailedOutline')
      expect(preview.BillOfMaterialsHash).toBe('')
      expect(preview.TotalWordCount).toBe(0)
      expect(preview.SupplementaryPreview).toEqual([])
      expect(lossless(preview), JSON.stringify(preview)).toBe(true)
      for (const value of Object.values(preview)) expect(value).not.toBeUndefined()
      const saved = await tool.execute({ bookId: 'probe-preview', Volume: 1, Chapter: 1, ChapterName: 'Explore the chapter' }) as Record<string, unknown>
      expect(saved.ok).toBe(false)
      expect(saved.BillOfMaterialsHash).toBe('')
      expect(lossless(saved), JSON.stringify(saved)).toBe(true)
    } finally {
      removeFixtureSync(ws)
    }
  })
})
