import exifr from 'exifr'
import { FORMAT_CAPABILITIES, sha256Hex } from './detect'
import {
  classifyTag,
  normalizeDateString,
  sanitizeTextValue,
  shouldRemoveFieldForPreset,
} from './presets'
import type { EditOperation, MetadataField, PresetId, UniversalFormat, UniversalInspection } from './types'

interface JpegSegment {
  marker: number
  data: Uint8Array // excludes marker bytes and 2-byte length prefix
}

interface ParsedJpeg {
  segments: JpegSegment[]
  scanOffset: number
  scanAndTail: Uint8Array // SOS (FF DA) through EOI (FF D9) untouched
  width?: number
  height?: number
  orientation?: number
}

const ASCII_DEC = new TextDecoder('latin1')
const UTF8_DEC = new TextDecoder('utf-8')
const UTF8_ENC = new TextEncoder()

function startsWithAscii(bytes: Uint8Array, prefix: string): boolean {
  if (bytes.length < prefix.length) return false
  for (let i = 0; i < prefix.length; i++) {
    if (bytes[i] !== prefix.charCodeAt(i)) return false
  }
  return true
}

function parseJpegSegments(bytes: Uint8Array): ParsedJpeg {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new Error('INVALID_JPEG: Missing JPEG SOI (FF D8) header.')
  }

  const segments: JpegSegment[] = []
  let offset = 2
  let width: number | undefined
  let height: number | undefined

  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) {
      throw new Error(`INVALID_JPEG: Expected marker 0xFF at offset ${offset}.`)
    }
    while (offset < bytes.length && bytes[offset] === 0xff) offset++
    if (offset >= bytes.length) break

    const marker = bytes[offset]
    offset++

    // Standalone markers without length
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0xd8 || marker === 0x01) {
      continue
    }

    if (marker === 0xd9) {
      // EOI reached before SOS (unusual)
      return { segments, scanOffset: offset - 2, scanAndTail: bytes.slice(offset - 2), width, height }
    }

    if (marker === 0xda) {
      // SOS: everything from FF DA to EOF is preserved untouched
      const sosStart = offset - 2
      return {
        segments,
        scanOffset: sosStart,
        scanAndTail: bytes.slice(sosStart),
        width,
        height,
      }
    }

    if (offset + 2 > bytes.length) {
      throw new Error('INVALID_JPEG: Truncated segment length.')
    }
    const segLen = (bytes[offset] << 8) | bytes[offset + 1]
    if (segLen < 2 || offset + segLen > bytes.length) {
      throw new Error(`INVALID_JPEG: Invalid segment length (${segLen}) for marker 0x${marker.toString(16)}.`)
    }

    const payload = bytes.slice(offset + 2, offset + segLen)
    segments.push({ marker, data: payload })

    // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15 -> image dimensions
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc &&
      payload.length >= 5
    ) {
      height = (payload[1] << 8) | payload[2]
      width = (payload[3] << 8) | payload[4]
    }

    offset += segLen
  }

  return { segments, scanOffset: bytes.length, scanAndTail: new Uint8Array([0xff, 0xd9]), width, height }
}

function formatExifValue(val: unknown): string {
  if (val === null || val === undefined) return ''
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? '' : val.toISOString()
  if (val instanceof Uint8Array) {
    if (val.length <= 32) {
      return Array.from(val)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join(' ')
    }
    return `Binary (${val.length} bytes)`
  }
  if (Array.isArray(val)) return val.map((v) => String(v)).join(', ')
  if (typeof val === 'object') return JSON.stringify(val)
  return String(val)
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

function encodeXmlEntities(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function extractSimpleXmpFields(xml: string): Array<{ key: string; value: string }> {
  const results: Array<{ key: string; value: string }> = []
  const seen = new Set<string>()
  const elemRegex = /<([a-zA-Z0-9_-]+:[a-zA-Z0-9_-]+)>([^<]{1,2000})<\/\1>/g
  let m: RegExpExecArray | null
  while ((m = elemRegex.exec(xml)) !== null) {
    const key = m[1]
    const value = decodeXmlEntities(m[2].trim())
    if (value && !seen.has(key)) {
      seen.add(key)
      results.push({ key, value })
    }
  }
  const attrRegex = /\b([a-zA-Z0-9_-]+:[a-zA-Z0-9_-]+)="([^"]{1,1000})"/g
  while ((m = attrRegex.exec(xml)) !== null) {
    const key = m[1]
    if (key.startsWith('xmlns:')) continue
    const value = decodeXmlEntities(m[2].trim())
    if (value && !seen.has(key)) {
      seen.add(key)
      results.push({ key, value })
    }
  }
  return results
}

