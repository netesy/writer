import { performance } from 'node:perf_hooks'
// Node ≥22.6 Type stripping and running source code directly:No reliance on build artifacts,`pnpm build` It is a pure type access control(dsh Same style:
// tsc Only do aggregate type checking,The product is produced by the packager--see 08-22 Locally integrated trap record #12).
import { deriveChapter } from '../packages/core/src/derive/derive.ts'

const facts = Array.from({ length: 200 }, (_, index) => ({
  key: { Volume: Math.floor(index / 50) + 1, Chapter: index + 1, ChapterName: `Chapter_2${index + 1}` },
  WindowReady: true,
  CandidateOutline: false,
  ConfirmDetails: index > 0,
  MaterialPackageStatus: index % 11 === 0 ? 'writable' : null,
  ThereIsADraft: false,
  TheOnlyManuscriptToBeReviewed: false,
  HaveAuditRecords: false,
  ReviewCompleted: false,
  CompletePackageToBeFinalized: false,
  Ruling: null,
  Finalized: false,
  RequiresReviewMark: [],
}))

const start = performance.now()
let checksum = 0
for (const fact of facts) checksum += deriveChapter(fact).row
const elapsed = performance.now() - start
console.log(JSON.stringify({ chapters: facts.length, elapsedMs: Number(elapsed.toFixed(3)), checksum }))
