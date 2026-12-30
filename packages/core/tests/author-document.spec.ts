import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { execFileSync } from 'node:child_process'
import { authorDocumentPath, documentHash, readAuthorSave, saveAuthorDocument } from '../src/revise/document'
import { parseDocument, serializeDocument } from '../src/repo/frontmatter'
import { paths } from '../src/repo/paths'
import { listChapterDrafts, nextDraftFileName } from '../src/repo/drafts'
import { scanChapter } from '../src/derive/scan'
import { computePack } from '../src/prepare/pack'
import { removeSync } from '../src/repo/remove'

let root: string
const provenance = { sessionId: 'author-test', agentId: 'author-test', toolName: 'author-editor' }
const operationId = 'author-operation-0001'
const draftKey = { Volume: 1, Chapter: 1, ChapterName: 'Beginning' }
function put(relative: string, text: string) {
  const target = path.join(root, relative)
  fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, text)
  return text
}
function git(...args: string[]) { return execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true }) }
function initGit() {
  git('init', '--quiet'); git('config', 'user.name', 'Author Test'); git('config', 'user.email', 'author@example.invalid')
  git('config', 'commit.gpgsign', 'false'); git('config', 'core.autocrlf', 'false')
  put('.gitignore', 'Draft area/\n.webnovel/\n'); git('add', '.'); git('commit', '--quiet', '-m', 'design: fixture')
}
function draft(role = 'ManuscriptToBeReviewed', version = 1, file = 'manuscript1.md') {
  const relative = path.posix.join(paths.DraftDirectory(1, 'Beginning'), file)
  const text = put(relative, serializeDocument({ Identity: draftKey, Version: version, ParentVersion: version > 1 ? version - 1 : null, Role: role, Selected: role === 'ManuscriptToBeReviewed', SourceSnapshot: { DetailedOutline: 1 } }, 'original text.\n\n## draft candidate facts\n\n- characters:Lin ZhouArriveport.'))
  return { relative, text }
}

beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-author-')) })
afterEach(() => { removeSync(root) })

