/**
 * Reference intake three streams(Plug-in specifications §5 inspiration node):Only register proposals,Nowritetrue source.
 * Before the book is established, the proposal falls to the author level proposal/;book warehouse Draft area/proposal/ WaitYesbookafterAgainwrite.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { serializeDocument } from '../repo/frontmatter'
import { assertSegment } from '../repo/paths'

export const IntakeDiversion = ['SetCandidate', 'CandidatesForWritingStyle', 'MethodCandidate'] as const
export type IntakeBucket = (typeof IntakeDiversion)[number]

export type IntakeDest = 'Book warehouse proposal' | 'memory proposal' | 'Method library proposal'

export interface IntakeProposal {
  readonly source: string
  readonly bucket: IntakeBucket
  readonly dest: IntakeDest
  readonly recordedAt: string
  readonly id: string
}

export interface IntakeRoute {
  readonly bucket: IntakeBucket
  readonly dest: IntakeDest
  readonly proposal: IntakeProposal
}

const DEST: Record<IntakeBucket, IntakeDest> = {
  SetCandidate: 'Book warehouse proposal',
  CandidatesForWritingStyle: 'memory proposal',
  MethodCandidate: 'Method library proposal',
}

export function destOf(bucket: IntakeBucket): IntakeDest {
  return DEST[bucket]
}

/** Routing by suggested bucket;Optional persistence to author layer proposal/.No photo source. */
export function routeIntake(source: string, bucket: IntakeBucket, authorRoot?: string): IntakeRoute {
  const dest = destOf(bucket)
  const recordedAt = new Date().toISOString()
  const id = `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
  const proposal: IntakeProposal = { source, bucket, dest, recordedAt, id }
  if (authorRoot !== undefined) {
    assertSegment(id, 'proposalid')
    const dir = path.join(authorRoot, 'proposal')
    fs.mkdirSync(dir, { recursive: true })
    const text = serializeDocument(
      { Status: 'Candidate', Identity: id, SourceSnapshot: source },
      [`# ${bucket}`, '', `Where to go:${dest}`, '', source].join('\n'),
    )
    fs.writeFileSync(path.join(dir, `${id}.md`), text, 'utf-8')
  }
  return { bucket, dest, proposal }
}
