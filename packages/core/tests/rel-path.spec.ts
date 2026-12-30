import { describe, expect, it } from 'vitest'
import { parseSourceRef } from '../src/repo/sourceRef'
import { relPathProblem, safeRelPath } from '../src/repo/rel-path'

describe('safeRelPath / relPathProblem(presspath segmentjudge ..)', () => {
  it('in the file name .. Not counting path crossing', () => {
    expect(parseSourceRef('Source:Finalize/volume01/0001-A..B.md@1')).toEqual({ kind: 'Inside the warehouse', path: 'Finalize/volume01/0001-A..B.md', version: '1' })
    expect(relPathProblem('Finalize/volume01/0001-A..B.md')).toBeNull()
  })

  it('path segment .. ,absolute pathwithdisksymbolstill rejected', () => {
    expect(parseSourceRef('Source:Finalize/../external.md@1')).toBeNull()
    expect(parseSourceRef('Source:/etc/passwd@1')).toBeNull()
    expect(parseSourceRef('Source:C:/x.md@1')).toBeNull()
    expect(relPathProblem('a\\..\\b')).toBe('traversal')
    expect(relPathProblem('\\\\server\\share')).toBe('absolute')
  })

  it('strict moderejectemptypath,. ,riskNo.and NUL,andStandardizedelimiter', () => {
    for (const bad of ['', '.', 'volume:01', 'a\0b']) expect(relPathProblem(bad, { strict: true })).toBe('invalid')
    expect(safeRelPath('a\\b/./c.md', () => new Error('x'), { strict: true })).toBe('a/b/c.md')
    expect(() => safeRelPath('../x', (problem) => new Error(problem))).toThrow('traversal')
  })
})
