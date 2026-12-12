import { PDFDict, PDFDocument, PDFName, PDFString } from 'pdf-lib'
import { ZipWriter, Uint8ArrayReader, Uint8ArrayWriter } from '@zip.js/zip.js'
import { pngCrc32 } from '../src/lib/universal/png'

const UTF8_ENC = new TextEncoder()

function u32be(v: number): Uint8Array {
  const b = new Uint8Array(4)
  new DataView(b.buffer).setUint32(0, v, false)
  return b
}

function u16be(v: number): Uint8Array {
  const b = new Uint8Array(2)
  new DataView(b.buffer).setUint16(0, v, false)
  return b
}

function u32le(v: number): Uint8Array {
  const b = new Uint8Array(4)
  new DataView(b.buffer).setUint32(0, v, true)
  return b
}

export function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((acc, p) => acc + p.length, 0)
  const out = new Uint8Array(total)
  let pos = 0
  for (const p of parts) {
    out.set(p, pos)
    pos += p.length
  }
  return out
}

export function createTestJpegWithMetadata(): Uint8Array {
  // Build minimal valid JPEG with APP0 JFIF + APP1 EXIF (Artist, Make, Software, Copyright, GPS IFD pointer) + COM + SOF0 (64x48) + SOS + EOI
  const soi = new Uint8Array([0xff, 0xd8])
  const app0Data = new Uint8Array([
    0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  ])
  const app0 = concatBytes(new Uint8Array([0xff, 0xe0]), u16be(app0Data.length + 2), app0Data)

  // Little endian TIFF inside APP1 EXIF with Make, Software, Artist, Copyright + GPS IFD
  const makeStr = UTF8_ENC.encode('Sony\0')
  const swStr = UTF8_ENC.encode('Adobe Photoshop 2026\0')
  const artistStr = UTF8_ENC.encode('Secret Photographer\0')
  const copyStr = UTF8_ENC.encode('Copyright 2026 Jamal\0')

  // IFD0: 5 entries (0x010F Make, 0x0131 Software, 0x013B Artist, 0x8298 Copyright, 0x8825 GPSInfoIFDPointer)
  const ifd0Offset = 8
  const ifd0Size = 2 + 5 * 12 + 4
  const makeOff = ifd0Offset + ifd0Size
  const swOff = makeOff + makeStr.length
  const artistOff = swOff + swStr.length
  const copyOff = artistOff + artistStr.length
  const gpsIfdOff = copyOff + copyStr.length

  // GPS IFD: 4 entries (0x0001 GPSLatitudeRef 'N', 0x0002 GPSLatitude 3 rationals, 0x0003 GPSLongitudeRef 'E', 0x0004 GPSLongitude 3 rationals)
  const gpsIfdSize = 2 + 4 * 12 + 4
  const latDataOff = gpsIfdOff + gpsIfdSize
  const lonDataOff = latDataOff + 24

  const ifd0 = new Uint8Array(ifd0Size)
  const v0 = new DataView(ifd0.buffer)
  v0.setUint16(0, 5, true)
  const writeEntry = (
    dv: DataView,
    idx: number,
    tag: number,
    type: number,
    count: number,
    valOrOff: number,
  ) => {
    const b = 2 + idx * 12
    dv.setUint16(b, tag, true)
    dv.setUint16(b + 2, type, true)
    dv.setUint32(b + 4, count, true)
    dv.setUint32(b + 8, valOrOff, true)
  }
  writeEntry(v0, 0, 0x010f, 2, makeStr.length, makeOff)
  writeEntry(v0, 1, 0x0131, 2, swStr.length, swOff)
  writeEntry(v0, 2, 0x013b, 2, artistStr.length, artistOff)
  writeEntry(v0, 3, 0x8298, 2, copyStr.length, copyOff)
  writeEntry(v0, 4, 0x8825, 4, 1, gpsIfdOff)

  const gpsIfd = new Uint8Array(gpsIfdSize)
  const vg = new DataView(gpsIfd.buffer)
  vg.setUint16(0, 4, true)
  // GPSLatitudeRef = "N\0" (inline)
  vg.setUint16(2, 0x0001, true)
  vg.setUint16(4, 2, true)
  vg.setUint32(6, 2, true)
  gpsIfd[10] = 0x4e // 'N'
  gpsIfd[11] = 0x00
  writeEntry(vg, 1, 0x0002, 5, 3, latDataOff)
  // GPSLongitudeRef = "E\0" (inline)
  const b2 = 2 + 2 * 12
  vg.setUint16(b2, 0x0003, true)
  vg.setUint16(b2 + 2, 2, true)
  vg.setUint32(b2 + 4, 2, true)
  gpsIfd[b2 + 8] = 0x45 // 'E'
  gpsIfd[b2 + 9] = 0x00
  writeEntry(vg, 3, 0x0004, 5, 3, lonDataOff)

  // Lat 52°22'26" -> 52/1, 22/1, 26/1
  const latBytes = concatBytes(u32le(52), u32le(1), u32le(22), u32le(1), u32le(26), u32le(1))
  // Lon 4°54'15" -> 4/1, 54/1, 15/1
  const lonBytes = concatBytes(u32le(4), u32le(1), u32le(54), u32le(1), u32le(15), u32le(1))

  const tiff = concatBytes(
    new Uint8Array([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00]),
    ifd0,
    makeStr,
    swStr,
    artistStr,
    copyStr,
    gpsIfd,
    latBytes,
    lonBytes,
  )
  const app1Payload = concatBytes(UTF8_ENC.encode('Exif\0\0'), tiff)
  const app1 = concatBytes(new Uint8Array([0xff, 0xe1]), u16be(app1Payload.length + 2), app1Payload)

  // XMP APP1
  const xmpXml =
    'http://ns.adobe.com/xap/1.0/\0<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/"><xmp:CreatorTool>Lightroom Classic</xmp:CreatorTool></rdf:Description></rdf:RDF></x:xmpmeta>'
  const xmpBytes = UTF8_ENC.encode(xmpXml)
  const app1Xmp = concatBytes(new Uint8Array([0xff, 0xe1]), u16be(xmpBytes.length + 2), xmpBytes)

  // COM Comment
  const comBytes = UTF8_ENC.encode('Shot near secret location')
  const com = concatBytes(new Uint8Array([0xff, 0xfe]), u16be(comBytes.length + 2), comBytes)

  // SOF0 64x48
  const sofPayload = new Uint8Array([8, 0, 48, 0, 64, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1])
  const sof0 = concatBytes(new Uint8Array([0xff, 0xc0]), u16be(sofPayload.length + 2), sofPayload)

  // SOS + entropy + EOI
  const sos = new Uint8Array([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x12, 0x34, 0x56, 0xff, 0xd9])

  return concatBytes(soi, app0, app1, app1Xmp, com, sof0, sos)
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const typeBytes = UTF8_ENC.encode(type)
  const crc = pngCrc32(typeBytes, data)
  return concatBytes(u32be(data.length), typeBytes, data, u32be(crc))
}

