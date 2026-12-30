import { parseDocument } from './frontmatter'

/** Add one system field without reserializing any of the author's existing bytes. */
export function addDraftRetentionAnchor(before: string, digest: string): string {
  const parsed = parseDocument(before)
  const header = /^(\uFEFF?---\r?\n)([\s\S]*?)(\r?\n---\r?\n)/.exec(before)
  if (!/^[a-f0-9]{64}$/.test(digest) || !parsed.ok || !header || Object.hasOwn(parsed.data.fields, 'DraftSummary')) {
    throw new Error('Confirmation of retention of old chapters requires readable finalized metadata that does not yet have a retention summary')
  }
  const position = header[1]!.length + header[2]!.length
  const eol = header[1]!.endsWith('\r\n') ? '\r\n' : '\n'
  const after = `${before.slice(0, position)}${eol}Draft summary: "${digest}"${before.slice(position)}`
  const next = parseDocument(after)
  if (!next.ok || next.data.fields['DraftSummary'] !== digest || next.data.body !== parsed.data.body
    || JSON.stringify(Object.fromEntries(Object.entries(next.data.fields).filter(([key]) => key !== 'DraftSummary'))) !== JSON.stringify(parsed.data.fields)) {
    throw new Error('Adding a new archive summary will change the interpretation of existing metadata. The original text has been retained, please check first.')
  }
  return after
}
