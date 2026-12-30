import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { syncBuiltinESMExports } from 'node:module'
import {
  assembleMaterials, computeMaterials, loadMaterialPackage, readManifest, rebuildResume,
  serializeDocument, type ComputedMaterials, type SupplementEdit,
} from '../src/index'
import { gateWriteDraft, reportDraftReadiness } from '../src/gate/writeDraft'
import { paths } from '../src/repo/paths'
import { removeSync } from '../src/repo/remove'

const temporary = fs.realpathSync.native(os.tmpdir())
const key = { Volume: 1, Chapter: 1, ChapterName: 'Style check' } as const
const styleSection = 'Writing style [entry slicing]'
const volumeEdit: SupplementEdit = {
  Operation: 'settings', No: 'volume', Title: 'Outline of this chapter', Reason_2: 'This chapter undertakes the city gate interrogation', Nature: 'OriginalText',
  Purpose: 'References to this chapter\'s outline', Source_2: { Domain: 'book', Path: paths.Outline(1) },
}
let root: string

function put(rel: string, text: string): void {
  const target = path.join(root, rel)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, text, 'utf8')
}

function outline(body = 'The protagonist interrogates the guards at the city gate.'): void {
  put(paths.ConfirmDetails(key.Volume, key.Chapter, key.ChapterName), serializeDocument({
    Status: 'Confirmed', Version: 1, SourceCited: ['work contract/contract.md@1'],
  }, `# Chapter details

## positioning segment

### Space-time anchoring
city gate,early morning

## Detailed outline section

${body}\n`))
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(temporary, 'webnovel-material-memory-'))
  put(paths.Contract(), serializeDocument({ Version: 1 }, [
    '# contract', '## Narrative style and writing style', 'Third person, restrained narration.',
    '## Creative forbidden areas and non-negotiable items', 'The protagonist does not trade innocence for the truth.',
  ].join('\n')))
  put(paths.Outline(1), '# outline\n\n## narrative structure\n\nProtagonistincity gateCross-examinationafterFind outcopper bellOrigin.\n')
  outline()
})

afterEach(() => {
  vi.restoreAllMocks()
  syncBuiltinESMExports()
  if (path.dirname(root) !== temporary || !path.basename(root).startsWith('webnovel-material-memory-')) throw new Error('Unexpected fixture path')
  removeSync(root)
})

function healthy(name = 'RestrainNarrative', kind = 'style of writing'): void {
  put(paths.BookMemoryEntries(name), serializeDocument({ Name_2: name, Class: kind, Status: 'Confirmed' }, `${name}Original text.`))
}

function index(names: readonly string[] = ['RestrainNarrative']): void {
  put(paths.BookMemoryIndex(), ['# Book memory index', '', ...names.map(name => `- [[${name}]]|class:style of writing|Description:${name}Agreement`)].join('\n'))
}

function snapshot(sourcesOnly = false): Record<string, string> {
  const result: Record<string, string> = {}
  const walk = (rel: string): void => {
    for (const entry of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
      const child = path.posix.join(rel, entry.name)
      if (sourcesOnly && (child === '.webnovel' || child === 'Draft area/Material package')) continue
      if (entry.isDirectory()) {
        if (!sourcesOnly) result[`${child}/`] = '<directory>'
        walk(child)
      } else result[child] = fs.readFileSync(path.join(root, child)).toString('base64')
    }
  }
  walk('')
  return result
}

function prepare(): ComputedMaterials {
  return computeMaterials(root, { ...key, PreviewOnly: true, SupplementaryOperations: [volumeEdit] })
}

function computeReadOnly(): ComputedMaterials {
  const before = snapshot()
  const result = prepare()
  expect(result.ok, result.gaps.join(';')).toBe(true)
  expect(snapshot()).toEqual(before)
  return result
}

function styleBody(result: ComputedMaterials): string {
  const file = result.File?.find(item => item.relPath.includes(styleSection))
  expect(file).toBeDefined()
  return file!.content
}

