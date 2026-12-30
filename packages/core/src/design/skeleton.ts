/**
 * Story skeleton and volume layout writer(Format specification §3.2):Design-side overwriting,Version agreement inherited provenance.
 * The writer only writes files without touching them git;Submissions are submitted by the tool layer upon confirmation by the author commitConfirmed execute(Final decision 1/7).
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { parseDocument, serializeDocument } from '../repo/frontmatter'
import { writeFileAtomic, type FileOp } from '../repo/atomic'
import { applyVersionFields, bumpVersion, initialVersion } from '../provenance'
import { paths } from '../repo/paths'
import { bookWriter } from '../repo/atomic'
import { volumeAllocationConflict } from '../derive/design'

function readTextOrNull(bookRoot: string, rel: string): string | null {
  try {
    return fs.readFileSync(path.join(bookRoot, rel), 'utf-8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

export interface DesignWriteResult {
  readonly relPath: string
  readonly Version: number
  readonly FirstWrite: boolean
}

/** Design document coverage preparation(version agreement:first time v1,Textchange +1,Rerun the reused version as is);Read only old files,Nowritedisk. */
export function prepareDesignDoc(bookRoot: string, rel: string, body: string, GenerateModule: string): FileOp & { result: DesignWriteResult } {
  const prevText = readTextOrNull(bookRoot, rel)
  const FirstWrite = prevText === null
  const base = { Status: 'Confirmed' }
  const prev = prevText === null ? undefined : parseDocument(prevText)
  if (prev !== undefined && !prev.ok) throw new Error(`${rel} Parsing failed:${prev.detail}`)
  const previous = prev?.ok ? prev.data : undefined
  const prevVersion = typeof previous?.fields['Version'] === 'number' ? previous.fields['Version'] : 1
  // A retry after a successful write must not create another version before committing.
  if (previous?.fields['Status'] === 'Confirmed'
    && serializeDocument({}, previous.body) === serializeDocument({}, body)) {
    return { relPath: rel, content: prevText!, result: { relPath: rel, Version: prevVersion, FirstWrite: false } }
  }
  const { SourceSnapshot: _unchangedSource, ...revision } = bumpVersion(prevVersion, GenerateModule)
  const fields =
    prevText === null
      ? applyVersionFields(base, initialVersion(GenerateModule, null))
      : { ...previous!.fields, ...base, ...revision }
  return { relPath: rel, content: serializeDocument(fields, body), result: { relPath: rel, Version: Number(fields['Version']), FirstWrite } }
}

export function prepareSkeleton(bookRoot: string, body: string) {
  return prepareDesignDoc(bookRoot, paths.StorySkeleton(), body, 'Skeleton update')
}

export function prepareVolumeLayout(bookRoot: string, body: string) {
  const conflict = volumeAllocationConflict(body)
  if (conflict) throw new Error(`${paths.VolumeLayout()}:${conflict}`)
  return prepareDesignDoc(bookRoot, paths.VolumeLayout(), body, 'Volume update')
}

/** Update story skeleton(true source,Covered;Changed version of text+1,Rerun the reused version as is). */
function updateSkeletonLocked(bookRoot: string, body: string): DesignWriteResult {
  const op = prepareSkeleton(bookRoot, body)
  writeFileAtomic(bookRoot, op.relPath, op.content)
  return op.result
}

export const updateSkeleton = bookWriter(updateSkeletonLocked)

/** Update volume layout(true source,Covered;Changed version of text+1,Rerun the reused version as is). */
function updateVolumeLayoutLocked(bookRoot: string, body: string): DesignWriteResult {
  const op = prepareVolumeLayout(bookRoot, body)
  writeFileAtomic(bookRoot, op.relPath, op.content)
  return op.result
}

export const updateVolumeLayout = bookWriter(updateVolumeLayoutLocked)
