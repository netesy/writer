import * as path from 'node:path'

/** relative pathofquestionCategory;null expressYestousemakeBook warehouse relative path. */
export type RelPathProblem = 'absolute' | 'traversal' | 'invalid'

/**
 * unifyjudgeBook warehouse relative path:presspath segmentjudge `..`,Becausethis `A..B.md` thisclass filenameYeslegalof.
 * `strict` Extrarejectemptypath,`.`,riskNo.and NUL(transaction listUse).
 */
export function relPathProblem(relPath: string, options: { readonly strict?: boolean } = {}): RelPathProblem | null {
  if (path.isAbsolute(relPath) || path.win32.isAbsolute(relPath) || /^[a-zA-Z]:/.test(relPath)) return 'absolute'
  const segments = relPath.split(/[\\/]/)
  if (segments.includes('..')) return 'traversal'
  if (options.strict === true && (relPath === '' || relPath === '.' || relPath.includes(':') || relPath.includes('\0'))) return 'invalid'
  return null
}

/** normalized to posix shapeformulaofBook warehouse relative path;illegaltimeThrowoutbycallSquaregivenofReport an error. */
export function safeRelPath(relPath: string, fail: (problem: RelPathProblem) => Error, options: { readonly strict?: boolean } = {}): string {
  const problem = relPathProblem(relPath, options)
  if (problem !== null) throw fail(problem)
  return path.posix.normalize(relPath.split(/[\\/]/).join('/'))
}
