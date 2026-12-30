/**
 * path canonicalization and scope of work membership(dsh Align batches at runtime,2026-09-06).
 *
 * background:rc.1 The host only does `isAbsolute` Verify,fullHost None realpath/Case normalization/
 * long pathprefixProcess;plug-inside `agentWorkspaceRoot`(session cwd)withaccess control membership
 * It was determined that they were all naked in the first place. `path.resolve`+`relative` String comparison--Windows Lower drive letter case
 * (`d:\` vs `D:\`),junction/symlink Alias,`\\?\` The long path form will make the same physical directory
 * sentencedNoSamepath:access controlFalse positive「path escape book warehouse roots",bookparseNoArrivebook warehouse.
 *
 * discipline:No caching(D1)--Do true on every call IO probe,callFrequencyforaccess controllevel(low),
 * NoIntroducing failure problems.realpath use `realpathSync.native`(ReturnFileSystem is truename,ContainsTrue
 * Combine uppercase and lowercase letters junction/symlink);targetdoes not existtimeTake the longest existing ancestorFight againreturntailsegment
 * (Draft directoryoften precedeDirectorysaveinBeQuote).
 */

import * as fs from 'node:fs'
import * as path from 'node:path'

/** Determine whether Windows runform(The drive letter case is the same as `\\?\` prefixonly inthisYesmeaning). */
function isWin32(): boolean {
  return process.platform === 'win32'
}

/** Whether a session/workspace root names a fixed host location. */
export function isFullyQualifiedPath(p: string): boolean {
  const value = stripDevicePrefix(p)
  if (!isWin32()) return path.posix.isAbsolute(value)
  const root = path.win32.parse(value).root
  return path.win32.isAbsolute(value) && root !== '\\' && root !== '/'
}

/**
 * peel Windows long path/UNC SetPrepareprefix,outputOrdinaryform:
 * `\\?\C:\a` → `C:\a`;`\\?\UNC\srv\share\a` → `\\srv\share\a`.
 * Not win32 orNoneprefixAs isReturn.
 */
export function stripDevicePrefix(p: string): string {
  if (!isWin32() || !p.startsWith('\\\\?\\')) return p
  if (p.startsWith('\\\\?\\UNC\\')) return `\\\\${p.slice('\\\\?\\UNC\\'.length)}`
  return p.slice('\\\\?\\'.length)
}

/**
 * realpath longest existing ancestor:fromwholeArticlepathtowardsonLevel by level probe,first onesaveinoftruepath
 * fightonNot yet savedinoftailsegment.pathinevitableinFilesystemrootatendStop,loopmustwrap up.
 */
function realpathDeepest(p: string): string {
  let current = p
  const tail: string[] = []
  for (;;) {
    try {
      const real = stripDevicePrefix(fs.realpathSync.native(current))
      return tail.length === 0 ? real : `${real}${path.sep}${tail.join(path.sep)}`
    } catch {
      const parent = path.dirname(current)
      if (parent === current) return stripDevicePrefix(current)
      tail.unshift(path.basename(current))
      current = parent
    }
  }
}

/**
 * fully-qualified canonical path:resolve Absolute → Strip device prefix →
 * longest existing ancestor realpath(Truesizewrite+ solutionAlias)→ Windows disksymbolBigwrite.
 * inputYestoYesrelative path(pressprocess cwd solution),Alias path(junction/symlink),
 * `\\?\` form;outputunifyforYesdirectString comparisonofform.
 */
export function canonicalizePath(p: string): string {
  if (typeof p !== 'string' || p === '') return ''
  let resolved = path.resolve(p)
  // Strip the prefix first and then probe:node of win32 parse pair `\\?\` pathskipStandardize(`.`/`..` Nodigest)
  resolved = stripDevicePrefix(resolved)
  const real = realpathDeepest(resolved)
  if (!isWin32()) return real
  const driveMatch = /^([a-zA-Z]):/.exec(real)
  if (driveMatch === null) return real
  return `${driveMatch[1]!.toUpperCase()}${real.slice(1)}`
}

/**
 * membership Judgment(canonical Compare after transformation):target Strictly located in root within
 * (root Not in itself inside--shucanggenNoIn the book warehouseofwritabletarget).
 */
export function isInsidePath(rootAbs: string, targetAbs: string): boolean {
  return isInsideCanonicalRoot(canonicalizePath(rootAbs), targetAbs)
}

/**
 * with isInsidePath Same,But root Already used by the caller canonical ization(ExampleSuch asonceaddlockaffairswithin),
 * only right target do IO probe.presspath segmentjudge `..`:`..draft` This wayofnamestillIn the book warehouse.
 */
export function isInsideCanonicalRoot(rootCanonical: string, targetAbs: string): boolean {
  const target = canonicalizePath(targetAbs)
  if (rootCanonical === '' || target === '') return false
  const rel = path.relative(rootCanonical, target)
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel)
}
