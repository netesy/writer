import { describe, expect, it } from 'vitest'
import { MODEL_DIMENSIONS } from '../src/model-dimensions'
import { dimensionGuidance, knownDimensions, shouldSendDimensions } from '../src/models'

describe('Common model dimension tables', () => {
  it('The name is unique, the dimensions are legal, and each item has a source and verification date.', () => {
    const names = new Set<string>()
    for (const model of MODEL_DIMENSIONS) {
      for (const name of [model.id, ...model.aliases]) {
        expect(names.has(name.toLowerCase()), name).toBe(false); names.add(name.toLowerCase())
      }
      expect(model.options).toContain(model.defaultDimension)
      expect(new Set(model.options).size).toBe(model.options.length)
      for (const value of model.options) {
        expect(Number.isInteger(value) && value > 0 && value <= 65_536).toBe(true)
        if (model.range) { expect(value).toBeGreaterThanOrEqual(model.range[0]); expect(value).toBeLessThanOrEqual(model.range[1]) }
      }
      if (model.kind === 'fixed') expect(model.options).toEqual([model.defaultDimension])
      expect(new URL(model.source.url).protocol).toBe('https:')
      expect(model.source.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    }
  })
  it('Identify clear aliases, no guesswork for tweaks and new versions', () => {
    expect(knownDimensions(' qwen/qwen3-embedding-4b ')?.defaultDimension).toBe(2560)
    expect(knownDimensions('Qwen3-Embedding-8B')?.defaultDimension).toBe(4096)
    expect(knownDimensions('models/gemini-embedding-001')?.defaultDimension).toBe(3072)
    for (const id of ['my-org/Qwen3-Embedding-8B', 'Qwen/Qwen3-Embedding-8B-GGUF', 'jina-embeddings-v30', 'text-embedding-3-small-custom', '']) expect(knownDimensions(id)).toBeUndefined()
  })
  it('Interface coverage table, do not guess values outside the interface list when default value is missing', () => {
    expect(dimensionGuidance('Qwen3-Embedding-8B', { id: 'Qwen3-Embedding-8B', dimensions: [1024, 512], defaultDimension: 512 })).toMatchObject({ source: 'api', defaultDimension: 512, options: [512, 1024] })
    expect(dimensionGuidance('Qwen3-Embedding-8B', { id: 'Qwen3-Embedding-8B', dimensions: [1024, 512] }).defaultDimension).toBeUndefined()
    expect(dimensionGuidance('Qwen3-Embedding-8B', { id: 'Qwen3-Embedding-8B', defaultDimension: 2048 })).toMatchObject({ source: 'api', defaultDimension: 2048, options: [2048] })
  })
  it('Metadata is absent from the table, and unknown models are left blank.', () => {
    expect(dimensionGuidance('bge-m3', { id: 'bge-m3' })).toMatchObject({ source: 'catalog', defaultDimension: 1024, options: [1024] })
    expect(dimensionGuidance('private-model')).toMatchObject({ source: 'unknown', defaultDimension: undefined, options: [] })
  })
  it('Model support for shortening does not mean that the hosting service accepts parameters by default', () => {
    expect(shouldSendDimensions('Qwen3-Embedding-8B', 4096)).toBe(false)
    expect(shouldSendDimensions('Qwen3-Embedding-8B', 1024)).toBe(true)
    expect(shouldSendDimensions('bge-m3', 1024)).toBe(false)
    expect(shouldSendDimensions('text-embedding-3-large', 3072)).toBe(true)
    expect(shouldSendDimensions('text-embedding-ada-002', 1536)).toBe(false)
  })
})