export function createTestPngWithMetadata(includeOrigin = true): Uint8Array {
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  // IHDR 32x32, 8-bit RGBA
  const ihdrData = concatBytes(u32be(32), u32be(32), new Uint8Array([8, 6, 0, 0, 0]))
  const ihdr = pngChunk('IHDR', ihdrData)

  // sRGB
  const srgb = pngChunk('sRGB', new Uint8Array([0]))

  // tEXt AI parameters (Stable Diffusion)
  const promptText = UTF8_ENC.encode('parameters\0cinematic portrait, Steps: 28, Sampler: Euler a, Seed: 991827')
  const tEXtAi = pngChunk('tEXt', promptText)

  // tEXt Author
  const authorText = UTF8_ENC.encode('Author\0Jamal Studio')
  const tEXtAuthor = pngChunk('tEXt', authorText)

  // tIME
  const tIME = pngChunk('tIME', concatBytes(u16be(2026), new Uint8Array([5, 10, 14, 30, 0])))

  // IDAT dummy payload
  const idat = pngChunk('IDAT', new Uint8Array([0x78, 0x9c, 0x63, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01]))
  const iend = pngChunk('IEND', new Uint8Array(0))

  return concatBytes(sig, ihdr, srgb, ...(includeOrigin ? [tEXtAi] : []), tEXtAuthor, tIME, idat, iend)
}

export async function createTestPdfWithMetadata(): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.addPage([300, 400])
  doc.setTitle('Confidential Pitch')
  doc.setAuthor('Jamal Drenthe')
  doc.setSubject('Private Contract')
  doc.setKeywords(['contract', 'secret'])
  doc.setCreator('Microsoft Word 365')
  doc.setProducer('macOS Quartz PDFContext')
  doc.setCreationDate(new Date('2026-04-01T10:00:00Z'))
  doc.setModificationDate(new Date('2026-04-02T12:00:00Z'))

  // Custom Info key
  const infoRef = doc.context.trailerInfo.Info
  if (infoRef) {
    const infoDict = doc.context.lookupMaybe(infoRef, PDFDict)
    infoDict?.set(PDFName.of('Company'), PDFString.of('Internal Holdings BV'))
  }

  // Add XMP Metadata stream
  const xmpXml = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/"><xmp:CreatorTool>Adobe InDesign 2026</xmp:CreatorTool></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`
  const xmpStream = doc.context.flateStream(UTF8_ENC.encode(xmpXml), {
    Type: PDFName.of('Metadata'),
    Subtype: PDFName.of('XML'),
  })
  doc.catalog.set(PDFName.of('Metadata'), doc.context.register(xmpStream))

  return new Uint8Array(await doc.save({ useObjectStreams: false }))
}

