import * as fs from 'node:fs'

const waitCell = new Int32Array(new SharedArrayBuffer(4))
const WINDOWS_RETRY_MS = [10, 25, 50, 100, 150] as const

/** Windows directory scan/Read handle may block briefly rename;YesboundaryTry againsameoriginalsonOperation,NochangePermissionsorDeletetarget. */
export function renameSync(source: string, target: string): void {
  for (let attempt = 0; ; attempt++) {
    try {
      fs.renameSync(source, target)
      return
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      const delay = WINDOWS_RETRY_MS[attempt]
      if (process.platform !== 'win32' || (code !== 'EPERM' && code !== 'EBUSY') || delay === undefined) throw error
      Atomics.wait(waitCell, 0, 0, delay)
    }
  }
}
