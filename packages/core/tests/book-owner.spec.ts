import { afterEach, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { containingBookRoot } from '../src/book/identity'
import { canonicalizePath } from '../src/gate/canonical'
import { removeSync } from '../src/repo/remove'

const roots: string[] = []
afterEach(() => roots.splice(0).forEach(root => removeSync(root)))

it('Actual target attribution does not depend on cwd,bookidor valid frontmatter,NewbookimmediatelyTake effect', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'book-owner-')); roots.push(root)
  const book = path.join(root, 'book')
  const target = path.join(book, 'Draft area/draft/volume01-test/manuscript1.md')
  expect(containingBookRoot(target)).toBeUndefined()
  fs.mkdirSync(path.join(book, 'work contract'), { recursive: true })
  fs.writeFileSync(path.join(book, 'work contract/contract.md'), '---\nbad: [\n---')
  expect(containingBookRoot(target)).toBe(canonicalizePath(book))
  expect(containingBookRoot(book)).toBe(canonicalizePath(book))
  expect(containingBookRoot(path.join(root, 'ordinary/file.md'))).toBeUndefined()
  const alias = path.join(root, 'alias')
  fs.symlinkSync(book, alias, process.platform === 'win32' ? 'junction' : 'dir')
  expect(containingBookRoot(path.join(alias, 'Finalize/volume01/0001-test.md'))).toBe(canonicalizePath(book))
})