function expectFailure(result: ComputedMaterials, failedPaths: readonly string[]): void {
  expect(result).toMatchObject({ ok: true, Status: 'Duan Youque' })
  const section = result.Segment?.find(item => item.Segment === styleSection)
  expect(section?.Integrity).toBe('incomplete')
  for (const failedPath of failedPaths) {
    expect(result.gaps.join(';')).toContain(failedPath)
    expect(section?.ReasonForSelection).toContain(failedPath)
    expect(styleBody(result)).toContain(failedPath)
  }
  expect(styleBody(result)).toContain('read warning')
  expect(styleBody(result)).not.toContain('(no memory of writing style)')
}

function saveAndLoad(result: ComputedMaterials): string {
  const before = snapshot(true)
  const saved = assembleMaterials(root, {
    ...key, BillOfMaterialsHash: result.AlreadyHasAManifestHash, SupplementaryOperations: result.SupplementaryPreview!.map(item => item.Operation),
  })
  expect(saved).toMatchObject({ ok: true, Status: result.Status, gaps: result.gaps })
  expect(snapshot(true)).toEqual(before)
  const afterSave = snapshot()
  const loaded = loadMaterialPackage(root, key)
  const resumed = rebuildResume(root, key)
  const draftPath = `Draft area/draft/volume01-${key.ChapterName}/manuscript1.md`
  expect(loaded.Segment[styleSection]).toBe(styleBody(result))
  expect(resumed.injection.MaterialSection[styleSection]).toBe(loaded.Segment[styleSection])
  expect(readManifest(root, key)?.Segment.find(item => item.Segment === styleSection))
    .toEqual(result.Segment?.find(item => item.Segment === styleSection))
  expect(reportDraftReadiness(root, draftPath)?.MaterialPackageStatus).toBe(result.Status)
  expect(gateWriteDraft(root, draftPath)).toEqual({ allow: true })
  expect(snapshot()).toEqual(afterSave)
  return loaded.Segment[styleSection]!
}

