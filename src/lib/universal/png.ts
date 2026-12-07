import exifr from 'exifr'
import { unzlibSync, zlibSync } from 'fflate'
import { FORMAT_CAPABILITIES, sha256Hex } from './detect'
import {
  classifyTag,
  normalizeDateString,
  sanitizeTextValue,
  shouldRemoveFieldForPreset,
} from './presets'
import type { EditOperation, MetadataField, PresetId, UniversalInspection } from './types'

interface PngChunk {
  type: string
  data: Uint8Array
}

const PNG_SIG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const ASCII_DEC = new TextDecoder('latin1')
const UTF8_DEC = new TextDecoder('utf-8')
const UTF8_ENC = new TextEncoder()

// Precompute IEEE 802.3 CRC-32 lookup table
const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[n] = c >>> 0
  }
  return table
})()

export function pngCrc32(typeBytes: Uint8Array, data: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < typeBytes.length; i++) {
    c = CRC_TABLE[(c ^ typeBytes[i]) & 0xff] ^ (c >>> 8)
  }
  for (let i = 0; i < data.length; i++) {
    c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

function parsePngChunks(bytes: Uint8Array): PngChunk[] {
  if (bytes.length < 33) {
    throw new Error('INVALID_PNG: File too short.')
  }
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== PNG_SIG[i]) {
      throw new Error('INVALID_PNG: Missing PNG signature.')
    }
  }

  const chunks: PngChunk[] = []
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let offset = 8

  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset, false)
    const type = ASCII_DEC.decode(bytes.subarray(offset + 4, offset + 8))
    if (offset + 12 + length > bytes.length) {
      throw new Error(`INVALID_PNG: Truncated chunk "${type}" at offset ${offset}.`)
    }
    const data = bytes.slice(offset + 8, offset + 8 + length)
    chunks.push({ type, data })
    offset += 12 + length
    if (type === 'IEND') break
  }

  if (!chunks.some((c) => c.type === 'IHDR') || !chunks.some((c) => c.type === 'IEND')) {
    throw new Error('INVALID_PNG: Missing mandatory IHDR or IEND chunk.')
  }

  return chunks
}

function buildPngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length, false)
  const typeBytes = new Uint8Array([
    type.charCodeAt(0),
    type.charCodeAt(1),
    type.charCodeAt(2),
    type.charCodeAt(3),
  ])
  out.set(typeBytes, 4)
  out.set(data, 8)
  view.setUint32(8 + data.length, pngCrc32(typeBytes, data), false)
  return out
}

function encodePngTextChunk(keyword: string, value: string): PngChunk {
  // Use iTXt for UTF-8 safety
  const kwBytes = UTF8_ENC.encode(keyword.slice(0, 79))
  const valBytes = UTF8_ENC.encode(value)
  const out = new Uint8Array(kwBytes.length + 5 + valBytes.length)
  out.set(kwBytes, 0)
  out[kwBytes.length] = 0 // null separator
  out[kwBytes.length + 1] = 0 // compression flag = 0 (uncompressed UTF-8)
  out[kwBytes.length + 2] = 0 // compression method = 0
  out[kwBytes.length + 3] = 0 // language tag empty + null
  out[kwBytes.length + 4] = 0 // translated keyword empty + null
  out.set(valBytes, kwBytes.length + 5)
  return { type: 'iTXt', data: out }
}

function encodePngTimeChunk(isoDate: string): PngChunk {
  const d = new Date(isoDate)
  const valid = Number.isNaN(d.getTime()) ? new Date('2020-01-01T00:00:00Z') : d
  const buf = new Uint8Array(7)
  const view = new DataView(buf.buffer)
  view.setUint16(0, valid.getUTCFullYear(), false)
  buf[2] = valid.getUTCMonth() + 1
  buf[3] = valid.getUTCDate()
  buf[4] = valid.getUTCHours()
  buf[5] = valid.getUTCMinutes()
  buf[6] = valid.getUTCSeconds()
  return { type: 'tIME', data: buf }
}

function decodeNullTermLatin1(data: Uint8Array, start = 0): { text: string; next: number } {
  let end = start
  while (end < data.length && data[end] !== 0) end++
  return { text: ASCII_DEC.decode(data.subarray(start, end)), next: Math.min(end + 1, data.length) }
}

function decodeNullTermUtf8(data: Uint8Array, start = 0): { text: string; next: number } {
  let end = start
  while (end < data.length && data[end] !== 0) end++
  return { text: UTF8_DEC.decode(data.subarray(start, end)), next: Math.min(end + 1, data.length) }
}

