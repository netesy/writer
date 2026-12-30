import { createHash } from 'node:crypto'
import { checkChapterLength, type ChapterLengthCheck, type ChapterLengthPolicy } from '../design/chapter-length'
import { parseDocument } from './frontmatter'
import { countProseText, type ProseTextCounts } from './drafts'

export interface DraftLengthTarget {
  readonly Manuscript: string
  readonly TextStage: 'drafting temporary' | 'draft document'
}

export interface DraftIdentityCheck {
  readonly Range: 'Format and Table of Contents'
  readonly Status: 'Pass' | 'Need to check'
  readonly Question: readonly string[]
}

/** A saved snapshot can check the shape and directory, not prove a chapter number's source. */
function checkDraftIdentity(relative: string, value: unknown): DraftIdentityCheck {
  const problems: string[] = []
  if (value === undefined) problems.push('The complete manuscript lacks identification objects, please check according to the volume, chapter and chapter names specified this time.')
  else if (value === null || typeof value !== 'object' || Array.isArray(value)) problems.push('The identity must be an object containing volume, chapter, and chapter name. Strings or other values cannot be used.')
  else {
    const identity = value as Record<string, unknown>
    for (const name of ['Volume', 'Chapter']) {
      const number = identity[name]
      if (typeof number !== 'number' || !Number.isSafeInteger(number) || number <= 0) problems.push(`in identity${name}It must be a positive integer that has been clarified this time and cannot be calculated using the manuscript version.`)
    }
    const title = identity['ChapterName']
    if (typeof title !== 'string' || !title.trim() || /[\r\n]/.test(title)) problems.push('The chapter name in the identity must be a non-empty single line of text.')
    const scope = /^Draft area\/draft\/volume(\d+)-([^/]+)\//.exec(relative)
    if (scope && (identity['Volume'] !== Number(scope[1]) || title !== scope[2])) problems.push('The volume or chapter name in the identity is inconsistent with the draft table of contents. Please return it to the master to check the source.')
  }
  return { Range: 'Format and Table of Contents', Status: problems.length ? 'Need to check' : 'Pass', Question: problems }
}

/** Only numbered drafts and their optional non-Markdown work-in-progress files. */
export function draftLengthTarget(relative: string): DraftLengthTarget | undefined {
  const normalized = relative.replace(/\\/g, '/')
  if (normalized.split('/').some(part => part === '.' || part === '..')) return undefined
  const match = /^Draft area\/draft\/volume\d+-[^/]+\/manuscript\d+(\.md|\.Under drafting\.txt)$/i.exec(normalized)
  if (!match) return undefined
  return { Manuscript: normalized, TextStage: match[1] === '.md' ? 'draft document' : 'drafting temporary' }
}

export type DraftLengthFeedback = DraftLengthTarget & (
  | { readonly StatisticalStatus: 'Not verified'; readonly Reason: string }
  | {
    readonly StatisticalStatus: 'Already counted'
    readonly TextStatistics: ProseTextCounts & {
      readonly Version: number | null
      readonly SaveTextHash: string
      readonly StatisticalCaliber: string
    }
    readonly SpaceAgreement: ChapterLengthPolicy
    readonly LengthCheck?: ChapterLengthCheck
    readonly IdentityCheck?: DraftIdentityCheck
    /** Signed remainders; negative values mean the saved text is already over. */
    readonly TheNumberOfRemainingEnglishCharactersFromTheTarget?: number
    readonly NumberOfRemainingEnglishCharactersBeforeTheUpperLimit?: number
  }
)

/** Count a supplied complete snapshot; callers choose native after or a fresh read. */
export function draftLengthFeedback(
  target: DraftLengthTarget,
  text: string | undefined,
  policy: ChapterLengthPolicy,
): DraftLengthFeedback {
  if (text === undefined) return { ...target, StatisticalStatus: 'Not verified', Reason: 'Native tool does not provide complete saving of text' }
  const doc = parseDocument(text)
  if (!doc.ok) return { ...target, StatisticalStatus: 'Not verified', Reason: 'save text frontmatter Unable to parse' }
  const counts = countProseText(doc.data.body)
  const version = doc.data.fields['Version']
  return {
    ...target,
    StatisticalStatus: 'Already counted',
    TextStatistics: {
      ...counts,
      Version: typeof version === 'number' && Number.isSafeInteger(version) && version > 0 ? version : null,
      SaveTextHash: createHash('sha256').update(text).digest('hex'),
      StatisticalCaliber: 'TextContainsChapter title,Does not contain frontmatter and draft candidate facts.Number of English charactersJust count Unicode Han;Number of charactersContainsmarkpointandemptywhite,Number of non-whitespace charactersonlyCullemptywhite.',
    },
    SpaceAgreement: policy,
    ...(target.TextStage === 'draft document' ? {
      LengthCheck: checkChapterLength(policy, counts.NumberOfEnglishCharacters),
      IdentityCheck: checkDraftIdentity(target.Manuscript, doc.data.fields['Identity']),
    } : {}),
    ...(policy.Status === 'configured' ? {
      TheNumberOfRemainingEnglishCharactersFromTheTarget: policy.Range.TargetNumberOfEnglishCharacters - counts.NumberOfEnglishCharacters,
      NumberOfRemainingEnglishCharactersBeforeTheUpperLimit: policy.Range.MaximumNumberOfEnglishCharacters - counts.NumberOfEnglishCharacters,
    } : {}),
  }
}
