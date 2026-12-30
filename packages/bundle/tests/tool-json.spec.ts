import { describe, expect, it } from 'vitest'
import { isJsonValue } from '@deepseek-ai/dsh-util-values'
import { omitUndefinedFields } from '../src/tool-json'

describe('Lossless export of tool results JSON guard againstprotect(#213)', () => {
  it('Eliminate only ordinary objects whose value is undefined key,NestedwithemptyoriginaltypeobjectSamelikeProcess', () => {
    const bare = Object.assign(Object.create(null) as Record<string, unknown>, { kept: 1, gone: undefined })
    const value = { ok: true, gone: undefined, nested: { a: 'text', b: undefined, list: [{ c: undefined, d: null }] }, bare }
    const result = omitUndefinedFields(value)
    expect(result).toStrictEqual({ ok: true, nested: { a: 'text', list: [{ d: null }] }, bare: { kept: 1 } })
    expect(isJsonValue(result)).toBe(true)
    expect(value.nested.b).toBeUndefined(); expect(Object.hasOwn(value, 'gone')).toBe(true)
  })

  it('Retains the identity of the original object and unchanged subtree when no changes are needed', () => {
    const clean = { ok: true, list: [1, 'Two_2', { Three: false }] }
    expect(omitUndefinedFields(clean)).toBe(clean)
    const partly = { keep: { deep: [1] }, fix: { gone: undefined } }
    const result = omitUndefinedFields(partly)
    expect(result.keep).toBe(partly.keep)
    expect(result.fix).toStrictEqual({})
  })

  it('in array undefined,NotYeslimitednumber,ringwithNotOrdinaryobjectNorewrite,hostWill still refusereceive', () => {
    const cyclic: Record<string, unknown> = { gone: undefined }
    cyclic['self'] = cyclic
    const date = new Date(0)
    for (const value of [[1, undefined], { n: Number.NaN }, { date }]) {
      expect(omitUndefinedFields(value)).toBe(value)
      expect(isJsonValue(omitUndefinedFields(value))).toBe(false)
    }
    expect(isJsonValue(omitUndefinedFields(cyclic))).toBe(false)
    for (const scalar of [null, undefined, 0, '', false]) expect(omitUndefinedFields(scalar)).toBe(scalar)
  })
})
