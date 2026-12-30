/**
 * Book warehouse path(Format specification §2)with path whitelist(mechanism B2).
 *
 * Specification is law:The directory tree starts with docs/book-format.md as the only basis;
 * Enter path fields(Chapter name,Item name)Always whitelist verification,guard againstpathInject.
 */

export interface RepoPaths {
  readonly root: string
}

export const LEDGER_KINDS = ['StoryLine', 'CharacterArc', 'Commitment', 'Clues'] as const
export const LEDGER_NAMES = [...LEDGER_KINDS, 'Timeline'] as const
export const MEMORY_KINDS = ['style of writing', 'decision making', 'dialogue', 'inspiration'] as const
export type LedgerName = (typeof LEDGER_NAMES)[number]
export type MemoryKind = (typeof MEMORY_KINDS)[number]

/** English volume number mapping(Global unique constant;The ledger interval is shared with volume layout and volume line analysis.,Task21 B2). */
export const CN_NUMERAL: Readonly<Record<string, number>> = {
  One: 1, Two_2: 2, Two: 2, Three: 3, Four: 4, Five: 5, Six: 6, Seven: 7, Eight: 8, Nine: 9, Ten: 10,
}

/** Directory tree constants(Format specification §2.1). */
export const LAYOUT = {
  Contract: 'work contract',
  Conception: 'Conception',
  Outline_2: 'outline',
  VolumePlanning: (Volume: number) => `outline/Volume planning/volume${pad(Volume)}`,
  WorldBook: 'world book',
  Finalize: (Volume: number) => `Finalize/volume${pad(Volume)}`,
  Ledger: 'ledger',
  BookMemory: 'book memory',
  DraftArea: 'Draft area',
} as const

/** Draft area subdirectory(Format specification §9.1,Seven items can be discarded). */
export const DRAFT_DIRS = [
  'Chapter details', 'draft', 'Material package', 'review', 'Final preparation', 'batch', 'proposal',
] as const

export function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** Chapter number four digits(Format specification §2.2). */
export function chapterNo(n: number): string {
  return String(n).padStart(4, '0')
}

export function normalizeChapterName(name: string): string {
  return name.replace(/\(/g, '(').replace(/\)/g, ')').replace(/\s+/g, '')
}

/** Windows reserved name(View without extension). */
const RESERVED = new Set([
  'CON', 'PRN', 'AUX', 'NUL',
  ...Array.from({ length: 1 }, () => '').slice(0, 0),
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((i) => [`COM${i}`, `LPT${i}`]),
])

/** Path segment whitelist verification(mechanism B2):illegalcharacter,reserved name,longdegree,start and endemptywhite. */
export function validateSegment(name: string): ReadonlyArray<string> {
  const problems: string[] = []
  if (name !== name.trim()) problems.push('Includes leading and trailing spaces')
  if (name.length === 0) problems.push('is empty')
  if (name.length > 100) problems.push('exceed 100 character')
  if (/[\x00-\x1f<>:"/\\|?*]/.test(name)) problems.push('Contains illegal characters(control character or <>:"/\\|?*)')
  if (name === '.' || name === '..') problems.push('Reserve segments for paths')
  if (RESERVED.has(name.toUpperCase())) problems.push('Reserved name for the system')
  if (/[. ]$/.test(name)) problems.push('End with dot or space(Windows not allowed)')
  return problems
}

/** Assertive check:If it is illegal, an error will be thrown.(Writer entrance unified call). */
export function assertSegment(name: string, field: string): void {
  const problems = validateSegment(name)
  if (problems.length > 0) {
    throw new Error(`Path field "${field}"Illegal:${problems.join(';')}. Please change the name`)
  }
}

/** Common path construction(Relative to Shucanggen,forward slash). */
export const paths = {
  Contract: () => 'work contract/contract.md',
  IdeaSnapshot: () => 'Conception/Idea Snapshot.md',
  StorySkeleton: () => 'outline/Story skeleton.md',
  VolumeLayout: () => 'outline/Volume layout.md',
  Outline: (Volume: number) => `${LAYOUT.VolumePlanning(Volume)}/outline.md`,
  PlanningTimeline: (Volume: number) => `${LAYOUT.VolumePlanning(Volume)}/planning timeline.md`,
  RecentWindow: (Volume: number) => `${LAYOUT.VolumePlanning(Volume)}/recent window.md`,
  ConfirmDetails: (Volume: number, Chapter: number, ChapterName: string) =>
    `${LAYOUT.VolumePlanning(Volume)}/Chapter details/${chapterNo(Chapter)}-${ChapterName}.md`,
  ChapterSummary: (Volume: number, Chapter: number, ChapterName: string) =>
    `${LAYOUT.VolumePlanning(Volume)}/Chapter summary/${chapterNo(Chapter)}-${ChapterName}.md`,
  VolumeSummary: (Volume: number) => `${LAYOUT.VolumePlanning(Volume)}/Volume summary.md`,
  FinalChapter: (Volume: number, Chapter: number, ChapterName: string) =>
    `${LAYOUT.Finalize(Volume)}/${chapterNo(Chapter)}-${ChapterName}.md`,
  Ledger: (Name: LedgerName) => `ledger/${({ StoryLine: 'story line', CharacterArc: 'character arc', Commitment: 'commitment', Clues: 'clues', Timeline: 'timeline' } as const)[Name]}.md`,
  BookMemoryEntries: (Name: string) => `book memory/${Name}.md`,
  BookMemoryIndex: () => 'book memory/Index.md',
  CandidateOutline: (Volume: number, ChapterName: string) => `Draft area/Chapter details/volume${pad(Volume)}-${ChapterName}.md`,
  MaterialPackageCatalog: (Volume: number, ChapterName: string) => `Draft area/Material package/volume${pad(Volume)}-${ChapterName}`,
  DraftDirectory: (Volume: number, ChapterName: string) => `Draft area/draft/volume${pad(Volume)}-${ChapterName}`,
  PendingPackageCatalog: (Volume: number, ChapterName: string) => `Draft area/Final preparation/volume${pad(Volume)}-${ChapterName}`,
  AuditRecords: (Volume: number, ChapterName: string) => `Draft area/review/volume${pad(Volume)}-${ChapterName}.json`,
} as const
