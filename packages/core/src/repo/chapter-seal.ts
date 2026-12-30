import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { canonicalizePath } from '../gate/canonical'
import { LAYOUT, normalizeChapterName, paths, pad } from './paths'

export const ARCHIVE_RECEIPT_DIR = 'Draft area/.archive-receipts'

export function packageReceiptScope(packagePath: string, mode: 'ch' | 'retcon'): string {
  return createHash('sha256').update(JSON.stringify({ mode, package: packagePath })).digest('hex')
}

function chapterArtifact(relative: string): { volume: number; name: string } | undefined {
  const parts = path.posix.normalize(relative.replaceAll('\\', '/')).split('/')
  const [base, kind, filename] = process.platform === 'win32' ? parts.map(part => part.replace(/[. ]+$/, '')) : parts
  if (base !== 'Draft area' || !filename || !kind) return undefined
  const suffix = kind === 'Review' ? '.json' : ''
  if (!suffix && !['Draft', 'Material package', 'Final preparation'].includes(kind)) return undefined
  if (suffix && !(process.platform === 'win32' ? filename.toLowerCase() : filename).endsWith(suffix)) return undefined
  const match = /^volume(\d+)-(.+)$/.exec(suffix ? filename.slice(0, -suffix.length) : filename)
  if (!match) return undefined
  return { volume: Number(match[1]), name: match[2]! }
}

function nameKey(name: string): string {
  const key = normalizeChapterName(name)
  return process.platform === 'win32' ? key.toLowerCase() : key
}

export type CheckUnsignedFinal = (absolutePath: string) => boolean

export function createChapterSealLookup(root: string, checkUnsignedFinal?: CheckUnsignedFinal) {
  const directories = new Map<string, Map<string, fs.Dirent[]>>()
  const checked = new Map<string, string | undefined>()
  let receivedFinals: Set<string> | undefined

  function chapterFiles(directory: string, name: string): fs.Dirent[] {
    let titles = directories.get(directory)
    if (!titles) {
      titles = new Map()
      const stat = fs.lstatSync(directory, { throwIfNoEntry: false })
      if (stat && !stat.isDirectory()) throw new Error('Chapter table of contents cannot be verified')
      const pattern = process.platform === 'win32' ? /^\d+-(.+)\.md$/i : /^\d+-(.+)\.md$/
      if (stat) for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const match = pattern.exec(entry.name)
        if (!match) continue
        const key = nameKey(match[1]!)
        const entries = titles.get(key) ?? []
        entries.push(entry)
        titles.set(key, entries)
      }
      directories.set(directory, titles)
    }
    return titles.get(nameKey(name)) ?? []
  }

  function hasOrphanedArchive(volume: number, title: string, receipts: string): boolean {
    const summaries = chapterFiles(path.join(root, LAYOUT.VolumePlanning(volume), 'Chapter summary'), title)
    if (summaries.length === 0) return false
    if (!receivedFinals) {
      const outputs = new Set<string>()
      for (const file of fs.readdirSync(receipts, { withFileTypes: true })) {
        if (!file.isFile() || !/^[0-9a-f]{64}\.json$/.test(file.name)) throw new Error('Archived receipt cannot be verified')
        const { receipt } = JSON.parse(fs.readFileSync(path.join(receipts, file.name), 'utf8'))
        for (const output of receipt.outputs) if (typeof output.relPath === 'string' && output.relPath.startsWith('Finalize/')) {
          outputs.add(nameKey(output.relPath))
        }
      }
      receivedFinals = outputs
    }
    return summaries.some(entry => receivedFinals!.has(nameKey(`${LAYOUT.Finalize(volume)}/${entry.name}`)))
  }

  function inspect(volume: number, name: string, reason: string): string | undefined {
    const directory = path.join(root, LAYOUT.Finalize(volume))
    const finals = chapterFiles(directory, name)
    for (const entry of finals) {
      if (!checkUnsignedFinal || !entry.isFile() || !checkUnsignedFinal(path.join(directory, entry.name))) return reason
    }
    const receipts = path.join(root, ARCHIVE_RECEIPT_DIR)
    const receiptDirectory = fs.lstatSync(receipts, { throwIfNoEntry: false })
    if (!receiptDirectory) return undefined
    if (!receiptDirectory.isDirectory()) return 'Unable to verify archived receipt directory, unmodified chapters are archived'
    const packagePath = path.relative(canonicalizePath(root), canonicalizePath(path.join(root, paths.PendingPackageCatalog(volume, name)))).split(path.sep).join('/')
    const receipt = path.join(receipts, `${packageReceiptScope(packagePath, 'ch')}.json`)
    const stamp = fs.lstatSync(receipt, { throwIfNoEntry: false })
    if (stamp && (!checkUnsignedFinal || !finals.length || !stamp.isFile() || JSON.parse(fs.readFileSync(receipt, 'utf8')).receipt?.schema !== 1)) return reason
    if (!finals.length && hasOrphanedArchive(volume, name, receipts)) return reason
    return undefined
  }
  return (target: string): string | undefined => {
    const chapter = chapterArtifact(target)
    if (!chapter) return undefined
    const identity = `Volume${pad(chapter.volume)}-${chapter.name}`
    if (!checked.has(identity)) {
      try {
        checked.set(identity, inspect(chapter.volume, chapter.name, `${identity} Finalized,originaldraftandpassedChengFileJust doLeave a file;needCorrectionFinalizepleasegoCompensation for eating books`))
      } catch {
        checked.set(identity, `${identity} ofFinalizeorreceiveAccording toUnable to read,Not yetModifyChapterLeave a file`)
      }
    }
    return checked.get(identity)
  }
}

export function sealedChapterReason(root: string, targets: readonly string[], checkUnsignedFinal?: CheckUnsignedFinal): string | undefined {
  const lookup = createChapterSealLookup(root, checkUnsignedFinal)
  for (const target of targets) {
    const reason = lookup(target)
    if (reason) return reason
  }
  return undefined
}
