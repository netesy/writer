import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { NOVEL_TOOL_NAMES, NOVEL_CONDITIONAL_TOOL_NAMES, NOVEL_PRODUCTION_TOOL_NAMES, REFERENCE_TOOL_NAMES } from '../src/tool-catalog'
import { createNovelTools, NOVEL_TEST_TOOL_NAMES } from '../src/novel-tools'

describe('Business and Conditional Delegation Tool Checklist', () => {
  it('The complete list includes business factories and conditional tools, with unique names and not mixed with test tools', () => {
    const tools = createNovelTools({ workspaceRoot: () => undefined, bookRootOfBookId: () => undefined })
    expect(tools.map(tool => tool.name)).toEqual(NOVEL_TOOL_NAMES)
    expect(NOVEL_TOOL_NAMES).toHaveLength(38)
    expect(NOVEL_CONDITIONAL_TOOL_NAMES).toEqual(['novel_delegate'])
    expect(NOVEL_PRODUCTION_TOOL_NAMES).toHaveLength(39)
    expect(new Set(NOVEL_PRODUCTION_TOOL_NAMES).size).toBe(NOVEL_PRODUCTION_TOOL_NAMES.length)
    for (const name of REFERENCE_TOOL_NAMES) expect(NOVEL_TOOL_NAMES).toContain(name)
    for (const name of NOVEL_TEST_TOOL_NAMES) expect(NOVEL_PRODUCTION_TOOL_NAMES).not.toContain(name)
  })

  it('Maintain a complete list of documents and clarify the number of conditional registrations', () => {
    const doc = fs.readFileSync(path.resolve(__dirname, '../../..', 'docs/tool-catalog.md'), 'utf8')
    const listed = [...doc.matchAll(/^\| `(novel_[a-z_]+)` \|/gm)].map(match => match[1])
    expect(listed.sort()).toEqual([...NOVEL_PRODUCTION_TOOL_NAMES].sort())
    expect(doc).toContain(`${NOVEL_PRODUCTION_TOOL_NAMES.length} a Writer Tools:${NOVEL_TOOL_NAMES.length} business tools + ${NOVEL_CONDITIONAL_TOOL_NAMES.length} conditional delegation tool`)
  })
})
