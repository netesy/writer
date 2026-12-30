import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { syncBuiltinESMExports } from 'node:module'
import {
  BOOK_FORMAT_VERSION_FIELD, CURRENT_BOOK_FORMAT_VERSION, emptyContractBody, parseBookFormatVersion,
  parseDocument, paths, prepareContract, readBookFormatVersion, serializeDocument,
} from '../src'
import { removeSync } from '../src/repo/remove'

const temporary = fs.realpathSync.native(os.tmpdir())
let root: string
beforeEach(() => { root = fs.mkdtempSync(path.join(temporary, 'webnovel-book-format-')) })
afterEach(() => {
  vi.restoreAllMocks()
  syncBuiltinESMExports()
  if (path.dirname(root) !== temporary || !path.basename(root).startsWith('webnovel-book-format-')) throw new Error('Unexpected fixture path')
  removeSync(root)
})

function put(text: string): void {
  fs.mkdirSync(path.join(root, 'work contract'), { recursive: true })
  fs.writeFileSync(path.join(root, paths.Contract()), text, 'utf8')
}

describe('book format identity is separate from content and machine versions', () => {
  it('new contract text carries a program-owned marker without writing files', () => {
    const text = emptyContractBody('book-format-test')
    expect(parseDocument(text)).toMatchObject({ ok: true, data: { fields: { Bookid: 'book-format-test', BookstoreFormatVersion: 1 } } })
    expect(parseBookFormatVersion(text)).toEqual({ ok: true, version: CURRENT_BOOK_FORMAT_VERSION })
    expect(fs.readdirSync(root)).toEqual([])
  })

  it('does not infer a book format from content or machine version fields', () => {
    const text = serializeDocument({ Version: 8, ParentVersion: 7, schemaVersion: 1 }, 'Bookstore format version:1\n')
    expect(parseBookFormatVersion(text)).toMatchObject({ ok: false, kind: 'unversioned' })
    expect(parseBookFormatVersion(serializeDocument({ BookstoreFormatVersion: 1, Version: 90, schemaVersion: 99 }, 'Text_2')))
      .toEqual({ ok: true, version: 1 })
  })

  it.each(['# contract\n', '---\nbookid: old-book\n---\n# contract\n'])('never stamps an unversioned existing contract during a read', text => {
    put(text)
    expect(readBookFormatVersion(root)).toMatchObject({ ok: false, kind: 'unversioned' })
    expect(fs.readFileSync(path.join(root, paths.Contract()), 'utf8')).toBe(text)
  })

  it.each([null, 0, -1, 1.5, '1', true, [], {}, Infinity])('reports an invalid marker without guessing: %j', value => {
    expect(parseBookFormatVersion(serializeDocument({ [BOOK_FORMAT_VERSION_FIELD]: value }, '# contract')))
      .toMatchObject({ ok: false, kind: 'invalid-format' })
  })

  it('distinguishes an unknown positive version from an unversioned book', () => {
    expect(parseBookFormatVersion(serializeDocument({ BookstoreFormatVersion: 2 }, '# contract')))
      .toMatchObject({ ok: false, kind: 'unsupported-version', version: 2 })
  })

  it('recognizes BOM-prefixed current and future markers without rewriting the input', () => {
    expect(parseBookFormatVersion(`\uFEFF${emptyContractBody('bom-book')}`)).toEqual({ ok: true, version: 1 })
    const future = '﻿---\r\nBookstore format version: 2\r\n---\r\n# contract\r\n'
    put(future)
    expect(readBookFormatVersion(root)).toMatchObject({ ok: false, kind: 'unsupported-version', version: 2 })
    expect(fs.readFileSync(path.join(root, paths.Contract()), 'utf8')).toBe(future)
    expect(parseBookFormatVersion('﻿---\nBookstore format version: [broken\n---\nText')).toMatchObject({ ok: false, kind: 'invalid-format' })
    expect(parseBookFormatVersion('﻿---\nBookstore format version: 2')).toMatchObject({ ok: false, kind: 'invalid-format' })
  })

  it.each(['---\nBookstore format version: [broken\n---\nText', '---\nBookstore format version: 1\nBookstore format version: 2\n---\nText', '---\nBookstore format version: 1'])('reports malformed metadata rather than unversioned input', text => {
    expect(parseBookFormatVersion(text)).toMatchObject({ ok: false, kind: 'invalid-format' })
  })

  it('distinguishes a missing contract from an unreadable contract', () => {
    expect(readBookFormatVersion(root)).toMatchObject({ ok: false, kind: 'missing' })
    const read = fs.readFileSync
    vi.spyOn(fs, 'readFileSync').mockImplementation((...args: Parameters<typeof fs.readFileSync>) => {
      if (args[0] === path.join(root, paths.Contract())) throw Object.assign(new Error('denied'), { code: 'EACCES' })
      return read(...args)
    })
    syncBuiltinESMExports()
    expect(readBookFormatVersion(root)).toMatchObject({ ok: false, kind: 'read-error', reason: expect.stringContaining('denied') })
  })

  it('preserves a managed marker and unrelated fields during ordinary contract updates', () => {
    const original = serializeDocument({ Bookid: 'old-book', BookstoreFormatVersion: 1, Customize: ['Reserve'], Version: 8 }, '# work contract\n')
    put(original)
    const op = prepareContract(root, { SubjectMatterAndReaderPositioning: { state: 'Confirmed', body: 'Update targeting' } })
    expect(parseDocument(op.content)).toMatchObject({ ok: true, data: { fields: { Bookid: 'old-book', BookstoreFormatVersion: 1, Customize: ['Reserve'], Version: 8 } } })
    expect(fs.readFileSync(path.join(root, paths.Contract()), 'utf8')).toBe(original)
  })

  it.each([undefined, null, 1, 2])('does not expose the managed marker as an ordinary update field: %j', value => {
    const original = emptyContractBody('test-book')
    put(original)
    expect(() => prepareContract(root, {}, { [BOOK_FORMAT_VERSION_FIELD]: value })).toThrow(/Ordinary contract updates cannot be set/)
    expect(fs.readFileSync(path.join(root, paths.Contract()), 'utf8')).toBe(original)
  })

  it('does not silently upgrade an old contract on a normal update', () => {
    put(serializeDocument({ Bookid: 'old-book' }, '# work contract'))
    const op = prepareContract(root, { SubjectMatterAndReaderPositioning: { state: 'Confirmed', body: 'New positioning of old books' } })
    expect(parseBookFormatVersion(op.content)).toMatchObject({ ok: false, kind: 'unversioned' })
  })
})
