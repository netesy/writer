/**
 * discovery contract(Plug-in specifications §9).
 */

import type { Finding, DispositionStatus } from '@webnovel/core'

export type { Finding }

export function makeFinding(partial: Omit<Finding, 'Dispose' | 'DispositionStatus'> & { readonly DispositionStatus?: DispositionStatus }): Finding {
  const DispositionStatus = partial.DispositionStatus ?? 'Pending'
  return { ...partial, DispositionStatus, Dispose: DispositionStatus }
}
