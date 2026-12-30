/**
 * Affects analysis scripts CLI logic(R21:novel_analyze_impact Just count,wholeaoutgodoSkillsscript).
 *
 * This module is bundle entranceExport,eachSkills scripts Thin entry dynamic directory under the directory lib call.
 * read onlyNowrite:analyzeImpact Yespurereadreverseclosure;argv enter,Exit codeout,moduletop levelzeroDeputyfunction.
 */

import { analyzeImpact } from '@webnovel/core'

function argValue(argv: readonly string[], name: string): string | undefined {
  const i = argv.indexOf(`--${name}`)
  return i === -1 ? undefined : argv[i + 1]
}

export function analyzeImpactCli(argv: readonly string[]): number {
  const book = argValue(argv, 'book')?.trim()
  const ChangePath = argValue(argv, 'ChangePath')?.trim()
  if (!book) {
    console.error('prefixparametersError:Must be passed --book Book warehouse path')
    return 1
  }
  if (!ChangePath) {
    console.error('prefixparametersError:Must be passed --Change path Relative path in book warehouse')
    return 1
  }
  try {
    const report = analyzeImpact(book, ChangePath, {
      MaximumNumberOfHops: argValue(argv, 'MaximumNumberOfHops') === undefined ? undefined : Number(argValue(argv, 'MaximumNumberOfHops')),
      StopAt: argValue(argv, 'Ending at finalized') === undefined ? undefined : argValue(argv, 'Ending at finalized') === 'false' ? null : 'Finalized',
    })
    console.log(JSON.stringify(report, null, 2))
    return 0
  } catch (err) {
    console.error(`Impact analysis exception:${err instanceof Error ? err.message : String(err)}`)
    return 2
  }
}
