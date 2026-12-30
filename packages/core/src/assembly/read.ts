import { canonicalizePath } from '../gate/canonical'
import { paths } from '../repo/paths'
import { MACHINE_SCHEMA_VERSION, parseMachineJson } from '../repo/schema'
import { TenSectionsOfMaterialPackage, sectionFileName, type MaterialSectionRecord, type SupplementRecord } from './sections'
import { materialHash, readMaterialFile, readSupplementSource } from './source'

export function supplementFile(id: string): string {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(id)) throw new Error('The supplementary number must be1-64Bitwordmother,numbers,shorthorizontal lineordownUnderline')
  return `supplement/${id}.md`
}

/** A purpose is an explicit selection, tied to the current volume's actual source. */
export function checkSupplementPurpose(purpose: unknown, nature: unknown, source: unknown, volume?: number): void {
  if (purpose === undefined) return
  const ref = source as { Domain?: unknown; Path?: unknown } | null
  if (purpose !== 'References to this chapter\'s outline' || nature !== 'OriginalText' || !ref || ref.Domain !== 'book'
    || typeof ref.Path !== 'string' || !/^outline\/Volume planning\/volume\d+\/outline\.md$/.test(ref.Path)
    || (volume !== undefined && ref.Path !== paths.Outline(volume))) throw new Error('For reference purposes in this chapter\'s outline, you must cite the original text of the current volume in this book.')
}

export interface ParsedMaterialManifest {
  readonly raw: Record<string, unknown>
  readonly sections: MaterialSectionRecord[]
  readonly extended: boolean
}

export function parseMaterialManifest(text: string): ParsedMaterialManifest {
  const parsed = parseMachineJson(text, MACHINE_SCHEMA_VERSION)
  if (!parsed.ok) throw new Error(`Invalid bill of materials:${parsed.detail}`)
  const protocol = parsed.data['SupplementaryAgreement']
  const rows = parsed.data['Segment']
  if (protocol === undefined && !(Array.isArray(rows) && rows.some(row => row && typeof row === 'object' && row['Type'] === 'Supplement'))) {
    return { raw: parsed.data, sections: [], extended: false }
  }
  if (!Array.isArray(rows)) throw new Error('Bill of materials missing segment list')
  if (protocol !== undefined && protocol !== 1) throw new Error('Unknown Supplementary Materials Agreement')
  const ids = new Set<string>()
  const names = new Set<string>()
  const sections: MaterialSectionRecord[] = []
  for (const value of rows) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid material segment format')
    const row = value as Record<string, unknown>
    if (typeof row['Segment'] !== 'string' || !Array.isArray(row['Source_2']) || !row['Source_2'].every(source => typeof source === 'string')
      || typeof row['Version'] !== 'string' || typeof row['ReasonForSelection'] !== 'string'
      || !['complete', 'incomplete', 'Empty'].includes(String(row['Integrity']))
      || (row['WordCount'] !== undefined && (!Number.isSafeInteger(row['WordCount']) || Number(row['WordCount']) < 0))) throw new Error('Material segment field is invalid')
    if (row['Type'] === 'Supplement') {
      const source = row['SourceSnapshot'] as Record<string, unknown> | undefined
      if (protocol !== 1 || typeof row['No'] !== 'string' || ids.has(row['No']) || row['File'] !== supplementFile(row['No'])
        || !['OriginalText', 'Suggestions'].includes(String(row['Nature'])) || !/^[a-f0-9]{64}$/.test(String(row['ContentHash']))
        || !Number.isSafeInteger(row['ApplicableChapterUpperLimit']) || Number(row['ApplicableChapterUpperLimit']) < 1
        || !source || !['book', 'study room'].includes(String(source['Domain'])) || typeof source['Path'] !== 'string'
        || !/^[a-f0-9]{64}$/.test(String(source['ReadHash'])) || !Number.isSafeInteger(source['SetOff']) || Number(source['SetOff']) < 1
        || row['Version'] !== source['ReadHash'] || !Number.isSafeInteger(row['WordCount'])
        || !Number.isSafeInteger(source['FinalTrip']) || Number(source['FinalTrip']) < Number(source['SetOff'])) throw new Error('Invalid supplementary material field, number, or path')
      ids.add(row['No'])
      checkSupplementPurpose(row['Purpose'], row['Nature'], row['SourceSnapshot'])
    } else {
      if (row['Type'] !== undefined || !(TenSectionsOfMaterialPackage as readonly string[]).includes(row['Segment']) || names.has(row['Segment'])) throw new Error(`Unknown or duplicate base material segment:${row['Segment']}`)
      names.add(row['Segment'])
    }
    sections.push(value as MaterialSectionRecord)
  }
  return { raw: parsed.data, sections, extended: protocol === 1 }
}

export function isSupplement(section: MaterialSectionRecord): section is SupplementRecord {
  return 'Type' in section && section.Type === 'Supplement'
}

export interface LoadedMaterialPackage {
  readonly Segment: Readonly<Record<string, string>>
  readonly Supplement: readonly SupplementRecord[]
  readonly Question: readonly string[]
  readonly Checklist: string | null
  readonly ManifestHash: string
  /** Packages include the manifest identity and read proofs when available. */
  readonly ReviewMaterialIdentification: string | null
}

export function readMaterialManifestText(root: string, dir: string): string | null {
  try { return readMaterialFile(canonicalizePath(root), `${dir}/Material list.json`).text }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null; throw error }
}

