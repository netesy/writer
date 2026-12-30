import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const css = fs.readFileSync(path.resolve(import.meta.dirname, '../src/client/styles.css'), 'utf8')

/** Extract one top-level rule body so a declaration cannot silently disappear. */
function rule(selector: string): string {
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)
  const match = Array.from(rules).find(([, selectors]) => selectors.trim() === selector)
  expect(match, `${selector} should exist in styles.css`).toBeDefined()
  return match![2]
}

describe('Sidebar host slot flexibility', () => {
  // Regression: the native workspace browser inside `sidebar.workspaces` lays out with
  // `min-width: auto` and an intrinsic min-content width. As a COLUMN flex item under a
  // ROW flex wrapper it never shrank, so narrowing the sidebar clipped the header actions
  // (search / view options / new workspace) instead of reflowing them.
  it('The outer container is laid out in columns and allows children to shrink', () => {
    const wrapper = rule('.nw-native-workspaces')
    expect(wrapper).toContain('flex-direction:column')
    expect(wrapper).toContain('min-width:0')
    expect(rule('.nw-native-workspaces>*')).toContain('min-width:0')
  })

  it('The left column itself does not participate in the width', () => {
    expect(rule('.nw-left')).toContain('min-width:0')
  })
})
