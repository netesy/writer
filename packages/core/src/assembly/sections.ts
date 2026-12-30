/**
 * Ten-section fixed structure of material package(Format specification §9.2).
 */

export const TenSectionsOfMaterialPackage = [
  'TasksAndConfirmationDetailsOfThisChapter',
  'CompletionConditionsForHardConstrainedRestrictedAreas',
  'CurrentFactsAndContinuity',
  'People, relationships, places, organizations, rules, objects',
  'TimeLocationAndInformationBoundaries',
  'StoryLinePromiseClues',
  'RecentTextConnection',
  'Writing style [entry slicing]',
  'TentativeAndWarning',
  'SourceAndVersionList',
] as const

export type MaterialPackageSegmentName = (typeof TenSectionsOfMaterialPackage)[number]

export type MaterialPackageStatus = 'Assembling' | 'Duan Qibei' | 'Duan Youque' | 'There is conflict' | 'Expired' | 'Consumed'

export interface SectionRecord {
  readonly Segment: MaterialPackageSegmentName
  readonly Source_2: readonly string[]
  readonly Version: string
  readonly ReasonForSelection: string
  readonly Integrity: 'complete' | 'incomplete' | 'Empty'
  /** Number of paragraph text(code point);ten sectionsfullremember. */
  readonly WordCount: number
}

export interface SupplementSource {
  readonly Domain: 'book' | 'study room'
  readonly Path: string
  readonly SetOff?: number
  readonly FinalTrip?: number
  /** Preview supplies this; saving a new snapshot requires the same source bytes. */
  readonly ReadHash?: string
}

export type SupplementEdit =
  | { readonly Operation: 'Remove'; readonly No: string }
  | { readonly Operation: 'settings'; readonly No: string; readonly Title: string; readonly Reason_2: string; readonly Nature: 'OriginalText' | 'Suggestions'; readonly Source_2: SupplementSource; readonly Purpose?: 'References to this chapter\'s outline' }

export interface SupplementRecord extends Omit<SectionRecord, 'Segment'> {
  readonly Type: 'Supplement'
  readonly Segment: string
  readonly No: string
  /** Relative to this chapter's material package, always supplement/<No.>.md. */
  readonly File: string
  readonly ContentHash: string
  readonly Nature: 'OriginalText' | 'Suggestions'
  readonly Purpose?: 'References to this chapter\'s outline'
  readonly ApplicableChapterUpperLimit: number
  readonly SourceSnapshot: SupplementSource & { readonly SetOff: number; readonly FinalTrip: number; readonly ReadHash: string }
}

export type MaterialSectionRecord = SectionRecord | SupplementRecord

export function sectionFileName(index: number, name: MaterialPackageSegmentName): string {
  const nn = String(index + 1).padStart(2, '0')
  return `${nn}-${name}.md`
}
