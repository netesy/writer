import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import {
  contractTemplate, parseDocument, prepareContract, prepareEntry, preparePlanTimeline,
  prepareRecentWindow, prepareSkeleton, prepareVolumeLayout, prepareVolumeOutline,
  serializeDocument, updateSkeleton, updateVolumeLayout, writeContract,
} from '../src'
import { removeSync } from '../src/repo/remove'
import { inspectBookDocuments } from '../src/maintenance/inspection'
import { paths } from '../src/repo/paths'

let root: string
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-prepare-')) })
afterEach(() => { removeSync(root) })
const put = (rel: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
  fs.writeFileSync(path.join(root, rel), text)
}

describe('Single file design preparation', () => {
  it('Volume status is checked before writing, mixed status declared by volume can be accepted by the same checker', () => {
    const original = serializeDocument({ Version: 3, Status: 'Confirmed' }, '# original volume\n')
    put(paths.VolumeLayout(), original)
    const rows = '- volume01:Set off [Confirmed〕\n- volume02:farperiod direction [Tentative〕\n'
    const conflicting = `# Volume layout
## story stage assignment [Confirmed〕
${rows}`
    expect(() => prepareVolumeLayout(root, conflicting)).toThrow('volume02(volumeOK:Tentative;Section:Confirmed)')
    expect(fs.readFileSync(path.join(root, paths.VolumeLayout()), 'utf8')).toBe(original)
    const corrected = `# Volume layout
## story stage assignment
${rows}`
    const op = prepareVolumeLayout(root, corrected)
    put(op.relPath, op.content)
    expect(parseDocument(op.content)).toMatchObject({ ok: true, data: { fields: { Version: 4 }, body: corrected } })
    expect(inspectBookDocuments(root).Question.filter(issue => issue.Path === op.relPath)).toEqual([])
    expect(prepareVolumeLayout(root, corrected).content).toBe(op.content)
  })

  it('All preparation functions only generate complete files and do not create directories or write disks.', () => {
    const ops = [
      prepareContract(root), prepareSkeleton(root, '# skeleton'), prepareVolumeLayout(root, '# Divide into volumes'),
      prepareVolumeOutline(root, 1, '# outline'), preparePlanTimeline(root, 1, '# timeline'),
      prepareRecentWindow(1, [{ Name_2: 'Beginning', Status: 'accessible' }]),
      prepareEntry(root, 'Profile', 'Protagonist', { Type: 'Characters', Nature: 'Plan_2', Status: 'Confirmed', Source_2: 'conversation' }),
    ]
    expect(new Set(ops.map(op => op.relPath)).size).toBe(7)
    expect(ops.every(op => op.content.endsWith('\n'))).toBe(true)
    expect(fs.readdirSync(root)).toEqual([])
  })

  it('Deed Merger Reservation Letterid,extension fieldswithNot yetModifybranch,syncwriteReusesamecontent', () => {
    const before = contractTemplate({
      'SubjectMatterAndReaderPositioning': { state: 'Tentative', body: 'old positioning' },
      'NarrativeStyleAndWritingStyle': { state: 'Confirmed', body: 'Keep the style and text' },
    }, { Bookid: 'test-book', Customize: ['Reserve'] })
    put('work contract/contract.md', before)
    const parts = { 'SubjectMatterAndReaderPositioning': { state: 'Confirmed', body: 'New positioning' } } as const
    const op = prepareContract(root, parts)
    expect(fs.readFileSync(path.join(root, op.relPath), 'utf8')).toBe(before)
    expect(op.content).toContain('Keep the style and text')
    expect(op.content).toContain('New positioning')
    expect(parseDocument(op.content)).toMatchObject({ ok: true, data: { fields: { Bookid: 'test-book', Customize: ['Reserve'] } } })
    writeContract(root, parts)
    expect(fs.readFileSync(path.join(root, op.relPath), 'utf8')).toBe(op.content)
  })

  it.each([
    ['StorySkeleton', prepareSkeleton, updateSkeleton],
    ['VolumeLayout', prepareVolumeLayout, updateVolumeLayout],
  ] as const)('%s ReserveField,contentchangeUpgraded version,Run again as isNoUpgraded version', (name, prepare, write) => {
    const rel = `outline/${name}.md`
    const before = serializeDocument({ Version: 3, ParentVersion: 2, Status: 'Confirmed', Customize: 'Reserve' }, '# old text')
    put(rel, before)
    const op = prepare(root, '# New text\r\n')
    expect(fs.readFileSync(path.join(root, rel), 'utf8')).toBe(before)
    expect(parseDocument(op.content)).toMatchObject({ ok: true, data: { fields: { Version: 4, ParentVersion: 3, Customize: 'Reserve' } } })
    expect(write(root, '# New text\n')).toEqual(op.result)
    expect(fs.readFileSync(path.join(root, rel), 'utf8')).toBe(op.content)
    const replay = prepare(root, '# New text\n\n')
    expect(replay.content).toBe(op.content)
    expect(replay.result.Version).toBe(4)
  })

  it.each([
    ['work contract/contract.md', () => prepareContract(root)],
    ['outline/Story skeleton.md', () => prepareSkeleton(root, 'NewText')],
    ['outline/Volume layout.md', () => prepareVolumeLayout(root, 'NewText')],
    ['outline/Volume planning/volume01/outline.md', () => prepareVolumeOutline(root, 1, 'NewText')],
    ['outline/Volume planning/volume01/planning timeline.md', () => preparePlanTimeline(root, 1, 'NewText')],
  ] as const)('%s Refuse to overwrite when parsing fails or is unreadable', (rel, prepare) => {
    const invalid = '---\nbookid: [not closed\n---\nOriginal text\n'
    put(rel, invalid)
    expect(prepare).toThrow(/Parsing failed/)
    expect(fs.readFileSync(path.join(root, rel), 'utf8')).toBe(invalid)
    fs.unlinkSync(path.join(root, rel))
    fs.mkdirSync(path.join(root, rel))
    expect(prepare).toThrow()
    expect(fs.statSync(path.join(root, rel)).isDirectory()).toBe(true)
  })
})
