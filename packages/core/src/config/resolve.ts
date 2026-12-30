/**
 * Plug-in configuration service·minimal resolution(D50 The first two levels of the four-level scope:Default plugin→Author profile).
 * Entire coverage,No field-level merge;everyitemTake effectvalueYesjudgeSource.
 */

export interface Layer {
  readonly name: string
  readonly values: Readonly<Record<string, unknown>>
}

export interface ResolvedItem<T = unknown> {
  readonly key: string
  readonly value: T
  readonly fromLayer: string
}

/** full coverage analysis:The latter completely covers the former,Never do field-level merges(D50). */
export function resolveLayers(layers: readonly Layer[]): ReadonlyArray<ResolvedItem> {
  const out = new Map<string, ResolvedItem>()
  for (const layer of layers) {
    for (const [key, value] of Object.entries(layer.values)) {
      out.set(key, { key, value, fromLayer: layer.name })
    }
  }
  return [...out.values()].sort((a, b) => a.key.localeCompare(b.key, 'zh-Hans-CN'))
}
