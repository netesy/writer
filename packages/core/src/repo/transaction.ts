/**
 * book warehouseMuchFiletransaction listwithrestore.
 *
 * single file rename stillreadThose who seeArrivecompletecontentthe boundary of;manifest Let the process run in multiple
 * rename betweenExitafterYestoputAlreadybyrecordoftargetrestoreArrivebatchstartbeforeofStatus.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { removeSync } from './remove'
import { renameSync } from './rename'
import { currentBookProvenance, GUARD_STALE_MS, lockIsStale, RUNTIME_DIR, TRANSACTION_DIR, withBookLock } from './lock'

export const QUARANTINE_DIR = `${RUNTIME_DIR}/quarantine`
import { canonicalizePath, isInsideCanonicalRoot } from '../gate/canonical'
import { safeRelPath } from './rel-path'
import { sealedChapterReason, type CheckUnsignedFinal } from './chapter-seal'

export interface OperationProvenance {
  readonly operationId?: string
  readonly bookRootIdentity?: string
  readonly sessionId?: string
  readonly agentId?: string
  readonly toolName?: string
  readonly callId?: string
  readonly targets?: readonly string[]
}

export interface TransactionOptions {
  readonly provenance?: OperationProvenance
}

interface ManifestEntry {
  readonly relPath: string
  readonly tmpRel: string
  readonly backupRel: string
  readonly contentHash: string
  readonly originalHash: string | null
  readonly hadOriginal: boolean
  readonly backupRecorded: boolean
  readonly applied: boolean
}

interface TransactionManifest {
  readonly schemaVersion: 1
  readonly id: string
  readonly createdAt: string
  readonly phase: 'staged' | 'backed-up' | 'applying' | 'committed'
  readonly entries: readonly ManifestEntry[]
  readonly provenance?: OperationProvenance
}

function safeRel(relPath: string): string {
  return safeRelPath(relPath, (problem) => new Error(problem === 'absolute' ? `The transaction path must be a relative path to the bookstore:${relPath}` : `Illegal transaction path:${relPath}`), { strict: true })
}

/** root When entering the transaction canonical ization(see runTransaction / recoverTransactions),thisinsideNochase againtimesRecalculate. */
function inside(root: string, rel: string): string {
  const abs = path.resolve(root, rel)
  if (!isInsideCanonicalRoot(root, abs)) throw new Error(`Transaction path escape library:${rel}`)
  return abs
}

/** Write a new file and flush it to disk before any rename publishes it. */
function writeDurable(file: string, content: string | Buffer, flag = 'wx'): void {
  const fd = fs.openSync(file, flag, 0o666)
  try {
    fs.writeFileSync(fd, content, typeof content === 'string' ? 'utf-8' : undefined)
    fs.fsyncSync(fd)
  } finally {
    fs.closeSync(fd)
  }
}

