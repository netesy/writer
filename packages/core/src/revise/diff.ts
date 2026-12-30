/**
 * row leveldifference(M1 The whole chain of revision design §6):`manuscriptN.md` foreverfarYesfull text,diff only inReturnvalue.
 * parent version diff withcumulative stackaddshareThis implementation;heavyput(Apply sequentially/delete)YesGotCurrent text.
 * Algorithm failure does not block writes--completemanuscriptAlreadyPlace the order,diff onlyYesReturnvalueofAuxiliaryinformation.
 */

export interface DiffLine {
  readonly kind: 'Same' | 'increase' | 'delete'
  readonly text: string
}

/** row level LCS difference.inputpress \n cut(Don't press \r returnone,protectwordFestivalSemantics;emptystring → SingleemptyOK). */
export function lineDiff(oldText: string, newText: string): readonly DiffLine[] {
  const a = oldText === '' ? [''] : oldText.split('\n')
  const b = newText === '' ? [''] : newText.split('\n')
  const n = a.length
  const m = b.length
  // DP table:lcs[i][j] = a[i..] with b[j..] The longest common subsequence length of
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      lcs[i]![j] = a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!)
    }
  }
  const out: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ kind: 'Same', text: a[i]! })
      i += 1
      j += 1
    } else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) {
      out.push({ kind: 'delete', text: a[i]! })
      i += 1
    } else {
      out.push({ kind: 'increase', text: b[j]! })
      j += 1
    }
  }
  while (i < n) { out.push({ kind: 'delete', text: a[i]! }); i += 1 }
  while (j < m) { out.push({ kind: 'increase', text: b[j]! }); j += 1 }
  return out
}

/** put oldText Apply sequentially/deletedifference,heavyputout newText(cumulative diff replayablesexofrealizeBasis). */
export function replayLines(oldText: string, diffs: readonly DiffLine[]): string {
  const a = oldText === '' ? [''] : oldText.split('\n')
  const out: string[] = []
  let i = 0
  for (const d of diffs) {
    if (d.kind === 'Same') {
      out.push(a[i] ?? d.text)
      i += 1
    } else if (d.kind === 'increase') {
      out.push(d.text)
    } else {
      i += 1
    }
  }
  return out.join('\n')
}
