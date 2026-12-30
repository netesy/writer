/**
 * Empty candidate template for chapter details(Format specification §3.3):Positioning segment fixed section + oneemptynarrative unit.
 */

export const LocateSectionSection = [
  'Source fields and merge relationships',
  'Chapter function',
  'perspective and focus',
  'Space-time anchoring',
  'start and end boundaries',
  'Storyline and Commitment Distribution',
  'InformationBoundary',
  'Mood and Rhythm Targets',
  'Precondition check results',
] as const

export const UnitField = [
  'Target',
  'Characters',
  'TimeAndSpace',
  'action/conflict',
  'Information disclosure',
  'status change',
] as const

export type LocateSegmentName = (typeof LocateSectionSection)[number]
export type UnitFieldName = (typeof UnitField)[number]

/** Empty candidate text:Positioning segment nine sections + An empty unit in the detail section,NosendMingplot. */
export function emptyCandidateBody(): string {
  const lines: string[] = ['# Chapter details', '', '## positioning segment', '']
  for (const name of LocateSectionSection) {
    lines.push(`### ${name}`, '', '')
  }
  lines.push('## Detailed outline section', '', '### unit 1', '')
  for (const field of UnitField) {
    lines.push(`- ${field}:`, '')
  }
  return `${lines.join('\n').replace(/\n+$/, '')}\n`
}