/** Flush a directory entry after rename; Windows cannot open directories for fsync. */
function syncDir(dir: string): void {
  if (process.platform === 'win32') return
  let fd: number | undefined
  try {
    fd = fs.openSync(dir, 'r')
    fs.fsyncSync(fd)
  } catch (error) {
    if (!['EINVAL', 'ENOTSUP', 'EISDIR'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error
  }
  finally { if (fd !== undefined) fs.closeSync(fd) }
}

function publish(tmp: string, target: string): void {
  renameSync(tmp, target)
  syncDir(path.dirname(target))
}

function syncAncestors(root: string, dir: string): void {
  for (let current = dir; ; current = path.dirname(current)) {
    syncDir(current)
    if (current === root) return
    if (path.dirname(current) === current) throw new Error('The transaction directory is not in the library')
  }
}

function manifestPath(root: string, id: string): string {
  return path.join(root, TRANSACTION_DIR, id, 'manifest.json')
}

function writeManifest(file: string, value: TransactionManifest): void {
  const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`
  try {
    writeDurable(tmp, `${JSON.stringify(value, null, 2)}\n`)
    publish(tmp, file)
  } catch (err) {
    try { removeSync(tmp) } catch { /* best effort */ }
    throw err
  }
}

function updateManifest(root: string, manifest: TransactionManifest, patch: Partial<TransactionManifest>): TransactionManifest {
  const next = { ...manifest, ...patch } as TransactionManifest
  writeManifest(manifestPath(root, manifest.id), next)
  return next
}

function parseManifest(root: string, file: string, relocated = false): TransactionManifest {
  let raw: unknown
  try { raw = JSON.parse(fs.readFileSync(file, 'utf-8')) } catch (err) {
    throw new Error(`Transaction list parsing failed:${file}:${err instanceof Error ? err.message : String(err)}`)
  }
  if (raw === null || typeof raw !== 'object') throw new Error(`The transaction list format is illegal:${file}`)
  const o = raw as Record<string, unknown>
  if (o.schemaVersion !== 1 || typeof o.id !== 'string' || !Array.isArray(o.entries)) {
    throw new Error(`transaction list version or entries illegal:${file}`)
  }
  if (!/^[A-Za-z0-9_-]{1,120}$/.test(o.id) || (!relocated && path.basename(path.dirname(file)) !== o.id)) {
    throw new Error(`transaction list id illegal:${file}`)
  }
  const entries: ManifestEntry[] = []
  for (const item of o.entries) {
    if (item === null || typeof item !== 'object') throw new Error(`Illegal transaction list entry:${file}`)
    const e = item as Record<string, unknown>
    if (typeof e.relPath !== 'string' || typeof e.tmpRel !== 'string' || typeof e.backupRel !== 'string') {
      throw new Error(`The transaction list path field is illegal:${file}`)
    }
    const expectedBackup = `${TRANSACTION_DIR}/${o.id}/backups/`
    const normalizedRel = safeRel(e.relPath)
    const normalizedTmp = safeRel(e.tmpRel)
    if (typeof e.hadOriginal !== 'boolean' || typeof e.backupRecorded !== 'boolean'
      || typeof e.applied !== 'boolean' || typeof e.contentHash !== 'string' || !/^[a-f0-9]{64}$/.test(e.contentHash)
      || (e.hadOriginal ? typeof e.originalHash !== 'string' || !/^[a-f0-9]{64}$/.test(e.originalHash) : e.originalHash !== null)) {
      throw new Error(`The transaction list recovery field is illegal:${file}`)
    }
    if (!e.backupRel.startsWith(expectedBackup)
      || path.posix.dirname(normalizedTmp) !== path.posix.dirname(normalizedRel)
      || !path.posix.basename(normalizedTmp).startsWith(`.webnovel-txn-${o.id}-`)) {
      throw new Error(`Temporary transaction list/backupPath out of bounds:${file}`)
    }
    entries.push({
      relPath: normalizedRel,
      tmpRel: normalizedTmp,
      backupRel: safeRel(e.backupRel),
      contentHash: typeof e.contentHash === 'string' ? e.contentHash : '',
      originalHash: e.hadOriginal ? e.originalHash as string : null,
      hadOriginal: e.hadOriginal === true,
      backupRecorded: e.backupRecorded === true,
      applied: e.applied === true,
    })
  }
  const phase = o.phase
  if (phase !== 'staged' && phase !== 'backed-up' && phase !== 'applying' && phase !== 'committed') {
    throw new Error(`Illegal transaction phase:${file}`)
  }
  return {
    schemaVersion: 1,
    id: o.id as string,
    createdAt: typeof o.createdAt === 'string' ? o.createdAt : '',
    phase,
    entries,
    provenance: o.provenance !== null && typeof o.provenance === 'object' ? o.provenance as OperationProvenance : undefined,
  }
}

function planRestore(root: string, entry: ManifestEntry): (() => void) | undefined {
  if (!entry.backupRecorded) return undefined
  const target = inside(root, entry.relPath)
  let original: Buffer | undefined
  if (entry.hadOriginal) {
    const backup = inside(root, entry.backupRel)
    if (!fs.existsSync(backup) || !fs.lstatSync(backup).isFile()) throw new Error(`Transaction backup is missing or illegal:${entry.relPath}`)
    original = fs.readFileSync(backup)
    if (createHash('sha256').update(original).digest('hex') !== entry.originalHash) throw new Error(`Transaction backup verification failed:${entry.relPath}`)
  }
  let current: string | null = null
  try {
    if (!fs.lstatSync(target).isFile()) throw new Error(`The transaction recovery target is not an ordinary file:${entry.relPath}`)
    current = createHash('sha256').update(fs.readFileSync(target)).digest('hex')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  if (current === entry.originalHash) return undefined
  if (current !== entry.contentHash) throw new Error(`Transaction recovery conflict, target has been modified, backup has been retained:${entry.relPath}`)
  return () => {
    if (original !== undefined) {
      const temp = inside(root, `${entry.tmpRel}.restore`)
      removeSync(temp)
      writeDurable(temp, original)
      publish(temp, target)
    } else {
      fs.unlinkSync(target)
      syncDir(path.dirname(target))
    }
  }
}

function cleanupTransaction(root: string, id: string, entries: readonly ManifestEntry[] = []): void {
  for (const entry of entries) {
    removeSync(inside(root, entry.tmpRel))
    removeSync(inside(root, `${entry.tmpRel}.restore`))
  }
  const dir = path.join(root, TRANSACTION_DIR, id)
  const done = `${dir}.done`
  renameSync(dir, done)
  syncDir(path.dirname(dir))
  try { removeSync(done) } catch { /* A settled .done directory is cleanup-only on restart. */ }
}

function rollbackTransaction(root: string, manifest: TransactionManifest): void {
  // Validate the complete recovery before modifying any file.
  const actions = [...manifest.entries].reverse().map((entry) => planRestore(root, entry))
  for (const action of actions) action?.()
  cleanupTransaction(root, manifest.id, manifest.entries)
}

interface QuarantineRecord {
  readonly id: string
  readonly reason: string
  readonly targets: readonly string[] | null
  readonly quarantinedAt: string
  readonly location: string
  /** New layout: evidence is an entry inside a trusted container, never the container itself. */
  readonly sourceName?: string
}

/**
 * putNonelawrestoreofbatchMove in wholequarantinedistrict(backup,ChecklistLeave it as is),book warehouseThe restFilecontinuewritable.
 * AlreadyknowtargetofconflictbatchStill blockedStopYesthesetargetofwrite,straightArriveAuthorProcessquarantinedistrict.
 */
function quarantine(root: string, txDir: string, id: string, reason: string, targets: readonly string[] | null): QuarantineRecord {
  const base = path.join(root, QUARANTINE_DIR)
  inside(root, QUARANTINE_DIR)
  fs.mkdirSync(base, { recursive: true })
  const name = `${id.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80)}-${randomUUID().slice(0, 8)}`
  const dest = path.join(base, name)
  fs.mkdirSync(dest)
  const record: QuarantineRecord = { id, reason, targets, quarantinedAt: new Date().toISOString(), location: `${QUARANTINE_DIR}/${name}`, sourceName: path.basename(txDir) }
  // Publish recovery metadata BEFORE removing the source transaction. Never
  // write through the quarantined entry: it may itself be an unsafe link.
  writeDurable(path.join(dest, 'quarantine.json'), `${JSON.stringify(record, null, 2)}\n`)
  syncAncestors(root, dest)
  renameSync(txDir, path.join(dest, 'transaction'))
  syncDir(dest)
  syncDir(path.dirname(txDir))
  return record
}

function ordinaryDirectory(file: string): boolean {
  try { const s = fs.lstatSync(file); return s.isDirectory() && !s.isSymbolicLink() } catch { return false }
}

function readQuarantine(root: string, name: string): QuarantineRecord {
  const location = `${QUARANTINE_DIR}/${name}`
  const dir = inside(root, location)
  if (!ordinaryDirectory(dir)) throw new Error('The quarantine directory must be a normal directory')
  const file = path.join(dir, 'quarantine.json')
  if (!fs.lstatSync(file).isFile() || fs.lstatSync(file).isSymbolicLink()) throw new Error('Quarantine records must be regular files')
  const raw: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (raw === null || typeof raw !== 'object') throw new Error('Illegal isolation record format')
  const r = raw as Record<string, unknown>
  if (typeof r.id !== 'string' || typeof r.reason !== 'string' || typeof r.quarantinedAt !== 'string'
    || (r.targets !== null && (!Array.isArray(r.targets) || !r.targets.every(t => typeof t === 'string')))
    || (r.sourceName !== undefined && (typeof r.sourceName !== 'string' || /[\\/]/.test(r.sourceName) || ['.', '..', ''].includes(r.sourceName)))) throw new Error('Illegal quarantine record field')
  const targets = r.targets === null ? null : (r.targets as string[]).map(safeRel)
  return { id: r.id, reason: r.reason, quarantinedAt: r.quarantinedAt, targets, location,
    ...(typeof r.sourceName === 'string' ? { sourceName: r.sourceName } : {}) }
}

/** Finish a metadata-first quarantine interrupted before moving its evidence. */
function finishQuarantines(root: string): void {
  for (const record of listQuarantined(root)) {
    if (record.sourceName === undefined) continue
    const dest = inside(root, record.location)
    const payload = path.join(dest, 'transaction')
    try { fs.lstatSync(payload); continue } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error }
    const source = path.join(root, TRANSACTION_DIR, record.sourceName)
    try { fs.lstatSync(source) } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue; throw error }
    renameSync(source, payload)
    syncDir(dest)
    syncDir(path.dirname(source))
  }
}

/** quarantinedistrictinbatch(supplyDiagnosiswithwritebeforegoal conflictCheck). */
export function listQuarantined(bookRoot: string): QuarantineRecord[] {
  const root = canonicalizePath(bookRoot)
  const base = path.join(root, QUARANTINE_DIR)
  if (!fs.existsSync(base)) return []
  inside(root, QUARANTINE_DIR)
  if (!ordinaryDirectory(base)) throw new Error('The quarantine area must be a normal directory')
  const records: QuarantineRecord[] = []
  for (const name of fs.readdirSync(base)) {
    try {
      records.push(readQuarantine(root, name))
    } catch {
      let targets: string[] | null = null
      for (const dir of [path.join(base, name, 'transaction'), path.join(base, name)]) {
        try {
          inside(root, path.relative(root, dir))
          if (!ordinaryDirectory(dir)) continue
          const file = path.join(dir, 'manifest.json')
          if (!fs.lstatSync(file).isFile()) continue
          inside(root, path.relative(root, file))
          targets = parseManifest(root, file, true).entries.map(e => e.relPath)
          break
        } catch { /* Unknown targets must block writes, never mean no conflicts. */ }
      }
      records.push({ id: name, reason: 'The quarantine record cannot be read, please check the retained transaction evidence first', targets, quarantinedAt: '', location: `${QUARANTINE_DIR}/${name}` })
    }
  }
  return records
}

export class TransactionConflictError extends Error {
  readonly code = 'transaction-conflict'
  constructor(message: string, readonly records: readonly QuarantineRecord[]) {
    super(message)
    this.name = 'TransactionConflictError'
  }
}

/** restoreIn the book warehouseplaceYesNot completedbatch;newappearofconflictbatchBequarantineafterreportonce. */
export function recoverTransactions(bookRoot: string): void {
  withBookLock(bookRoot, () => {
    const conflicts = recoverLocked(canonicalizePath(bookRoot))
    if (conflicts.length > 0) throw conflictError(conflicts)
  })
}

function conflictError(records: readonly QuarantineRecord[]): TransactionConflictError {
  const first = records[0]!
  return new TransactionConflictError(`Transaction recovery conflicts or cannot be recovered:${first.reason}.thebatchAlreadymoveArrive ${first.location}, the backup has been retained.${records.some(record => record.targets === null) ? 'Destination unknown, all writes suspended' : 'Files not involved in the quarantine target can continue to be written'}`, records)
}

function recoverLocked(root: string): QuarantineRecord[] {
  finishQuarantines(root)
  const dir = path.join(root, TRANSACTION_DIR)
  if (!fs.existsSync(dir)) return []
  inside(root, TRANSACTION_DIR)
  const conflicts: QuarantineRecord[] = []
  for (const id of fs.readdirSync(dir)) {
    const txDir = path.join(dir, id)
    if (/^[A-Za-z0-9_-]+\.(done|preparing)$/.test(id)) {
      try { removeSync(txDir) } catch { /* Settled or not yet published. */ }
      continue
    }
    let manifest: TransactionManifest
    try {
      if (!fs.lstatSync(txDir).isDirectory()) throw new Error(`The transaction directory is illegal:${id}`)
      const file = path.join(txDir, 'manifest.json')
      if (!fs.existsSync(file)) throw new Error(`Transaction list is missing:${id}`)
      manifest = parseManifest(root, file)
    } catch (err) {
      // Without a readable manifest nothing can be restored; keep the evidence aside.
      conflicts.push(quarantine(root, txDir, id, err instanceof Error ? err.message : String(err), null))
      continue
    }
    try {
      if (manifest.phase === 'committed') cleanupTransaction(root, manifest.id, manifest.entries)
      else rollbackTransaction(root, manifest)
    } catch (err) {
      conflicts.push(quarantine(root, txDir, id, err instanceof Error ? err.message : String(err), manifest.entries.map((entry) => entry.relPath)))
    }
  }
  return conflicts
}

export function assertWritableTargets(bookRoot: string, relPaths: readonly string[]): void {
  checkWritableTargets(bookRoot, relPaths)
}

function checkWritableTargets(bookRoot: string, relPaths: readonly string[], checkUnsignedFinal?: CheckUnsignedFinal): void {
  const root = canonicalizePath(bookRoot)
  const physical = (rel: string): string => canonicalizePath(inside(root, safeRel(rel)))
  const identity = (absolute: string): string => process.platform === 'win32' ? absolute.toLowerCase() : absolute
  const resolved = relPaths.map(physical)
  const requested = new Set(resolved.map(identity))
  const blocked = listQuarantined(root).filter((record) => record.targets === null || record.targets.some((target) => requested.has(identity(physical(target)))))
  if (blocked.length) {
    const record = blocked[0]!
    throw new TransactionConflictError(`The target file belongs to an isolated conflict transaction and cannot be written yet:${record.targets === null ? 'The destination of the quarantined transaction is unknown and all writes are suspended' : relPaths.join(',')}.pleasefirstCheck ${record.location} inbackup,ProcessafterDeletetheDirectory`, blocked)
  }
  const sealed = sealedChapterReason(root, [...relPaths, ...resolved.map(target => path.relative(root, target))], checkUnsignedFinal)
  if (sealed) throw new Error(sealed)
}

/** create,executeandinsuccessafterSubmitoneMuchFileaffairs. */
export function runTransaction(
  bookRoot: string,
  ops: readonly { readonly relPath: string; readonly content: string }[],
  options: TransactionOptions = {},
): void {
  runChapterTransaction(bookRoot, ops, options)
}


function runChapterTransaction(bookRoot: string, ops: readonly { readonly relPath: string; readonly content: string }[], options: TransactionOptions, checkUnsignedFinal?: CheckUnsignedFinal): void {
  withBookLock(bookRoot, () => {
    const root = canonicalizePath(bookRoot)
    recoverLocked(root)
    const relPaths = ops.map((op) => safeRel(op.relPath))
    checkWritableTargets(root, relPaths, checkUnsignedFinal)
    runLocked(root, ops, options)
  }, { ...options.provenance, targets: ops.map((op) => op.relPath) })
}

function runLocked(root: string, ops: readonly { readonly relPath: string; readonly content: string }[], options: TransactionOptions): void {
  if (ops.length === 0) return
  const id = `${Date.now().toString(36)}-${process.pid}-${randomBytes(5).toString('hex')}`
  const normalized = ops.map((op) => ({ relPath: safeRel(op.relPath), content: op.content }))
  for (const op of normalized) {
    const first = op.relPath.split('/')[0]?.toLowerCase()
    if (first === RUNTIME_DIR || first === '.git') throw new Error(`The transaction target is the reserved path:${op.relPath}`)
    inside(root, op.relPath)
  }
  if (new Set(normalized.map((op) => op.relPath)).size !== normalized.length) {
    throw new Error('Duplicate transaction target path')
  }
  const txRoot = path.join(root, TRANSACTION_DIR, id)
  inside(root, TRANSACTION_DIR)
  const preparing = `${txRoot}.preparing`
  fs.mkdirSync(path.join(preparing, 'backups'), { recursive: true })
  let entries: ManifestEntry[] = normalized.map((op, index) => {
    const relPath = op.relPath
    const dest = inside(root, relPath)
    const tmp = path.join(path.dirname(dest), `.webnovel-txn-${id}-${index}.tmp`)
    return {
      relPath,
      tmpRel: path.relative(root, tmp).split(path.sep).join('/'),
      backupRel: path.join(TRANSACTION_DIR, id, 'backups', `${index}.bak`).split(path.sep).join('/'),
      contentHash: createHash('sha256').update(op.content, 'utf-8').digest('hex'),
      originalHash: null,
      hadOriginal: false,
      backupRecorded: false,
      applied: false,
    }
  })
  let manifest: TransactionManifest = {
    schemaVersion: 1,
    id,
    createdAt: new Date().toISOString(),
    phase: 'staged',
    entries,
    provenance: options.provenance ?? currentBookProvenance(root),
  }
  writeManifest(path.join(preparing, 'manifest.json'), manifest)
  renameSync(preparing, txRoot)
  syncAncestors(root, txRoot)
  try {
    for (let i = 0; i < normalized.length; i += 1) {
      const dest = inside(root, entries[i]!.relPath)
      fs.mkdirSync(path.dirname(dest), { recursive: true })
      syncAncestors(root, path.dirname(dest))
      writeDurable(inside(root, entries[i]!.tmpRel), normalized[i]!.content)
    }
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i]!
      const dest = inside(root, entry.relPath)
      const exists = fs.existsSync(dest)
      if (exists && !fs.lstatSync(dest).isFile()) throw new Error(`The transaction target is not an ordinary file:${entry.relPath}`)
      if (exists) {
        writeDurable(inside(root, entry.backupRel), fs.readFileSync(dest))
        syncDir(path.dirname(inside(root, entry.backupRel)))
      }
      const originalHash = exists ? createHash('sha256').update(fs.readFileSync(inside(root, entry.backupRel))).digest('hex') : null
      entries = entries.map((candidate, index) => index === i
        ? { ...candidate, hadOriginal: exists, backupRecorded: true, originalHash }
        : candidate)
      manifest = updateManifest(root, manifest, { phase: i === entries.length - 1 ? 'backed-up' : 'staged', entries })
    }
    manifest = updateManifest(root, manifest, { phase: 'applying', entries })
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i]!
      entries = entries.map((candidate, index) => index === i ? { ...candidate, applied: true } : candidate)
      manifest = updateManifest(root, manifest, { entries })
      publish(inside(root, entry.tmpRel), inside(root, entry.relPath))
    }
    manifest = updateManifest(root, manifest, { phase: 'committed', entries })
    cleanupTransaction(root, id, entries)
  } catch (err) {
    if (manifest.phase === 'committed') return
    // The commit-marker rename can succeed before its directory fsync fails.
    // Never roll back behind a committed marker: a later crash would otherwise
    // make recovery accept a partially rolled-back batch as committed.
    const published = parseManifest(root, manifestPath(root, id))
    if (published.phase === 'committed') throw new Error('The transaction content has been written, but persistence confirmation failed. The transaction list has been retained. Please check the disk and try recovery again.', { cause: err })
    try { rollbackTransaction(root, manifest) } catch (rollbackErr) {
      throw new Error(`Transaction write failed and recovery failed:${err instanceof Error ? err.message : String(err)};${rollbackErr instanceof Error ? rollbackErr.message : String(rollbackErr)}`, { cause: err })
    }
    throw new Error(`Transaction write failed(Restored):${err instanceof Error ? err.message : String(err)}`, { cause: err })
  }
}

/** let scaffolding/DiagnosiscodeknowTaoruntimeDirectoryBelongs to thisplug-in. */
export function runtimeIgnoreLine(): string {
  return `${RUNTIME_DIR}/`
}

/** book warehouserunDirectoryDiagnosis:Residuelockwithquarantinebatch(read only,NochangeanyFile). */
export function diagnoseBookRuntime(bookRoot: string): string[] {
  const notes: string[] = []
  const runtime = path.join(bookRoot, RUNTIME_DIR)
  const guard = path.join(runtime, 'acquire.lock')
  const lock = path.join(runtime, 'book.lock')
  if (fs.existsSync(guard) && lockIsStale(guard, GUARD_STALE_MS)) notes.push('Residue .webnovel/acquire.lock:downtimeswritetimeWill automaticallyreturnreceive')
  if (fs.existsSync(lock) && lockIsStale(lock)) notes.push('Residue .webnovel/book.lock:holdYesprocessAlreadyExit,downtimeswritetimeWill automaticallyreturnreceive')
  for (const record of listQuarantined(bookRoot)) {
    const targets = record.targets === null ? 'target unknown' : `involving ${record.targets.join(',')}`
    notes.push(`Isolated transactions ${record.location}(${targets}):${record.reason}. The author please check the backup and delete the directory after processing.`)
  }
  return notes
}
