import * as fs from 'node:fs'
import * as path from 'node:path'
import { makeFixtureBook, writeFixtureOutline } from '../../../core/tests/helpers/fixture-book'
import { serializeDocument } from '../../../core/src/repo/frontmatter'

/** Synthetic files only; this helper runs before the restricted CLI processes. */
export function createStandaloneBook(book: string): void {
  makeFixtureBook(book, 3)
  writeFixtureOutline(book, 1, 4)
  const draft = path.join(book, 'Draft area/draft/volume01-Chapter4/manuscript1.md')
  fs.mkdirSync(path.dirname(draft), { recursive: true })
  fs.writeFileSync(draft, serializeDocument({ Role: 'ManuscriptToBeReviewed', Version: 1 },
    'Protagonistincity gatehand overoutgeneral documents.\n\n## draft candidate facts\n- thisatNoText,Nocreditedword count.\n'))
}
