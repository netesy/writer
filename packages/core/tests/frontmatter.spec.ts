import { describe, expect, it } from 'vitest'
import { parseDocument, serializeDocument, unwrap } from '../src/repo/frontmatter'

describe('frontmatter parse(B3/B4/B5)', () => {
  it('Standard structure', () => {
    const r = parseDocument('---\nStatus: candidate\nversion: 3\n---\n\nFirst line of text\n')
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.data.fields['Status']).toBe('Candidate')
      expect(r.data.fields['Version']).toBe(3)
      expect(r.data.body).toContain('First line of text')
    }
  })
  it('None frontmatter=empty field(legal)', () => {
    const r = parseDocument('# Only text\n')
    expect(r.ok).toBe(true)
    if (r.ok) expect(Object.keys(r.data.fields)).toEqual([])
  })
  it('Identify immediate neighbors frontmatter of UTF-8 BOM,ButNoCropOrdinaryText', () => {
    expect(parseDocument('﻿---\r\nversion: 2\r\n---\r\n  Original text\r\n'))
      .toEqual({ ok: true, data: { fields: { Version: 2 }, body: '  Original text\n' } })
    const prose = '﻿# Only text\n'
    expect(parseDocument(prose)).toEqual({ ok: true, data: { fields: {}, body: prose } })
    expect(parseDocument('﻿---\nversion: [bad data\n---\nText')).toMatchObject({ ok: false, reason: 'parse-error' })
  })
  it('B5:not closed→parse-error With details,not silent', () => {
    const r = parseDocument('---\nStatus: candidate\n')
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.reason).toBe('parse-error')
      expect(r.detail).toContain('not closed')
    }
  })
  it('B5:YAML Grammatical error→parse-error With details', () => {
    const r = parseDocument('---\nStatus: [not closed\n---\nx\n')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toBe('parse-error')
  })
  it('B4:unwrap distinguish missing with parse-error error reporting semantics', () => {
    const missing: ReturnType<typeof parseDocument> = { ok: false, reason: 'missing', detail: '' }
    expect(() => unwrap(missing, 'Contract')).toThrow('no data')
    const broken: ReturnType<typeof parseDocument> = { ok: false, reason: 'parse-error', detail: 'YAML Parsing failed:...' }
    expect(() => unwrap(broken, 'Contract')).toThrow('ParsingFailed')
  })
})

describe('frontmatter serialization(B9 Stable output)', () => {
  it('The bond sequence is stable:definition order priority,The rest are sorted by English', () => {
    const a = serializeDocument({ Status: 'Candidate', Version: 1 }, 'Text_2')
    const b = serializeDocument({ Version: 1, Status: 'Candidate' }, 'Text_2')
    expect(a).toBe(b)
  })
  it('Empty fields are omitted frontmatter', () => {
    expect(serializeDocument({}, 'Text_2')).toBe('Text\n')
  })
  it('Consistent round trip', () => {
    const text = serializeDocument({ Status: 'Confirmed', SourceCited: 'outline/Volume planning/volume01/outline.md@5' }, '# Title\ncontent')
    const r = parseDocument(text)
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.data.fields['Status']).toBe('Confirmed')
      expect(r.data.body).toContain('# Title')
    }
  })
})