function isAsciiOnly(str: string): boolean {
  for (let i = 0; i < str.length; i++) {
    if (str.charCodeAt(i) > 127) return false
  }
  return true
}

function encodePngAsciiOrItxt(keyword: string, value: string, preferChunk: 'tEXt' | 'zTXt' | 'iTXt'): PngChunk {
  const safeKw = keyword.replace(/\0/g, '').slice(0, 79) || 'Comment'
  if (preferChunk === 'tEXt' && isAsciiOnly(safeKw) && isAsciiOnly(value)) {
    const out = new Uint8Array(safeKw.length + 1 + value.length)
    for (let i = 0; i < safeKw.length; i++) out[i] = safeKw.charCodeAt(i)
    out[safeKw.length] = 0
    for (let i = 0; i < value.length; i++) out[safeKw.length + 1 + i] = value.charCodeAt(i)
    return { type: 'tEXt', data: out }
  }
  if (preferChunk === 'zTXt' && isAsciiOnly(safeKw) && isAsciiOnly(value)) {
    const valBytes = new Uint8Array(value.length)
    for (let i = 0; i < value.length; i++) valBytes[i] = value.charCodeAt(i)
    const compressed = zlibSync(valBytes)
    const out = new Uint8Array(safeKw.length + 2 + compressed.length)
    for (let i = 0; i < safeKw.length; i++) out[i] = safeKw.charCodeAt(i)
    out[safeKw.length] = 0
    out[safeKw.length + 1] = 0 // zlib deflate
    out.set(compressed, safeKw.length + 2)
    return { type: 'zTXt', data: out }
  }
  return encodePngTextChunk(safeKw, value)
}

