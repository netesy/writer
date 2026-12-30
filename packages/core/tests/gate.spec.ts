import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { decidePreExecute, extractApplyPatchPaths } from '../src/gate/preExecute'
import { reportDraftReadiness } from '../src/gate/writeDraft'
import { serializeDocument } from '../src/repo/frontmatter'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
function mkBook(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-gate-'))
  roots.push(dir)
  return dir
}
function put(root: string, rel: string, content: string): void {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
  fs.writeFileSync(path.join(root, rel), content, 'utf-8')
}
afterAll(() => { for (const r of roots) { try { removeFixtureSync(r) } catch { /* Windows Handle delayed release,%TEMP% harmless residue */ } } })

function write(file_path: string) {
  return { name: 'write', arguments: { file_path } }
}

describe('File access control(invariant 4/5)', () => {
  it('Allow writing to scratch area/Chapter details/', () => {
    const root = mkBook()
    const d = decidePreExecute(root, write(path.join(root, 'Draft area/Chapter details/volume01-first meeting.md')))
    expect(d).toEqual({ kind: 'allow' })
  })

  it('Refuse to write final draft/', () => {
    const root = mkBook()
    const d = decidePreExecute(root, write(path.join(root, 'Finalize/volume01/0001-first meeting.md')))
    expect(d.kind).toBe('deny')
    if (d.kind === 'deny') expect(d.reason).toMatch(/Finalization area read only/)
  })

  it('Refuse to write idea/', () => {
    const root = mkBook()
    const d = decidePreExecute(root, write(path.join(root, 'Conception/Idea Snapshot.md')))
    expect(d.kind).toBe('deny')
    if (d.kind === 'deny') expect(d.reason).toMatch(/Idea snapshot is read-only after creating the book/)
  })

  it('Refuse to write outline/(true source,non-file tools)', () => {
    const root = mkBook()
    const d = decidePreExecute(root, write(path.join(root, 'outline/Story skeleton.md')))
    expect(d.kind).toBe('deny')
    if (d.kind === 'deny') expect(d.reason).toMatch(/True source area.*File tools may not rewrite.*novel_update_skeleton/)
  })

  it('path escape denied', () => {
    const root = mkBook()
    const escaped = decidePreExecute(root, write(path.join(root, '..', 'Cross the line.md')))
    expect(escaped.kind).toBe('deny')
    if (escaped.kind === 'deny') expect(escaped.reason).toMatch(/path escape book warehouse roots/)
  })

  it('Rewrite tool missing path→reject', () => {
    const root = mkBook()
    expect(decidePreExecute(root, { name: 'write', arguments: {} }).kind).toBe('deny')
    expect(decidePreExecute(root, { name: 'edit', arguments: { path: 'Draft area/x.md' } }).kind).toBe('deny')
  })

  it('internalreceiveAccording topathincreatebeforeafterare protected,Windows Aliases cannot be bypassed', () => {
    const root = mkBook()
    for (const dir of ['.archive-receipts', '.maintenance-receipts', '.author-edits']) {
      const exact = path.join(root, 'DraftArea', dir, 'receipt.json')
      expect(decidePreExecute(root, write(exact)).kind).toBe('deny')
      for (const alias of [dir.toUpperCase(), dir.toUpperCase() + '.', dir.toUpperCase() + ' ']) {
        const target = path.join(root, 'DraftArea', alias, 'receipt.json')
        expect(decidePreExecute(root, write(target)).kind).toBe(process.platform === 'win32' ? 'deny' : 'allow')
      }
      const actual = path.join(root, 'DraftArea', dir.toUpperCase(), 'receipt.json')
      put(root, path.relative(root, actual), 'trusted receipt')
      expect(decidePreExecute(root, write(actual)).kind).toBe(process.platform === 'win32' ? 'deny' : 'allow')
      if (process.platform === 'win32') expect(decidePreExecute(root, write(exact)).kind).toBe('deny')
      expect(fs.readFileSync(actual, 'utf8')).toBe('trusted receipt')
    }
    expect(decidePreExecute(root, write(path.join(root, 'Draft area/Chapter details/normal.md'))).kind).toBe('allow')
  })
})

