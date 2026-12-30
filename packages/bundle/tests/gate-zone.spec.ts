import { afterAll, describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { decideTargetForFile } from '../src/gates'
import { removeFixtureSync } from '../../core/tests/helpers/remove-fixture'

const roots: string[] = []
afterAll(() => {
  for (const r of roots) removeFixtureSync(r)
})

/** Construct a temporary work scope:study room + book warehouse(Draft area/Finalize/work contract). */
function makeWorkspace(): { ws: string; bookRoot: string } {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-gate-'))
  roots.push(ws)
  const bookRoot = path.join(ws, 'stars')
  fs.mkdirSync(path.join(bookRoot, 'DraftArea', 'Chapter details'), { recursive: true })
  fs.mkdirSync(path.join(bookRoot, 'DraftArea', 'Draft', 'volume01-Chapter 1'), { recursive: true })
  fs.mkdirSync(path.join(bookRoot, 'Finalize'), { recursive: true })
  fs.mkdirSync(path.join(bookRoot, 'work contract'), { recursive: true })
  fs.mkdirSync(path.join(ws, 'study room', 'knowledge base'), { recursive: true })
  return { ws, bookRoot }
}

function depsOf(ws: string, bookRoot: string) {
  return {
    bookRootOfId: (id: string) => (id === 'xingchen-001' ? bookRoot : undefined),
    bookRootForAbs: (abs: string) => {
      const rel = path.relative(bookRoot, abs)
      return rel !== '' && !rel.startsWith('..') ? bookRoot : undefined
    },
    workspaceRoot: () => ws,
  }
}

describe('gate PartitionJudgment(A2a/A2b + N5/N10 Repair)', () => {
  it('Ordinary relative paths do not increase plug-in approval', () => {
    const { ws, bookRoot } = makeWorkspace()
    const d = depsOf(ws, bookRoot)
    const r = decideTargetForFile('Draft area/Chapter details/x.md', d)
    expect(r.kind).toBe('allow')
  })

  it('A2b: study roomwriteallow(to Scope of work/study room forboundary)', () => {
    const { ws, bookRoot } = makeWorkspace()
    const d = depsOf(ws, bookRoot)
    const studyFile = path.join(ws, 'study room', 'knowledge base', 'Technique.md')
    expect(decideTargetForFile(studyFile, d)).toEqual({ kind: 'allow' })
  })

  it('bookid:Relative path within the warehouse → You can write detailed chapters in the draft area', () => {
    const { ws, bookRoot } = makeWorkspace()
    const d = depsOf(ws, bookRoot)
    expect(decideTargetForFile('xingchen-001:Draft area/Chapter details/0001-Chapter 1.md', d)).toEqual({ kind: 'allow' })
  })

  it('bookid:Relative path within the warehouse → R1 Drop the code:The detailed outline is not confirmed and the draft is released.(Don\'t refuse to broadcast)', () => {
    const { ws, bookRoot } = makeWorkspace()
    const d = depsOf(ws, bookRoot)
    const r = decideTargetForFile('xingchen-001:Draft area/draft/volume01-Chapter 1/manuscript1.md', d)
    expect(r.kind).toBe('allow')
  })

  it('bookid:Relative path within the warehouse → final read only', () => {
    const { ws, bookRoot } = makeWorkspace()
    const d = depsOf(ws, bookRoot)
    const r = decideTargetForFile('xingchen-001:Finalize/volume01/0001-Chapter 1.md', d)
    expect(r.kind).toBe('deny')
    expect(r.kind === 'deny' ? r.reason : '').toContain('Finalize')
  })

  it('bookid:Relative path within the warehouse → true source(work contract)reject', () => {
    const { ws, bookRoot } = makeWorkspace()
    const d = depsOf(ws, bookRoot)
    const r = decideTargetForFile('xingchen-001:work contract/contract.md', d)
    expect(r.kind).toBe('deny')
    expect(r.kind === 'deny' ? r.reason : '').toContain('true source')
  })

  it('Rules for returning non-bookstore absolute paths to the host', () => {
    const { ws, bookRoot } = makeWorkspace()
    const d = depsOf(ws, bookRoot)
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnovel-out-'))
    roots.push(outDir)
    const outside = path.join(outDir, 'x.md')
    const r = decideTargetForFile(outside, d)
    expect(r.kind).toBe('allow')
  })

  it('unknown bookid reject', () => {
    const { ws, bookRoot } = makeWorkspace()
    const d = depsOf(ws, bookRoot)
    const r = decideTargetForFile('ghost:Draft area/x.md', d)
    expect(r.kind).toBe('deny')
    expect(r.kind === 'deny' ? r.reason : '').toContain('Unknown bibliography')
  })
})
