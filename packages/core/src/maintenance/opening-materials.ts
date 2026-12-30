import { checkSupplementPurpose, isSupplement, parseMaterialManifest } from '../assembly/read'
import { TenSectionsOfMaterialPackage, sectionFileName } from '../assembly/sections'
import { materialHash } from '../assembly/source'
import { relPathProblem } from '../repo/rel-path'
import type { ReadonlyBookSnapshot } from './snapshot'

/** Validate retained package bytes, not the freshness of its historical sources. */
export function inspectOpeningMaterials(reader: ReadonlyBookSnapshot, dir: string, manifest: string, volume: number, chapter?: number): void {
  const add = (code: string, relative: string, detail: string): void => { reader.issues.push({ Code: code, Path: relative, Description_2: detail }) }
  let parsed: ReturnType<typeof parseMaterialManifest>
  try { parsed = parseMaterialManifest(manifest) } catch (error) {
    add('OPENING_MATERIAL_MANIFEST', `${dir}/Material list.json`, error instanceof Error ? error.message : String(error))
    return
  }
  const supplements = parsed.sections.filter(isSupplement)
  if (parsed.extended) {
    const base = parsed.sections.filter(item => !isSupplement(item))
    if (base.length !== TenSectionsOfMaterialPackage.length) add('OPENING_MATERIAL_BASE', `${dir}/Material list.json`, 'The base ten-paragraph list for the expansion material pack is incomplete.')
    for (const item of base) {
      const index = (TenSectionsOfMaterialPackage as readonly string[]).indexOf(item.Segment)
      const file = `${dir}/${sectionFileName(index, TenSectionsOfMaterialPackage[index]!)}`
      if (reader.readFile(file) === undefined) add('OPENING_MATERIAL_BASE', file, 'The registered basic material files in the expansion material package are unreadable')
    }
  }
  for (const item of supplements) {
    const file = `${dir}/${item.File}`
    const source = item.SourceSnapshot.Path
    if (relPathProblem(source, { strict: true }) !== null || source.includes('\\') || source.split('/').some(part => !part || part.startsWith('.') || /[\x00-\x1f:]/.test(part))) {
      add('OPENING_SUPPLEMENT_SOURCE', file, 'The source path of the supplementary record is illegal, the source is not read or the excerpt is rewritten.')
      continue
    }
    try { checkSupplementPurpose(item.Purpose, item.Nature, item.SourceSnapshot, volume) } catch (error) {
      add('OPENING_SUPPLEMENT_SCOPE', file, error instanceof Error ? error.message : String(error))
    }
    if (chapter !== undefined && item.ApplicableChapterUpperLimit !== chapter) add('OPENING_SUPPLEMENT_SCOPE', file, 'The applicable chapter of the supplementary attachment is inconsistent with the archived chapter')
    const text = reader.readFile(file)
    if (text === undefined) add('OPENING_SUPPLEMENT_MISSING', file, 'The registered supplementary attachment is not readable')
    else if (materialHash(text) !== item.ContentHash || Array.from(text).length !== item.WordCount) add('OPENING_SUPPLEMENT_CHANGED', file, 'Supplemental attachment hash or word count inconsistent with enrollment snapshot')
  }
  for (const entry of reader.listDirectory(`${dir}/supplement`) ?? []) {
    const relative = `supplement/${entry.name}`
    const file = `${dir}/${relative}`
    if (entry.kind !== 'file') {
      add('OPENING_SUPPLEMENT_UNKNOWN', file, 'The supplemental directory contains unsupported directories or links and is not consumed as an attachment.')
      continue
    }
    // Removing a supplement retires its manifest row, not its retained file.
    reader.readFile(file)
  }
}
