/**
 * Minimal export script CLI logic(Task 13:ExportArriveAuthorselectedDirectory,writediskAfter the originalFileTools).
 *
 * Pure calculation zero write disk:computeExport with inspectExportTarget allNo files left;scriptputCollectionwithSource
 * ChecklistFull text(precisewritediskload)hitArrive stdout Offer to the Lord Agent Preview,andattachedtarget directoryread onlyCheckresult.
 * The actual disk writing is done by the master Agent towardsAuthor confirmedafterComplete(targetUsuallyinbook warehousefenceOutside,List final placement).
 * argv enter,Exit codeout,moduletop levelzeroDeputyfunction.
 */

import { computeExport, inspectExportTarget, verifyExportTarget, type ExportScope } from '@webnovel/core'

function argValue(argv: readonly string[], name: string): string | undefined {
  const i = argv.indexOf(`--${name}`)
  return i === -1 ? undefined : argv[i + 1]
}

function optionalPositiveInt(argv: readonly string[], name: string): number | undefined | null {
  const raw = argValue(argv, name)
  if (raw === undefined) return undefined
  const value = Number(raw)
  if (!Number.isSafeInteger(value) || value < 1) return null
  return value
}

export function exportCli(argv: readonly string[]): number {
  const allowed = new Set(['--book', '--target', '--volume', '--Start a chapter', '--stop chapter', '--Verify'])
  const seen = new Set<string>()
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i]!
    const value = argv[i + 1]
    if (!allowed.has(flag) || seen.has(flag) || value === undefined || !value.trim() || value.startsWith('--')) {
      console.error(`Preparameter error: unknown or duplicate options, or options with missing values:${flag}`)
      return 1
    }
    seen.add(flag)
  }
  const book = argValue(argv, 'book')?.trim()
  const target = argValue(argv, 'Target')?.trim()
  const verification = argValue(argv, 'Verify')
  if (verification !== undefined && (verification !== 'true' || !target)) {
    console.error('prefixparametersError:VerifyMustpass --Verify true and --target Directory')
    return 1
  }
  if (!book) {
    console.error('prefixparametersError:Must be passed --book Book warehouse path')
    return 1
  }
  const scope: { -readonly [K in keyof ExportScope]: ExportScope[K] } = {}
  for (const name of ['Volume', 'StartAChapter', 'StopChapter'] as const) {
    const value = optionalPositiveInt(argv, name)
    if (value === null) {
      console.error(`prefixparametersError:--${name} Must be a positive integer`)
      return 1
    }
    if (value !== undefined) scope[name] = value
  }
  try {
    const c = computeExport(book, scope)
    const names = c.ok ? [c.CollectionFile, c.ManifestFile] : []
    const inspected = target ? inspectExportTarget(book, target, names) : null
    const verified = verification === 'true' && target ? verifyExportTarget(book, target, c) : null
    const ok = c.ok && (verified !== null ? verified.ok : inspected === null || inspected.ok)
    console.log(JSON.stringify({
      ok,
      gaps: c.gaps,
      BookTitle: c.BookTitle,
      Range: c.Range,
      ChapterNumber_2: c.ChapterList.length,
      TotalWordCount: c.TotalWordCount,
      CollectionFile: c.CollectionFile,
      ManifestFile: c.ManifestFile,
      CollectionHash: c.CollectionHash,
      ChapterList: c.ChapterList.map(({ Text_2: _Text, ...entry }) => entry),
      Target: inspected,
      Verify: verified,
      File: ok && verified === null ? [{ Name_2: c.CollectionFile, content: c.Collection }, { Name_2: c.ManifestFile, content: c.Checklist }] : [],
    }, null, 2))
    if (!c.ok) {
      console.error(`Minimal export not completed:${c.gaps.join(';')}`)
      return 1
    }
    if (verified !== null) {
      if (!verified.ok) console.error(`Export verification failed:${verified.problems.join(';')}`)
      return verified.ok ? 0 : 1
    }
    if (inspected !== null && !inspected.ok) {
      console.error(`Export target is not available:${[...inspected.problems, ...(inspected.Conflict.length ? [`A file with the same name already exists and will not be overwritten. Please select a new directory:${inspected.Conflict.join(',')}`] : [])].join(';')}`)
      return 1
    }
    return 0
  } catch (err) {
    console.error(`Minimal export exception:${err instanceof Error ? err.message : String(err)}`)
    return 2
  }
}