export async function inspectPng(bytes: Uint8Array): Promise<UniversalInspection> {
  const chunks = parsePngChunks(bytes)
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

  let width: number | undefined
  let height: number | undefined
  let colorProfile: string | undefined

  for (const chunk of chunks) {
    if (chunk.type === 'IHDR' && chunk.data.length >= 13) {
      const view = new DataView(chunk.data.buffer, chunk.data.byteOffset, chunk.data.byteLength)
      width = view.getUint32(0, false)
      height = view.getUint32(4, false)
      const bitDepth = chunk.data[8]
      const colorType = chunk.data[9]
      pushField({
        uid: 'STRUCT:IHDR',
        container: 'PNG:IHDR',
        key: 'ImageDimensions',
        label: 'Afmetingen & Kleurdiepte',
        value: `${width} x ${height} px (${bitDepth}-bit, type ${colorType})`,
        category: 'technical',
        capability: 'structural',
        risk: 'none',
        valueType: 'text',
      })
    } else if (chunk.type === 'tEXt') {
      const { text: kw, next } = decodeNullTermLatin1(chunk.data, 0)
      const val = sanitizeTextValue(ASCII_DEC.decode(chunk.data.subarray(next)))
      const { category, risk } = classifyTag(kw, 'PNG:tEXt', val)
      pushField({
        uid: `PNG:tEXt:${kw}`,
        container: 'PNG:tEXt',
        key: kw,
        label: kw,
        value: val,
        category,
        capability: 'editable',
        risk,
        valueType: 'text',
      })
    } else if (chunk.type === 'zTXt') {
      const { text: kw, next } = decodeNullTermLatin1(chunk.data, 0)
      let val = ''
      try {
        // chunk.data[next] is compression method (0 = zlib)
        const inflated = unzlibSync(chunk.data.subarray(next + 1))
        val = sanitizeTextValue(UTF8_DEC.decode(inflated))
      } catch {
        val = `Compressed zTXt (${chunk.data.length} bytes)`
      }
      const { category, risk } = classifyTag(kw, 'PNG:zTXt', val)
      pushField({
        uid: `PNG:zTXt:${kw}`,
        container: 'PNG:zTXt',
        key: kw,
        label: kw,
        value: val,
        category,
        capability: 'editable',
        risk,
        valueType: 'text',
      })
    } else if (chunk.type === 'iTXt') {
      const { text: kw, next: p1 } = decodeNullTermUtf8(chunk.data, 0)
      const compFlag = chunk.data[p1] ?? 0
      const pLang = decodeNullTermLatin1(chunk.data, p1 + 2).next
      const pTrans = decodeNullTermUtf8(chunk.data, pLang).next
      const rawText = chunk.data.subarray(pTrans)
      let val = ''
      try {
        val = sanitizeTextValue(UTF8_DEC.decode(compFlag === 1 ? unzlibSync(rawText) : rawText))
      } catch {
        val = sanitizeTextValue(UTF8_DEC.decode(rawText))
      }
      const isXmp = kw === 'XML:com.adobe.xmp'
      const { category, risk } = isXmp
        ? { category: 'software' as const, risk: 'medium' as const }
        : classifyTag(kw, 'PNG:iTXt', val)
      pushField({
        uid: `PNG:iTXt:${kw}`,
        container: isXmp ? 'XMP' : 'PNG:iTXt',
        key: kw,
        label: isXmp ? 'XMP Metadata Packet' : kw,
        value: val,
        category,
        capability: 'editable',
        risk,
        valueType: 'text',
      })
    } else if (chunk.type === 'tIME' && chunk.data.length === 7) {
      const view = new DataView(chunk.data.buffer, chunk.data.byteOffset, chunk.data.byteLength)
      const yr = view.getUint16(0, false)
      const mo = String(chunk.data[2]).padStart(2, '0')
      const dy = String(chunk.data[3]).padStart(2, '0')
      const hr = String(chunk.data[4]).padStart(2, '0')
      const mn = String(chunk.data[5]).padStart(2, '0')
      const sc = String(chunk.data[6]).padStart(2, '0')
      const iso = `${yr}-${mo}-${dy}T${hr}:${mn}:${sc}Z`
      pushField({
        uid: 'PNG:tIME:ModifyDate',
        container: 'PNG:tIME',
        key: 'ModifyDate',
        label: 'PNG tIME Wijzigingsdatum',
        value: iso,
        category: 'timestamps',
        capability: 'editable',
        risk: 'low',
        valueType: 'date',
      })
    } else if (chunk.type === 'eXIf') {
      let parsedSomething = false
      try {
        const parsedExif = (await exifr.parse(chunk.data, { tiff: true, exif: true, gps: true })) as
          | Record<string, unknown>
          | undefined
        if (parsedExif) {
          for (const [k, rawVal] of Object.entries(parsedExif)) {
            const val = sanitizeTextValue(rawVal instanceof Date ? rawVal.toISOString() : String(rawVal ?? ''))
            if (!val) continue
            parsedSomething = true
            const { category, risk } = classifyTag(k, 'PNG:eXIf', val)
            pushField({
              uid: `PNG:eXIf:${k}`,
              container: 'PNG:eXIf',
              key: k,
              label: k,
              value: val,
              category,
              capability: 'removable',
              risk,
              valueType: rawVal instanceof Date ? 'date' : 'text',
            })
          }
        }
      } catch {
        // Fallback below
      }
      if (!parsedSomething) {
        pushField({
          uid: 'PNG:eXIf:RawBlock',
          container: 'PNG:eXIf',
          key: 'EXIFChunk',
          label: 'PNG eXIf Block',
          value: `Raw EXIF chunk (${chunk.data.length} bytes)`,
          category: 'device',
          capability: 'removable',
          risk: 'high',
          valueType: 'binary',
        })
      }
    } else if (chunk.type === 'iCCP') {
      const { text: name } = decodeNullTermLatin1(chunk.data, 0)
      colorProfile = name || 'Embedded ICC Profile'
      pushField({
        uid: 'PNG:iCCP:Profile',
        container: 'ICC',
        key: 'ICCProfile',
        label: 'PNG iCCP Kleurprofiel',
        value: colorProfile,
        category: 'color',
        capability: 'removable',
        risk: 'none',
        valueType: 'text',
      })
    } else if (chunk.type === 'sRGB') {
      colorProfile = colorProfile || 'sRGB IEC61966-2.1'
      pushField({
        uid: 'PNG:sRGB:Intent',
        container: 'ICC',
        key: 'sRGBRenderingIntent',
        label: 'PNG sRGB Profiel',
        value: `sRGB (intent ${chunk.data[0] ?? 0})`,
        category: 'color',
        capability: 'removable',
        risk: 'none',
        valueType: 'text',
      })
    }
  }

  return {
    format: 'png',
    mimeType: 'image/png',
    sizeBytes: bytes.length,
    sha256,
    fields,
    summary: {
      width,
      height,
      colorProfile,
      hasGps: fields.some((f) => f.category === 'location'),
      hasAiMetadata: fields.some((f) => f.category === 'ai'),
    },
    warnings,
    capabilities: FORMAT_CAPABILITIES.png,
  }
}

