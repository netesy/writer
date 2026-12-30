import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import {
  planTimelineBody, preparePlanTimeline, prepareVolumeOutline,
  volumeOutlineGaps, writePlanTimeline, writeVolumeOutline,
} from '../src/design/volume'
import { parseDocument, serializeDocument, unwrap } from '../src/repo/frontmatter'
import { removeSync } from '../src/repo/remove'

let root: string
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-volume-contract-')) })
afterEach(() => { removeSync(root) })

function put(rel: string, text: string): void {
  const target = path.join(root, rel)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, text)
}

const outlineBody = [
  '# outline', '',
  '## narrative structure [Confirmed〕', '', 'The protagonist first loses his old support, and then finds the clues alone.', '',
  '## arc [Tentative〕', '', 'From relying on others to accepting your own choices.', '',
  '## Clues advance [Leave blank〕', '',
  '## Cash out at the end of the roll [Tentative〕', '', 'The handwriting left back then reappears on the back of the door.',
].join('\n')

const timelineBody = planTimelineBody({
  windowEvents: [{ Name_2: 'Return to old home', Successively: 'after leaving', Parallel: 'Changing of the Gatekeepers', Interval: 'three days later' }],
  anchors: [{ Name_2: 'Find out the owner of the handwriting at the end of the book' }],
})