function fourcc(type: string): Uint8Array {
  return new Uint8Array([
    type.charCodeAt(0) & 0xff,
    type.charCodeAt(1) & 0xff,
    type.charCodeAt(2) & 0xff,
    type.charCodeAt(3) & 0xff,
  ])
}

function isoBox(type: string, payload: Uint8Array): Uint8Array {
  return concatBytes(u32be(8 + payload.length), fourcc(type), payload)
}

export function createTestMp4WithMetadata(): { bytes: Uint8Array; mdatPayload: Uint8Array } {
  const ftyp = isoBox('ftyp', concatBytes(UTF8_ENC.encode('isom'), u32be(512), UTF8_ENC.encode('isomiso2mp41')))

  // mvhd: version 0, mac created=3800000000, mod=3800000100, timescale=1000, duration=5000 (5.0s)
  const mvhdPayload = new Uint8Array(100)
  const mv = new DataView(mvhdPayload.buffer)
  mv.setUint32(4, 3800000000, false)
  mv.setUint32(8, 3800000100, false)
  mv.setUint32(12, 1000, false)
  mv.setUint32(16, 5000, false)
  const mvhd = isoBox('mvhd', mvhdPayload)

  // udta -> meta -> (hdlr + ilst with ©nam, ©ART, ©too, ©xyz)
  const hdlr = isoBox('hdlr', concatBytes(new Uint8Array(8), UTF8_ENC.encode('mdirappl'), new Uint8Array(9)))
  const ilstItem = (tag: string, text: string) => {
    const tBytes = UTF8_ENC.encode(text)
    const dataBox = isoBox('data', concatBytes(u32be(1), u32be(0), tBytes))
    return isoBox(tag, dataBox)
  }
  const ilst = isoBox(
    'ilst',
    concatBytes(
      ilstItem('©nam', 'Studio Reel'),
      ilstItem('©ART', 'Camera Crew'),
      ilstItem('©too', 'Lavf60.16.100'),
      ilstItem('©xyz', '+52.3702+004.8952/'),
    ),
  )
  const meta = isoBox('meta', concatBytes(new Uint8Array(4), hdlr, ilst))
  const udta = isoBox('udta', meta)

  // Build mdat with known payload and calculate exact stco offset!
  const mdatPayload = UTF8_ENC.encode('VIDEO_FRAME_BYTES_0123456789_KEEP_BIT_IDENTICAL')
  const mdat = isoBox('mdat', mdatPayload)

  // Build trak with placeholder stco first so we know exact moov size
  const makeTrak = (chunkOffset: number) => {
    const tkHdlr = isoBox('hdlr', concatBytes(new Uint8Array(8), UTF8_ENC.encode('vide'), new Uint8Array(13)))
    const stsdPayload = concatBytes(new Uint8Array(8), u32be(16), UTF8_ENC.encode('avc1'), new Uint8Array(4))
    const stsd = isoBox('stsd', stsdPayload)
    const stco = isoBox('stco', concatBytes(u32be(0), u32be(1), u32be(chunkOffset)))
    const stbl = isoBox('stbl', concatBytes(stsd, stco))
    const minf = isoBox('minf', stbl)
    const mdia = isoBox('mdia', concatBytes(tkHdlr, minf))
    return isoBox('trak', mdia)
  }

  const dummyMoov = isoBox('moov', concatBytes(mvhd, makeTrak(0), udta))
  const actualMdatPayloadOffset = ftyp.length + dummyMoov.length + 8
  const realMoov = isoBox('moov', concatBytes(mvhd, makeTrak(actualMdatPayloadOffset), udta))

  return { bytes: concatBytes(ftyp, realMoov, mdat), mdatPayload }
}

export async function createTestZipBundle(): Promise<Uint8Array> {
  const writerStream = new Uint8ArrayWriter()
  const writer = new ZipWriter(writerStream)

  const jpg = createTestJpegWithMetadata()
  await writer.add('media/photo.jpg', new Uint8ArrayReader(jpg), {
    lastModDate: new Date('2026-06-15T14:22:10Z'),
    comment: 'Private studio shoot note',
    extendedTimestamp: true,
  })
  await writer.add('__MACOSX/media/._photo.jpg', new Uint8ArrayReader(new Uint8Array([0, 5, 22, 7])))
  await writer.add('.DS_Store', new Uint8ArrayReader(new Uint8Array([0, 0, 0, 1])))
  await writer.add('../../escape/evil.txt', new Uint8ArrayReader(UTF8_ENC.encode('keep safe')))
  await writer.close(UTF8_ENC.encode('Built by /Users/jamal/Desktop/PrivateRelease'))
  return writerStream.getData()
}
