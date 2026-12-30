/**
 * proposalwithcompensating eventstaytrace(S4,story-repo-spec §9.5).
 *
 * Countercurrentoflegal container:anynodesendnownotchordrift → Register proposal → impact analysis(script)→ Author's verdict →
 * Not yetFinalizedowntravelSamebatchwholechange(wholebatch design:)/Compensation for traveling downstream to eat books has been finalized(retcon:).
 * File=Author's verdictMaterial,Markdown+frontmatter(FileThat istruth);RegisterYes acquisition,NohangApproval.
 * Judgment record writeback only moves frontmatter `Status` with「record of decision"Festival",The restonewordNomove.
 */

import * as fs from 'node:fs'
import * as nodePath from 'node:path'
import { parseDocument, serializeDocument } from '../repo/frontmatter'
import { writeFileAtomic } from '../repo/atomic'
import { bookWriter } from '../repo/atomic'

export type ProposalDomain = 'Content revision' | 'CompensationForEatingBooks'
export type ProposalType = 'Supplementary design' | 'Modify plan' | 'fact correction' | 'Eat books'
export type ProposalStatus = 'Pending decision' | 'Passed' | 'Dismissed'

export interface ProposalInput {
  readonly Domain: ProposalDomain
  readonly Type: ProposalType
  /** proposalcontentText(changewhat,forwhat,influencenoodlesSummary). */
  readonly Content: string
  /** Source(Such as「No.3Chapter audit findings 2 Article""Author dialogue instructions"). */
  readonly Source_2: string
  /** Affects analysis scriptsoutputSummary(Optional,RegisterafteralsoYessupplement). */
  readonly ImpactAnalysis?: string
  readonly RelatedFindings?: readonly { readonly Volume: number; readonly Chapter: number; readonly ChapterName: string; readonly DiscoveryNumber: string }[]
}

function ProposalCatalog(bookRoot: string): string {
  return nodePath.join(bookRoot, 'Draft area', 'proposal')
}

/**
 * Unified number pool(F2 Repair,2026-09-05):Ordinaryproposal(`NNNN-*.md`)withcompensating event(`compensation-NNNN.md`,
 * Contains old location `Draft area/proposal/compensation-NNNN.md` with new location `Finalize/volumeNN/compensation/compensation-NNNN.md`)shareone
 * monotonic sequence--thisbeforecompensationFileNoaccount,continuoustwicecompensationWillgenerateSame nameFileandCoverold record.
 * Take the maximum value of the whole pool+1;callSquarewritebeforeStillYessaveinSexual intercourseincreaseKeep everything in mind.
 */
export function nextProposalNumber(bookRoot: string): number {
  let max = 0
  const scan = (dir: string): void => {
    try {
      for (const f of fs.readdirSync(dir)) {
        const m1 = /^(\d{4})-/.exec(f)
        if (m1 !== null) { max = Math.max(max, Number(m1[1]!)); continue }
        const m2 = /^compensation-(\d{4})\.md$/.exec(f)
        if (m2 !== null) max = Math.max(max, Number(m2[1]!))
      }
    } catch { /* Directory does not exist=Noneproposal */ }
  }
  scan(ProposalCatalog(bookRoot))
  // A new home for compensation events:Finalize/volumeNN/compensation/(Tracked,Follow retcon: Submit a trace)
  const FinalCatalog = nodePath.join(bookRoot, 'Finalize')
  let Volumes: string[] = []
  try { Volumes = fs.readdirSync(FinalCatalog) } catch { /* No final catalog */ }
  for (const vol of Volumes) {
    if (!/^volume\d+$/.test(vol)) continue
    let names: string[] = []
    try { names = fs.readdirSync(nodePath.join(FinalCatalog, vol, 'Compensation')) } catch { continue }
    for (const f of names) {
      const m = /^compensation-(\d{4})\.md$/.exec(f)
      if (m !== null) max = Math.max(max, Number(m[1]!))
    }
  }
  return max + 1
}

/** The compensation event landing point corresponding to the number(F3 Relocation):Finalize/volume<NN>/compensation/compensation-<NNNN>.md(tracked path). */
function CompensationEventRelativePath(Volume: number, No: string): string {
  return `Finalize/volume${String(Volume).padStart(2, '0')}/compensation/compensation-${No}.md`
}

function pad4(n: number): string {
  return String(n).padStart(4, '0')
}

/** Register proposal(acquisition,NohangApproval).ReturnNo.withrelative path. */
function registerProposalLocked(
  bookRoot: string,
  input: ProposalInput,
): { readonly ok: true; readonly No: string; readonly relPath: string } {
  if (input.RelatedFindings !== undefined && (!Array.isArray(input.RelatedFindings) || input.RelatedFindings.some(item => item === null || typeof item !== 'object'
    || !Number.isSafeInteger(item.Volume) || item.Volume < 1 || !Number.isSafeInteger(item.Chapter) || item.Chapter < 1
    || typeof item.ChapterName !== 'string' || !item.ChapterName.trim() || typeof item.DiscoveryNumber !== 'string' || !item.DiscoveryNumber.trim()))) {
    throw new Error('The associated discovery must contain a valid volume, chapter, chapter name, and discovery number')
  }
  const num = nextProposalNumber(bookRoot)
  const No = pad4(num)
  const relPath = `Draft area/proposal/${No}-${input.Type}.md`
  const fields = {
    No,
    Domain: input.Domain,
    Type: input.Type,
    Status: 'Pending decision' as ProposalStatus,
    Source_2: input.Source_2,
    ...(input.RelatedFindings === undefined ? {} : { RelatedFindings: input.RelatedFindings }),
  }
  const body = [
    input.Content.trim(),
    '',
    '## impact analysis',
    '',
    input.ImpactAnalysis?.trim() || '(To be added: paste after running the impact analysis script)',
    '',
    '## record of decision',
    '',
    '(To be determined by the author)',
    '',
  ].join('\n')
  writeFileAtomic(bookRoot, relPath, serializeDocument(fields, body))
  return { ok: true, No, relPath }
}

