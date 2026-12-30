import * as path from 'node:path'
import { canonicalizePath } from '../gate/canonical'
import { serializeMachineJson, MACHINE_SCHEMA_VERSION } from '../repo/schema'
import type { AssembleInput, ComputedMaterials } from './assemble'
import { sectionFileName, type SupplementRecord, type SupplementEdit } from './sections'
import { checkSupplementPurpose, isSupplement, parseMaterialManifest, readMaterialManifestText, supplementFile } from './read'
import { materialHash, readMaterialFile, readSupplementSource } from './source'

export interface SupplementPreview {
  readonly Operation: SupplementEdit
  readonly OriginalText?: string
  readonly WordCount?: number
}

/** Pure preparation. Existing snapshots survive rebuilding; only explicit edits replace them. */
export function appendSupplements(bookRoot: string, input: AssembleInput, base: ComputedMaterials): ComputedMaterials {
  if (!base.File || !base.Segment) return base
  const root = canonicalizePath(bookRoot)
  try {
    if (!Number.isSafeInteger(input.Chapter) || input.Chapter < 1) throw new Error('Material target chapter number must be a positive integer')
    const previousText = readMaterialManifestText(root, base.dir)
    const previous = previousText === null ? undefined : parseMaterialManifest(previousText)
    const records = new Map((previous?.sections.filter(isSupplement) ?? []).map(item => [item.No, item]))
    const bodies = new Map<string, string>()
    const edits = input.SupplementaryOperations ?? []
    const ids = new Set<string>()
    const previews: SupplementPreview[] = []
    for (const edit of edits) {
      if (!edit || typeof edit.No !== 'string') throw new Error('Supplementary operation missing number')
      supplementFile(edit.No)
      if (ids.has(edit.No)) throw new Error(`Duplicate supplementary numbers:${edit.No}`)
      ids.add(edit.No)
      if (edit.Operation === 'Remove') {
        records.delete(edit.No)
        previews.push({ Operation: edit })
        continue
      }
      if (edit.Operation !== 'settings' || typeof edit.Title !== 'string' || !edit.Title.trim()
        || typeof edit.Reason_2 !== 'string' || !edit.Reason_2.trim() || !['OriginalText', 'Suggestions'].includes(edit.Nature)) throw new Error(`Invalid supplementary action field:${edit.No}`)
      checkSupplementPurpose(edit.Purpose, edit.Nature, edit.Source_2, input.Volume)
      const source = readSupplementSource(root, edit.Source_2, input.Chapter)
      if (!input.PreviewOnly && source.sourceHash !== edit.Source_2.ReadHash) throw new Error(`The supplementary source has not been verified or has changed. Please preview and verify the original text:${edit.No}`)
      const item: SupplementRecord = {
        Type: 'Supplement', No: edit.No, Segment: edit.Title.trim(), ReasonForSelection: edit.Reason_2.trim(), Nature: edit.Nature,
        Source_2: [`${source.source.Domain}/${source.source.Path}:${source.source.SetOff}-${source.source.FinalTrip}`],
        Version: source.sourceHash, Integrity: 'complete', WordCount: Array.from(source.text).length,
        File: supplementFile(edit.No), ContentHash: materialHash(source.text), SourceSnapshot: source.source, ApplicableChapterUpperLimit: input.Chapter,
        ...(edit.Purpose === undefined ? {} : { Purpose: edit.Purpose }),
      }
      records.set(edit.No, item)
      bodies.set(edit.No, source.text)
      previews.push({ Operation: { ...edit, Source_2: source.source }, OriginalText: source.text, WordCount: item.WordCount })
    }
    const warnings: string[] = []
    const stale = new Set<string>()
    for (const item of records.values()) {
      checkSupplementPurpose(item.Purpose, item.Nature, item.SourceSnapshot, input.Volume)
      if (bodies.has(item.No)) continue
      const body = readMaterialFile(root, `${base.dir}/${item.File}`)
      if (body.hash !== item.ContentHash || Array.from(body.text).length !== item.WordCount) throw new Error(`The supplementary attachment has changed, please check first or explicitly reset it:${item.No}`)
      bodies.set(item.No, body.text)
      try {
        if (item.ApplicableChapterUpperLimit !== input.Chapter || readSupplementSource(root, item.SourceSnapshot, input.Chapter).sourceHash !== item.SourceSnapshot.ReadHash) throw new Error('source changed')
      } catch { stale.add(item.No); warnings.push(`Supplementary source is out of date or unreadable, old excerpts are retained and need to be re-read:${item.No}`) }
    }
    const supplements = [...records.values()]
    const OutlineReference = base.OutlineReference === undefined ? undefined : {
      ...base.OutlineReference,
      Registered: supplements.filter(item => item.Purpose === 'References to this chapter\'s outline').map(item => ({
        No: item.No, Title: item.Segment, Status: stale.has(item.No) ? 'Expired' as const : 'valid' as const,
      })),
    }
    const gaps = [...base.gaps, ...warnings]
    const selected = OutlineReference?.Registered.some(item => item.Status === 'valid') === true
    if (OutlineReference && !selected) gaps.push('The outline reference of this chapter has not been registered or needs to be checked: please read the relevant original text, preview, verify and save it through supplementary operations; whether it is necessary and sufficient will be judged by the main control')
    const note = OutlineReference === undefined ? '' : [
      '### Outline Reference', '',
      `Automatic positioning:${OutlineReference.AutomaticPositioning}. Candidates are only for the main control to select materials. The execution boundary of this chapter is subject to the confirmed details.`,
      ...(OutlineReference.Registered.length > 0
        ? OutlineReference.Registered.map(item => `- Registered supplement:${item.No}「${item.Title}"[${item.Status}]; For the original text, see the supplementary attachment to the same list.`)
        : ['This chapter\'s syllabus reference has not been registered yet. When necessary, read the original text of the volume outline first, and then save it through supplementary operations. Do not make up the window content yourself.']),
      'Registration indicates only that the selected original text is in place and does not imply confirmation of factual or semantic adequacy.',
    ].join('\n')
    const sections = [...base.Segment.filter(item => !isSupplement(item)).map(item => item.Segment !== 'TentativeAndWarning' || !note ? item : {
      ...item, Integrity: selected ? item.Integrity : 'incomplete' as const, WordCount: item.WordCount + Array.from(`\n\n${note}`).length,
    }), ...supplements]
    const total = sections.reduce((sum, item) => sum + item.WordCount, 0)
    const Status = warnings.length > 0 ? 'Expired' : gaps.length > 0 ? 'Duan Youque' : base.Status
    const manifest = serializeMachineJson({ Status, TotalWordCount: total, Segment: sections, ...((previous?.extended || supplements.length > 0) ? { SupplementaryAgreement: 1 } : {}) }, MACHINE_SCHEMA_VERSION)
    const files = base.File.filter(file => path.posix.basename(file.relPath) !== 'Material list.json').map(file =>
      note && path.posix.basename(file.relPath) === sectionFileName(8, 'TentativeAndWarning')
        ? { ...file, content: `${file.content.trimEnd()}\n\n${note}\n` } : file)
    for (const item of supplements) files.push({ relPath: `${base.dir}/${item.File}`, content: bodies.get(item.No)! })
    files.push({ relPath: `${base.dir}/Material list.json`, content: manifest })
    return { ...base, ok: true, Status, gaps, TotalWordCount: total, Segment: sections, OutlineReference,
      File: files, AlreadyHasAManifestHash: previousText === null ? '' : materialHash(previousText), CandidateListHash: materialHash(manifest), SupplementaryPreview: previews }
  } catch (error) {
    return { ok: false, Status: 'There is conflict', dir: base.dir, gaps: [error instanceof Error ? error.message : String(error)] }
  }
}
