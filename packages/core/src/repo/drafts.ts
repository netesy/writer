/**
 * Draft area draft enumeration(Format specification §9.1):manuscriptN.md + role/selected.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { parseDocument, serializeDocument } from './frontmatter'
import { writeFileAtomic } from './atomic'
import { extractVersionFields } from '../provenance'
import { paths } from './paths'
import type { ChapterKey } from '../derive/scan'
import { bookWriter } from './atomic'

/** draft frontmatter Field order(Format specification §9.1 draft agreement)--writing/polish/Revise the manuscriptshareoneportion. */
export const DraftFieldOrder = [
  'Identity', 'Version', 'ParentVersion', 'GenerateModule', 'SourceSnapshot', 'Role', 'Selected', 'FidelityRisk',
] as const

export interface DraftFile {
  readonly file: string
  readonly relPath: string
  readonly Role: string | null
  readonly Selected: boolean
  readonly Version: number | null
  readonly body: string
  readonly text: string
}

function readText(root: string, rel: string): string | null {
  try {
    return fs.readFileSync(path.join(root, rel), 'utf-8')
  } catch {
    return null
  }
}

/** Compare filenames using the host's case policy without changing their identity. */
function filenameCase(value: string): string {
  return process.platform === 'win32' ? value.toLowerCase() : value
}

export function isDraftMarkdownFile(file: string): boolean {
  return filenameCase(file).endsWith('.md')
}

export function isNumberedDraftPath(relative: string): boolean {
  return /^Draft area\/draft\/[^/]+\/manuscript\d+\.md$/.test(filenameCase(relative.replace(/\\/g, '/')))
}

export function draftFidelityRisks(fields: Readonly<Record<string, unknown>>): string[] {
  const risks = fields['FidelityRisk']
  return (Array.isArray(risks) ? risks : risks == null ? [] : [risks]).map(String).filter(value => value.trim())
}

export function listChapterDrafts(bookRoot: string, key: Pick<ChapterKey, 'Volume' | 'ChapterName'>): readonly DraftFile[] {
  const dir = paths.DraftDirectory(key.Volume, key.ChapterName)
  const abs = path.join(bookRoot, dir)
  if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) return []
  return fs.readdirSync(abs).filter(isDraftMarkdownFile).sort((a, b) => a.localeCompare(b, 'zh')).flatMap((file) => {
    const relPath = path.posix.join(dir, file)
    const text = readText(bookRoot, relPath)
    if (text === null) return []
    const doc = parseDocument(text)
    const fields = doc.ok ? doc.data.fields : {}
    return [{
      file,
      relPath,
      Role: typeof fields['Role'] === 'string' ? fields['Role'] : null,
      Selected: fields['Selected'] === true,
      Version: extractVersionFields(fields).Version,
      body: doc.ok ? doc.data.body : text,
      text,
    }]
  })
}

/** Return to the only manuscript to be reviewed;No draft or multiple drafts will be returned null,callSquareMustcombine count givenclearrejectReason. */
export function findPendingReviewDraft(bookRoot: string, key: Pick<ChapterKey, 'Volume' | 'ChapterName'>): DraftFile | null {
  const pending = listChapterDrafts(bookRoot, key).filter((d) => d.Role === 'ManuscriptToBeReviewed')
  return pending.length === 1 ? pending[0]! : null
}

export function countPendingReviewDrafts(bookRoot: string, key: Pick<ChapterKey, 'Volume' | 'ChapterName'>): number {
  return listChapterDrafts(bookRoot, key).filter((d) => d.Role === 'ManuscriptToBeReviewed').length
}

function draftNo(file: string): number {
  const m = /^manuscript(\d+)\.md$/.exec(filenameCase(file))
  return m === null ? 0 : Number(m[1])
}

/** The file name of the next draft(manuscriptN+1.md);Unable to parse the numbered file button 0 plan. */
export function nextDraftFileName(bookRoot: string, key: Pick<ChapterKey, 'Volume' | 'ChapterName'>): string {
  const nos = listChapterDrafts(bookRoot, key).map((d) => draftNo(d.file))
  return `manuscript${nos.length === 0 ? 1 : Math.max(...nos) + 1}.md`
}

