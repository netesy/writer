import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import {
  checkConceptCompleteness,
  deleteNote,
  destOf,
  ingestNote,
  listNotes,
  parseConcept,
  routeIntake,
  searchNotes,
  serializeConcept,
  type Concept,
} from '../src/inspire'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
function mkRoot(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-inspire-'))
  roots.push(dir)
  return dir
}
afterAll(() => { for (const r of roots) { try { removeFixtureSync(r) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })

function confirmed(over: Partial<Concept> = {}): Concept {
  return {
    Status: 'Confirmed',
    CoreIdeas: 'Ordinary people selected by the system',
    SubjectMatterAndTargetReaders: 'Urban superpowers to online readers',
    ...over,
  }
}

describe('completeness of conception(Plug-in specifications §5 / PRD §3.1)', () => {
  it('Missing ideas→failed', () => {
    expect(checkConceptCompleteness(null).ok).toBe(false)
    expect(checkConceptCompleteness(undefined).ok).toBe(false)
    const r = checkConceptCompleteness(null)
    if (!r.ok) expect(r.gaps).toContain('Conception does not exist')
  })

  it('RequiredLeave blank or empty→failed', () => {
    const blankCore = checkConceptCompleteness(confirmed({ CoreIdeas: 'LeaveBlank' }))
    expect(blankCore.ok).toBe(false)
    if (!blankCore.ok) expect(blankCore.gaps).toContain('CoreIdeas')

    const emptyGenre = checkConceptCompleteness(confirmed({ SubjectMatterAndTargetReaders: '' }))
    expect(emptyGenre.ok).toBe(false)
    if (!emptyGenre.ok) expect(emptyGenre.gaps).toContain('SubjectMatterAndTargetReaders')
  })

  it('Not confirmed→failed', () => {
    const r = checkConceptCompleteness(confirmed({ Status: 'Candidate' }))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.gaps).toContain('Concept not confirmed')
  })

  it('RequiredConfirmed,OptionalLeave blank→Pass,And do not fill in on your behalf', () => {
    const c = confirmed({
      ProtagonistSCoreDesires: 'LeaveBlank',
      MainConflict: '',
      CoreHighlights: '[leave blank]',
    })
    expect(checkConceptCompleteness(c)).toEqual({ ok: true })
    expect(c.ProtagonistSCoreDesires).toBe('LeaveBlank')
    expect(c.MainConflict).toBe('')
  })

  it('Markdown Round trip retention of seven elements and status', () => {
    const c = confirmed({ MakeItClearWhatYouDonTWant: 'Don\'t write about the harem' })
    const text = serializeConcept(c)
    expect(text).toContain('CoreIdeas')
    expect(text).toContain('[Confirmed]')
    const parsed = parseConcept(text)
    expect(parsed).not.toBeNull()
    expect(parsed?.Status).toBe('Confirmed')
    expect(parsed?.CoreIdeas).toContain('Ordinary people selected by the system')
    expect(checkConceptCompleteness(text)).toEqual({ ok: true })
  })
})

describe('Author level inspiration pool', () => {
  it('ingest/list/delete/search Placed on the disk and visible across reads', () => {
    const author = mkRoot()
    const id = ingestNote(author, 'The golden finger that suddenly came to mind at night')
    expect(id.length).toBeGreaterThan(0)
    expect(listNotes(author).map((n) => n.body)).toContain('The golden finger that suddenly came to mind at night')

    const again = listNotes(author)
    expect(again).toHaveLength(1)
    expect(searchNotes(author, 'golden finger')).toHaveLength(1)
    expect(searchNotes(author, 'no this')).toHaveLength(0)

    expect(deleteNote(author, id)).toBe(true)
    expect(listNotes(author)).toHaveLength(0)
    expect(fs.existsSync(path.join(author, 'memory/inspiration', `${id}.md`))).toBe(false)
  })
})

describe('Reference intake three streams', () => {
  it('settings/style of writing/Each method corresponds to the proposal domain,No photo source', () => {
    expect(destOf('SetCandidate')).toBe('Book warehouse proposal')
    expect(destOf('CandidatesForWritingStyle')).toBe('memory proposal')
    expect(destOf('MethodCandidate')).toBe('Method library proposal')

    const author = mkRoot()
    const r = routeIntake('An excerpt from the setting of a reference book', 'SetCandidate', author)
    expect(r.dest).toBe('Book warehouse proposal')
    expect(r.proposal.source).toContain('Setting excerpt')
    const files = fs.readdirSync(path.join(author, 'proposal'))
    expect(files.some((f) => f.endsWith('.md'))).toBe(true)
    expect(fs.existsSync(path.join(author, 'WorldBook'))).toBe(false)
  })
})
