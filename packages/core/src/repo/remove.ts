/**
 * DeleteFileorDirectory.
 *
 * Node 24 Windows on `fs.rmSync(path)` of path Hanfei ASCII timewill be silentNo operation,alsoDon't throwWrong.
 * Book warehouse pathYesEnglish,Mustgo unlink/rmdir.ENOENT viewforAlreadyDelete.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'

export function removeSync(abs: string): void {
  let st: fs.Stats
  try {
    st = fs.lstatSync(abs)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return
    throw err
  }
  if (st.isDirectory()) {
    for (const name of fs.readdirSync(abs)) {
      removeSync(path.join(abs, name))
    }
    fs.rmdirSync(abs)
    return
  }
  fs.unlinkSync(abs)
}
