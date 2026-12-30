/**
 * Final Draft preparation package: independent from the same package CLI The runtime calls an existing read-only calculation.
 * Exit Code: Inherit the business return Value;2 Execution exception;3 The runtime library cannot be loaded or the export does not match.
 */
const libUrl = new URL('../../../lib/cli.js', import.meta.url)
let run
try {
  const lib = await import(libUrl)
  run = lib.packCli
  if (typeof run !== 'function') throw new Error('Runtime library is missing packCli, please check the plug-in file Version')
} catch (err) {
  console.error(`Unable to load skill runtime lib/cli.js(${libUrl.href}):${err instanceof Error ? err.message : String(err)}`)
  process.exitCode = 3
}
if (typeof run === 'function') {
  try {
    process.exitCode = await run(process.argv.slice(2))
  } catch (err) {
    console.error(`Execution exception of finalizing package preparation:${err instanceof Error ? err.message : String(err)}`)
    process.exitCode = 2
  }
}
