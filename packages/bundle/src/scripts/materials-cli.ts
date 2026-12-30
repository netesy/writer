/**
 * Material preparation script CLI logic(R21 cutting:novel_assemble_materials of"Forget"outgo,「write” stayTools).
 *
 * Pure calculation zero write disk:computeMaterials No files left;scriptputten sectionsFull text(precisewritediskload)hitArrive
 * stdout Offer to the Lord Agent readpackagejudge.writediskresident tool novel_assemble_materials(WriterwithinRecalculate,
 * WaitwritecontentNopassedmodelondowntext).argv enter,Exit codeout,moduletop levelzeroDeputyfunction.
 */

import { computeMaterials } from '@webnovel/core'

function argValue(argv: readonly string[], name: string): string | undefined {
  const i = argv.indexOf(`--${name}`)
  return i === -1 ? undefined : argv[i + 1]
}

export function materialsCli(argv: readonly string[]): number {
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
    const c = computeMaterials(book, { Volume, Chapter, ChapterName })
    console.log(JSON.stringify({
      ok: c.ok,
      Status: c.Status,
      dir: c.dir,
      gaps: c.gaps,
      ...(c.OutlineReference === undefined ? {} : { OutlineReference: c.OutlineReference }),
      TotalWordCount: c.TotalWordCount ?? 0,
      Segment: c.Segment ?? [],
      File: (c.File ?? []).map((f) => ({ relPath: f.relPath, content: f.content })),
    }, null, 2))
    if (!c.ok) {
      console.error(`Material preparation is not completed:${c.gaps.join(';')}`)
      return 1
    }
    return 0
  } catch (err) {
    console.error(`Abnormal material preparation:${err instanceof Error ? err.message : String(err)}`)
    return 2
  }
}
