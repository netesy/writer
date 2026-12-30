/**
 * Read-only history of World Book entries(Format specification §3.4):File header and new first paragraph,And precipitation added chapter by chapter
 * `### facts@No.NNNNChapter` segment.Only recognizefactsTitle;fenceinSameshapeOKBelongs to the main text.NorewriteOriginal text.
 */

import { parseDocument, type ReadResult } from '../repo/frontmatter'

export interface WorldbookFactAppend {
  /** Chapter number recorded when appending,not equal torelationshiporStatusofEffective seal. */
  readonly Chapter: number
  /** The source of the line below the title;Original textNowriteruleDefault. */
  readonly Source_2?: string
  /** without titlewithSourceOK. */
  readonly Text_2: string
  /** The line number of the title in the original file(from 1 from,Contains file header). */
  readonly LineNumber: number
}

export interface WorldbookHistory {
  readonly Field: Readonly<Record<string, unknown>>
  /** first onefactsTitleofbeforethe text of. */
  readonly FirstParagraph: string
  readonly Append: readonly WorldbookFactAppend[]
  /** A later fact append would remain inside this fence; readers keep the original content. */
  readonly UnclosedFence?: true
}

const FACT_HEADING = /^###\s+facts@No\.\s*(\d{1,4})\s*Chapter\s*$/
const SOURCE_LINE = /^Source[::]\s*(.*?)\s*$/

export function parseWorldbookHistory(text: string): ReadResult<WorldbookHistory> {
  const doc = parseDocument(text)
  if (!doc.ok) return doc
  const normalized = text.replace(/\r\n/g, '\n')
  // The main text is the suffix of the full text after line breaks and normalization.,Filefirst accountofOKnumberJustYesLine numberoffset.
  const offset = normalized.slice(0, normalized.length - doc.data.body.length).split('\n').length - 1
  const head: string[] = []
  const appends: { Chapter: number; LineNumber: number; lines: string[] }[] = []
  let fence: { char: string; length: number } | undefined
  for (const [index, line] of doc.data.body.split('\n').entries()) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
    if (fence) {
      if (marker && marker[1]![0] === fence.char && marker[1]!.length >= fence.length && marker[2]!.trim() === '') fence = undefined
    } else if (marker) {
      fence = { char: marker[1]![0]!, length: marker[1]!.length }
    } else {
      const heading = FACT_HEADING.exec(line.trim())
      if (heading) {
        appends.push({ Chapter: Number(heading[1]), LineNumber: offset + index + 1, lines: [] })
        continue
      }
    }
    const target = appends.at(-1)?.lines ?? head
    target.push(line)
  }
  return {
    ok: true,
    data: {
      Field: doc.data.fields,
      FirstParagraph: head.join('\n').trim(),
      Append: appends.map(({ Chapter, LineNumber, lines }) => {
        const source = SOURCE_LINE.exec(lines[0]?.trim() ?? '')
        return { Chapter, ...(source ? { Source_2: source[1]! } : {}), Text_2: (source ? lines.slice(1) : lines).join('\n').trim(), LineNumber }
      }),
      ...(fence ? { UnclosedFence: true as const } : {}),
    },
  }
}
