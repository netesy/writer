import { describe, expect, it } from 'vitest'
import {
  MACHINE_SCHEMA_VERSION,
  parseMachineJson,
  serializeMachineJson,
} from '../src/repo/schema'

describe('machine state JSON(B8 schemaVersion)', () => {
  it('Accept known versions', () => {
    const r = parseMachineJson(JSON.stringify({ schemaVersion: 1, Status: 'writable' }), MACHINE_SCHEMA_VERSION)
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.data.schemaVersion).toBe(1)
      expect(r.data['Status']).toBe('writable')
    }
  })

  it('refuse to lack schemaVersion', () => {
    const r = parseMachineJson(JSON.stringify({ Status: 'writable' }), MACHINE_SCHEMA_VERSION)
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.reason).toBe('parse-error')
      expect(r.detail).toContain('schemaVersion')
    }
  })

  it('Reject unknown versions', () => {
    const r = parseMachineJson(JSON.stringify({ schemaVersion: 99 }), MACHINE_SCHEMA_VERSION)
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.reason).toBe('parse-error')
      expect(r.detail).toMatch(/unknown|no match/)
    }
  })

  it('reject illegal JSON', () => {
    const r = parseMachineJson('{bad json', MACHINE_SCHEMA_VERSION)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toBe('parse-error')
  })

  it('round trip:serialize Required schemaVersion,parse Restore fields', () => {
    const text = serializeMachineJson({ Complete: true, Question: [] }, MACHINE_SCHEMA_VERSION)
    expect(JSON.parse(text).schemaVersion).toBe(1)
    const r = parseMachineJson(text, MACHINE_SCHEMA_VERSION)
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.data['Complete']).toBe(true)
      expect(r.data.schemaVersion).toBe(1)
    }
  })
})