export async function inspectJpeg(bytes: Uint8Array, format: 'jpg' | 'jpeg' = 'jpg'): Promise<UniversalInspection> {
  const parsed = parseJpegSegments(bytes)
  const sha256 = await sha256Hex(bytes)
  const fields: MetadataField[] = []
  const warnings: string[] = []
  const seenUids = new Set<string>()

  const pushField = (field: MetadataField) => {
    let uid = field.uid
    let suffix = 1
    while (seenUids.has(uid)) {
      uid = `${field.uid}#${++suffix}`
    }
    seenUids.add(uid)
    fields.push({ ...field, uid })
  }

  let hasIcc = false
  let iccName = ''
  let hasThumbnail = false
  let orientation: number | undefined

  // Structural dimensions
  if (parsed.width && parsed.height) {
    pushField({
      uid: 'STRUCT:Dimensions',
      container: 'JPEG:SOF',
      key: 'ImageDimensions',
      label: 'Afmetingen / Dimensions',
      value: `${parsed.width} x ${parsed.height} px`,
      category: 'technical',
      capability: 'structural',
      risk: 'none',
      valueType: 'text',
    })
  }

  // Binary segments inspection (COM, ICC, IPTC, XMP, EXIF marker presence)
  let comIndex = 0
  let xmpXml = ''
  for (const seg of parsed.segments) {
    if (seg.marker === 0xfe) {
      const comment = sanitizeTextValue(UTF8_DEC.decode(seg.data))
      if (comment) {
        const idx = ++comIndex
        pushField({
          uid: `COM:Comment${idx > 1 ? `:${idx}` : ''}`,
          container: 'COM',
          key: 'JPEGComment',
          label: 'JPEG Comment',
          value: comment,
          category: classifyTag('comment', 'COM', comment).category,
          capability: 'editable',
          risk: 'low',
          valueType: 'text',
        })
      }
    } else if (seg.marker === 0xe2 && startsWithAscii(seg.data, 'ICC_PROFILE\0')) {
      hasIcc = true
      if (!iccName) {
        const ascii = ASCII_DEC.decode(seg.data.slice(14, Math.min(seg.data.length, 256)))
        if (ascii.includes('sRGB')) iccName = 'sRGB IEC61966-2.1'
        else if (ascii.includes('Display P3') || ascii.includes('P3')) iccName = 'Display P3'
        else if (ascii.includes('Adobe RGB')) iccName = 'Adobe RGB (1998)'
        else iccName = `Embedded ICC (${seg.data.length - 14} bytes)`
      }
    } else if (seg.marker === 0xe1 && startsWithAscii(seg.data, 'http://ns.adobe.com/xap/1.0/\0')) {
      xmpXml = UTF8_DEC.decode(seg.data.slice(29))
    } else if (seg.marker === 0xe1 && startsWithAscii(seg.data, 'Exif\0\0')) {
      // Check TIFF thumbnail IFD1 heuristically or via exifr below
    } else if (seg.marker === 0xed && startsWithAscii(seg.data, 'Photoshop 3.0\0')) {
      pushField({
        uid: 'IPTC:Photoshop3Block',
        container: 'IPTC/APP13',
        key: 'PhotoshopIRB',
        label: 'Photoshop / IPTC Resource Block',
        value: `APP13 Resource Block (${seg.data.length} bytes)`,
        category: 'software',
        capability: 'removable',
        risk: 'medium',
        valueType: 'binary',
      })
    }
  }

  if (hasIcc) {
    pushField({
      uid: 'ICC:Profile',
      container: 'ICC',
      key: 'ICCProfile',
      label: 'ICC Kleurprofiel',
      value: iccName || 'Embedded ICC Profile',
      category: 'color',
      capability: 'removable',
      risk: 'none',
      valueType: 'text',
    })
  }

  // exifr deep parse (EXIF, GPS, MakerNote, IPTC, XMP)
  try {
    const parsedMeta = (await exifr.parse(bytes, {
      tiff: true,
      ifd0: true,
      ifd1: true,
      exif: true,
      gps: true,
      iptc: true,
      xmp: true,
      makerNote: true,
      userComment: true,
      mergeOutput: false,
      sanitize: true,
    } as unknown as Parameters<typeof exifr.parse>[1])) as Record<string, Record<string, unknown>> | undefined

    if (parsedMeta) {
      const containerMap: Array<[string, string]> = [
        ['ifd0', 'EXIF'],
        ['exif', 'EXIF'],
        ['gps', 'GPS'],
        ['iptc', 'IPTC'],
        ['xmp', 'XMP'],
      ]
      for (const [section, labelContainer] of containerMap) {
        const block = parsedMeta[section]
        if (!block || typeof block !== 'object') continue
        for (const [k, rawVal] of Object.entries(block)) {
          if (k === 'thumbnail' || k === 'ThumbnailOffset' || k === 'ThumbnailLength') {
            hasThumbnail = true
            continue
          }
          const formatted = sanitizeTextValue(formatExifValue(rawVal))
          if (!formatted) continue

          if (k === 'Orientation') {
            const num = Number(rawVal)
            if (Number.isFinite(num)) orientation = num
          }

          const { category, risk } = classifyTag(k, labelContainer, formatted)
          const isGps = labelContainer === 'GPS'
          const isReadOnlyTech =
            category === 'technical' && !['UserComment', 'ImageDescription'].includes(k)

          pushField({
            uid: `${labelContainer}:${k}`,
            container: labelContainer,
            key: k,
            label: k,
            value: formatted,
            category,
            capability: isGps || isReadOnlyTech ? 'removable' : 'editable',
            risk,
            valueType: rawVal instanceof Date ? 'date' : typeof rawVal === 'number' ? 'number' : 'text',
          })
        }
      }

      if (parsedMeta.ifd1 && Object.keys(parsedMeta.ifd1).length > 0) {
        hasThumbnail = true
      }
    }
  } catch {
    warnings.push('EXIF/XMP segment had non-standard encoding; raw segment removal remains available.')
  }

  // Ensure XMP XML tags also surface if exifr did not flatten custom xmp keys
  if (xmpXml) {
    const xmpFields = extractSimpleXmpFields(xmpXml)
    for (const item of xmpFields) {
      const uid = `XMP:${item.key}`
      if (!seenUids.has(uid)) {
        const { category, risk } = classifyTag(item.key, 'XMP', item.value)
        pushField({
          uid,
          container: 'XMP',
          key: item.key,
          label: item.key,
          value: item.value,
          category,
          capability: 'editable',
          risk,
          valueType: 'text',
        })
      }
    }
  }

  if (hasThumbnail) {
    pushField({
      uid: 'EXIF:EmbeddedThumbnail',
      container: 'EXIF',
      key: 'EmbeddedThumbnail',
      label: 'Ingesloten EXIF Thumbnail',
      value: 'Embedded IFD1 thumbnail present',
      category: 'thumbnails',
      capability: 'removable',
      risk: 'high',
      valueType: 'binary',
    })
  }

  if (orientation && orientation !== 1) {
    warnings.push(
      `EXIF Orientation (${orientation}) is present. Full EXIF removal keeps pixels untouched (lossless) and may change rotation in orientation-aware viewers.`,
    )
  }

  const hasGps = fields.some((f) => f.category === 'location')
  const hasAiMetadata = fields.some((f) => f.category === 'ai')

  return {
    format,
    mimeType: 'image/jpeg',
    sizeBytes: bytes.length,
    sha256,
    fields,
    summary: {
      width: parsed.width,
      height: parsed.height,
      colorProfile: iccName || undefined,
      hasThumbnail,
      hasGps,
      hasAiMetadata,
    },
    warnings,
    capabilities: FORMAT_CAPABILITIES[format],
  }
}