/** Shared by drafting, recovery and review; never discovers unregistered supplement files. */
export function loadMaterialPackage(bookRoot: string, key: { Volume: number; Chapter: number; ChapterName: string }): LoadedMaterialPackage {
  const root = canonicalizePath(bookRoot)
  const dir = paths.MaterialPackageCatalog(key.Volume, key.ChapterName)
  const Segment: Record<string, string> = {}
  const Question: string[] = []
  const proofs: unknown[] = []
  let Checklist: string | null = null
  let parsed: ParsedMaterialManifest | undefined
  let extended = false
  try {
    Checklist = readMaterialManifestText(root, dir)
    if (Checklist !== null) {
      extended = /"Supplementary Agreement"|"Type"\s*:\s*"supplement"/.test(Checklist)
      parsed = parseMaterialManifest(Checklist)
    }
  } catch (error) { Question.push(error instanceof Error ? error.message : 'Failed to read bill of materials') }
  const supplements = parsed?.sections.filter(isSupplement) ?? []
  // Old packages may predate a manifest; retain the original ten-file read behavior.
  const baseNames = parsed?.extended ? parsed.sections.filter(section => !isSupplement(section)).map(section => section.Segment) : TenSectionsOfMaterialPackage
  if (parsed?.extended && baseNames.length !== TenSectionsOfMaterialPackage.length) Question.push('Incomplete list of base material segments')
  for (const name of baseNames) {
    const index = (TenSectionsOfMaterialPackage as readonly string[]).indexOf(name)
    const file = sectionFileName(index, TenSectionsOfMaterialPackage[index]!)
    try {
      const read = readMaterialFile(root, `${dir}/${file}`)
      Segment[name] = read.text
      proofs.push({ file, hash: read.hash })
    } catch (error) {
      if (parsed?.extended || (error as NodeJS.ErrnoException).code !== 'ENOENT') Question.push(`Basic material is not readable:${file}`)
      proofs.push({ file, missing: true })
    }
  }
  for (const item of supplements) {
    try { checkSupplementPurpose(item.Purpose, item.Nature, item.SourceSnapshot, key.Volume) }
    catch { Question.push(`Supplementary use does not match current volume:${item.No}`); proofs.push({ id: item.No, invalidPurpose: true }); continue }
    let snapshot: { text: string; hash: string }
    try { snapshot = readMaterialFile(root, `${dir}/${item.File}`) }
    catch { Question.push(`Supplementary attachment is not readable:${item.No}`); proofs.push({ id: item.No, missing: true }); continue }
    proofs.push({ id: item.No, hash: snapshot.hash })
    if (snapshot.hash !== item.ContentHash || Array.from(snapshot.text).length !== item.WordCount) { Question.push(`Supplemental attachment hash mismatch or inconsistent word count:${item.No}`); continue }
    let stale = false
    try {
      if (item.ApplicableChapterUpperLimit !== key.Chapter) throw new Error('Chapters don\'t match')
      const current = readSupplementSource(root, item.SourceSnapshot, key.Chapter)
      proofs.push({ id: item.No, source: current.sourceHash })
      stale = current.sourceHash !== item.SourceSnapshot.ReadHash
    } catch { stale = true; proofs.push({ id: item.No, sourceUnreadable: true }) }
    if (stale) Question.push(`Supplementary source is out of date or unreadable, old excerpts are retained and need to be re-read:${item.No}`)
    Segment[`supplement/${item.No}:${item.Segment}`] = [
      `[Supplementary${stale ? '·Expired' : ''}】${item.Segment}(${item.Nature}; not an automatically confirmed fact)`,
      `Reason for selection:${item.ReasonForSelection}`,
      ...(item.Purpose ? [`Purpose:${item.Purpose}`] : []),
      `Source:${item.SourceSnapshot.Domain}/${item.SourceSnapshot.Path}:${item.SourceSnapshot.SetOff}-${item.SourceSnapshot.FinalTrip};Read the hash:${item.SourceSnapshot.ReadHash}`,
      snapshot.text,
    ].join('\n')
  }
  if (Question.length > 0) Segment['Material read warning'] = Question.join('\n')
  const identity = extended ? JSON.stringify({ Version: 'supplements-v1', Checklist, proofs, Question }) : Checklist
  return { Segment, Supplement: supplements, Question, Checklist, ManifestHash: Checklist === null ? '' : materialHash(Checklist), ReviewMaterialIdentification: identity }
}

/** Basic status scans need no proof; extended packages require attachment/source proofs. */
export function materialReviewIdentity(bookRoot: string, key: { Volume: number; Chapter: number; ChapterName: string }, manifest: string | null) {
  if (manifest === null) return { Logo: null, Question: [] as readonly string[] }
  const parsed = parseMachineJson(manifest, MACHINE_SCHEMA_VERSION)
  if (parsed.ok && parsed.data['SupplementaryAgreement'] === undefined
    && !(Array.isArray(parsed.data['Segment']) && parsed.data['Segment'].some(row => row && typeof row === 'object' && row['Type'] === 'Supplement'))) {
    return { Logo: manifest, Question: [] as readonly string[] }
  }
  const loaded = loadMaterialPackage(bookRoot, key)
  return { Logo: loaded.ReviewMaterialIdentification, Question: loaded.Question }
}
