/**
 * 「The most recent submission of an artifact"Query(Final decision 3:git log Dual track special tool main road;For consumption by progress card).
 * Type level distinction「never submitted"(never)with「Query failed"(error),Do not return empty success(mechanism B4).
 * Chapter number analysis:Priority Header Scope `design(chNNNN):`;Submit the final chapter path in the change file;Still no rules null.
 */

import { spawnSync } from 'node:child_process'

export interface LastCommitChapter {
  /** The volume number can be found in the path to the final chapter.;Scope Only consecutive chapter numbers in the book,The volume is unknown as null. */
  readonly Volume: number | null
  readonly Chapter: number
}

export type LastCommitResult =
  | {
      readonly ok: true
      /** Leave it as is Header first paragraph,Such as `design(ch0012)`,`ch`;showuse. */
      readonly prefix: string
      readonly summary: string
      readonly hash: string
      readonly chapter: LastCommitChapter | null
    }
  | { readonly ok: false; readonly kind: 'never' | 'error'; readonly detail: string }

const SCOPEChapter = /^design\(ch(\d+)\):/
const FinalChapter = /^Finalize\/volume(\d+)\/(\d{4})-/

function runGit(bookRoot: string, args: readonly string[]): { readonly status: number; readonly stderr: string; readonly stdout: string } {
  // core.quotepath=false:English paths are not escaped,OtherwiseChapter number analysiswithpathThanYesAll mismatches.
  const r = spawnSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: bookRoot, encoding: 'utf-8', windowsHide: true })
  if (r.error) return { status: 1, stderr: r.error.message, stdout: '' }
  return { status: r.status ?? 1, stderr: r.stderr ?? '', stdout: r.stdout ?? '' }
}

function chapterFrom(subject: string, files: readonly string[]): LastCommitChapter | null {
  const scope = SCOPEChapter.exec(subject)
  if (scope !== null) return { Volume: null, Chapter: Number(scope[1]) }
  for (const f of files) {
    const m = FinalChapter.exec(f)
    if (m !== null) return { Volume: Number(m[1]), Chapter: Number(m[2]) }
  }
  return null
}

export function lastCommitOf(bookRoot: string, relPath: string): LastCommitResult {
  const log = runGit(bookRoot, ['log', '-1', '--format=%H%x1f%s', '--', relPath])
  if (log.status !== 0) {
    const stderr = log.stderr.trim()
    if (/does not have any commits yet|No submissions yet/.test(stderr)) {
      return { ok: false, kind: 'never', detail: 'There are no submissions yet in the book warehouse' }
    }
    return { ok: false, kind: 'error', detail: stderr || 'git log failed' }
  }
  const line = log.stdout.trim()
  if (line === '') return { ok: false, kind: 'never', detail: `「${relPath}"Never submitted` }

  const [hash, subject] = line.split('\x1f')
  if (hash === undefined || subject === undefined) {
    return { ok: false, kind: 'error', detail: 'git log The output cannot be parsed' }
  }

  const show = runGit(bookRoot, ['show', '--name-only', '--pretty=format:', hash])
  const files = show.status === 0 ? show.stdout.split('\n').map((l) => l.trim()).filter((l) => l !== '') : []

  const head = subject.indexOf(': ')
  const prefix = head === -1 ? subject : subject.slice(0, head)
  const summary = head === -1 ? subject : subject.slice(head + 2)

  return { ok: true, prefix, summary, hash, chapter: chapterFrom(subject, files) }
}
