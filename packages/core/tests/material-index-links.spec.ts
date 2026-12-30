import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { assembleMaterials, computeMaterials } from '../src/assembly/assemble'
import { loadMaterialPackage } from '../src/assembly/read'
import type { SupplementEdit } from '../src/assembly/sections'
import { rebuildResume } from '../src/recovery'
import { gateWriteDraft, reportDraftReadiness } from '../src/gate/writeDraft'
import { readBookMemoryCatalog } from '../src/memory/catalog'
import { serializeDocument } from '../src/repo/frontmatter'
import { memoryIndexLink } from '../src/repo/memory-index-links'
import { paths } from '../src/repo/paths'
import { removeSync } from '../src/repo/remove'

const temporary = fs.realpathSync.native(os.tmpdir())
const key = { Volume: 1, Chapter: 1, ChapterName: 'Index check' }
const styleSection = 'Writing style [entry slicing]'
const volumeEdit: SupplementEdit = {
  Operation: 'settings', No: 'volume', Title: 'Outline of this chapter', Reason_2: 'Undertake city gate interrogation', Nature: 'OriginalText',
  Purpose: 'References to this chapter\'s outline', Source_2: { Domain: 'book', Path: paths.Outline(1) },
}
let root: string
function put(relative: string, text: string): void {
  const target = path.join(root, relative)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, text, 'utf8')
}
function memorySnapshot(): Record<string, string> {
  return Object.fromEntries(fs.readdirSync(path.join(root, 'BookMemory')).map(name => [name, fs.readFileSync(path.join(root, 'BookMemory', name), 'utf8')]))
}
beforeEach(() => {
  root = fs.mkdtempSync(path.join(temporary, 'webnovel-material-links-'))
  put(paths.Contract(), serializeDocument({ Version: 1 }, '# contract\n## Narrative style and writing style\nNo.threepeopleweigh,restrain narrative.\n## Creative forbidden areas and non-negotiable items\nProtagonistNotoNoneGuilty personChangetaketruth.'))
  put(paths.Outline(1), '# outline\n\n## narrative structure\n\nProtagonistincity gateCross-examinationafterFind outcopper bellOrigin.\n')
  put(paths.ConfirmDetails(1, 1, key.ChapterName), serializeDocument({ Status: 'Confirmed', Version: 1, SourceCited: ['work contract/contract.md@1'] }, '# Chapter details\n## positioning segment\n### Space-time anchoring\ncity gate,early morning\n## Detailed outline section\nProtagonistCross-examinationguard.'))
  put(paths.BookMemoryEntries('restrain'), serializeDocument({ Name_2: 'restrain', Class: 'style of writing', Status: 'Confirmed' }, 'Restrain the narrative and retain the restrictions that are still in effect.'))
})
afterEach(() => {
  if (path.dirname(root) !== temporary || !path.basename(root).startsWith('webnovel-material-links-')) throw new Error('Unexpected fixture path')
  removeSync(root)
})

describe('material consumers retain index-link parse failures', () => {
  it.each([
    '- [restrain](<./%ZZ.md>) - class:style of writing',
    '- [restrain](<./..%2Fexternal.md>) - class:style of writing',
    '- [restrain](restrain.md) - another.md) - class:style of writing',
  ])('propagates an invalid index through material save, load and readiness: %s', row => {
    put(paths.BookMemoryIndex(), `# Index
${row}\n`)
    const before = memorySnapshot()
    expect(readBookMemoryCatalog(root).Status).toBe('read error')
    const result = computeMaterials(root, { ...key, PreviewOnly: true, SupplementaryOperations: [volumeEdit] })
    expect(result).toMatchObject({ ok: true, Status: 'Duan Youque' })
    const section = result.Segment?.find(item => item.Segment === styleSection)
    expect(section).toMatchObject({ Integrity: 'incomplete', ReasonForSelection: expect.stringContaining(paths.BookMemoryIndex()) })
    expect(result.gaps.join(';')).toContain(paths.BookMemoryIndex())
    expect(memorySnapshot()).toEqual(before)
    const saved = assembleMaterials(root, {
      ...key, BillOfMaterialsHash: result.AlreadyHasAManifestHash, SupplementaryOperations: result.SupplementaryPreview!.map(item => item.Operation),
    })
    expect(saved).toMatchObject({ ok: true, Status: 'Duan Youque' })
    const loaded = loadMaterialPackage(root, key)
    expect(loaded.Segment[styleSection]).toContain('Restrain the narrative and retain the restrictions that are still in effect.')
    expect(loaded.Segment[styleSection]).toContain(paths.BookMemoryIndex())
    expect(rebuildResume(root, key).injection.MaterialSection[styleSection]).toBe(loaded.Segment[styleSection])
    const draft = `${paths.DraftDirectory(1, key.ChapterName)}/manuscript1.md`
    expect(reportDraftReadiness(root, draft)?.MaterialPackageStatus).toBe('Duan Youque')
    expect(gateWriteDraft(root, draft)).toEqual({ allow: true })
    expect(memorySnapshot()).toEqual(before)
  })

  it.each([`- ${memoryIndexLink('restrain', 'restrain.md')} - class:style of writing`, '- [[restrain]]|class:style of writing'])('preserves usable current and legacy wiki-only material rows: %s', row => {
    put(paths.BookMemoryIndex(), `# Index
${row}\n`)
    const before = memorySnapshot()
    const result = computeMaterials(root, { ...key, PreviewOnly: true, SupplementaryOperations: [volumeEdit] })
    expect(result).toMatchObject({ ok: true, Status: 'Duan Qibei', gaps: [] })
    expect(result.Segment?.find(item => item.Segment === styleSection)?.Integrity).toBe('complete')
    expect(memorySnapshot()).toEqual(before)
  })
})
