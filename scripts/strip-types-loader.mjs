/**
 * Node Type stripping and direct source code parsing hook:Source code in the warehouse tsc/vite Use relative import without extension,
 * Node ESM require explicit extension--Here's a patch on relative imports `.ts`(benchmark-impact use).
 */
import path from 'node:path'

export async function resolve(specifier, context, next) {
  if ((specifier.startsWith('./') || specifier.startsWith('../')) && path.extname(specifier) === '') {
    try {
      return await next(`${specifier}.ts`, context)
    } catch {
      // Directory entry(../provenance → provenance/index.ts)or does not exist:Leave it to default analysis
      try {
        return await next(`${specifier}/index.ts`, context)
      } catch {
        // Leave it to the default analysis to report the original error.
      }
    }
  }
  return next(specifier, context)
}