describe.each([
  { name: 'Outline', prepare: prepareVolumeOutline, write: writeVolumeOutline, body: outlineBody, generator: 'Confirmation of outline' },
  { name: 'PlanningTimeline', prepare: preparePlanTimeline, write: writePlanTimeline, body: timelineBody, generator: 'Plan timeline confirmation' },
])('$name Update contract', ({ name, prepare, write, body, generator }) => {
  const rel = `outline/Volume planning/volume02/${name}.md`

  it('For the first time, we are preparing to use the domain version protocol, with text and title fidelity and zero disk writing.', () => {
    const op = prepare(root, 2, body)
    expect(op.relPath).toBe(rel)
    expect(op.result).toEqual({ relPath: rel, Version: 1, FirstWrite: true })
    expect(unwrap(parseDocument(op.content), name)).toEqual({
      fields: { Version: 1, ParentVersion: null, GenerateModule: generator, SourceSnapshot: null, Status: 'Confirmed' },
      body: serializeDocument({}, body),
    })
    expect(fs.readdirSync(root)).toEqual([])
  })

  it('Text changes retain author metadata and extensions, and the version is only upgraded once and reuse content is written simultaneously.', () => {
    const preserved = {
      Identity: { Volume: 2, DesignItems: name },
      Source_2: 'Author conversation',
      SourceCited: ['outline/Story skeleton.md@2'],
      SourceSnapshot: { Contract: 'work contract/contract.md@1', Note: ['Keep original evidence'] },
      AuthorSVerdict: { People: 'Author', Opinion: 'retain suspense' },
      Customize: { Mark: ['A', 'B'], NullValue: null, EmptyText: '', EmptyList: [] },
    }
    const before = serializeDocument({
      ...preserved, Version: 3, ParentVersion: 2, Status: 'Confirmed', GenerateModule: 'AuthorSHandModification',
    }, '# Original text')
    put(rel, before)
    const otherRel = `outline/Volume planning/volume01/${name}.md`
    put(otherRel, '# The other volume remains unchanged\n')

    const op = prepare(root, 2, body)
    expect(fs.readFileSync(path.join(root, rel), 'utf8')).toBe(before)
    expect(op.result).toEqual({ relPath: rel, Version: 4, FirstWrite: false })
    expect(unwrap(parseDocument(op.content), name)).toEqual({
      fields: { ...preserved, Version: 4, ParentVersion: 3, Status: 'Confirmed', GenerateModule: generator },
      body: serializeDocument({}, body),
    })

    expect(write(root, 2, body)).toBeUndefined()
    expect(fs.readFileSync(path.join(root, rel), 'utf8')).toBe(op.content)
    expect(fs.readFileSync(path.join(root, otherRel), 'utf8')).toBe('# The other volume remains unchanged\n')
    const replay = prepare(root, 2, `${body.replace(/\r?\n/g, '\r\n')}\r\n\r\n`)
    expect(replay.content).toBe(op.content)
    expect(replay.result).toEqual({ relPath: rel, Version: 4, FirstWrite: false })
    write(root, 2, body)
    expect(fs.readFileSync(path.join(root, rel), 'utf8')).toBe(op.content)
  })

  it('Confirmed retries retain every byte of the old file, extensions and generated modules', () => {
    const before = [
      '---', '# Notes reserved by the author', 'Customize: [Reserve]', 'Status: Confirmed',
      'Generate module: Author\'s hand modification', 'version: 7', 'parent version: 6', '---',
      body.replace(/\n+$/, ''), '', '',
    ].join('\n').replace(/\n/g, '\r\n')
    put(rel, before)
    const op = prepare(root, 2, `${body}\n\n`)
    expect(op.content).toBe(before)
    expect(op.result).toEqual({ relPath: rel, Version: 7, FirstWrite: false })
    expect(fs.readFileSync(path.join(root, rel), 'utf8')).toBe(before)
    write(root, 2, body)
    expect(fs.readFileSync(path.join(root, rel), 'utf8')).toBe(before)
  })

  it.each([{}, { SourceSnapshot: null }])('Existing source snapshots are omitted or empty values are not overwritten by text updates. (%#)', (snapshot) => {
    const fields = { ...snapshot, Version: 2, ParentVersion: 1, Status: 'Confirmed', GenerateModule: 'AuthorSHandModification' }
    put(rel, serializeDocument(fields, '# Original text'))
    const op = prepare(root, 2, body)
    expect(unwrap(parseDocument(op.content), name).fields).toEqual({
      ...fields, Version: 3, ParentVersion: 2, GenerateModule: generator,
    })
  })

  it('in the text YAML,Same nameFieldandfenceNointoformetadatapatch', () => {
    put(rel, serializeDocument({ Version: 2, ParentVersion: 1, Status: 'Confirmed', Customize: 'old field' }, body))
    const prose = [
      '---', 'version: 999', 'Status: Leave blank', 'Customize: Text, not patches', '---', '',
      body.replace(/\n+$/, ''), '',
      '> Source: Citation not metadata', '', '```yaml', 'Source snapshot: Examples in the text', '```', '',
      'time point: that nightofbells onlyYesstoryinsideofOriginal sentence.',
    ].join('\n')
    const parsed = unwrap(parseDocument(prepare(root, 2, prose).content), name)
    expect(parsed.fields).toMatchObject({ Version: 3, ParentVersion: 2, Status: 'Confirmed', Customize: 'old field', GenerateModule: generator })
    expect(parsed.body).toBe(`${prose}\n`)
  })

  it('The status and version of the same text are still maintained when the text is tentatively confirmed, and the confirmation is not misjudged as no changes.', () => {
    put(rel, serializeDocument({ Version: 2, ParentVersion: 1, Status: 'Tentative', Customize: null }, body))
    const op = prepare(root, 2, body)
    expect(unwrap(parseDocument(op.content), name).fields).toMatchObject({
      Version: 3, ParentVersion: 2, Status: 'Confirmed', Customize: null, GenerateModule: generator,
    })
    expect(op.result.FirstWrite).toBe(false)
  })

  it.each([
    '---\nversion: [not closed\n---\nOriginal text\n',
    '---\nversion: 3\nOriginal text\n',
    '---\n- Not a field mapping\n---\nOriginal text\n',
    '---\nversion: 3\nversion: 4\n---\nOriginal text\n',
  ])('damagedofAlreadymetadatarejectPrepare,Norewriteoriginal file (%#)', (before) => {
    put(rel, before)
    expect(() => prepare(root, 2, body)).toThrow(/Parsing failed/)
    expect(fs.readFileSync(path.join(root, rel), 'utf8')).toBe(before)
  })

  it('Reading fails when the target is a directory and is not regarded as the first creation.', () => {
    const target = path.join(root, rel)
    fs.mkdirSync(target, { recursive: true })
    expect(() => prepare(root, 2, body)).toThrow()
    expect(fs.statSync(target).isDirectory()).toBe(true)
    expect(fs.readdirSync(target)).toEqual([])
  })
})

it('The four paragraphs of the outline and the progressive title of the plan timeline will not change due to versioning', () => {
  expect(volumeOutlineGaps(outlineBody)).toEqual([])
  expect(timelineBody).toBe([
    '# planning timeline', '', '## window overlay', '',
    '- Return to old home(successively:after leaving;Parallel:Changing of the Gatekeepers;interval:three days later)', '',
    '## anchor point outside window', '', '- Find out the owner of the handwriting at the end of the book', '',
  ].join('\n'))
})
