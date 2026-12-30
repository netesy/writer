import type { Extraction, ModelInput, ModelRunner, ReferenceRoute, SourceMetadata } from '../../src/reference'
import { deflateRawSync } from 'node:zlib'

export const referenceMetadata: SourceMetadata = { title: 'Test chart', author: 'Synthetic fixture', edition: 'v1', acquiredFrom: 'This test constructs itself', allowedUses: 'local test', basis: 'Write it yourself', basisKind: 'user-declaration' }
export const referenceText = 'Chapter 1 aeronautical chart\nShip owner needs navigation chart.the surveyor thoughtcrosssea,himthemAgreementhand overChange.\nChapter 2 tide\ntideSeal the portmouth,two peopleonlygoodwait.'
export function extractionFor(input: ModelInput): Extraction {
  const chunk = JSON.parse(input.text) as { text: string; start: number }
  const offset = chunk.text.search(/\S/), quote = chunk.text.slice(offset, offset + Math.min(12, chunk.text.length - offset))
  return { evidence: [{ start: chunk.start + offset, end: chunk.start + offset + quote.length, quote }],
    observations: [{ kind: 'event', statement: 'Both parties have different needs.', actor: 'Shipowners and Surveyors', eventOrder: 'Each has his or her own needs first and then negotiates.', disclosureOrder: 'Revealed with the current clip.', characterKnowledge: 'Both parties know what each other is asking for, and the rest is unknown.', readerKnowledge: 'The reader knows the current negotiations and nothing else.', evidence: [0] }],
    hypotheses: [{ statement: 'Interdependence, which may sustain cooperation, is only a partial explanation.', evidence: [0] }], openQuestions: ['It is unknown when the port will open.'],
    mechanisms: [{ title: 'mutually needed cooperation', tags: ['cooperation'], observation: 'The current characters each have their own needs.', explanation: 'Independent demands may extend cooperation.', expectation: 'Whether the cooperation can be sustained.', choicesAndConsequences: 'I am willing to exchange conditions, but the result remains to be seen later.', conditions: 'cannot be easily substituted for each other.', failures: 'It becomes invalid when one party does not need the other party.', questions: 'What do your protagonists lack?', noCopy: 'Specific character combinations, chart event chains, and wording are not copied.', unknowns: 'Only part of it is seen, other explanations are unknown.', evidence: [0] }] }
}
export class FakeReferenceRunner implements ModelRunner {
  calls = 0
  current: ReferenceRoute = { provider: 'fake', model: 'fixture', service: 'local-fixture' }
  handler?: (input: ModelInput, signal: AbortSignal) => Promise<string>
  async route() { return { ...this.current } }
  async run(input: ModelInput, signal: AbortSignal) { this.calls++; return this.handler ? this.handler(input, signal) : JSON.stringify(extractionFor(input)) }
}
function crc32(bytes: Buffer): number {
  let crc = 0xffffffff
  for (const byte of bytes) { crc ^= byte; for (let i = 0; i < 8; i++) crc = crc & 1 ? 0xedb88320 ^ crc >>> 1 : crc >>> 1 }
  return (crc ^ 0xffffffff) >>> 0
}
/** Minimal ZIP writer for synthetic text fixtures, not copied EPUB content. */
export function referenceZip(files: [string, string | Buffer][]): Buffer {
  const local: Buffer[] = [], directory: Buffer[] = []; let offset = 0
  for (const [name, raw] of files) {
    const filename = Buffer.from(name), bytes = Buffer.isBuffer(raw) ? raw : Buffer.from(raw), compressed = deflateRawSync(bytes), crc = crc32(bytes)
    const header = Buffer.alloc(30); header.writeUInt32LE(0x04034b50); header.writeUInt16LE(20, 4); header.writeUInt16LE(0x800, 6); header.writeUInt16LE(8, 8); header.writeUInt32LE(crc, 14); header.writeUInt32LE(compressed.length, 18); header.writeUInt32LE(bytes.length, 22); header.writeUInt16LE(filename.length, 26)
    const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x800, 8); central.writeUInt16LE(8, 10); central.writeUInt32LE(crc, 16); central.writeUInt32LE(compressed.length, 20); central.writeUInt32LE(bytes.length, 24); central.writeUInt16LE(filename.length, 28); central.writeUInt32LE(offset, 42)
    local.push(header, filename, compressed); directory.push(central, filename); offset += header.length + filename.length + compressed.length
  }
  const central = Buffer.concat(directory), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(central.length, 12); end.writeUInt32LE(offset, 16)
  return Buffer.concat([...local, central, end])
}
export function epubFiles(version = '3.0'): [string, string][] {
  return [['mimetype', 'application/epub+zip'], ['META-INF/container.xml', '<container><rootfiles><rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'],
    ['OPS/book.opf', `<package version="${version}"><manifest><item id="b" href="b.xhtml" media-type="application/xhtml+xml"/><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/></manifest><spine><itemref idref="a"/><itemref idref="b" linear="no"/></spine></package>`],
    ['OPS/b.xhtml', '<html><body><aside id="note">supplementDescription.</aside></body></html>'], ['OPS/a.xhtml', '<html><body><h1 id="first">Section 1</h1><p>Write it yourselfofaeronautical chartstory.<a href="b.xhtml#note">Note</a></p><h2 id="second">Section 2</h2><p>himthemstartNegotiate.</p></body></html>'],
    ['OPS/nav.xhtml', '<html xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><a href="a.xhtml#first">aeronautical chart</a><a href="a.xhtml#second">Negotiate</a></nav></body></html>']]
}
