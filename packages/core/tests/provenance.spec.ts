import { describe, expect, it } from 'vitest'
import {
  annotate,
  applyVersionFields,
  bumpVersion,
  extractVersionFields,
  initialVersion,
  queryFrontmatter,
  versionFieldsFromDocument,
  withProvenance,
} from '../src/provenance'
import { parseDocument, serializeDocument } from '../src/repo/frontmatter'

describe('Six elements of source annotation(Plug-in specifications §7)', () => {
  it('annotate Construct a six-tuple', () => {
    const a = annotate({
      Entry: 'Protagonist',
      Fragment: 'character',
      Source_2: 'world book/Profile/Protagonist.md',
      Version: 3,
      Status: 'Confirmed',
      Integrity: 'complete',
    })
    expect(a).toEqual({
      Entry: 'Protagonist',
      Fragment: 'character',
      Source_2: 'world book/Profile/Protagonist.md',
      Version: 3,
      Status: 'Confirmed',
      Integrity: 'complete',
    })
  })

  it('B4:no data vs Query failed Type level distinction,And all are marked', () => {
    const missing = withProvenance(
      { ok: false, reason: 'missing' as const, detail: 'File does not exist' },
      { Entry: 'Contract', Fragment: '', Source_2: 'work contract/contract.md' },
    )
    const failed = withProvenance(
      { ok: false, reason: 'parse-error' as const, detail: 'YAML damaged' },
      { Entry: 'Contract', Fragment: '', Source_2: 'work contract/contract.md' },
    )
    expect(missing.ok).toBe(false)
    expect(failed.ok).toBe(false)
    if (!missing.ok && !failed.ok) {
      expect(missing.reason).toBe('missing')
      expect(failed.reason).toBe('parse-error')
      expect(missing.SourceAnnotation.Integrity).toBe('None')
      expect(failed.SourceAnnotation.Integrity).toBe('incomplete')
      expect(missing.SourceAnnotation.Entry).toBe('Contract')
      expect(failed.SourceAnnotation.Source_2).toBe('work contract/contract.md')
    }
  })

  it('queryFrontmatter:Successfully brought back the annotation;null text=no data', () => {
    const text = serializeDocument({ Status: 'Confirmed', Version: 2 }, 'Text_2')
    const ok = queryFrontmatter(text, { Entry: 'DetailedOutline', Fragment: 'positioning segment', Source_2: 'outline/Volume planning/volume01/Chapter details/0001-first meeting.md' })
    expect(ok.ok).toBe(true)
    if (ok.ok) {
      expect(ok.data.fields['Status']).toBe('Confirmed')
      expect(ok.SourceAnnotation.Integrity).toBe('complete')
      expect(ok.SourceAnnotation.Entry).toBe('DetailedOutline')
    }
    const none = queryFrontmatter(null, { Entry: 'DetailedOutline', Fragment: '', Source_2: 'outline/x.md' })
    expect(none.ok).toBe(false)
    if (!none.ok) expect(none.reason).toBe('missing')
  })
})

describe('version agreement(§7.1 version/parent version/Generate module/Source snapshot)', () => {
  it('from frontmatter Read and write four fields', () => {
    const text = serializeDocument({
      Status: 'Confirmed',
      Version: 4,
      ParentVersion: 3,
      GenerateModule: 'Chapter details',
      SourceSnapshot: { Outline: 2 },
    }, 'Text_2')
    const parsed = parseDocument(text)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const v = extractVersionFields(parsed.data.fields)
    expect(v).toEqual({ Version: 4, ParentVersion: 3, GenerateModule: 'Chapter details', SourceSnapshot: { Outline: 2 } })
    const merged = applyVersionFields({ Status: 'Candidate' }, initialVersion('writing', { DetailedOutline: 4 }))
    expect(merged['Version']).toBe(1)
    expect(merged['ParentVersion']).toBeNull()
    expect(merged['GenerateModule']).toBe('writing')
    const fromDoc = versionFieldsFromDocument(text)
    expect(fromDoc.ok).toBe(true)
    if (fromDoc.ok) expect(fromDoc.data.Version).toBe(4)
  })

  it('bump:new version=father+1,Record parent version', () => {
    const next = bumpVersion(3, 'Polish', { Draft: 3 })
    expect(next.Version).toBe(4)
    expect(next.ParentVersion).toBe(3)
    expect(next.GenerateModule).toBe('Polish')
    expect(next.SourceSnapshot).toEqual({ Draft: 3 })
  })
})
