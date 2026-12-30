/** Shared, read-only structural evidence for design advice and progress rendering. */
export interface DesignContentPart {
  readonly Name_2: string
  readonly Status?: string
  readonly ToBeReplenished: readonly string[]
  readonly ThereIsContent: boolean
}

function withoutComments(text: string): string {
  return text.replace(/<!--[\s\S]*?(?:-->|$)/g, comment => comment.replace(/[^\r\n]/g, ''))
}

/** Presence only, not a judgement of literary quality. */
export function hasDesignContent(text: string): boolean {
  return withoutComments(text).split(/\r?\n/).some(line => {
    const value = line.trim()
    if (!value || /^#{1,6}\s|^To be (?:replenished|added)[::]|^[-*_]{3,}$|^```/.test(value)) return false
    if (/^(?:[-*]\s*)?[[((](?:Leave blank|LeaveBlank|Tentative|Confirmed|To be replenished)[〕))]$/.test(value)) return false
    const labeled = /^[-*]\s+(.+?)\s*[[(].+?[〕)]\s*$/.exec(value)
    return labeled === null || /[::]\s*\S/.test(labeled[1]!)
  })
}

export function parseDesignContent(text: string): readonly DesignContentPart[] {
  const lines = withoutComments(text).split(/\r?\n/)
  const parts: Array<{ Name_2: string; Status?: string; line: number; level: number }> = []
  const headings: Array<{ line: number; level: number }> = []
  for (const [line, text] of lines.entries()) {
    const heading = /^\s*(#{1,6})\s+(.+?)\s*$/.exec(text)
    const list = /^\s*-\s+(.+?)\s*[[(]\s*(.+?)\s*[〕)]\s*$/.exec(text)
    const volumeRow = /^\s*-\s+(volume\s*(?:\d+|[One, two, three, four, five, six, seven, eight, ninety taels]+)(?:[·\s::(].*)?)\s*$/i.exec(text)
    if (heading !== null) {
      const labeled = /^(.+?)\s*[[(]\s*(.+?)\s*[〕)]\s*$/.exec(heading[2]!)
      const level = heading[1]!.length
      headings.push({ line, level })
      parts.push({ Name_2: (labeled?.[1] ?? heading[2]!).trim(), ...(labeled ? { Status: labeled[2]!.trim() } : {}), line, level })
    } else if (list !== null) parts.push({ Name_2: list[1]!.trim(), Status: list[2]!.trim(), line, level: Infinity })
    else if (volumeRow !== null) parts.push({ Name_2: volumeRow[1]!.trim(), line, level: Infinity })
  }
  return parts.map((part, index) => {
    const next = parts[index + 1]?.line ?? lines.length
    const headingEnd = headings.find(item => item.line > part.line && item.level <= part.level)?.line ?? lines.length
    const end = part.level === Infinity ? Math.min(next, headingEnd) : headingEnd
    const body = lines.slice(part.line + 1, end).join('\n')
    const ToBeReplenished = lines.slice(part.line + 1, Math.min(next, headingEnd)).filter(line => /^\s*To be (?:replenished|added)[::]/.test(line)).map(line => line.trim().replace(/^To be (?:replenished|added)[::]\s*/, ''))
    const volumeDescription = part.level === Infinity && /^volume\s*(?:\d+|[One, two, three, four, five, six, seven, eight, ninety taels]+)(?=[·\s::(]|$)/i.test(part.Name_2)
      ? part.Name_2.replace(/^volume\s*(?:\d+|[One, two, three, four, five, six, seven, eight, ninety taels]+)/i, '').replace(/^[·\s::]+/, '') : ''
    return { Name_2: part.Name_2, ...(part.Status === undefined ? {} : { Status: part.Status }), ToBeReplenished,
      ThereIsContent: /[::]\s*\S/.test(part.Name_2) || hasDesignContent(volumeDescription) || hasDesignContent(body) }
  })
}