describe('Author document save boundary', () => {
  it('Risk manuscripts are generally saved and kept pending review, and manuscripts can be switched in the same transaction only after they are clearly submitted for review.', () => {
    put(paths.Contract(), serializeDocument({ Bookid: 'author-document-test' }, 'Synthetic test book'))
    const old = draft()
    const candidate = 'Draft area/draft/volume01-Beginning/manuscript2.md'
    const risk = put(candidate, serializeDocument({ Identity: draftKey, Version: 2, ParentVersion: 1, Role: 'Draft', Selected: false, FidelityRisk: ['Changes pending review'] }, 'Rewritten from the first edition.'))
    const alternate = saveAuthorDocument(root, { path: candidate, expectedHash: documentHash(risk), body: 'Alternatives in author check.', provenance })
    const drafts = () => listChapterDrafts(root, draftKey)
    const packSource = () => {
      const pack = computePack(root, draftKey)
      expect(pack.ok, pack.reason).toBe(true)
      return JSON.parse(pack.File!.find(file => file.relPath.endsWith('/Checklist.json'))!.content).SaveDraft.sourceDraft
    }
    expect(fs.readFileSync(path.join(root, old.relative), 'utf8')).toBe(old.text)
    expect(drafts().filter(item => item.Selected).map(item => item.relPath)).toEqual([old.relative])
    expect(drafts().find(item => item.relPath === alternate.path)?.text).toContain('Changes pending review')
    expect(packSource()).toBe(old.relative)
    const submit = { path: alternate.path, expectedHash: alternate.hash, body: alternate.body, submitForReview: true, provenance, operationId }
    const sent = saveAuthorDocument(root, submit)
    expect(sent.changed).toBe(true)
    expect(drafts().filter(item => item.Role === 'ManuscriptToBeReviewed' && item.Selected).map(item => item.relPath)).toEqual([sent.path])
    expect(drafts().find(item => item.relPath === old.relative)?.Role).toBe('Draft')
    expect(drafts().find(item => item.relPath === sent.path)?.text).not.toContain('Changes pending review')
    expect(packSource()).toBe(sent.path)
    expect(saveAuthorDocument(root, submit)).toEqual(sent)
    expect(() => saveAuthorDocument(root, { ...submit, submitForReview: false })).toThrow(/No\./)
  })

  it('Newer unselected alternative drafts do not prevent the modification of the current only draft to be reviewed; the new version number does not conflict with the alternative drafts', () => {
    const pending = draft()
    const backup = draft('Draft', 5, 'manuscript2.md')
    const saved = saveAuthorDocument(root, { path: pending.relative, expectedHash: documentHash(pending.text), body: 'The author revised the manuscript pending review.', provenance })
    const next = parseDocument(fs.readFileSync(path.join(root, saved.path), 'utf8'))
    expect(next).toMatchObject({ ok: true, data: { fields: { Version: 6, ParentVersion: 1, Role: 'ManuscriptToBeReviewed', Selected: true } } })
    expect(fs.readFileSync(path.join(root, backup.relative), 'utf8')).toBe(backup.text)
  })

  it('Unselected first drafts will not be sent for review out of thin air if they are saved normally, and the acknowledgment confirms that there are no drafts to be reviewed.', () => {
    const first = draft('Draft')
    const saved = saveAuthorDocument(root, { path: first.relative, expectedHash: documentHash(first.text), body: 'Author\'s alternative version', provenance })
    expect(saved.pendingDraftPath).toBeNull()
    expect(listChapterDrafts(root, draftKey).some(item => item.Selected || item.Role === 'ManuscriptToBeReviewed')).toBe(false)
    const sent = saveAuthorDocument(root, { path: saved.path, expectedHash: saved.hash, body: saved.body, submitForReview: true, provenance })
    expect(sent.pendingDraftPath).toBe(sent.path)
  })

  it('Deny traversal, hidden files, drive letters, alternate data streams, and directory aliases', () => {
    for (const relative of ['../secret.md', '/absolute.md', 'C:/book.md', '.webnovel/x.md', 'a/node_modules/x.md', 'a/file.md:stream', 'a./x.md', 'a//x.md']) expect(() => authorDocumentPath(root, relative)).toThrow()
    fs.mkdirSync(path.join(root, 'Finalize'))
    fs.symlinkSync(path.join(root, 'Finalize'), path.join(root, 'Alias'), process.platform === 'win32' ? 'junction' : 'dir')
    expect(() => authorDocumentPath(root, 'Alias/Text.md')).toThrow(/link or alias/)
    fs.unlinkSync(path.join(root, 'Alias'))
  })

  it('Protect final drafts, freeze ideas, and machine structural artifacts', () => {
    for (const relative of ['Finalize/Text.md', 'Conception/first draft.md', 'Draft area/review/record.md', 'Draft area/Material package/Description.md', 'world book/machine.json']) {
      const text = put(relative, 'original manuscript\n')
      expect(() => saveAuthorDocument(root, { path: relative, expectedHash: documentHash(text), body: 'Change', provenance })).toThrow(/read only|compensation|Freeze/)
      expect(fs.readFileSync(path.join(root, relative), 'utf8')).toBe(text)
    }
  })

  it('Compare the original hashes before writing, and conflicts will not be lost.', () => {
    put('outline/skeleton.md', 'Latest modifications by others\n')
    expect(() => saveAuthorDocument(root, { path: 'outline/skeleton.md', expectedHash: documentHash('OldDraft'), body: 'my modifications', provenance })).toThrow(/has been modified/)
    expect(fs.readFileSync(path.join(root, 'outline/skeleton.md'), 'utf8')).toBe('Latest modifications by others\n')
  })

  it('New version of manuscript pending review and downgrade in one transaction, metadata and candidate facts preserved', () => {
    const { relative, text } = draft()
    const before = parseDocument(text)
    if (!before.ok) throw new Error(before.detail)
    const result = saveAuthorDocument(root, { path: relative, expectedHash: documentHash(text), body: before.data.body.replace('original text', 'Author\'s new text'), provenance, operationId })
    const drafts = listChapterDrafts(root, draftKey)
    expect(result.path).toMatch(/manuscript2\.md$/)
    expect(result.version).toBe(2)
    expect(drafts.filter(item => item.Role === 'ManuscriptToBeReviewed')).toHaveLength(1)
    expect(drafts.find(item => item.file === 'manuscript1.md')?.body).toBe(before.data.body)
    expect(drafts.find(item => item.file === 'manuscript2.md')?.body).toContain('Character: Lin Zhou arrives in Hong Kong')
    const saved = parseDocument(fs.readFileSync(path.join(root, result.path), 'utf8'))
    expect(saved.ok && saved.data.fields).toMatchObject({ Identity: draftKey, ParentVersion: 1, GenerateModule: 'AuthorSHandModification', SourceSnapshot: { DetailedOutline: 1 } })
  })

  it('The actual uppercase extension is in Windows stilldraft,POSIX Keep case sensitive', () => {
    const { relative, text } = draft('ManuscriptToBeReviewed', 1, 'manuscript1.MD')
    expect(fs.readdirSync(path.dirname(path.join(root, relative)))).toContain('manuscript1.MD')
    if (process.platform !== 'win32') {
      expect(listChapterDrafts(root, draftKey)).toEqual([])
      expect(nextDraftFileName(root, draftKey)).toBe('manuscript1.md')
      expect(scanChapter(root, draftKey).ThereIsADraft).toBe(false)
      return
    }
    expect(nextDraftFileName(root, draftKey)).toBe('manuscript2.md')
    expect(scanChapter(root, draftKey).TheOnlyManuscriptToBeReviewed).toBe(true)
    const input = { path: relative.replace('.MD', '.md'), expectedHash: documentHash(text), body: 'Capitalize the new text after the old draft', provenance, operationId }
    const saved = saveAuthorDocument(root, input)
    expect(saved).toMatchObject({ path: relative.replace('manuscript1.MD', 'manuscript2.md'), previousPath: relative, version: 2 })
    const previous = parseDocument(fs.readFileSync(path.join(root, relative), 'utf8'))
    expect(previous.ok && previous.data.body).toContain('original text')
    expect(previous.ok && previous.data.fields['Role']).toBe('Draft')
    expect(listChapterDrafts(root, draftKey).filter(item => item.Role === 'ManuscriptToBeReviewed')).toHaveLength(1)
    expect(scanChapter(root, draftKey).TheOnlyManuscriptToBeReviewed).toBe(true)
    expect(saveAuthorDocument(root, { ...input, path: relative })).toEqual(saved)
    expect(fs.readdirSync(path.dirname(path.join(root, relative))).sort()).toEqual(['manuscript1.MD', 'manuscript2.md'])
  })

  it('Windows Bigwritenew manuscriptginsengwithversionconflictCheck,NocanBeold draftsaveignore', () => {
    const { relative, text } = draft('Draft', 1)
    const later = draft('ManuscriptToBeReviewed', 2, 'manuscript2.MD')
    if (process.platform !== 'win32') {
      expect(listChapterDrafts(root, draftKey).map(item => item.file)).toEqual(['manuscript1.md'])
      return
    }
    expect(() => saveAuthorDocument(root, { path: relative, expectedHash: documentHash(text), body: 'New text that should not be written', provenance })).toThrow(/Updated version/)
    expect(fs.readFileSync(path.join(root, relative), 'utf8')).toBe(text)
    expect(fs.readFileSync(path.join(root, later.relative), 'utf8')).toBe(later.text)
  })

  it('The process retries the same number without repeatedly generating a new draft, and retains the original differences for notification use.', () => {
    const { relative, text } = draft()
    const input = { path: relative, expectedHash: documentHash(text), body: 'Modified by the author.', provenance, operationId }
    const saved = saveAuthorDocument(root, input)
    const replay = saveAuthorDocument(root, input)
    expect(replay).toEqual(saved)
    expect(listChapterDrafts(root, draftKey)).toHaveLength(2)
    expect(readAuthorSave(root, operationId, provenance.sessionId).previousBody).toContain('original text')
    expect(() => readAuthorSave(root, operationId, 'other-session')).toThrow(/current session/)
    expect(() => saveAuthorDocument(root, { ...input, body: 'Fraudulent number' })).toThrow(/another revision/)
  })

  it('After being saved and modified externally, replaying refuses to overwrite the new content.', () => {
    const { relative, text } = draft()
    const input = { path: relative, expectedHash: documentHash(text), body: 'first revision', provenance, operationId }
    const result = saveAuthorDocument(root, input)
    put(result.path, 'New content to follow\n')
    expect(() => saveAuthorDocument(root, input)).toThrow(/Later there were changes/)
    expect(fs.readFileSync(path.join(root, result.path), 'utf8')).toBe('New content to follow\n')
  })

  it('Old drafts do not overwrite updated versions even if the original file remains unchanged', () => {
    const { relative, text } = draft('Draft')
    draft('ManuscriptToBeReviewed', 2, 'manuscript2.md')
    expect(() => saveAuthorDocument(root, { path: relative, expectedHash: documentHash(text), body: 'Modification of old draft', provenance })).toThrow(/Updated version/)
    expect(listChapterDrafts(root, draftKey)).toHaveLength(2)
  })

  it('Multiple manuscripts awaiting review were truthfully rejected without guessing the source based on the file name.', () => {
    const { relative, text } = draft()
    draft('ManuscriptToBeReviewed', 2, 'manuscript2.md')
    expect(() => saveAuthorDocument(root, { path: relative, expectedHash: documentHash(text), body: 'Modify', provenance })).toThrow(/The manuscript to be reviewed is not unique/)
  })

  it('When the temporary record cannot be written, the original manuscript and characters remain intact.', () => {
    const { relative, text } = draft()
    put('Draft area/.author-edits', 'Block temporary directory')
    expect(() => saveAuthorDocument(root, { path: relative, expectedHash: documentHash(text), body: 'Should not be in place', provenance })).toThrow()
    expect(fs.readFileSync(path.join(root, relative), 'utf8')).toBe(text)
    expect(listChapterDrafts(root, draftKey)).toHaveLength(1)
  })

  it('True source modification and generation fix Submit,heavyputNoproducenew versionoremptySubmit', () => {
    const relative = 'outline/skeleton.md'
    const text = put(relative, serializeDocument({ Version: 2, Bookid: 'test-book' }, 'original plan'))
    initGit()
    const input = { path: relative, expectedHash: documentHash(text), body: 'Author planning', provenance, operationId }
    const saved = saveAuthorDocument(root, input)
    expect(saved.commit?.ok).toBe(true)
    expect(git('log', '-1', '--format=%s')).toMatch(/^fix:/)
    const head = git('rev-parse', 'HEAD')
    expect(saveAuthorDocument(root, input).version).toBe(3)
    expect(git('rev-parse', 'HEAD')).toBe(head)
  })

  it('If the submission fails, there will still be saved results. You can resubmit without rewriting the text.', () => {
    const relative = 'outline/skeleton.md'
    const text = put(relative, serializeDocument({ Version: 1 }, 'original plan'))
    const input = { path: relative, expectedHash: documentHash(text), body: 'Author planning', provenance, operationId }
    const saved = saveAuthorDocument(root, input)
    expect(saved.changed).toBe(true)
    expect(saved.commit?.ok).toBe(false)
    initGit()
    expect(saveAuthorDocument(root, input).commit?.ok).toBe(true)
    expect(saveAuthorDocument(root, input).version).toBe(2)
  })

  it('Shared data only saves the main text and does not generate bookstore versions or submissions. Notes can be cleared', () => {
    const text = put('knowledge base/Notes.txt', 'original note\n')
    const saved = saveAuthorDocument(root, { path: 'knowledge base/Notes.txt', expectedHash: documentHash(text), body: '', shared: true, provenance, operationId })
    expect(saved.commit).toBeUndefined()
    expect(saved.version).toBeNull()
    expect(fs.readFileSync(path.join(root, saved.path), 'utf8')).toBe('\n')
    const memory = put('author memory/Suggested way.md', serializeDocument({ Name_2: 'Suggested way', Class: 'dialogue', ScopeOfApplication: 'Author', GenerateModule: 'model' }, 'Give options first.'))
    const edited = saveAuthorDocument(root, { path: 'author memory/Suggested way.md', expectedHash: documentHash(memory), body: 'Give clear advice first.', shared: true, provenance, operationId: `${operationId}-memory` })
    const parsed = parseDocument(fs.readFileSync(path.join(root, edited.path), 'utf8'))
    expect(parsed.ok && parsed.data.fields).toMatchObject({ Name_2: 'Suggested way', ScopeOfApplication: 'Author', GenerateModule: 'AuthorSHandModification' })
    expect(edited.commit).toBeUndefined()
  })
})