export async function processPng(
  bytes: Uint8Array,
  before: UniversalInspection,
  op: EditOperation,
): Promise<Uint8Array> {
  const chunks = parsePngChunks(bytes)
  const preset: PresetId = op.preset || 'custom_edit'
  const preserveColorProfile = op.imageOptions?.preserveColorProfile ?? true
  const removalSet = new Set(op.removals)

  const keepColorChunks = !before.fields.some(
    (f) =>
      f.category === 'color' &&
      (removalSet.has(f.uid) || shouldRemoveFieldForPreset(f, preset, { preserveColorProfile })),
  )

  const keepExifChunk = !before.fields.some(
    (f) =>
      f.container === 'PNG:eXIf' &&
      (removalSet.has(f.uid) || shouldRemoveFieldForPreset(f, preset, { preserveColorProfile })),
  )

  // Compute target text chunks + tIME
  let nextTimeIso: string | null = null
  const textChunksToWrite: PngChunk[] = []

  for (const field of before.fields) {
    if (field.capability === 'structural') continue
    if (field.container === 'ICC' || field.container === 'PNG:eXIf') continue
    if (removalSet.has(field.uid)) continue

    const updatedVal = op.updates[field.uid]
    const wasExplicitlyEdited = updatedVal !== undefined && updatedVal !== field.value

    if (!wasExplicitlyEdited && shouldRemoveFieldForPreset(field, preset, { preserveColorProfile })) {
      continue
    }

    let nextValue = updatedVal !== undefined ? sanitizeTextValue(updatedVal) : field.value
    if (!nextValue && updatedVal !== undefined) continue

    if ((op.normalizeTimestamps || preset === 'timestamp_normalize') && field.category === 'timestamps') {
      nextValue = normalizeDateString('png')
    }

    if (op.anonymize && (field.category === 'author' || field.category === 'software')) {
      if (field.key.toLowerCase().includes('author') || field.key.toLowerCase().includes('artist')) {
        nextValue = 'Anonymous'
      } else {
        continue
      }
    }

    if (field.container === 'PNG:tIME') {
      nextTimeIso = nextValue
      continue
    }

    const prefer: 'tEXt' | 'zTXt' | 'iTXt' =
      field.container === 'PNG:tEXt'
        ? 'tEXt'
        : field.container === 'PNG:zTXt'
          ? 'zTXt'
          : 'iTXt'
    textChunksToWrite.push(encodePngAsciiOrItxt(field.key, nextValue, prefer))
  }

  for (const addition of op.additions) {
    const cleanKey = sanitizeTextValue(addition.key)
    const cleanVal = sanitizeTextValue(addition.value)
    if (!cleanKey || !cleanVal) continue
    if (cleanKey.toLowerCase() === 'modifydate' && addition.container === 'PNG:tIME') {
      nextTimeIso = cleanVal
    } else {
      const prefer = addition.container === 'PNG:tEXt' ? 'tEXt' : 'iTXt'
      textChunksToWrite.push(encodePngAsciiOrItxt(cleanKey, cleanVal, prefer))
    }
  }

  // Rebuild PNG keeping IHDR, PLTE, tRNS, IDAT, acTL/fcTL/fdAT, IEND completely intact
  const outChunks: PngChunk[] = []
  let insertedMeta = false

  const flushMeta = () => {
    if (insertedMeta) return
    insertedMeta = true
    for (const tc of textChunksToWrite) outChunks.push(tc)
    if (nextTimeIso) outChunks.push(encodePngTimeChunk(nextTimeIso))
  }

  for (const chunk of chunks) {
    if (chunk.type === 'IHDR') {
      outChunks.push(chunk)
      continue
    }
    if (chunk.type === 'tEXt' || chunk.type === 'zTXt' || chunk.type === 'iTXt' || chunk.type === 'tIME') {
      continue
    }
    if (chunk.type === 'eXIf') {
      if (keepExifChunk) outChunks.push(chunk)
      continue
    }
    if (chunk.type === 'iCCP' || chunk.type === 'sRGB' || chunk.type === 'gAMA' || chunk.type === 'cHRM') {
      if (keepColorChunks) outChunks.push(chunk)
      continue
    }
    if (chunk.type === 'IDAT' || chunk.type === 'PLTE' || chunk.type === 'IEND') {
      flushMeta()
    }
    outChunks.push(chunk)
  }

  const encodedChunks = outChunks.map((c) => buildPngChunk(c.type, c.data))
  const totalLen = PNG_SIG.length + encodedChunks.reduce((acc, c) => acc + c.length, 0)
  const result = new Uint8Array(totalLen)
  result.set(PNG_SIG, 0)
  let pos = PNG_SIG.length
  for (const c of encodedChunks) {
    result.set(c, pos)
    pos += c.length
  }
  return result
}
