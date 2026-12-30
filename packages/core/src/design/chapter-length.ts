import { createHash } from 'node:crypto'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { parseDocument } from '../repo/frontmatter'
import { paths } from '../repo/paths'

export interface ChapterLengthRange {
  readonly TargetNumberOfEnglishCharacters: number
  readonly MinimumNumberOfEnglishCharacters: number
  readonly MaximumNumberOfEnglishCharacters: number
}

interface PolicySource { readonly Source_2: string; readonly SourceHash?: string }
export type ChapterLengthPolicy = PolicySource & (
  | { readonly Status: 'Not configured' }
  | { readonly Status: 'Configuration error'; readonly Reason: string }
  | { readonly Status: 'configured' | 'Not confirmed'; readonly Range: ChapterLengthRange }
)

export interface ChapterLengthCheck {
  readonly Agreement: ChapterLengthPolicy
  readonly ActualMeasuredNumberOfEnglishCharacters: number
  readonly Result: 'within range' | 'Too short' | 'Longer' | 'Not configured' | 'Not confirmed' | 'Configuration error'
  /** Distance to the nearest violated boundary; zero inside the inclusive range. */
  readonly Difference?: number
}

const SOURCE = 'work contract/contract.md · Reading experience and emotional commitment / Chapter length'
const KEYS = ['TargetNumberOfEnglishCharacters', 'MinimumNumberOfEnglishCharacters', 'MaximumNumberOfEnglishCharacters'] as const

