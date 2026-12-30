import fs from 'node:fs'
import path from 'node:path'
import { paths, preparePack, serializeDocument, type ChapterKey } from '@webnovel/core'

/** Ask/host fixtures must reach approval with a real prepared inventory. */
export function settlementPack(root: string, bookId: string, chapter: ChapterKey, prose = 'The text of the pending manuscript has been checked by the author.') {
  const key = { Volume: chapter.Volume, Chapter: chapter.Chapter, ChapterName: chapter.ChapterName }
  const contract = path.join(root, paths.Contract())
  if (!fs.existsSync(contract)) {
    fs.mkdirSync(path.dirname(contract), { recursive: true })
    fs.writeFileSync(contract, serializeDocument({ Bookid: bookId }, '# work contract\n'))
  }
  const draftDir = paths.DraftDirectory(chapter.Volume, chapter.ChapterName)
  fs.mkdirSync(path.join(root, draftDir), { recursive: true })
  const sourceDraft = `${draftDir}/manuscript1.md`
  fs.writeFileSync(path.join(root, sourceDraft), serializeDocument({ Identity: key, Role: 'ManuscriptToBeReviewed', Selected: true, Version: 1, ParentVersion: null }, prose))
  const result = preparePack(root, key)
  if (!result.ok) throw new Error(result.reason)
  return { sourceDraft, packageDir: result.dir }
}
