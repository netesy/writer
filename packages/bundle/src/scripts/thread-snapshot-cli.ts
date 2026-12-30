import { threadLedgerSnapshot } from '@webnovel/core'

export function threadSnapshotCli(argv: readonly string[]): number {
  const bookIdx = argv.indexOf('--book')
  const book = bookIdx >= 0 ? argv[bookIdx + 1]?.trim() : undefined
  const capIdx = argv.indexOf('--chapter-cap')
  const cap = capIdx >= 0 ? Number(argv[capIdx + 1]) : undefined
  if (!book) {
    console.error('prefixparametersError:Must be passed --book Book warehouse path')
    return 1
  }
  try {
    const snap = threadLedgerSnapshot(book, cap !== undefined && Number.isInteger(cap) ? { ChapterCap: cap } : undefined)
    console.log(JSON.stringify(snap, null, 2))
    return snap.ok ? 0 : 1
  } catch (err) {
    console.error(`Abnormal thread snapshot:${err instanceof Error ? err.message : String(err)}`)
    return 2
  }
}
