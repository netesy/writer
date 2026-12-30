import { describe, expect, it } from 'vitest'
import { parseSourceRef, isKnowledgeRef } from '../src/repo/sourceRef'
import { assertState, familyOf } from '../src/derive/states'
import { resolveLayers } from '../src/config/resolve'

describe('Source citation syntax(Format specification §7.2)', () => {
  it('Warehouse path@version', () => {
    const r = parseSourceRef('Source:outline/Volume planning/volume01/outline.md@5')
    expect(r).toEqual({ kind: 'Inside the warehouse', path: 'outline/Volume planning/volume01/outline.md', version: '5' })
  })
  it('Full-width colon compatible(B9 dialect tolerance)', () => {
    expect(parseSourceRef('Source:work contract/contract.md@2')?.kind).toBe('Inside the warehouse')
  })
  it('Author customized/Dialogue and co-creation', () => {
    expect(parseSourceRef('Source:Author customized')).toEqual({ kind: 'AuthorCustomized' })
    expect(parseSourceRef('Source:Dialogue and co-creation')).toEqual({ kind: 'Dialogue and co-creation' })
  })
  it('Knowledge base reference:Library name/entry/version', () => {
    const r = parseSourceRef('Source:knowledge base/Writing method library/beat/Accumulate pressure-maneuver-break out.md@7')
    expect(r).toMatchObject({ kind: 'knowledge base', library: 'Writing method library', version: '7' })
    if (r) expect(isKnowledgeRef(r)).toBe(true)
  })
  it('reject:path crossing,disksymbol,Noneversion', () => {
    expect(parseSourceRef('Source:../plagiarize.md@1')).toBeNull()
    expect(parseSourceRef('Source:D:/x.md@1')).toBeNull()
    expect(parseSourceRef('Source:outline/outline.md')).toBeNull()
    expect(parseSourceRef('Just a line')).toBeNull()
  })
})

describe('status three families(Format specification §7.3/D56⑪)', () => {
  it('genus determination', () => {
    expect(familyOf('Confirmed')).toBe('planning family')
    expect(familyOf('Buried')).toBe('planning family') // The four states of the clue domain are included in the plan family
    expect(familyOf('Candidate')).toBe('Artifact family')
    expect(familyOf('Consumed')).toBe('Round family')
    expect(familyOf('Already credited')).toBeNull() // Self-made words were rejected
  })
  it('Family verification throws error', () => {
    expect(() => assertState('Consumed', 'Artifact family')).toThrow(/clan/) // D56⑪:Wrong identification of family members is a violation of regulations
    expect(() => assertState('metaphysical state', 'planning family')).toThrow(/Vocabulary list of three ethnic groups/)
    expect(assertState('Candidate', 'Artifact family')).toBeUndefined()
  })
})

describe('Configuration parsing minimal(D50 Entire coverage)', () => {
  it('The latter completely covers the former,No field-level merge', () => {
    const r = resolveLayers([
      { name: 'Default', values: { Polish: { Tao: ['goAItraces'], Sort: 1 } } },
      { name: 'profile', values: { Polish: { Tao: ['Platform adaptation'] } } },
    ])
    const item = r.find((x) => x.key === 'Polish')
    expect(item?.value).toEqual({ Tao: ['Platform adaptation'] }) // Entire coverage,Sorting fields are not retained
    expect(item?.fromLayer).toBe('profile')
  })
})