// ── Minimal Standard-Compliant Little-Endian TIFF/EXIF APP1 Builder ──

interface TiffEntrySpec {
  tag: number
  type: number // 2=ASCII, 3=SHORT, 4=LONG, 7=UNDEFINED
  bytes: Uint8Array
}

function buildExifApp1Segment(entries: TiffEntrySpec[]): Uint8Array | null {
  if (entries.length === 0) return null

  const sorted = [...entries].sort((a, b) => a.tag - b.tag)
  // Header: "Exif\0\0" (6 bytes) + TIFF Header: "II*\0" + offsetToIFD0 (8 bytes)
  const ifd0Offset = 8
  const entryCount = sorted.length
  const ifdSize = 2 + entryCount * 12 + 4
  let dataCursor = ifd0Offset + ifdSize

  const outChunks: Uint8Array[] = []
  const ifdBuf = new Uint8Array(ifdSize)
  const ifdView = new DataView(ifdBuf.buffer)
  ifdView.setUint16(0, entryCount, true)

  for (let i = 0; i < entryCount; i++) {
    const entry = sorted[i]
    const base = 2 + i * 12
    const count =
      entry.type === 3 ? Math.floor(entry.bytes.length / 2) : entry.bytes.length
    ifdView.setUint16(base, entry.tag, true)
    ifdView.setUint16(base + 2, entry.type, true)
    ifdView.setUint32(base + 4, count, true)

    if (entry.bytes.length <= 4) {
      for (let b = 0; b < entry.bytes.length; b++) {
        ifdBuf[base + 8 + b] = entry.bytes[b]
      }
    } else {
      ifdView.setUint32(base + 8, dataCursor, true)
      outChunks.push(entry.bytes)
      dataCursor += entry.bytes.length
      if (dataCursor % 2 === 1) {
        outChunks.push(new Uint8Array([0]))
        dataCursor++
      }
    }
  }
  // Next IFD offset = 0 (no IFD1 thumbnail!)
  ifdView.setUint32(2 + entryCount * 12, 0, true)

  const tiffTotal = dataCursor
  const segment = new Uint8Array(6 + tiffTotal)
  segment.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 0) // Exif\0\0
  segment.set([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00], 6) // II*\0 + offset 8
  segment.set(ifdBuf, 6 + ifd0Offset)

  let writePos = 6 + ifd0Offset + ifdSize
  for (const chunk of outChunks) {
    segment.set(chunk, writePos)
    writePos += chunk.length
  }
  return segment
}

