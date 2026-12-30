/**
 * path canonicalization with membership(dsh Align batches at runtime).
 *
 * Cover:Drive letter case,relative pathAbsolute,No deep path exists(longest existing ancestor+tailsegment),
 * junction/symlink Alias(before repairMisjudgmentescape),`\\?\` long pathprefix,escapeStill refuse.
 */
import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { canonicalizePath, isInsidePath, resolveInsideBook, stripDevicePrefix } from '../src/index'
import { removeFixtureSync } from './helpers/remove-fixture'

const roots: string[] = []
function mkDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  roots.push(dir)
  return dir
}
afterAll(() => {
  for (const r of roots) {
    try { removeFixtureSync(r) } catch { /* Windows handle delay */ }
  }
})

const IS_WIN = process.platform === 'win32'

describe('canonicalizePath', () => {
  it('Relative paths are made absolute and equal to resolve consistent', () => {
    const c = canonicalizePath('some/relative/path')
    expect(path.isAbsolute(c)).toBe(true)
  })

  it('No deep path exists:Take the longest existing ancestor realpath and spell it back to the end', () => {
    const base = mkDir('webnovel-can-')
    const deep = path.join(base, 'directory that does not exist', 'deeper', 'draft.md')
    const c = canonicalizePath(deep)
    expect(c.startsWith(canonicalizePath(base))).toBe(true)
    expect(c.endsWith(path.join('directory that does not exist', 'deeper', 'draft.md'))).toBe(true)
  })

  it('stripDevicePrefix:peel \\\\?\\ with \\\\?\\UNC\\ prefix', () => {
    if (!IS_WIN) {
      expect(stripDevicePrefix('/a/b')).toBe('/a/b')
      expect(stripDevicePrefix('\\\\?\\C:\\a\\b')).toBe('\\\\?\\C:\\a\\b')
      return
    }
    expect(stripDevicePrefix('\\\\?\\C:\\a\\b')).toBe('C:\\a\\b')
    expect(stripDevicePrefix('\\\\?\\UNC\\srv\\share\\a')).toBe('\\\\srv\\share\\a')
    expect(stripDevicePrefix('C:\\a\\b')).toBe('C:\\a\\b')
  })

  it('Drive letter case normalization(win32)', () => {
    if (!IS_WIN) return
    const lower = 'c:\\'
    const c = canonicalizePath(lower)
    expect(c.startsWith('C:')).toBe(true)
  })

  it('junction/symlink Aliases resolve to real target', () => {
    const base = mkDir('webnovel-can-alias-')
    const realDir = path.join(base, 'real directory')
    fs.mkdirSync(realDir, { recursive: true })
    const linkPath = path.join(base, 'Alias directory')
    try {
      fs.symlinkSync(realDir, linkPath, IS_WIN ? 'junction' : 'dir')
    } catch {
      // The environment does not support symbolic links:Skip this example(Insufficient authority CI Wait)
      return
    }
    const c = canonicalizePath(path.join(linkPath, 'subfile.md'))
    expect(c.startsWith(canonicalizePath(realDir))).toBe(true)
    expect(c.includes('Alias directory')).toBe(false)
  })
})

describe('isInsidePath', () => {
  it('Strict inclusion judgment is established,The root itself is not included,external position rejection', () => {
    const base = mkDir('webnovel-can-inside-')
    const child = path.join(base, 'son')
    fs.mkdirSync(child, { recursive: true })
    expect(isInsidePath(base, child)).toBe(true)
    expect(isInsidePath(base, path.join(child, 'No matter how deep', 'x.md'))).toBe(true)
    expect(isInsidePath(base, base)).toBe(false)
    expect(isInsidePath(base, path.dirname(base))).toBe(false)
  })

  it('Alias path(child)still contained--before repair junction Alias misjudgment escape', () => {
    const base = mkDir('webnovel-can-gate-')
    const realDir = path.join(base, 'book warehouse')
    fs.mkdirSync(path.join(realDir, 'DraftArea'), { recursive: true })
    const alias = path.join(base, 'Book warehouse alias')
    try {
      fs.symlinkSync(realDir, alias, IS_WIN ? 'junction' : 'dir')
    } catch {
      return
    }
    expect(isInsidePath(realDir, path.join(alias, 'DraftArea', 'manuscript.md'))).toBe(true)
    // resolveInsideBook Release with the same caliber(before repairMisjudgmentpath escape book warehouse roots")
    const r = resolveInsideBook(realDir, path.join(alias, 'DraftArea', 'manuscript.md'))
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.relPath.replace(/\\/g, '/')).toBe('Draft area/manuscript.md')
  })

  it('The drive letter case is the same as \\\\?\\ Form does not affect membership(win32)', () => {
    if (!IS_WIN) return
    const base = mkDir('webnovel-can-drive-')
    const child = path.join(base, 'son')
    fs.mkdirSync(child, { recursive: true })
    const drive = child.slice(0, 1)
    expect(isInsidePath(base, `${drive.toLowerCase()}${child.slice(1)}`)).toBe(true)
    expect(isInsidePath(base, `\\\\?\\${child}`)).toBe(true)
  })

  it('resolveInsideBook:Really refuse to escape', () => {
    const base = mkDir('webnovel-can-esc-')
    const book = path.join(base, 'book warehouse')
    fs.mkdirSync(book, { recursive: true })
    expect(resolveInsideBook(book, path.join(base, 'outside.md')).ok).toBe(false)
    expect(resolveInsideBook(book, path.join(book, '..', 'escape.md')).ok).toBe(false)
    expect(resolveInsideBook(book, book).ok).toBe(false)
  })
})
