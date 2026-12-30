/**
 * Incident and recovery(Plug-in specifications §4.1/§8):restoreonlyfrombook warehouseDerivation,not dependent onsessionmemory.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { deriveChapterFacts, type ChapterDerivation } from '../derive/derive'
import { listChapters, scanChapter, type ChapterFacts, type ChapterKey } from '../derive/scan'
import { loadMaterialPackage } from '../assembly/read'
import { paths } from '../repo/paths'
import { queryLedger, queryMemory, reconcileLedger, type LedgerQueryResult, type LedgerReconciliationResult, type MemoryQueryResult } from '../ledger'

export interface ResumeSnapshot {
  readonly key: ChapterKey
  readonly facts: ChapterFacts
  readonly derived: ChapterDerivation
  readonly ledger: LedgerQueryResult
  readonly memory: MemoryQueryResult
  readonly reconciliation: LedgerReconciliationResult
  readonly statusCard: string
  readonly injection: {
    readonly CurrentSituation: string
    readonly DetailedOutline: string
    readonly MaterialSection: Readonly<Record<string, string>>
  }
}

function read(root: string, rel: string): string {
  try { return fs.readFileSync(path.join(root, rel), 'utf8') } catch { return '' }
}

function advice(Link: string): string {
  const map: Partial<Record<string, string>> = {
    'Chapter details(To be positioned)': 'First select or add tasks in this chapter from the recent window.',
    'Chapter details(To be confirmed)': 'Complete the positioning paragraph and outline paragraph and submit to the author for confirmation.',
    'Writing preparation': 'Assemble and check the material package for this chapter to confirm that the status is complete.',
    'writing': 'Only consume the confirmed detailed outline and paragraph-complete material package to generate a draft in the draft area.',
    'Polish': 'Run the polish pass and complete the fidelity check.',
    'Review': 'Execute the audit plan to ensure that each discovery item has a disposition status.',
    'Revise the manuscript': 'Dispose of items found in audits and review hard constraints.',
    'Final draft preparation and precipitation': 'Complete the seven pending packages and report the discrepancies in the reconciliation.',
    'Author\'s final verdict': 'Await author approval or return pending manuscript package.',
    'FinalizedAndArchived': 'Atomic write and commit by manifest ch:.',
    'Complete': 'This chapter has been completed. You can proceed to the next chapter from the current situation.',
  }
  return map[Link] ?? 'Continue according to the current node contract.'
}

interface BookStatus {
  readonly ledger: LedgerQueryResult
  readonly memory: MemoryQueryResult
  readonly reconciliation: LedgerReconciliationResult
  readonly lines: readonly string[]
}

function degraded(kind: 'missing' | 'parse-error', available: number): string {
  if (kind === 'parse-error') return available > 0 ? 'Partial parsing failed' : 'Parsing failed'
  return available > 0 ? 'Partially missing' : 'not initialized'
}

function bookStatus(bookRoot: string, volume: number): BookStatus {
  const ledger = queryLedger(bookRoot)
  const memory = queryMemory(bookRoot)
  const reconciliation = reconcileLedger(bookRoot, volume, ledger)
  const ledgerLine = ledger.ok
    ? `Ledger:${ledger.entries.length} Article`
    : `Ledger:${degraded(ledger.kind, ledger.entries.length)}(${ledger.entries.length} ArticleAvailable)`
  const memoryLine = memory.ok
    ? `book memory:${memory.entries.length} Article`
    : `book memory:${degraded(memory.kind, memory.entries.length)}(${memory.entries.length} ArticleAvailable)`
  const reconcileLine = reconciliation.ok
    ? `Plan reconciliation:${reconciliation.report.Status}(match${reconciliation.report.Matched.length}, to be cashed${reconciliation.report.ThePlanDidNotMaterialize.length}, not planned${reconciliation.report.TheFactIsNotPlanned.length}, to be verified${reconciliation.report.ChapterLevelToBeVerified.length + (reconciliation.report.SuspectedSpaceOccupancyAwaitsVerification?.length ?? 0)})`
    : `Plan reconciliation:${reconciliation.kind === 'missing' ? 'Data is not initialized' : 'ParsingFailed'}`
  return { ledger, memory, reconciliation, lines: [ledgerLine, memoryLine, reconcileLine] }
}

function renderStatusCardFrom(key: ChapterKey, derived: ChapterDerivation, status: BookStatus): string {
  const marker = derived.OverlayMark.length === 0 ? 'None' : derived.OverlayMark.join(',')
  return [
    `Current situation|Volume${String(key.Volume).padStart(2, '0')} No.${String(key.Chapter).padStart(4, '0')}Chapter ${key.ChapterName}`,
    `Suggestions:${derived.Suggestions.Link}(§8 No.${derived.Suggestions.row}OK; suggestions are for reference only, judgment belongs to the master)`,
    `Review mark:${marker}`,
    ...status.lines,
    `Next step:${advice(derived.Suggestions.Link)}`,
  ].join('\n')
}

export function renderStatusCard(bookRoot: string, key: ChapterKey): string {
  const facts = scanChapter(bookRoot, key)
  const derived = deriveChapterFacts(facts)
  const status = bookStatus(bookRoot, key.Volume)
  return renderStatusCardFrom(key, derived, status)
}

function rebuildResumeWithStatus(bookRoot: string, key: ChapterKey, status: BookStatus): ResumeSnapshot {
  const facts = scanChapter(bookRoot, key)
  const derived = deriveChapterFacts(facts)
  const statusCard = renderStatusCardFrom(key, derived, status)
  const confirmedRel = paths.ConfirmDetails(key.Volume, key.Chapter, key.ChapterName)
  const MaterialSection = loadMaterialPackage(bookRoot, key).Segment
  return {
    key,
    facts,
    derived,
    ledger: status.ledger,
    memory: status.memory,
    reconciliation: status.reconciliation,
    statusCard,
    injection: { CurrentSituation: statusCard, DetailedOutline: read(bookRoot, confirmedRel), MaterialSection },
  }
}

export function rebuildResume(bookRoot: string, key: ChapterKey): ResumeSnapshot {
  return rebuildResumeWithStatus(bookRoot, key, bookStatus(bookRoot, key.Volume))
}

/** new sessionentrance:ColumnoutYesrestoreChapter,callSquareNoneedsaveanysessionStatus. */
export function listResumable(bookRoot: string): ReadonlyArray<ResumeSnapshot> {
  const keys = listChapters(bookRoot)
  const statuses = new Map<number, BookStatus>()
  return keys.map((key) => {
    let status = statuses.get(key.Volume)
    if (status === undefined) {
      status = bookStatus(bookRoot, key.Volume)
      statuses.set(key.Volume, status)
    }
    return rebuildResumeWithStatus(bookRoot, key, status)
  })
}