const EXIF_WRITE_MAP: Record<string, number> = {
  ImageDescription: 0x010e,
  Description: 0x010e,
  Make: 0x010f,
  Model: 0x0110,
  Software: 0x0131,
  ModifyDate: 0x0132,
  DateTime: 0x0132,
  Artist: 0x013b,
  Author: 0x013b,
  Copyright: 0x8298,
  Rights: 0x8298,
}

function buildXmpApp1Segment(xmpFields: Array<{ key: string; value: string }>): Uint8Array | null {
  if (xmpFields.length === 0) return null
  const attrs: string[] = []
  for (const item of xmpFields) {
    const cleanKey = item.key.replace(/[^a-zA-Z0-9_:-]/g, '')
    if (!cleanKey) continue
    const qualified = cleanKey.includes(':') ? cleanKey : `dc:${cleanKey}`
    attrs.push(`<${qualified}>${encodeXmlEntities(item.value)}</${qualified}>`)
  }
  if (attrs.length === 0) return null

  const xml =
    `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>` +
    `<x:xmpmeta xmlns:x="adobe:ns:meta/">` +
    `<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">` +
    `<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:untag="https://untag.jamaldrenthe.com/ns/1.0/">` +
    attrs.join('') +
    `</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`

  const header = UTF8_ENC.encode('http://ns.adobe.com/xap/1.0/\0')
  const body = UTF8_ENC.encode(xml)
  const out = new Uint8Array(header.length + body.length)
  out.set(header, 0)
  out.set(body, header.length)
  return out
}

