/**
 * Scaffolding for building a minimal catalog of books(Format specification §2.1):Empty template,NosendMing creationcontent.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { applyVersionFields, initialVersion } from '../provenance'
import { ContractPartSix, LayoutInEightVolumes, StorySkeletonNineParts, WorldBookMinimalModule } from '../derive/design'
import { parseConcept, serializeConcept, type Concept } from '../inspire/concept'
import { writeBatchAtomic, type FileOp } from '../repo/atomic'
import { runtimeIgnoreLine } from '../repo/transaction'
import { parseDocument, serializeDocument } from '../repo/frontmatter'
import { BOOK_FORMAT_VERSION_FIELD, CURRENT_BOOK_FORMAT_VERSION } from '../repo/book-format'
import { LEDGER_NAMES, LAYOUT, DRAFT_DIRS, paths } from '../repo/paths'

export const LedgerFiveDocuments = LEDGER_NAMES

function labeledHeadings(names: readonly string[], state: string): string {
  return names.map((n) => `## ${n} [${state}〕\n`).join('\n')
}

export function emptyContractBody(bookId?: string): string {
  return serializeDocument({
    ...(bookId === undefined ? {} : { Bookid: bookId }),
    [BOOK_FORMAT_VERSION_FIELD]: CURRENT_BOOK_FORMAT_VERSION,
  }, `# work contract

${labeledHeadings(ContractPartSix, 'LeaveBlank')}`, ['Bookid', BOOK_FORMAT_VERSION_FIELD])
}

export function emptySkeletonBody(): string {
  return `# Story skeleton

${labeledHeadings(StorySkeletonNineParts, 'LeaveBlank')}`
}

export function emptyVolumeLayoutBody(): string {
  return `# Volume layout

${labeledHeadings(LayoutInEightVolumes, 'LeaveBlank')}`
}

export function emptyVolumeOutlineBody(): string {
  return '# outline\n\n## narrative structure [Leave blank〕\n\n## arc [Leave blank〕\n\n## Clues advance [Leave blank〕\n\n## Cash out at the end of the roll [Leave blank〕\n'
}

export function emptyPlanTimelineBody(): string {
  return '# planning timeline\n\n## window overlay\n\n## anchor point outside window\n'
}

export function emptyWindowBody(): string {
  return '# recent window\n'
}

export function conceptSnapshotText(concept: Concept | string): string {
  const obj = typeof concept === 'string' ? parseConcept(concept) : concept
  if (obj === null) throw new Error('Conception does not exist')
  const md = serializeConcept({ ...obj, Status: 'Confirmed' })
  const parsed = parseDocument(md)
  const fields = parsed.ok ? parsed.data.fields : { Status: 'Confirmed' }
  const body = parsed.ok ? parsed.data.body : md
  const v = initialVersion('Jianshu')
  return serializeDocument(applyVersionFields(fields, v), body)
}

export function scaffoldBookFiles(bookRoot: string, concept: Concept | string, opts: { readonly bookId?: string } = {}): void {
  const ops: FileOp[] = [
    { relPath: paths.Contract(), content: emptyContractBody(opts.bookId) },
    { relPath: paths.IdeaSnapshot(), content: conceptSnapshotText(concept) },
    { relPath: paths.StorySkeleton(), content: emptySkeletonBody() },
    { relPath: paths.VolumeLayout(), content: emptyVolumeLayoutBody() },
    { relPath: paths.Outline(1), content: emptyVolumeOutlineBody() },
    { relPath: paths.PlanningTimeline(1), content: emptyPlanTimelineBody() },
    { relPath: paths.RecentWindow(1), content: emptyWindowBody() },
    // Minimum module creation and registration:scanDesign Only recognize modules registered in the module declaration,Confirm entry tool only writes the entry itself
    { relPath: 'world book/module declaration.md', content: ['# module declaration', '', ...WorldBookMinimalModule.map((Name) => `- ${Name}`), ''].join('\n') },
    ...LedgerFiveDocuments.map((Name) => ({ relPath: paths.Ledger(Name), content: `# ${Name}\n` })),
  ]
  writeBatchAtomic(bookRoot, ops)

  // Draft area is not accessible git(Final decision 1:Draft areaforeverNoenterRepository):Directorystructurebyscaffoldingguarantee,Noput .gitkeep,
  // by .gitignore exclude--OtherwiseFirst submissionputDraft areaSend inRepository,with checkCommitPath rejectDraft areacontradictory,
  // and git status permanentdirty.Finalize/volume01 inwhitenameSinglewithin,Reserve .gitkeep letRepositoryrememberliveDirectory.
  fs.writeFileSync(path.join(bookRoot, '.gitignore'), `Draft area/
${runtimeIgnoreLine()}\n.DS_Store\n`, 'utf-8')

  fs.mkdirSync(path.join(bookRoot, LAYOUT.Finalize(1)), { recursive: true })
  const keep = path.join(bookRoot, LAYOUT.Finalize(1), '.gitkeep')
  if (!fs.existsSync(keep)) fs.writeFileSync(keep, '', 'utf-8')

  for (const d of DRAFT_DIRS) {
    fs.mkdirSync(path.join(bookRoot, LAYOUT.DraftArea, d), { recursive: true })
  }
}
