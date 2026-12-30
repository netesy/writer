/**
 * finalize rulingwrite back(3c writer unity,R21 write side):putAuthor's verdict(approve/return)rememberenterPending package
 * `Checklist.json` of `ruling` Field.Verify→originalsonwrite:List missingormachine stateParsing failedThat isfailed,Not placing the order;
 * theFileYeswheeltimesartifactNoFile,git SubmitbyFinalized and archived(archiveChapter)unifyexecute.
 *
 * (originalfor novel-tools.ts Naked tool layer writing,2026-09-05 incorporated into core--Toolslayerzeronakedwrite.)
 */

import * as fs from 'node:fs'
import * as nodePath from 'node:path'
import type { ChapterKey } from '../derive/scan'
import { writeFileAtomic } from '../repo/atomic'
import { paths } from '../repo/paths'
import { MACHINE_SCHEMA_VERSION, parseMachineJson, serializeMachineJson } from '../repo/schema'
import { bookWriter } from '../repo/atomic'

function writeSettlementDecisionLocked(
  bookRoot: string,
  key: Pick<ChapterKey, 'Volume' | 'ChapterName'>,
  Ruling: 'Approved' | 'Returned',
): { readonly ok: true } | { readonly ok: false; readonly reason: string } {
  const rel = nodePath.join(paths.PendingPackageCatalog(key.Volume, key.ChapterName), 'Checklist.json')
  let text: string
  try {
    text = fs.readFileSync(nodePath.join(bookRoot, rel), 'utf8')
  } catch {
    return { ok: false, reason: 'List of missing items to be finalized.json,Unable to write back ruling' }
  }
  const parsed = parseMachineJson(text, MACHINE_SCHEMA_VERSION)
  if (!parsed.ok) return { ok: false, reason: `Manifest parsing failed:${parsed.detail}` }
  if (parsed.data.Ruling === Ruling) return { ok: true }
  try {
    writeFileAtomic(bookRoot, rel, serializeMachineJson({ ...parsed.data, Ruling }, MACHINE_SCHEMA_VERSION))
    return { ok: true }
  } catch (err) {
    return { ok: false, reason: `Manifest ruling writeback failed:${err instanceof Error ? err.message : String(err)}` }
  }
}

export const writeSettlementDecision = bookWriter(writeSettlementDecisionLocked)
