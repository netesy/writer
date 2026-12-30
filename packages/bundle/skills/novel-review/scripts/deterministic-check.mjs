/**
 * Deterministic check: independent from the same package CLI The runtime calls an existing read-only calculation.
 * Exit Code: Inherit the business return Value;2 Execution exception;3 The runtime library cannot be loaded or the export does not match.
 */
const libUrl = new URL('../../../lib/cli.js', import.meta.url)
let run
try {
  const lib = await import(libUrl)
  run = lib.runChecksCli
  if (typeof run !== 'function') throw new Error('Skill runtime library missing runChecksCli, please check plugin file Version')
} catch (err) {
  console.error(`Unable to load skill runtime library lib/cli.js (${libUrl.href}): ${err instanceof Error ? err.message : String(err)}`)
  process.exitCode = 3
}
if (typeof run === 'function') {
  try {
    process.exitCode = await run(process.argv.slice(2))
  } catch (err) {
    console.error(`Deterministic check execution exception: ${err instanceof Error ? err.message : String(err)}`)
    process.exitCode = 2
  }
}
