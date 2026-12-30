import { relPathProblem } from './rel-path'
/**
 * Source citation syntax(Format specification §7.2,Simplify inheritance v7 agreement).
 *
 * four legal forms:
 *   Source:<Same warehouse path>@<Version ID>
 *   Source:Author customized
 *   Source:Dialogue and co-creation
 *   Source:knowledge base/<Library>/<Entry path>@<version>   ← Only quotations allowed;The main text can only be cut into the draft area and material package.
 */

export type SourceRef =
  | { readonly kind: 'Inside the warehouse'; readonly path: string; readonly version: string }
  | { readonly kind: 'AuthorCustomized' }
  | { readonly kind: 'Dialogue and co-creation' }
  | { readonly kind: 'knowledge base'; readonly library: string; readonly entry: string; readonly version: string }

/** Parse a line of source citations;Illegal return null(The caller decides the error level). */
export function parseSourceRef(line: string): SourceRef | null {
  const t = line.trim()
  if (t === 'Source:Author customized' || t === 'Source: Customized by the author') return { kind: 'AuthorCustomized' }
  if (t === 'Source:Dialogue and co-creation' || t === 'Source: Dialogue and Co-creation') return { kind: 'Dialogue and co-creation' }
  const m = /^(?:Source|Source)[::]\s*(.+)$/.exec(t)
  if (!m) return null
  const value = m[1]!.trim()
  if (value.startsWith('knowledge base/')) {
    // knowledge base/<Library>/<Entry path>@<version>
    const km = /^knowledge base\/([^/@]+)\/(.+)@([^/@]+)$/.exec(value)
    if (!km) return null
    return { kind: 'knowledge base', library: km[1]!, entry: km[2]!, version: km[3]! }
  }
  // Same warehouse path@version(Path contains forward slash;Ban by path segment ..,Disable drive letters and absolute paths)
  const pm = /^(.+?)@([^/@]+)$/.exec(value)
  if (!pm) return null
  const p = pm[1]!
  if (relPathProblem(p) !== null || p.startsWith('/')) return null
  return { kind: 'Inside the warehouse', path: p, version: pm[2]! }
}

/** Document surface constraints referenced by knowledge base(Format specification §1):Only quotations are allowed in the true source area,not allowedCopyText. */
export function isKnowledgeRef(ref: SourceRef): ref is Extract<SourceRef, { kind: 'knowledge base' }> {
  return ref.kind === 'knowledge base'
}
