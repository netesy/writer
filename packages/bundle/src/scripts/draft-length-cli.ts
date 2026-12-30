/** Read the explicitly delivered draft; never run review, recovery, or a writer. */
import * as fs from 'node:fs'
import * as path from 'node:path'
import { draftLengthFeedback, draftLengthTarget, isFullyQualifiedPath, readChapterLength, resolveInsideBook } from '@webnovel/core'

function unverified(reason: string, exitCode: number): number {
  console.log(JSON.stringify({ VerifySource: 'current file', StatisticalStatus: 'Not verified', Reason: reason }, null, 2))
  return exitCode
}

export function draftLengthCli(argv: readonly string[]): number {
  const args = new Map<string, string>()
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i]
    const value = argv[i + 1]
    if ((flag !== '--book' && flag !== '--Manuscript') || args.has(flag) || !value?.trim() || value.startsWith('--')) {
      return unverified('parametersInvalid:Mustmentionsupplyonlyoneof --book Bookstore absolute path and --Manuscript Relative path within the warehouse', 1)
    }
    args.set(flag, value.trim())
  }
  const book = args.get('--book')
  const requested = args.get('--Manuscript')
  if (!book || !isFullyQualifiedPath(book) || !requested || draftLengthTarget(requested)?.TextStage !== 'draft document') {
    return unverified('The absolute path of the book warehouse and the relative path of the official manuscript must be specified. Temporary manuscripts cannot be used.', 1)
  }
  try {
    if (!fs.statSync(book).isDirectory()) return unverified('The bookstore path is not a directory', 1)
    const resolved = resolveInsideBook(book, requested)
    if (!resolved.ok) return unverified(resolved.reason, 1)
    const target = draftLengthTarget(resolved.relPath)
    if (target?.TextStage !== 'draft document') return unverified('The actual goal is not to standardize the complete draft', 1)
    const file = path.join(book, resolved.relPath)
    if (!fs.statSync(file).isFile()) return unverified('The manuscript target is not an ordinary document', 1)
    const text = fs.readFileSync(file, 'utf8')
    const result = draftLengthFeedback(target, text, readChapterLength(book))
    console.log(JSON.stringify({ VerifySource: 'current file', ...result }, null, 2))
    return result.StatisticalStatus === 'Already counted' ? 0 : 1
  } catch (error) {
    const missing = error instanceof Error && 'code' in error && (error.code === 'ENOENT' || error.code === 'ENOTDIR')
    return unverified(missing ? 'The library or manuscript does not exist' : `Word count verification exception:${error instanceof Error ? error.message : String(error)}`, missing ? 1 : 2)
  }
}
