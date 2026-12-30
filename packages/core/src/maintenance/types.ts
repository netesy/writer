import type { BookFormatVersionResult } from '../repo/book-format'
import type { DocumentUnitId } from '../repo/document-types'

export interface MaintenanceIssue {
  readonly Code: string
  readonly Path: string
  readonly Description_2: string
  readonly Field?: string
  readonly OK?: number
  readonly SourceForm?: string
}

/** Collapse exact duplicates only; different lines, fields and explanations remain visible. */
export function uniqueMaintenanceIssues(issues: readonly MaintenanceIssue[]): MaintenanceIssue[] {
  const seen = new Set<string>()
  return issues.filter(issue => {
    const key = JSON.stringify([issue.Code, issue.Path, issue.Description_2, issue.Field, issue.OK, issue.SourceForm])
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export interface MaintenanceSnapshot {
  readonly StartTime: string
  readonly EndTime: string
  readonly Fingerprint: string
  readonly Stable: boolean
  readonly NumberOfFiles: number
  readonly NumberOfDirectories: number
  readonly Change: readonly string[]
}

export interface DocumentInspection {
  readonly Path: string
  readonly DocumentType: readonly DocumentUnitId[]
  readonly Check: readonly string[]
  readonly Result: 'checked' | 'Failed' | 'partial inspection'
  readonly Description_2?: string
}

export interface UncheckedDocument {
  readonly Path: string
  readonly DocumentType: readonly DocumentUnitId[]
  readonly Reason: string
}

export interface DocumentTypeCoverage {
  readonly No: DocumentUnitId
  readonly Name_2: string
  readonly Ability: 'structural inspection' | 'Partial structural inspection' | 'Not supported' | 'common grammar'
  readonly Check: readonly string[]
  readonly NumberOfFiles: number
}

export interface BookInspection {
  readonly Status: 'checked' | 'partial failure'
  readonly Conclusion: 'No known issues found' | 'Need processing' | 'Not supported' | 'Unable to verify'
  readonly BookstoreFormat: BookFormatVersionResult
  readonly RuleVersion: number
  readonly InspectionScope: readonly DocumentInspection[]
  readonly UncheckedRange: readonly UncheckedDocument[]
  readonly TypeCoverage: readonly DocumentTypeCoverage[]
  readonly Question: readonly MaintenanceIssue[]
  /** Informational evidence; these entries do not block inspection. */
  readonly Tips?: readonly MaintenanceIssue[]
  readonly Snapshot: MaintenanceSnapshot
}
