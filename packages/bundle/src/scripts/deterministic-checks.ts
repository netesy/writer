/**
 * determinism check script CLI logic(R21「The script is just calculated but not written").
 *
 * This module has a thin entrance `skills/novel-review/scripts/Deterministic check.mjs` Dynamic introduction lib call.
 * Just count but don't write:computeReview Pure calculation zero write disk(R21 Before placing the code runReview onceinThis is straightfallAudit records,
 * 2026-09-05 Real machineafterSplit);Deterministic moduleofDiscoveryby the Lord Agent resident tool
 * novel_record_review_findings Write back to disk module by module(Writer),this letternumberonlyputwrite back payloadhitArrive stdout.
 * letternumberkeeppure functionform(argv enter,Exit codeout),moduletop levelNot allowedYesDeputyfunction.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { computeReview, listChecks } from '@webnovel/review'

interface Args {
  readonly book: string
  readonly Volume: number
  readonly Chapter: number
  readonly ChapterName: string
  readonly ReviewMaterials: boolean
}

function parseArgs(argv: readonly string[]): Args {
  const values = new Map<string, string>()
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (!token?.startsWith('--')) continue
    const name = token.slice(2)
    const value = argv[i + 1]
    if (value === undefined || value.startsWith('--')) throw new Error(`parameters ${token} missing value`)
    values.set(name.replace(/[\s_-]/g, '').toLowerCase(), value)
    i += 1
  }
  const book = values.get('book')?.trim()
  const ChapterName = values.get('chaptername')?.trim()
  const Volume = Number(values.get('volume'))
  const Chapter = Number(values.get('chapter'))
  if (!book) throw new Error('Must be passed --book Book warehouse path')
  if (!Number.isInteger(Volume) || Volume <= 0) throw new Error('--volume Must be a positive integer')
  if (!Number.isInteger(Chapter) || Chapter <= 0) throw new Error('--Chapter Must be a positive integer')
  if (!ChapterName) throw new Error('Must be passed --Chapter name')
  return { book, Volume, Chapter, ChapterName, ReviewMaterials: values.get('reviewmaterials') === 'true' }
}

export function runChecksCli(argv: readonly string[]): number {
  let args: Args
  try {
    args = parseArgs(argv)
  } catch (err) {
    console.error(`Preparameter error:${err instanceof Error ? err.message : String(err)}`)
    return 1
  }
  if (!fs.existsSync(args.book) || !fs.statSync(args.book).isDirectory()) {
    console.error(`The book warehouse does not exist:${path.resolve(args.book)}`)
    return 1
  }
  try {
    const result = computeReview(args.book, { Volume: args.Volume, Chapter: args.Chapter, ChapterName: args.ChapterName })
    if (!result.ok || result.record === null || result.TextStatistics === undefined) {
      console.error(`Deterministic check not run:${result.reason ?? 'unknown reason'}`)
      return 1
    }
    const record = result.record
    const counts = Object.entries(record.Module)
      .filter(([, state]) => state.Complete === true)
      .map(([name]) => `${name}:${record.Question.filter((finding) => finding.ModuleName === name).length}`)
      .join(',') || '(none)'
    // write back payload(R21 Just count but don't write):Deterministic module(Registered run of)Output findings module by module,
    // eachmoduleallcarrythistimesactualinputoffingerprint,Lord Agent As iswrite back;Empty findingsalsowantwrite back(Setup completed).
    const deterministic = new Set(listChecks().filter((c) => c.run !== undefined).map((c) => c.Name_2))
    const WriteBack = [...deterministic].map((ModuleName) => ({
      ModuleName,
      ReadingFingerprints: record.ReadingFingerprints,
      Discovery: record.Question.filter((f) => f.ModuleName === ModuleName),
    }))
    if (args.ReviewMaterials) {
      console.log(JSON.stringify({ ok: true, ReadingFingerprints: record.ReadingFingerprints, TextStatistics: result.TextStatistics, LengthCheck: result.LengthCheck, MaterialSection: result.MaterialSection, WriteBackPayload: WriteBack }, null, 2))
      return 0
    }
    console.log(`Deterministic check completed:${counts}`)
    console.log(`Module writeback is complete:${record.Complete ? 'true' : 'false'}`)
    console.log(JSON.stringify({ TextStatistics: result.TextStatistics, LengthCheck: result.LengthCheck }, null, 2))
    console.log('write back payload(by novel_record_review_findings Write back module by module):')
    console.log(JSON.stringify(WriteBack, null, 2))
    return 0
  } catch (err) {
    console.error(`Deterministic check exception:${err instanceof Error ? err.message : String(err)}`)
    return 2
  }
}