describe('Writing threshold(R1 Drop the code:Don\'t refuse to broadcast)', () => {
  it('Details not confirmed:Release write,readiness Report truthfully', () => {
    const root = mkBook()
    const rel = 'Draft area/draft/volume01-first meeting/manuscript1.md'
    const d = decidePreExecute(root, write(path.join(root, rel)))
    expect(d).toEqual({ kind: 'allow' })
    const r = reportDraftReadiness(root, rel)
    expect(r?.DetailsConfirmed).toBe(false)
    expect(r?.Description_2).toMatch(/Details not confirmed/)
  })

  it('Material package being assembled:Release write,readiness Report material package status', () => {
    const root = mkBook()
    put(root, 'outline/Volume planning/volume01/Chapter details/0003-first meeting.md', serializeDocument({ Status: 'Confirmed' }, 'DetailedOutline'))
    put(root, 'Draft area/Material package/volume01-first meeting/Material list.json', JSON.stringify({ schemaVersion: 1, Status: 'Assembling' }))
    const rel = 'Draft area/draft/volume01-first meeting/manuscript1.md'
    expect(decidePreExecute(root, write(path.join(root, rel)))).toEqual({ kind: 'allow' })
    const r = reportDraftReadiness(root, rel)
    expect(r?.DetailsConfirmed).toBe(true)
    expect(r?.MaterialPackageStatus).toBe('Assembling')
  })

  it('Draft path cannot resolve chapter key→reject(Path shape verification preserved)', () => {
    const root = mkBook()
    const d = decidePreExecute(root, write(path.join(root, 'Draft area/draft/Random path/manuscript1.md')))
    expect(d.kind).toBe('deny')
    if (d.kind === 'deny') expect(d.reason).toMatch(/Chapter key/)
  })

  it('Confirm details+Material package can be written→Allow writing drafts,readiness All green', () => {
    const root = mkBook()
    put(root, 'outline/Volume planning/volume01/Chapter details/0003-first meeting.md', serializeDocument({ Status: 'Confirmed' }, 'DetailedOutline'))
    put(root, 'Draft area/Material package/volume01-first meeting/Material list.json', JSON.stringify({ schemaVersion: 1, Status: 'writable' }))
    const rel = 'Draft area/draft/volume01-first meeting/manuscript1.md'
    const d = decidePreExecute(root, write(path.join(root, rel)))
    expect(d).toEqual({ kind: 'allow' })
    const r = reportDraftReadiness(root, rel)
    expect(r?.DetailsConfirmed).toBe(true)
    expect(r?.MaterialPackageStatus).toBe('writable')
  })
})

describe('str_replace_editor command diversion', () => {
  it('view Allow to read final draft;str_replace reject', () => {
    const root = mkBook()
    const dest = path.join(root, 'Finalize/volume01/0001-first meeting.md')
    const view = decidePreExecute(root, { name: 'str_replace_editor', arguments: { command: 'view', path: dest } })
    expect(view).toEqual({ kind: 'allow' })
    const edit = decidePreExecute(root, { name: 'str_replace_editor', arguments: { command: 'str_replace', path: dest } })
    expect(edit.kind).toBe('deny')
  })
})

