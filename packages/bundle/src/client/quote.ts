import type { StudyDocument } from '../study/types'

export function documentQuote(document: StudyDocument, buffer: string, selection: string, line?: number): string {
  const offset = buffer.indexOf(selection)
  const unique = offset >= 0 && buffer.indexOf(selection, offset + 1) < 0
  const dirty = buffer !== document.body
  const location = typeof line === 'number'
    ? `Text No. ${line} start`
    : unique ? `Text No. ${buffer.slice(0, offset).split('\n').length} start` : 'Checked with full citation, no location guessed'
  return [
    '[Original quote from the study]',
    `Source:${document.owner} / ${document.ref.path}`,
    `Scope:${document.ref.space};File:${document.absolutePath}`,
    `Disk version:${String(document.version ?? 'No version field')};SHA-256:${document.hash}`,
    `${dirty ? 'The following quotes are from unsaved edits, the disk hash only identifies the edit baseline;' : ''}${location}`,
    '', selection.split('\n').map(row => '> ' + row).join('\n'), '',
  ].join('\n')
}