function assembleJpeg(segments: JpegSegment[], scanAndTail: Uint8Array): Uint8Array {
  let total = 2 + scanAndTail.length
  for (const seg of segments) {
    total += 4 + seg.data.length
  }
  const out = new Uint8Array(total)
  out[0] = 0xff
  out[1] = 0xd8
  let pos = 2
  for (const seg of segments) {
    const segLen = seg.data.length + 2
    out[pos] = 0xff
    out[pos + 1] = seg.marker
    out[pos + 2] = (segLen >> 8) & 0xff
    out[pos + 3] = segLen & 0xff
    out.set(seg.data, pos + 4)
    pos += 4 + seg.data.length
  }
  out.set(scanAndTail, pos)
  return out
}

export async function processJpeg(
  bytes: Uint8Array,
  before: UniversalInspection,
  op: EditOperation,
  format: UniversalFormat,
): Promise<Uint8Array> {
  const parsed = parseJpegSegments(bytes)
  const preset: PresetId = op.preset || 'custom_edit'
  const preserveColorProfile = op.imageOptions?.preserveColorProfile ?? true
  const removalSet = new Set(op.removals)

  // Determine resulting field values
  const keptFields: Array<{ container: string; key: string; value: string; category: MetadataField['category'] }> = []
  let keepOrientationValue: number | undefined

  for (const field of before.fields) {
    if (field.capability === 'structural') continue
    if (removalSet.has(field.uid)) continue

    const updatedVal = op.updates[field.uid]
    const wasExplicitlyEdited = updatedVal !== undefined && updatedVal !== field.value

    if (!wasExplicitlyEdited && shouldRemoveFieldForPreset(field, preset, { preserveColorProfile })) {
      continue
    }

    let nextValue = updatedVal !== undefined ? sanitizeTextValue(updatedVal) : field.value

    if (field.key === 'Orientation' && preset !== 'full_clean' && preset !== 'copyright_only') {
      const n = Number(nextValue)
      if (Number.isFinite(n) && n >= 1 && n <= 8) keepOrientationValue = n
    }

    if ((op.normalizeTimestamps || preset === 'timestamp_normalize') && field.category === 'timestamps') {
      nextValue = normalizeDateString(format)
    }

    if (op.anonymize && (field.category === 'author' || field.category === 'device' || field.category === 'software')) {
      if (field.key.toLowerCase().includes('author') || field.key.toLowerCase().includes('artist')) {
        nextValue = 'Anonymous'
      } else {
        continue
      }
    }

    if (!nextValue && updatedVal !== undefined) {
      // Explicit empty string removes field
      continue
    }

    keptFields.push({
      container: field.container,
      key: field.key,
      value: nextValue,
      category: field.category,
    })
  }

  for (const addition of op.additions) {
    const cleanKey = sanitizeTextValue(addition.key)
    const cleanVal = sanitizeTextValue(addition.value)
    if (!cleanKey || !cleanVal) continue
    keptFields.push({
      container: addition.container || (EXIF_WRITE_MAP[cleanKey] ? 'EXIF' : 'XMP'),
      key: cleanKey,
      value: cleanVal,
      category: addition.category || classifyTag(cleanKey, addition.container || 'EXIF', cleanVal).category,
    })
  }

  const keepIcc = keptFields.some((f) => f.container === 'ICC' || f.category === 'color')

  // Build EXIF APP1 entries (standard ASCII tags + Orientation)
  const exifEntries: TiffEntrySpec[] = []
  const seenTagIds = new Set<number>()
  if (keepOrientationValue && keepOrientationValue > 1) {
    const buf = new Uint8Array(2)
    new DataView(buf.buffer).setUint16(0, keepOrientationValue, true)
    exifEntries.push({ tag: 0x0112, type: 3, bytes: buf })
    seenTagIds.add(0x0112)
  }

  const xmpExtras: Array<{ key: string; value: string }> = []
  const comComments: string[] = []

  for (const item of keptFields) {
    if (item.container === 'ICC' || item.container === 'IPTC/APP13' || item.key === 'EmbeddedThumbnail') {
      continue
    }
    if (item.container === 'COM' || item.key === 'JPEGComment') {
      comComments.push(item.value)
      continue
    }

    const mappedTagId = EXIF_WRITE_MAP[item.key]
    if (mappedTagId && !seenTagIds.has(mappedTagId)) {
      seenTagIds.add(mappedTagId)
      const encoded = UTF8_ENC.encode(`${item.value}\0`)
      exifEntries.push({ tag: mappedTagId, type: 2, bytes: encoded })
    } else if (item.key !== 'Orientation') {
      xmpExtras.push({ key: item.key, value: item.value })
    }
  }

  // Reconstruct segments: keep non-metadata image structure segments (APP0 JFIF, DQT, SOF, DHT, DRI, APP14 Adobe) + optional ICC
  const nextSegments: JpegSegment[] = []
  let insertedMetadata = false

  const pushNewMetadataSegments = () => {
    if (insertedMetadata) return
    insertedMetadata = true
    const exifSeg = buildExifApp1Segment(exifEntries)
    if (exifSeg) nextSegments.push({ marker: 0xe1, data: exifSeg })
    const xmpSeg = buildXmpApp1Segment(xmpExtras)
    if (xmpSeg) nextSegments.push({ marker: 0xe1, data: xmpSeg })
    for (const c of comComments) {
      nextSegments.push({ marker: 0xfe, data: UTF8_ENC.encode(c) })
    }
  }

  for (const seg of parsed.segments) {
    // Strip all EXIF/XMP (APP1), IPTC (APP13), COM (0xFE), and unknown tracking APPs (APP3..APP12, APP15)
    if (seg.marker === 0xe1 || seg.marker === 0xed || seg.marker === 0xfe) {
      continue
    }
    if (seg.marker === 0xe2 && startsWithAscii(seg.data, 'ICC_PROFILE\0')) {
      if (keepIcc) nextSegments.push(seg)
      continue
    }
    if (seg.marker >= 0xe3 && seg.marker <= 0xef && seg.marker !== 0xee) {
      continue
    }

    nextSegments.push(seg)
    if (seg.marker === 0xe0) {
      pushNewMetadataSegments()
    }
  }

  if (!insertedMetadata) {
    // Prepend before DQT/SOF
    const metaSegs: JpegSegment[] = []
    const exifSeg = buildExifApp1Segment(exifEntries)
    if (exifSeg) metaSegs.push({ marker: 0xe1, data: exifSeg })
    const xmpSeg = buildXmpApp1Segment(xmpExtras)
    if (xmpSeg) metaSegs.push({ marker: 0xe1, data: xmpSeg })
    for (const c of comComments) {
      metaSegs.push({ marker: 0xfe, data: UTF8_ENC.encode(c) })
    }
    return assembleJpeg([...metaSegs, ...nextSegments], parsed.scanAndTail)
  }

  return assembleJpeg(nextSegments, parsed.scanAndTail)
}
