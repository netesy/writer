/**
 * volume summary candidate script CLI logic(Task21, Piece one;R21:Just count but don't write,thinentranceby lib call).
 *
 * readBenvolumeFinalizedChapterofChapter summaryFull text,ledgerReceived/In progressclues,outline「Cash out at the end of the roll"segment,compilationcandidate;
 * If the chapter abstract is incomplete, report the missing chapter truthfully(exit 0=Check completed,Report vacancyNotAbnormal).argv enter,Exit codeout,top levelzeroDeputyfunction.
 */

import { computeVolumeSummaryCandidate } from '@webnovel/core'

function argValue(argv: readonly string[], name: string): string | undefined {
  const i = argv.indexOf(`--${name}`)
  return i === -1 ? undefined : argv[i + 1]
}

export function volumeSummaryCli(argv: readonly string[]): number {
  const book = argValue(argv, 'book')?.trim()
  const Volume = Number(argValue(argv, 'Volume'))
  if (!book) {
    console.error('prefixparametersError:Must be passed --book Book warehouse path')
    return 1
  }
  if (!Number.isSafeInteger(Volume) || Volume < 1) {
    console.error('prefixparametersError:Must be passed --volume positive integer(Such as --volume 1)')
    return 1
  }
  try {
    const result = computeVolumeSummaryCandidate(book, Volume)
    // unify JSON output(candidatein candidate Field);Ledger missing/Parse failure attribute operational failure,exit 1 report(F21-2);
    // Report vacancies truthfully(Summary of missing chapters/No final draft)stay with success exit 0(Check completed)
    console.log(JSON.stringify(result, null, 2))
    return !result.ok && result.LedgerFailed === true ? 1 : 0
  } catch (err) {
    console.error(`Volume summary candidate generation exception:${err instanceof Error ? err.message : String(err)}`)
    return 2
  }
}
