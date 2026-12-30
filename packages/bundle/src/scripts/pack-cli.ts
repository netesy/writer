/**
 * Finalizing the package preparation script CLI logic(R21 cutting:novel_prepare_pack of"Forget"outgo,「write” stayTools).
 *
 * Pure calculation zero write disk:computePack No files left(Precipitation candidateis empty=corresponding partsforPlaceholder);scriptputseven piecesFull text
 * (precisewritediskload)hitArrive stdout Offer to the Lord Agent piece by piecetrialread.Place the orderresident tool novel_prepare_pack
 * (WriterwithinRecalculate + chasesegmentPre-verification,failedNot placing the order).argv enter,Exit codeout,moduletop levelzeroDeputyfunction.
 */

import { computePack } from '@webnovel/core'

function argValue(argv: readonly string[], name: string): string | undefined {
  const i = argv.indexOf(`--${name}`)
  return i === -1 ? undefined : argv[i + 1]
}

export function packCli(argv: readonly string[]): number {
  const book = argValue(argv, 'book')?.trim()
  const Volume = Number(argValue(argv, 'Volume'))
  const Chapter = Number(argValue(argv, 'Chapter'))
  const ChapterName = argValue(argv, 'ChapterName')?.trim()
  if (!book) {
    console.error('prefixparametersError:Must be passed --book Book warehouse path')
    return 1
  }
  if (!Number.isInteger(Volume) || Volume <= 0) {
    console.error('prefixparametersError:--volume Must be a positive integer')
    return 1
  }
  if (!Number.isInteger(Chapter) || Chapter <= 0) {
    console.error('prefixparametersError:--Chapter Must be a positive integer')
    return 1
  }
  if (!ChapterName) {
    console.error('prefixparametersError:Must be passed --Chapter name')
    return 1
  }
  try {
    const c = computePack(book, { Volume, Chapter, ChapterName })
    console.log(JSON.stringify({
      ok: c.ok,
      dir: c.dir,
      reason: c.reason,
      files: c.files ?? [],
      File: (c.File ?? []).map((f) => ({ relPath: f.relPath, content: f.content })),
    }, null, 2))
    if (!c.ok) {
      console.error(`The final package preparation is not completed:${c.reason ?? 'unknown reason'}`)
      return 1
    }
    return 0
  } catch (err) {
    console.error(`Abnormality in finalizing the package:${err instanceof Error ? err.message : String(err)}`)
    return 2
  }
}
