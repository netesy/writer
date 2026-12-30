import { ReferenceError, type ParsedSource, type ParseOptions, type ReadingUnit, type TextEncoding, type SourceIssue } from './types'

function decode(bytes: Uint8Array, encoding: TextEncoding): string {
  try {
    const text = new TextDecoder(encoding, { fatal: true }).decode(bytes)
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffd]/.test(text)) throw new Error('binary')
    return text
  } catch { throw new ReferenceError('encoding-invalid', 'The original text cannot be strictly decoded according to the specified encoding. Please check the encoding or file format.') }
}

function encodingOf(bytes: Uint8Array, options: ParseOptions): { encoding: TextEncoding; bom: number } {
  const bom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? { encoding: 'utf-8' as const, bom: 3 }
    : bytes[0] === 0xff && bytes[1] === 0xfe ? { encoding: 'utf-16le' as const, bom: 2 }
      : bytes[0] === 0xfe && bytes[1] === 0xff ? { encoding: 'utf-16be' as const, bom: 2 } : undefined
  if (options.encoding && !['utf-8', 'utf-16le', 'utf-16be', 'gb18030', 'big5'].includes(options.encoding)) throw new ReferenceError('encoding-invalid', 'This encoding is not supported')
  if (bom && options.encoding && bom.encoding !== options.encoding) throw new ReferenceError('encoding-conflict', 'Specify encoding and BOM inconsistent')
  if (bom) return bom
  if (options.encoding) return { encoding: options.encoding, bom: 0 }
  try { decode(bytes, 'utf-8'); return { encoding: 'utf-8', bom: 0 } } catch {
    throw new ReferenceError('encoding-required', 'TXT compilecodeunclear,pleaseSpecify utf-16le,utf-16be,gb18030 or big5;Not yetuseGarbled characterscontinueparse')
  }
}

/** Raw line spans preserve byte locations even for variable-width English encodings. */
function linesOf(bytes: Uint8Array, encoding: TextEncoding, bom: number) {
  const step = encoding.startsWith('utf-16') ? 2 : 1
  const code = (i: number) => step === 1 ? bytes[i] : encoding === 'utf-16le' ? bytes[i]! | bytes[i + 1]! << 8 : bytes[i]! << 8 | bytes[i + 1]!
  const lines: { text: string; byteStart: number; byteEnd: number }[] = []
  let start = bom
  for (let i = bom; i < bytes.length; i += step) {
    if (code(i) !== 10 && code(i) !== 13) continue
    const end = code(i) === 13 && code(i + step) === 10 ? i + step * 2 : i + step
    lines.push({ text: decode(bytes.subarray(start, i), encoding), byteStart: start, byteEnd: end })
    start = end; i = end - step
  }
  if (start < bytes.length) lines.push({ text: decode(bytes.subarray(start), encoding), byteStart: start, byteEnd: bytes.length })
  return lines
}

function chapterNumber(title: string): number | undefined {
  const value = /^No\.([\dZero, one, two, three, four, five, six, seven, eight, nine, ten, millions]+)[chapter chapter]/.exec(title)?.[1]
  if (!value) return undefined
  if (/^\d+$/.test(value)) return Number(value)
  const digits: Record<string, number> = { Zero: 0, 〇: 0, One: 1, Two_2: 2, Two: 2, Three: 3, Four: 4, Five: 5, Six: 6, Seven: 7, Eight: 8, Nine: 9 }
  const scale: Record<string, number> = { Ten: 10, Hundred: 100, Thousand: 1000, Million: 10000 }
  let total = 0, pending = 0
  for (const char of value) { if (char in digits) pending = digits[char]!; else { total += (pending || 1) * scale[char]!; pending = 0 } }
  return total + pending
}

export function parseTxt(bytes: Uint8Array, options: ParseOptions = {}): ParsedSource {
  const { encoding, bom } = encodingOf(bytes, options)
  decode(bytes.subarray(bom), encoding)
  const lines = linesOf(bytes, encoding, bom)
  const heading = (s: string) => s.length <= 100 && /^(?:No\.[\dZero, one, two, three, four, five, six, seven, eight, nine, ten, millions]+[ChapterSectionVolumePartCollection]|Prologue|Preface|wedge|Introduction|Preface|Postscript|Epilogue|extra|Appendix)(?:\s|[::·,.\-]|$|[^\dZero, one, two, three, four, five, six, seven, eight, nine, ten, millions])/.test(s)
  const starts = lines.flatMap((line, i) => heading(line.text.trim()) ? [i] : [])
  const issues: SourceIssue[] = []
  if (!starts.length) issues.push({ code: 'unconfirmed-boundaries', message: 'No reliable chapter boundary found, create reading unit based on continuous text; please confirm the selected range, it does not mean that the chapter has been restored', blocking: true })
  if (starts[0] !== 0) starts.unshift(0)
  const units: ReadingUnit[] = []
  let previous: number | undefined
  for (let n = 0; n < starts.length; n++) {
    const first = starts[n]!, end = starts[n + 1] ?? lines.length
    const part = lines.slice(first, end)
    if (!part.some(line => line.text.trim())) continue
    const id = `u-${String(units.length + 1).padStart(6, '0')}`
    const title = heading(part[0]!.text.trim()) ? part[0]!.text.trim() : `reading unit ${units.length + 1}`
    const current = chapterNumber(title)
    const volumeHeading = /^No\.[\dZero, one, two, three, four, five, six, seven, eight, nine, ten, millions]+[volume collection]/.test(title)
    if (volumeHeading) previous = undefined
    if (current !== undefined && previous !== undefined && current !== previous + 1) issues.push({ code: 'chapter-sequence', message: 'If the chapter number is missing, duplicated or reset, please check the table of contents and volume boundaries.', unitId: id, blocking: true })
    if (current !== undefined) previous = current
    if (!volumeHeading && heading(title) && !part.slice(1).some(line => line.text.trim())) issues.push({ code: 'heading-only', message: 'Only title, possibly table of contents line or missing body text', unitId: id, blocking: true })
    let char = 0
    const locations = part.map((line, index) => { const loc = { char, line: first + index + 1, byteStart: line.byteStart, byteEnd: line.byteEnd }; char += line.text.length + 1; return loc })
    units.push({ id, title, text: part.map(line => line.text).join('\n'), linear: true, locations, links: [] })
  }
  if (!units.length) throw new ReferenceError('empty-source', 'File has no readable text')
  return { format: 'txt', encoding, units, issues }
}
