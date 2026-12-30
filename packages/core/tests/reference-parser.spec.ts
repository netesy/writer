import { describe, expect, it } from 'vitest'
import { previewReference, referencePreviewView, REFERENCE_LIMITS } from '../src/reference'
import { epubFiles, referenceZip } from './fixtures/reference'

describe('local TXT with EPUB Access', () => {
  it.each(['utf-8', 'utf-16le', 'utf-16be'] as const)('strict decoding %s/BOM And retain the original byte positioning', async encoding => {
    const text = 'Prologue\r\nThe wind blows.\r\nChapter 1 cooperation\r\nShip docked.'
    const bytes = encoding === 'utf-8' ? Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text)]) : Buffer.concat([encoding === 'utf-16le' ? Buffer.from([0xff, 0xfe]) : Buffer.from([0xfe, 0xff]), encoding === 'utf-16le' ? Buffer.from(text, 'utf16le') : Buffer.from(text, 'utf16le').swap16()])
    const result = await previewReference(bytes, 'test.txt')
    expect(result.parsed.units).toHaveLength(2)
    expect(result.parsed.units[1]!.text).toContain('Ship docked')
    const loc = result.parsed.units[1]!.locations[0]!
    const raw = bytes.subarray(loc.byteStart, loc.byteEnd)
    expect(new TextDecoder(encoding).decode(raw)).toBe('Chapter 1 cooperation\r\n')
    expect(JSON.stringify(referencePreviewView(result))).not.toContain('Ship docked')
  })
  it.each([['gb18030', 'd6d0cec4'], ['big5', 'a4a4a4e5']] as const)('Ambiguity encoding %s Must be explicitly selected', async (encoding, hex) => {
    const bytes = Buffer.from(hex, 'hex')
    await expect(previewReference(bytes, 'book.txt')).rejects.toMatchObject({ code: 'encoding-required' })
    const result = await previewReference(bytes, 'book.txt', { encoding })
    expect(result.parsed.units[0]!.text).toBe('English')
    expect(result.parsed.issues).toContainEqual(expect.objectContaining({ code: 'unconfirmed-boundaries', blocking: true }))
  })
  it('Duplicate table of contents, intra-volume reset and missing chapters will not cover the reading unit.', async () => {
    const result = await previewReference(Buffer.from('Chapter 1 Title\nChapter 2 Title\nVolume 1\nChapter 1 start\nYesText.\nChapter 3 notch\nAnotherYesText.\nVolume 2\nChapter 1 Come again\ncontinue.'), 'test.txt')
    expect(new Set(result.parsed.units.map(unit => unit.id)).size).toBe(result.parsed.units.length)
    expect(result.parsed.issues.some(issue => issue.code === 'chapter-sequence')).toBe(true)
    expect(result.parsed.issues.some(issue => issue.code === 'heading-only')).toBe(true)
  })
  it.each(['2.0', '3.0'])('EPUB %s Basis spine withDirectoryanchor pointread,Reserve non linear and footnotes', async version => {
    const { parsed } = await previewReference(referenceZip(epubFiles(version)), 'book.epub')
    expect(parsed.units.map(unit => unit.title)).toEqual(['aeronautical chart', 'Negotiate', 'OPS/b.xhtml'])
    expect(parsed.units[0]!.links).toContainEqual(expect.objectContaining({ href: 'OPS/b.xhtml', anchor: 'note' }))
    expect(parsed.units[2]!.linear).toBe(false)
    expect(parsed.units[0]!.locations.some(loc => loc.anchor === 'first')).toBe(true)
  })
  it('EPUB 2 NCX Anchor point with spine External footnotes are retained', async () => {
    const files = epubFiles('2.0').filter(([name]) => name !== 'OPS/nav.xhtml').map(([name, value]): [string, string] => [name, name === 'OPS/book.opf' ? value.replace('<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>', '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>').replace('<itemref idref="b" linear="no"/>', '') : value])
    files.push(['OPS/toc.ncx', '<ncx><navMap><navPoint id="one"><navLabel><text>aeronautical chart</text></navLabel><content src="a.xhtml#first"/></navPoint><navPoint id="two"><navLabel><text>Negotiate</text></navLabel><content src="a.xhtml#second"/></navPoint></navMap></ncx>'])
    const result = await previewReference(referenceZip(files), 'book.epub')
    expect(result.parsed.units.map(unit => unit.title)).toEqual(['aeronautical chart', 'Negotiate', 'OPS/b.xhtml'])
    expect(result.parsed.units[2]!.linear).toBe(false)
    expect(result.parsed.issues).toEqual([])
  })
  it('The explicit volume title allows the chapter number in the volume to be reset, without falsely reporting that the title is missing text.', async () => {
    const { parsed } = await previewReference(Buffer.from('Volume 1\nChapter 1 set sail\nThe ship sailed.\nVolume 2\nChapter 1 dock\nboatArriveGot it.'), 'book.txt')
    expect(parsed.units).toHaveLength(4)
    expect(parsed.issues).toEqual([])
  })
  it.each(['../escape', '/absolute', 'a\\b', 'C:/bad', 'OPS/a.xhtml'])('reject ZIP Dangerous or duplicate paths %s', async filename => {
    await expect(previewReference(referenceZip([...epubFiles(), [filename, 'unexpected']]), 'book.epub')).rejects.toBeDefined()
  })
  it('reject DTD,bad ZIP,Textaddsecret;fontConfuseNoMisjudgment DRM', async () => {
    const files = epubFiles()
    const badCrc = referenceZip(files), central = badCrc.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]))
    badCrc.writeUInt32LE(0, central + 16)
    await expect(previewReference(badCrc, 'book.epub')).rejects.toMatchObject({ code: 'epub-zip' })
    await expect(previewReference(Buffer.from('bad zip'), 'book.epub')).rejects.toMatchObject({ code: 'epub-zip' })
    await expect(previewReference(referenceZip(files.map(([name, value]) => [name, name === 'OPS/a.xhtml' ? '<!DOCTYPE html><html><body>text</body></html>' : value])), 'book.epub')).rejects.toMatchObject({ code: 'epub-xml' })
    const encryption = (uri: string) => `<encryption><EncryptedData><EncryptionMethod Algorithm="http://www.idpf.org/2008/embedding"/><CipherData><CipherReference URI="${uri}"/></CipherData></EncryptedData></encryption>`
    await expect(previewReference(referenceZip([...files, ['META-INF/encryption.xml', encryption('OPS/a.xhtml')]]), 'book.epub')).rejects.toMatchObject({ code: 'epub-encrypted' })
    const font = files.map(([name, value]): [string, string] => [name, name === 'OPS/book.opf' ? value.replace('</manifest>', '<item id="font" href="font.otf" media-type="application/vnd.ms-opentype"/></manifest>') : value])
    const result = await previewReference(referenceZip([...font, ['OPS/font.otf', 'font'], ['META-INF/encryption.xml', encryption('OPS/font.otf')]]), 'book.epub')
    expect(result.parsed.units).toHaveLength(3)
  })
  it('Picture text gaps, overruns and pre-cancellations cannot be reported as complete analysis', async () => {
    const files = epubFiles().map(([name, value]): [string, string] => [name, name === 'OPS/b.xhtml' ? '<html><body><img src="page.png"/></body></html>' : value])
    const result = await previewReference(referenceZip(files), 'book.epub')
    expect(result.parsed.issues).toContainEqual(expect.objectContaining({ code: 'image-content', blocking: true }))
    await expect(previewReference(referenceZip([...epubFiles(), ['OPS/large', Buffer.alloc(REFERENCE_LIMITS.entryBytes + 1, 65)]]), 'book.epub')).rejects.toMatchObject({ code: 'epub-limit' })
    await expect(previewReference(referenceZip(epubFiles()), 'book.epub', {}, AbortSignal.abort())).rejects.toBeDefined()
  })
})
