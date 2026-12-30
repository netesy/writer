/**
 * Draft clean context(Plug-in specifications §5):When writing a manuscript, only the detailed outline will be accepted. + Material package,Does not include review/discuss.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import {
  hardConstraintCore,
  parseOutline,
  paths,
  type ChapterKey,
} from '@webnovel/core'
import { loadMaterialPackage } from '@webnovel/core'

export interface DraftContext {
  readonly DetailedOutline: string
  readonly MaterialSection: Readonly<Record<string, string>>
  readonly HardConstraints: readonly string[]
}

function readText(root: string, rel: string): string | null {
  try {
    return fs.readFileSync(path.join(root, rel), 'utf-8')
  } catch {
    return null
  }
}

export function loadDraftContext(bookRoot: string, key: Pick<ChapterKey, 'Volume' | 'Chapter' | 'ChapterName'>): DraftContext {
  const DetailedOutlineRel = paths.ConfirmDetails(key.Volume, key.Chapter, key.ChapterName)
  const DetailedOutline = readText(bookRoot, DetailedOutlineRel) ?? ''
  const parsed = DetailedOutline === '' ? null : parseOutline(DetailedOutline)
  const HardConstraints = parsed === null
    ? []
    : parsed.constraints.filter((c) => c.mark === 'Hard').map((c) => hardConstraintCore(c.line)).filter((s) => s !== '')

  const materials = loadMaterialPackage(bookRoot, key)
  const MaterialSection: Record<string, string> = { ...materials.Segment }
  const Checklist = materials.Checklist
  if (Checklist !== null) MaterialSection['MaterialList'] = Checklist

  return { DetailedOutline, MaterialSection, HardConstraints }
}
