import React from 'react'
import { act, create } from 'react-test-renderer'
import { describe, expect, it, vi } from 'vitest'
import { mainSessionOf, type ClientHost } from '../src/client/host'
import { useSession } from '../src/client/hooks'

type Row = { retainedBy?: Record<string, number | undefined> }

function fakeHost(rows: Record<string, Row>) {
  let snapshot = { byId: rows }
  const listeners = new Set<() => void>()
  return {
    publish(next: Record<string, Row>) { snapshot = { byId: next }; for (const listener of listeners) listener() },
    host: {
      sessions: {
        list: {
          getSnapshot: () => snapshot,
          subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } },
        },
      },
    } as unknown as ClientHost,
  }
}

describe('Main session parsing', () => {
  it('The main session is mainView QuoteofOK,ignoreOthersQuoteSource', () => {
    const { host } = fakeHost({
      'session-a': { retainedBy: { sidebar: 2 } },
      'session-b': { retainedBy: { mainView: 1 } },
    })
    expect(mainSessionOf(host)).toBe('session-b')
  })

  it('No mainView Return when referenced undefined,instead ofrollbackArrivalmeaningsession', () => {
    const { host } = fakeHost({ 'session-a': { retainedBy: { sidebar: 1 } }, 'session-b': {} })
    expect(mainSessionOf(host)).toBeUndefined()
  })

  it('Repeated reading of the same snapshot returns the cached value, and the new snapshot is re-parsed.', () => {
    const { host, publish } = fakeHost({ 'session-a': { retainedBy: { mainView: 1 } } })
    expect(mainSessionOf(host)).toBe('session-a')
    expect(mainSessionOf(host)).toBe('session-a')
    publish({ 'session-b': { retainedBy: { mainView: 1 } } })
    expect(mainSessionOf(host)).toBe('session-b')
  })

  it('useSession Switch main session with list publishing', async () => {
    const { host, publish } = fakeHost({ 'session-a': { retainedBy: { mainView: 1 } } })
    const seen: Array<string | undefined> = []
    function Probe() { const id = useSession(host); seen.push(id); return null }
    let renderer!: ReturnType<typeof create>
    await act(async () => { renderer = create(React.createElement(Probe)) })
    await act(async () => { publish({ 'session-b': { retainedBy: { mainView: 1 } } }) })
    await act(async () => { publish({}) })
    renderer.unmount()
    expect(seen[0]).toBe('session-a')
    expect(seen).toContain('session-b')
    expect(seen.at(-1)).toBeUndefined()
  })

  it('Lists of different host instances are not cached against each other.', () => {
    const first = fakeHost({ 'session-a': { retainedBy: { mainView: 1 } } })
    const second = fakeHost({ 'session-b': { retainedBy: { mainView: 1 } } })
    expect(mainSessionOf(first.host)).toBe('session-a')
    expect(mainSessionOf(second.host)).toBe('session-b')
  })
})