export const registerProposal = bookWriter(registerProposalLocked)

/** readreturnproposal(Parsing failedSuch asactual report). */
export function loadProposal(
  bookRoot: string,
  No: string,
): { readonly ok: true; readonly text: string; readonly relPath: string } | { readonly ok: false; readonly reason: string } {
  try {
    const matches = fs.readdirSync(ProposalCatalog(bookRoot)).filter(f => f.startsWith(`${No}-`) && f.endsWith('.md'))
    if (matches.length === 0) return { ok: false, reason: `The proposal does not exist:${No}` }
    if (matches.length !== 1) return { ok: false, reason: `There are multiple documents for the proposal number:${No}. Please check with the author. You cannot choose any one.` }
    const file = matches[0]!
    return { ok: true, text: fs.readFileSync(nodePath.join(ProposalCatalog(bookRoot), file), 'utf-8'), relPath: `Draft area/proposal/${file}` }
  } catch {
    return { ok: false, reason: `The proposal does not exist:${No}` }
  }
}

/** decision write back:onlychange frontmatter `Status` with「record of decision"Festival";The restonewordNomove. */
function resolveProposalLocked(
  bookRoot: string,
  No: string,
  Decide: 'Pass' | 'Dismiss',
  RecordOfDecision: string,
): { readonly ok: true } | { readonly ok: false; readonly reason: string } {
  const loaded = loadProposal(bookRoot, No)
  if (!loaded.ok) return loaded
  const doc = parseDocument(loaded.text)
  if (!doc.ok) return { ok: false, reason: `Proposal parsing failed:${doc.detail}` }
  if (doc.data.fields['Status'] !== 'Pending decision') {
    return { ok: false, reason: `proposal ${No} Alreadyruling(Status:${doc.data.fields['Status']}), do not write back repeatedly` }
  }
  if (RecordOfDecision.trim() === '') return { ok: false, reason: 'Judgment record is empty--The author\'s decision must leave a mark' }
  const fields = { ...doc.data.fields, Status: (Decide === 'Pass' ? 'Passed' : 'Dismissed') as ProposalStatus }
  const body = doc.data.body.replace('(To be determined by the author)', `【${Decide}】${RecordOfDecision.trim()}`)
  writeFileAtomic(bookRoot, loaded.relPath, serializeDocument(fields, body))
  return { ok: true }
}

export const resolveProposal = bookWriter(resolveProposalLocked)

export interface RetconEventInput {
  readonly ProposalNumber?: string
  readonly AffectedArtifacts: readonly string[]
  readonly LedgerTraces: string
  readonly Summary: string
  /** The volume of the affected final chapter is located--Decide where to record compensation events(Finalize/volumeNN/compensation/). */
  readonly Volume: number
}

export interface RetconEventOp {
  /** Tracked relative paths for compensation event records(Finalize/volume<NN>/compensation/compensation-<NNNN>.md). */
  readonly relPath: string
  readonly content: string
}

/**
 * buildCompensation event record(F3):onlybuildNowritedisk--The caller incorporates it into `archiveRetcon` of `files`,
 * with this time retcon other files**same commit**staytrace(thisbefore「SubmitafterAnotherwriteDraft area” staydown
 * 「TextAlreadychangeBut staytraceNot submitted"offalseCompletewindow,2026-09-05 Repair).
 * No.takeUnified number pool,andYestargetpathdosaveinSexual intercourseincreaseKeep everything in mind(Silent override is not allowed).
 */
export function retconEventOps(
  bookRoot: string,
  input: RetconEventInput,
): RetconEventOp {
  let num = nextProposalNumber(bookRoot)
  // existential cover-up:The unified pool is normal and unique,If the path is still occupied, it will be incremented until it is empty.
  let relPath = CompensationEventRelativePath(input.Volume, pad4(num))
  while (fs.existsSync(nodePath.join(bookRoot, relPath))) {
    num += 1
    relPath = CompensationEventRelativePath(input.Volume, pad4(num))
  }
  const fields = {
    RelatedProposals: input.ProposalNumber ?? '(Unregistered proposal)',
    AffectedArtifacts: [...input.AffectedArtifacts],
    Date: new Date().toISOString(),
  }
  const body = ['# Compensation event record', '', input.Summary.trim(), '', '## Ledger traces', '', input.LedgerTraces.trim(), ''].join('\n')
  return { relPath, content: serializeDocument(fields, body) }
}