describe('apply_patch Multiple file and move path access control', () => {
  it('Add/Update/Delete Hits in protected directories are always rejected', () => {
    const root = mkBook()
    const finalFile = path.join(root, 'Finalize/volume01/0001-first meeting.md')
    const contractFile = path.join(root, 'work contract/contract.md')
    const addFinal = `*** Begin Patch\n*** Add File: ${finalFile}
+Tampering with the final draft
*** End Patch`
    const deleteContract = `*** Begin Patch\n*** Delete File: ${contractFile}\n*** End Patch`
    const updateFinal = `*** Begin Patch\n*** Update File: ${finalFile}
@@
-old
+new
*** End Patch`
    expect(decidePreExecute(root, { name: 'apply_patch', arguments: { input: addFinal } }).kind).toBe('deny')
    expect(decidePreExecute(root, { name: 'apply_patch', arguments: { input: deleteContract } }).kind).toBe('deny')
    expect(decidePreExecute(root, { name: 'apply_patch', arguments: { input: updateFinal } }).kind).toBe('deny')
  })

  it('Update + Move to At the same timeVerifysourcepathandtargetpath,andCover EOF heredoc packaging', () => {
    const root = mkBook()
    const draftOutline = path.join(root, 'Draft area/Chapter details/volume01-first meeting.md')
    const finalFile = path.join(root, 'Finalize/volume01/0001-first meeting.md')
    const moveIntoFinal = `*** Begin Patch\n*** Update File: ${draftOutline}\n*** Move to: ${finalFile}\n@@\n-a\n+b\n*** End Patch`
    const moveOutOfFinal = `<<'EOF'\n*** Begin Patch\n*** Update File: ${finalFile}\n*** Move to: ${draftOutline}\n@@\n-a\n+b\n*** End Patch\nEOF`
    expect(decidePreExecute(root, { name: 'apply_patch', arguments: { input: moveIntoFinal } }).kind).toBe('deny')
    expect(decidePreExecute(root, { name: 'apply_patch', arguments: { input: moveOutOfFinal } }).kind).toBe('deny')
  })

  it('Mixed multi-file patches will be rejected as a whole as long as any path exceeds the authority, and all legal draft paths will be allowed.', () => {
    const root = mkBook()
    const allowedA = path.join(root, 'Draft area/Chapter details/volume01-A.md')
    const allowedB = path.join(root, 'Draft area/Chapter details/volume01-B.md')
    const forbidden = path.join(root, 'world book/Profile/Protagonist.md')
    const mixed = `*** Begin Patch\n*** Add File: ${allowedA}
+allow
*** Add File: ${forbidden}
+prohibited
*** End Patch`
    const valid = `*** Begin Patch\n*** Add File: ${allowedA}
+Allow A
*** Add File: ${allowedB}
+Allow B
*** End Patch`
    expect(decidePreExecute(root, { name: 'apply_patch', arguments: { input: mixed } }).kind).toBe('deny')
    expect(decidePreExecute(root, { name: 'apply_patch', arguments: { input: valid } })).toEqual({ kind: 'allow' })
  })

  it('missingpatchtext,Abnormalshapehead,empty @@ block or Environment ID uniformly fail-closed reject,andpathstrictgridReservebeforeguideemptywhite', () => {
    const root = mkBook()
    expect(decidePreExecute(root, { name: 'apply_patch', arguments: {} }).kind).toBe('deny')
    expect(decidePreExecute(root, { name: 'apply_patch', arguments: { input: 'not a patch' } }).kind).toBe('deny')
    expect(decidePreExecute(root, { name: 'apply_patch', arguments: { input: '*** Begin Patch\n*** Environment ID: remote\n*** End Patch' } }).kind).toBe('deny')
    expect(decidePreExecute(root, { name: 'apply_patch', arguments: { input: '*** Begin Patch\n*** Add File: \n+x\n*** End Patch' } }).kind).toBe('deny')
    // empty @@ changeblock(Noneondowntext/increasedeleteOK)Must press DSH parsePatch rules fail-closed reject
    const allowed = path.join(root, 'Draft area/Chapter details/volume01-empty block.md')
    expect(extractApplyPatchPaths(`*** Begin Patch\n*** Update File: ${allowed}\n@@\n*** End Patch`).ok).toBe(false)
    expect(extractApplyPatchPaths(`*** Begin Patch\n*** Update File: ${allowed}\n@@\n@@\n+x\n*** End Patch`).ok).toBe(false)
    expect(extractApplyPatchPaths(`*** Begin Patch\n*** Update File: ${allowed}\n@@\n*** End of File\n*** End Patch`).ok).toBe(false)
    // beforeguidespaceMustLeave it as is,Not allowed trim causing access control and DSH Parser differences
    const leadingSpace = extractApplyPatchPaths('*** Begin Patch\n*** Add File:  leading-space.md\n+hi\n*** End Patch')
    expect(leadingSpace).toEqual({ ok: true, paths: [' leading-space.md'] })
  })
})