/** Ignore comments and fenced examples when locating real Markdown headings. */
function visibleLines(body: string): string[] {
  let fence: { mark: string; length: number } | undefined
  return body.replace(/<!--[\s\S]*?(?:-->|$)/g, text => text.replace(/[^\n]/g, '')).split('\n').map(line => {
    const marker = /^\s*(`{3,}|~{3,})/.exec(line)
    if (fence) {
      if (marker && marker[1]![0] === fence.mark && marker[1]!.length >= fence.length) fence = undefined
      return ''
    }
    if (marker) { fence = { mark: marker[1]![0]!, length: marker[1]!.length }; return '' }
    return line
  })
}

/** Parse the one visible subsection; no implicit defaults or natural-language guessing. */
export function parseChapterLength(text: string | null): ChapterLengthPolicy {
  if (text === null) return { Source_2: SOURCE, Status: 'Not configured' }
  const source = { Source_2: SOURCE, SourceHash: createHash('sha256').update(text).digest('hex') }
  const invalid = (Reason: string): ChapterLengthPolicy => ({ ...source, Status: 'Configuration error', Reason })
  const doc = parseDocument(text)
  if (!doc.ok) return invalid(`Contract parsing failed:${doc.detail}`)
  const lines = visibleLines(doc.data.body.replace(/\r\n/g, '\n'))
  const headings = lines.flatMap((line, index) => {
    const h = /^\s*(#{1,6})\s+(.+?)\s*$/.exec(line)
    if (!h) return []
    const labeled = /^(.+?)\s*[[(]([^〕)]+)[〕)]\s*$/.exec(h[2]!)
    return [{ index, level: h[1]!.length, title: (labeled?.[1] ?? h[2]!).trim(), state: labeled?.[2]?.trim() }]
  })
  const normalized = (title: string) => title.replace(/\s+/g, '').toLowerCase()
  const sections = headings.filter(h => normalized(h.title) === 'chapterlength')
  if (sections.length === 0) return { Source_2: SOURCE, Status: 'Not configured' }
  if (sections.length !== 1) return invalid('Chapter length and subsection repetition')
  const section = sections[0]!
  const parent = headings.filter(h => h.index < section.index && h.level <= 2).at(-1)
  if (section.level !== 3 || parent?.level !== 2 || normalized(parent.title) !== 'readingexperienceandemotionalcommitment') return invalid('Chapter length must be in the third-level subsection of reading experience and emotional commitment')
  if (headings.filter(h => h.level === 2 && normalized(h.title) === normalized(parent.title)).length !== 1) return invalid('Reading Experience and Emotional Commitment Division Duplication')
  const end = headings.find(h => h.index > section.index && h.level <= 3)?.index ?? lines.length
  const values: Partial<Record<(typeof KEYS)[number], number>> = {}
  for (const line of lines.slice(section.index + 1, end)) {
    if (!line.trim()) continue
    const field = /^\s*[-*+]\s+(Target number of English characters|Minimum number of English characters|Maximum number of English characters)\s*[::]\s*([0-9]+)\s*$/.exec(line)
    if (!field) return invalid('Chapter length only accepts a list of three positive integers: the target number of English characters, the lower limit of the number of English characters, and the upper limit of the number of English characters.')
    const key = ({ 'Target number of English characters': 'TargetNumberOfEnglishCharacters', 'Minimum number of English characters': 'MinimumNumberOfEnglishCharacters', 'Maximum number of English characters': 'MaximumNumberOfEnglishCharacters' } as const)[field[1] as 'Target number of English characters' | 'Minimum number of English characters' | 'Maximum number of English characters']
    const value = Number(field[2])
    if (values[key] !== undefined) return invalid(`Chapter length field is repeated:${key}`)
    if (!Number.isSafeInteger(value) || value <= 0) return invalid(`ChapterLength${key}Must be a safe positive integer`)
    values[key] = value
  }
  if (KEYS.some(key => values[key] === undefined)) return invalid('The length of the chapter must be filled in at the same time as the target number of English characters, the lower limit of the number of English characters, and the upper limit of the number of English characters.')
  const Range: ChapterLengthRange = { TargetNumberOfEnglishCharacters: values.TargetNumberOfEnglishCharacters!, MinimumNumberOfEnglishCharacters: values.MinimumNumberOfEnglishCharacters!, MaximumNumberOfEnglishCharacters: values.MaximumNumberOfEnglishCharacters! }
  if (Range.MinimumNumberOfEnglishCharacters > Range.TargetNumberOfEnglishCharacters || Range.TargetNumberOfEnglishCharacters > Range.MaximumNumberOfEnglishCharacters) return invalid('Chapter length must meet the minimum limit ≤ target ≤ upper limit')
  return { ...source, Status: parent.state === 'Confirmed' ? 'configured' : 'Not confirmed', Range }
}

export function readChapterLength(root: string): ChapterLengthPolicy {
  try { return parseChapterLength(fs.readFileSync(path.join(root, paths.Contract()), 'utf8')) }
  catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return parseChapterLength(null)
    return { Source_2: SOURCE, Status: 'Configuration error', Reason: `Contract read failed:${(err as NodeJS.ErrnoException).code ?? 'unknown error'}` }
  }
}

/** Old books without the subsection keep their existing review fingerprint. */
export function chapterLengthIdentity(policy: ChapterLengthPolicy): string | undefined {
  return policy.Status === 'Not configured' ? undefined : JSON.stringify(policy)
}

export function checkChapterLength(Agreement: ChapterLengthPolicy, ActualMeasuredNumberOfEnglishCharacters: number): ChapterLengthCheck {
  if (Agreement.Status !== 'configured') return { Agreement, ActualMeasuredNumberOfEnglishCharacters, Result: Agreement.Status }
  const { MinimumNumberOfEnglishCharacters, MaximumNumberOfEnglishCharacters } = Agreement.Range
  if (ActualMeasuredNumberOfEnglishCharacters < MinimumNumberOfEnglishCharacters) return { Agreement, ActualMeasuredNumberOfEnglishCharacters, Result: 'Too short', Difference: MinimumNumberOfEnglishCharacters - ActualMeasuredNumberOfEnglishCharacters }
  if (ActualMeasuredNumberOfEnglishCharacters > MaximumNumberOfEnglishCharacters) return { Agreement, ActualMeasuredNumberOfEnglishCharacters, Result: 'Longer', Difference: ActualMeasuredNumberOfEnglishCharacters - MaximumNumberOfEnglishCharacters }
  return { Agreement, ActualMeasuredNumberOfEnglishCharacters, Result: 'within range', Difference: 0 }
}

export function renderChapterLength(policy: ChapterLengthPolicy): string {
  const lines = ['### contract·Chapter length', `- Source:${policy.Source_2}`, `- Status:${policy.Status}`]
  if ('Range' in policy) lines.push(`- Target number of English characters:${policy.Range.TargetNumberOfEnglishCharacters}`, `- Minimum number of English characters:${policy.Range.MinimumNumberOfEnglishCharacters}`, `- Maximum number of English characters:${policy.Range.MaximumNumberOfEnglishCharacters}`)
  if (policy.SourceHash) lines.push(`- Source hash:${policy.SourceHash}`)
  if (policy.Status === 'Configuration error') lines.push(`- Reason:${policy.Reason}`)
  lines.push('- count:TextEnglish characters,ContainsChapter title,Does not contain frontmatter and draft candidate facts.Not configuredorNot confirmedNoasConfirmedlengthrequest.')
  return lines.join('\n')
}