/**
 * downgrade keepRelPath All manuscripts awaiting review except `draft` and clear `selected`.
 *
 * The only thing in the manuscript to be reviewed is the derivation table row 6 premise(Format specification §8):Existing two copies at the same time will return the polishing position and deadlock,
 * Therefore, any way to produce a new manuscript to be reviewed(polish/Revise the manuscript)This function must be called first,andDowngraded beforewritenew manuscript.
 */
export function prepareDraftDemotions(
  bookRoot: string,
  key: Pick<ChapterKey, 'Volume' | 'ChapterName'>,
  keepRelPath: string,
): readonly { relPath: string; content: string }[] {
  const demoted: { relPath: string; content: string }[] = []
  for (const draft of listChapterDrafts(bookRoot, key)) {
    if (draft.relPath === keepRelPath) continue
    const wasPending = draft.Role === 'ManuscriptToBeReviewed'
    if (!wasPending && !draft.Selected) continue
    const doc = parseDocument(draft.text)
    if (!doc.ok) continue
    const fields = { ...doc.data.fields, ...(wasPending ? { Role: 'Draft' } : {}), Selected: false }
    demoted.push({ relPath: draft.relPath, content: serializeDocument(fields, doc.data.body, DraftFieldOrder) })
  }
  return demoted
}

export const demoteOtherPendingDrafts = bookWriter((root: string, key: Pick<ChapterKey, 'Volume' | 'ChapterName'>, keepRelPath: string): readonly string[] => {
  const ops = prepareDraftDemotions(root, key, keepRelPath)
  for (const op of ops) writeFileAtomic(root, op.relPath, op.content)
  return ops.map(op => op.relPath)
})

/** Candidate fact segment title(Must be a whole line,SameprefixlongTitleSuch as「supplement"Belongs to the main text). */
export const CANDIDATE_HEADING = '## draft candidate facts'

/**
 * Unpack candidate fact segments:Text(without title)with candidate rows(remove column character).
 * Candidate row format `- Category:content`(fiveclassprefixsee<Text drafting>),For sorting by precipitated sub-agents,NotmachineVerify.
 */
export function splitCandidateFacts(body: string): { prose: string; facts: string[] } {
  const norm = body.replace(/\r\n/g, '\n')
  // Must be the entire line title:「## Draft Candidate Facts Supplement” ofclassofSameprefixTitleBelongs to the main text
  const heading = new RegExp(`(^|\\n)${CANDIDATE_HEADING}[ \\t]*(?=\\n|$)`)
  const match = heading.exec(norm)
  if (match === null) return { prose: norm.trim(), facts: [] }
  const cut = match.index + match[1]!.length
  const prose = norm.slice(0, cut).trim()
  const rest = norm.slice(cut + match[0].length - match[1]!.length).replace(/^\n+/, '')
  const facts = rest.split('\n').map((l) => l.replace(/^\s*[-*]\s+/, '').trim()).filter((s) => s !== '')
  return { prose, facts }
}

/** Deterministic counts shared by review and finalization. */
export interface ProseTextCounts {
  readonly NumberOfCharacters: number
  readonly NumberOfNonWhitespaceCharacters: number
  readonly NumberOfEnglishCharacters: number
}

/** Input is a parsed document body. Keep chapter headings; exclude candidate facts. */
export function countProseText(body: string): ProseTextCounts {
  const prose = splitCandidateFacts(body).prose
  return {
    NumberOfCharacters: Array.from(prose).length,
    NumberOfNonWhitespaceCharacters: Array.from(prose.replace(/\s/gu, '')).length,
    NumberOfEnglishCharacters: (prose.match(/[A-Za-z]/g) ?? []).length,
  }
}

/** Combine the main text and candidate facts into a draft body. */
export function composeBody(prose: string, facts: readonly string[]): string {
  const p = prose.replace(/\r\n/g, '\n').replace(/\n+$/, '')
  if (facts.length === 0) return p
  return `${p}\n\n${CANDIDATE_HEADING}\n\n${facts.map((f) => `- ${f}`).join('\n')}`
}