describe('STYLE-FAILURE: material completeness preserves memory failures', () => {
  it.each([false, true])('keeps readable selected entries and every failed path through save/load (index=%s)', withIndex => {
    healthy()
    put('book memory/Bad armor.md', '---\nclass: [\n---\nCannot be consumed as textofBad armor.\n')
    put('book memory/Bad B.md', serializeDocument({ Class: 'unknown' }, 'Bad B that cannot be consumed as text.'))
    if (withIndex) index(['RestrainNarrative', 'Bad armor', 'Bad B'])
    const result = computeReadOnly()
    expectFailure(result, ['book memory/Bad armor.md', 'book memory/Bad B.md'])
    const body = saveAndLoad(result)
    expect(body).toContain('Restraint narrates the original text.')
    expect(body).not.toContain('Cannot be consumed as text')
    expect(rebuildResume(root, key).statusCard).toContain('book memory:Partial parsing failed(1 ArticleAvailable)')
  })

  it.each([false, true])('reports all-bad memories as incomplete, not empty or catalog-complete (index=%s)', withIndex => {
    put('book memory/bad entry.md', '---\nName: bad entry\nclass: [\n---\nBad original text should not enter the material.\n')
    if (withIndex) index(['bad entry'])
    const result = computeReadOnly()
    expectFailure(result, ['book memory/bad entry.md'])
    expect(saveAndLoad(result)).not.toContain('Bad original text should not enter the material')
    expect(rebuildResume(root, key).statusCard).toContain('book memory:Parsing failed(0 ArticleAvailable)')
  })

  it.each([false, true])('retains failure when the readable entries are all filtered out (index=%s)', withIndex => {
    healthy('Decision confirmed', 'decision making')
    put('book memory/Unable to classify.md', '---\nclass: [\n---\nUnknown categoryOriginal text.\n')
    if (withIndex) index([])
    const result = computeReadOnly()
    expectFailure(result, ['book memory/Unable to classify.md'])
    expect(styleBody(result)).toContain('It cannot be judged based on this that the memory of writing style is empty.')
    expect(saveAndLoad(result)).not.toContain('The original text of the decision has been confirmed.')
  })

  it.each(['absent', 'directory', 'index', 'decision'])('allows genuine optional emptiness (%s)', kind => {
    if (kind === 'directory') fs.mkdirSync(path.join(root, 'BookMemory'))
    if (kind === 'index') index([])
    if (kind === 'decision') healthy('Decision confirmed', 'decision making')
    const result = computeReadOnly()
    expect(result).toMatchObject({ ok: true, Status: 'Duan Qibei', gaps: [] })
    expect(result.Segment?.find(item => item.Segment === styleSection)?.Integrity).toBe('Empty')
    expect(saveAndLoad(result)).toContain('(no memory of writing style)')
  })

  it.each(['', '# style of writing\n'])('keeps a valid empty legacy category usable without demanding other categories: %j', text => {
    put(paths.Memory('style of writing'), text)
    const result = computeReadOnly()
    expect(result).toMatchObject({ ok: true, Status: 'Duan Qibei', gaps: [] })
    expect(result.Segment?.find(item => item.Segment === styleSection)?.Integrity).toBe('Empty')
    expect(saveAndLoad(result)).not.toContain('read warning')
  })

  it('keeps current-format entries usable but reports their missing required index', () => {
    healthy()
    const result = computeReadOnly()
    expectFailure(result, [paths.BookMemoryIndex()])
    expect(result.gaps.join(';')).toContain('Index missing')
    expect(result.Segment?.find(item => item.Segment === styleSection)?.Source_2).toEqual([paths.BookMemoryEntries('RestrainNarrative')])
    expect(saveAndLoad(result)).toContain('Restraint narrates the original text.')
    expect(fs.existsSync(path.join(root, paths.BookMemoryIndex()))).toBe(false)
  })

  it('does not inject legacy prose as style materials; reports maintenance need', () => {
    const oldText = '# style of writing\n\nAgreementPrefacealsoReserve.\n\n## old agreement\nStatus:Confirmed\n### Text\noldnarrativeOriginal text.\n'
    put(paths.Memory('style of writing'), oldText)
    const healthyResult = computeReadOnly()
    expect(healthyResult.Segment?.find(item => item.Segment === styleSection)?.Integrity).toBe('incomplete')
    expect(styleBody(healthyResult)).not.toContain(oldText.trim())
    put('book memory/Unable to classify.md', '---\nclass: [\n---\nbadOriginal text.\n')
    const result = computeReadOnly()
    expectFailure(result, ['book memory/Unable to classify.md'])
    expect(saveAndLoad(result)).not.toContain(oldText.trim())
  })

  it.each([
    '---\nclass: [\n---\n## No rollback\noldshapebadText.\n',
    '---\nclass: unknown\n---\n## No rollback\noldshapebadText.\n',
    '# style of writing\n## No rollback\nStatus:Confirmed\nStatus:candidate\noldshapebadText.\n',
  ])('does not hide malformed legacy-named documents in the no-index fallback: %s', text => {
    put(paths.Memory('style of writing'), text)
    const result = computeReadOnly()
    expectFailure(result, [paths.Memory('style of writing')])
    expect(saveAndLoad(result)).not.toContain('Old form and bad text.')
  })

  it.each([false, true])('preserves named selection and recent-entry limits (index=%s)', withIndex => {
    const names = Array.from({ length: 7 }, (_, i) => `style${i}`)
    names.forEach(name => healthy(name))
    if (withIndex) index(names)
    const recent = computeReadOnly()
    if (withIndex) expect(recent).toMatchObject({ Status: 'Duan Qibei', gaps: [] })
    else expectFailure(recent, [paths.BookMemoryIndex()])
    expect(recent.Segment?.find(item => item.Segment === styleSection)?.Source_2).toEqual([
      ...names.slice(2).map(name => paths.BookMemoryEntries(name)), ...(withIndex ? [paths.BookMemoryIndex()] : []),
    ])
    expect(styleBody(recent)).not.toContain('style0Original text.')
    expect(styleBody(recent)).not.toContain('style1Original text.')
    for (const name of names.slice(2)) expect(styleBody(recent)).toContain(`${name}Original text.`)
    outline('Inherit[[style0]],ProtagonistcontinueCross-examination.')
    const named = computeReadOnly()
    if (withIndex) expect(named).toMatchObject({ Status: 'Duan Qibei', gaps: [] })
    else expectFailure(named, [paths.BookMemoryIndex()])
    expect(styleBody(named)).toContain('style0Original text.')
    for (const name of names.slice(1)) expect(styleBody(named)).not.toContain(`${name}Original text.`)
    expect(saveAndLoad(named)).toBe(styleBody(named))
  })

  it.each([
    '---\nInvalid: [\n---\n- [[bad index row]]|class:style of writing\n',
    '---\nIndex is not closed\n- [[bad index row]]|class:style of writing\n',
  ])('does not consume malformed index frontmatter as trustworthy catalog rows: %s', text => {
    healthy()
    put(paths.BookMemoryIndex(), text)
    const result = computeReadOnly()
    expectFailure(result, [paths.BookMemoryIndex()])
    expect(styleBody(result)).toContain('Index parsing failed')
    expect(styleBody(result)).not.toContain('### Style Index')
    expect(saveAndLoad(result)).toContain('Restraint narrates the original text.')
    expect(result.Segment?.find(item => item.Segment === styleSection)?.Source_2).not.toContain(paths.BookMemoryIndex())
  })

  it('does not call a catalog declaration with no readable entries genuine emptiness', () => {
    index(['Text not found'])
    const result = computeReadOnly()
    expect(result).toMatchObject({ ok: true, Status: 'Duan Youque' })
    expect(result.Segment?.find(item => item.Segment === styleSection)?.Integrity).toBe('incomplete')
    expect(styleBody(result)).toContain('The memory of this book does not exist')
    expect(saveAndLoad(result)).toContain('Text not found')
  })

  it.each(['ENOENT', 'EACCES'])('surfaces a discovered unreadable entry instead of optional absence (%s)', code => {
    healthy()
    healthy('Not readable yet')
    const before = snapshot()
    const readFile = fs.readFileSync
    let faultHit = false
    vi.spyOn(fs, 'readFileSync').mockImplementation(((filename, ...args) => {
      if (String(filename) === path.join(root, 'book memory/Not readable yet.md')) {
        faultHit = true
        throw Object.assign(new Error('injected entry read failure'), { code })
      }
      return readFile(filename, ...args)
    }) as typeof fs.readFileSync)
    syncBuiltinESMExports()
    const result = prepare()
    vi.restoreAllMocks()
    syncBuiltinESMExports()
    expect(faultHit).toBe(true)
    expectFailure(result, ['book memory/Not readable yet.md'])
    expect(styleBody(result)).toContain(code === 'ENOENT' ? 'File missing' : 'File read failed')
    expect(styleBody(result)).toContain('Restraint narrates the original text.')
    expect(snapshot()).toEqual(before)
  })

  it('does not treat an unreadable index as an absent index or hide it with legacy fallback', () => {
    const oldText = '# style of writing\n\nold filesIntroduction.\n## old agreement\n### Text\nAvailableold agreementText.\n'
    put(paths.Memory('style of writing'), oldText)
    index(['old agreement'])
    const before = snapshot()
    const readFile = fs.readFileSync
    let faultHit = false
    vi.spyOn(fs, 'readFileSync').mockImplementation(((filename, ...args) => {
      if (String(filename) === path.join(root, paths.BookMemoryIndex())) {
        faultHit = true
        throw Object.assign(new Error('injected index read failure'), { code: 'EACCES' })
      }
      return readFile(filename, ...args)
    }) as typeof fs.readFileSync)
    syncBuiltinESMExports()
    const result = prepare()
    vi.restoreAllMocks()
    syncBuiltinESMExports()
    expect(faultHit).toBe(true)
    expectFailure(result, [paths.BookMemoryIndex()])
    expect(styleBody(result)).toContain('Index read failed')
    expect(styleBody(result)).not.toContain('Old convention text available.')
    expect(styleBody(result)).not.toContain('Quotes from old documents.')
    expect(snapshot()).toEqual(before)
  })

  it('reports directory enumeration failure rather than declaring the optional memory absent', () => {
    healthy()
    const before = snapshot()
    const readDirectory = fs.readdirSync
    let faultHit = false
    vi.spyOn(fs, 'readdirSync').mockImplementation(((directory, ...args) => {
      if (String(directory) === path.join(root, 'BookMemory')) {
        faultHit = true
        throw Object.assign(new Error('injected directory failure'), { code: 'EACCES' })
      }
      return readDirectory(directory, ...args)
    }) as typeof fs.readdirSync)
    syncBuiltinESMExports()
    const result = prepare()
    vi.restoreAllMocks()
    syncBuiltinESMExports()
    expect(faultHit).toBe(true)
    expectFailure(result, ['BookMemory'])
    expect(styleBody(result)).toContain('Directory read failed')
    expect(snapshot()).toEqual(before)
  })
})
