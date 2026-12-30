import path from 'node:path'
import fs from 'node:fs'
import { currentBookProvenance } from '../repo/lock'
import { ReadonlyBookSnapshot, type ReadonlyDirectoryEntry } from './snapshot'

export class RetentionReader extends ReadonlyBookSnapshot {
  constructor(root: string, private readonly overlay: ReadonlyMap<string, string> = new Map(), private readonly ownedOperation?: string) {
    super(root)
  }

  override readFile(relative: string): string | undefined {
    const original = super.readFile(relative)
    return this.overlay.has(relative) ? this.overlay.get(relative) : original
  }

  override listDirectory(relative: string): readonly ReadonlyDirectoryEntry[] | undefined {
    let entries = super.listDirectory(relative)
    if (relative === '.webnovel' && this.ownedOperation !== undefined) {
      const held = currentBookProvenance(this.root)
      const ownerText = super.readFile('.webnovel/book.lock')
      let owned = false
      try {
        const owner = JSON.parse(ownerText ?? 'null') as { operationId?: unknown; pid?: unknown; token?: unknown } | null
        const mutex = super.listDirectory('.webnovel/writer.lock')
        const mutexText = mutex?.length === 1 && mutex[0]?.kind === 'file' && /^owner-[a-f0-9-]+\.json$/.test(mutex[0].name)
          ? super.readFile(`.webnovel/writer.lock/${mutex[0].name}`) : undefined
        owned = held?.operationId === this.ownedOperation && owner?.operationId === this.ownedOperation && owner?.pid === process.pid
          && typeof owner?.token === 'string' && mutexText === ownerText
      } catch { /* Unknown lock evidence remains visible and blocks. */ }
      if (owned) entries = entries?.filter(entry => !['book.lock', 'writer.lock'].includes(entry.name))
    }
    const additions = [...this.overlay.keys()].filter(file => path.posix.dirname(file) === relative)
    if (additions.length === 0) return entries
    const merged = new Map((entries ?? []).map(entry => [entry.name, entry]))
    for (const file of additions) if (!merged.has(path.posix.basename(file))) merged.set(path.posix.basename(file), { name: path.posix.basename(file), kind: 'file' })
    return [...merged.values()].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
  }
}

export function bookRootIdentity(root: string): string {
  const stat = fs.lstatSync(root)
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('The bookstore root must be an independent ordinary directory')
  const physical = fs.realpathSync.native(root)
  return `${process.platform === 'win32' ? physical.toLowerCase() : physical}:${stat.dev}:${stat.ino}`
}
