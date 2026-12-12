import { FORMAT_CAPABILITIES, sha256Hex } from './detect'
import {
  classifyTag,
  normalizeDateString,
  sanitizeTextValue,
  shouldRemoveFieldForPreset,
} from './presets'
import type { EditOperation, MetadataField, PresetId, UniversalInspection } from './types'

interface IsoBox {
  type: string
  offset: number
  size: number
  headerSize: number
  payload: Uint8Array
}

const ASCII_DEC = new TextDecoder('latin1')
const UTF8_DEC = new TextDecoder('utf-8')
const UTF8_ENC = new TextEncoder()

// Mac HFS+ epoch (1904-01-01) -> Unix epoch (1970-01-01) delta in seconds
const MAC_EPOCH_OFFSET = 2082844800

const ITUNES_TAG_LABELS: Record<string, string> = {
  '©nam': 'Titel / Title',
  '©ART': 'Artiest / Artist',
  '©alb': 'Album',
  '©cmt': 'Opmerking / Comment',
  '©day': 'Datum / Year',
  '©too': 'Encoder / Software',
  '©gen': 'Genre',
  '©wrt': 'Auteur / Composer',
  '©cpy': 'Copyright',
  cprt: 'Copyright',
  desc: 'Beschrijving / Description',
  ldes: 'Uitgebreide Beschrijving',
  '©xyz': 'GPS Locatie (ISO 6709)',
  aART: 'Album Artiest',
  purd: 'Aankoopdatum',
  apID: 'Account ID',
  ownr: 'Eigenaar / Owner',
}

function readUint32(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  )
}

function writeUint32(bytes: Uint8Array, offset: number, value: number) {
  bytes[offset] = (value >>> 24) & 0xff
  bytes[offset + 1] = (value >>> 16) & 0xff
  bytes[offset + 2] = (value >>> 8) & 0xff
  bytes[offset + 3] = value & 0xff
}

function readUint64(bytes: Uint8Array, offset: number): number {
  const hi = readUint32(bytes, offset)
  const lo = readUint32(bytes, offset + 4)
  return hi * 4294967296 + lo
}

function writeUint64(bytes: Uint8Array, offset: number, value: number) {
  const hi = Math.floor(value / 4294967296)
  const lo = value >>> 0
  writeUint32(bytes, offset, hi)
  writeUint32(bytes, offset + 4, lo)
}

function parseBoxes(bytes: Uint8Array, start = 0, end = bytes.length): IsoBox[] {
  const boxes: IsoBox[] = []
  let pos = start
  while (pos + 8 <= end) {
    const rawSize = readUint32(bytes, pos)
    const type = ASCII_DEC.decode(bytes.subarray(pos + 4, pos + 8))
    let headerSize = 8
    let size = rawSize

    if (rawSize === 1) {
      if (pos + 16 > end) break
      size = readUint64(bytes, pos + 8)
      headerSize = 16
    } else if (rawSize === 0) {
      size = end - pos
    }

    if (size < headerSize || pos + size > end) {
      throw new Error(`INVALID_MP4: Corrupted box "${type}" size (${size}) at offset ${pos}.`)
    }

    boxes.push({
      type,
      offset: pos,
      size,
      headerSize,
      payload: bytes.slice(pos + headerSize, pos + size),
    })
    pos += size
  }
  return boxes
}

function buildBox(type: string, payload: Uint8Array): Uint8Array {
  const total = 8 + payload.length
  const out = new Uint8Array(total)
  writeUint32(out, 0, total)
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i) & 0xff
  out.set(payload, 8)
  return out
}

function concatUint8(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((acc, c) => acc + c.length, 0)
  const out = new Uint8Array(total)
  let pos = 0
  for (const c of chunks) {
    out.set(c, pos)
    pos += c.length
  }
  return out
}

function parseMetaChildren(metaPayload: Uint8Array): { versionFlags: Uint8Array; children: IsoBox[] } {
  // ISO-BMFF 'meta' is a FullBox (4-byte version/flags) before child boxes, while QuickTime 'meta' sometimes omits the 4 bytes.
  if (metaPayload.length >= 12) {
    const maybeFirstSize = readUint32(metaPayload, 4)
    const maybeFirstType = ASCII_DEC.decode(metaPayload.subarray(8, 12))
    if (
      maybeFirstSize >= 8 &&
      4 + maybeFirstSize <= metaPayload.length &&
      /^[a-zA-Z0-9 ©_-]{4}$/.test(maybeFirstType)
    ) {
      return {
        versionFlags: metaPayload.slice(0, 4),
        children: parseBoxes(metaPayload, 4, metaPayload.length),
      }
    }
  }
  return {
    versionFlags: new Uint8Array(0),
    children: parseBoxes(metaPayload, 0, metaPayload.length),
  }
}

function extractIlstTagValue(itemPayload: Uint8Array): string {
  const subBoxes = parseBoxes(itemPayload, 0, itemPayload.length)
  for (const sub of subBoxes) {
    if (sub.type === 'data' && sub.payload.length >= 8) {
      const dataType = readUint32(sub.payload, 0) & 0x00ffffff
      const raw = sub.payload.subarray(8)
      if (dataType === 1) {
        return sanitizeTextValue(UTF8_DEC.decode(raw))
      }
      if (dataType === 2) {
        return sanitizeTextValue(new TextDecoder('utf-16be').decode(raw))
      }
      if (dataType === 21 && raw.length >= 1) {
        if (raw.length === 1) return String(raw[0])
        if (raw.length === 2) return String((raw[0] << 8) | raw[1])
        if (raw.length === 4) return String(readUint32(raw, 0))
      }
      return sanitizeTextValue(UTF8_DEC.decode(raw))
    }
  }
  return sanitizeTextValue(UTF8_DEC.decode(itemPayload))
}

function buildIlstItemBox(tag: string, value: string): Uint8Array {
  const valBytes = UTF8_ENC.encode(value)
  const dataPayload = new Uint8Array(8 + valBytes.length)
  writeUint32(dataPayload, 0, 1) // type = 1 (UTF-8)
  writeUint32(dataPayload, 4, 0) // locale = 0
  dataPayload.set(valBytes, 8)
  const dataBox = buildBox('data', dataPayload)
  return buildBox(tag.slice(0, 4).padEnd(4, ' '), dataBox)
}

function macTimestampToIso(macSec: number): string | undefined {
  if (!macSec || macSec <= MAC_EPOCH_OFFSET) return undefined
  const ms = (macSec - MAC_EPOCH_OFFSET) * 1000
  const d = new Date(ms)
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString()
}

function isoToMacTimestamp(iso: string): number {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return MAC_EPOCH_OFFSET + Math.floor(new Date('2020-01-01T00:00:00Z').getTime() / 1000)
  return Math.max(0, Math.floor(d.getTime() / 1000) + MAC_EPOCH_OFFSET)
}

function adjustChunkOffsetsInBox(box: IsoBox, deltaBytes: number, mdatOriginalOffset: number): Uint8Array {
  const containerTypes = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl'])
  if (box.type === 'stco' && box.payload.length >= 8) {
    const copy = box.payload.slice()
    const count = readUint32(copy, 4)
    for (let i = 0; i < count; i++) {
      const entryOff = 8 + i * 4
      if (entryOff + 4 > copy.length) break
      const oldPtr = readUint32(copy, entryOff)
      if (oldPtr >= mdatOriginalOffset) {
        writeUint32(copy, entryOff, Math.max(0, oldPtr + deltaBytes))
      }
    }
    return buildBox('stco', copy)
  }

  if (box.type === 'co64' && box.payload.length >= 8) {
    const copy = box.payload.slice()
    const count = readUint32(copy, 4)
    for (let i = 0; i < count; i++) {
      const entryOff = 8 + i * 8
      if (entryOff + 8 > copy.length) break
      const oldPtr = readUint64(copy, entryOff)
      if (oldPtr >= mdatOriginalOffset) {
        writeUint64(copy, entryOff, Math.max(0, oldPtr + deltaBytes))
      }
    }
    return buildBox('co64', copy)
  }

  if (containerTypes.has(box.type)) {
    const children = parseBoxes(box.payload, 0, box.payload.length)
    const rebuiltChildren = children.map((child) => adjustChunkOffsetsInBox(child, deltaBytes, mdatOriginalOffset))
    return buildBox(box.type, concatUint8(rebuiltChildren))
  }

  return buildBox(box.type, box.payload)
}

export async function inspectMp4(bytes: Uint8Array): Promise<UniversalInspection> {
  const topBoxes = parseBoxes(bytes)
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

  const moov = topBoxes.find((b) => b.type === 'moov')
  if (!moov) {
    throw new Error('INVALID_MP4: Missing mandatory "moov" container atom.')
  }

  const moovChildren = parseBoxes(moov.payload, 0, moov.payload.length)
  let durationSec: number | undefined
  let trackCount = 0
  let videoCodec: string | undefined
  let audioCodec: string | undefined

  // mvhd: duration & movie creation/modification timestamps
  const mvhd = moovChildren.find((b) => b.type === 'mvhd')
  if (mvhd && mvhd.payload.length >= 24) {
    const version = mvhd.payload[0]
    const timescale = version === 1 ? readUint32(mvhd.payload, 20) : readUint32(mvhd.payload, 12)
    const durationRaw = version === 1 ? readUint64(mvhd.payload, 24) : readUint32(mvhd.payload, 16)
    if (timescale > 0) {
      durationSec = Number((durationRaw / timescale).toFixed(2))
    }
    const createdMac = version === 1 ? readUint64(mvhd.payload, 4) : readUint32(mvhd.payload, 4)
    const modifiedMac = version === 1 ? readUint64(mvhd.payload, 12) : readUint32(mvhd.payload, 8)
    const createdIso = macTimestampToIso(createdMac)
    const modifiedIso = macTimestampToIso(modifiedMac)
    if (createdIso) {
      pushField({
        uid: 'MP4:mvhd:CreationTime',
        container: 'MP4:mvhd',
        key: 'CreateDate',
        label: 'Container Aanmaakdatum (mvhd)',
        value: createdIso,
        category: 'timestamps',
        capability: 'editable',
        risk: 'low',
        valueType: 'date',
      })
    }
    if (modifiedIso) {
      pushField({
        uid: 'MP4:mvhd:ModificationTime',
        container: 'MP4:mvhd',
        key: 'ModifyDate',
        label: 'Container Wijzigingsdatum (mvhd)',
        value: modifiedIso,
        category: 'timestamps',
        capability: 'editable',
        risk: 'low',
        valueType: 'date',
      })
    }
  }

  // Inspect tracks & stsd codec identifiers
  for (const child of moovChildren) {
    if (child.type !== 'trak') continue
    trackCount++
    const trakBoxes = parseBoxes(child.payload, 0, child.payload.length)
    const mdia = trakBoxes.find((b) => b.type === 'mdia')
    if (mdia) {
      const mdiaBoxes = parseBoxes(mdia.payload, 0, mdia.payload.length)
      const hdlr = mdiaBoxes.find((b) => b.type === 'hdlr')
      const handlerType = hdlr && hdlr.payload.length >= 12 ? ASCII_DEC.decode(hdlr.payload.subarray(8, 12)) : ''
      const minf = mdiaBoxes.find((b) => b.type === 'minf')
      const stbl = minf ? parseBoxes(minf.payload, 0, minf.payload.length).find((b) => b.type === 'stbl') : undefined
      const stsd = stbl ? parseBoxes(stbl.payload, 0, stbl.payload.length).find((b) => b.type === 'stsd') : undefined
      if (stsd && stsd.payload.length >= 16) {
        const entryType = ASCII_DEC.decode(stsd.payload.subarray(12, 16))
        if (handlerType === 'vide') videoCodec = entryType
        if (handlerType === 'soun') audioCodec = entryType
      }
    }

    // Track-level udta
    const trakUdta = trakBoxes.find((b) => b.type === 'udta')
    if (trakUdta) {
      const trakUdtaBoxes = parseBoxes(trakUdta.payload, 0, trakUdta.payload.length)
      for (const ub of trakUdtaBoxes) {
        if (ub.type === 'name' || ub.type.startsWith('©')) {
          const val = sanitizeTextValue(UTF8_DEC.decode(ub.payload))
          if (val) {
            const { category, risk } = classifyTag(ub.type, 'MP4:trak:udta', val)
            pushField({
              uid: `MP4:trak${trackCount}:${ub.type}`,
              container: 'MP4:udta',
              key: ub.type,
              label: `Track ${trackCount} ${ub.type}`,
              value: val,
              category,
              capability: 'removable',
              risk,
              valueType: 'text',
            })
          }
        }
      }
    }
  }

  pushField({
    uid: 'STRUCT:MP4:Streams',
    container: 'MP4:Structure',
    key: 'MediaStreams',
    label: 'Video & Audio Tracks',
    value: `${trackCount} track(s)${durationSec !== undefined ? ` · ${durationSec}s` : ''}${videoCodec ? ` · ${videoCodec}` : ''}${audioCodec ? ` · ${audioCodec}` : ''}`,
    category: 'technical',
    capability: 'structural',
    risk: 'none',
    valueType: 'text',
  })

  // Movie-level udta & meta / ilst / keys
  const inspectMetaBox = (metaBox: IsoBox, parentLabel: string) => {
    const { children } = parseMetaChildren(metaBox.payload)
    const keysBox = children.find((c) => c.type === 'keys')
    const keyNames: string[] = []
    if (keysBox && keysBox.payload.length >= 8) {
      const entryCount = readUint32(keysBox.payload, 4)
      let kPos = 8
      for (let i = 0; i < entryCount && kPos + 8 <= keysBox.payload.length; i++) {
        const kSize = readUint32(keysBox.payload, kPos)
        if (kSize < 8 || kPos + kSize > keysBox.payload.length) break
        keyNames.push(sanitizeTextValue(UTF8_DEC.decode(keysBox.payload.subarray(kPos + 8, kPos + kSize))))
        kPos += kSize
      }
    }

    const ilst = children.find((c) => c.type === 'ilst')
    if (ilst) {
      const items = parseBoxes(ilst.payload, 0, ilst.payload.length)
      for (const item of items) {
        let keyName = item.type
        // Check if QuickTime mdta numeric index key (1-based bytes)
        if (keyNames.length > 0 && item.type.charCodeAt(0) === 0) {
          const idx =
            (item.type.charCodeAt(0) << 24) |
            (item.type.charCodeAt(1) << 16) |
            (item.type.charCodeAt(2) << 8) |
            item.type.charCodeAt(3)
          if (idx >= 1 && idx <= keyNames.length) {
            keyName = keyNames[idx - 1]
          }
        }
        const val = extractIlstTagValue(item.payload)
        if (!val) continue
        const { category, risk } = classifyTag(keyName, 'MP4:ilst', val)
        pushField({
          uid: `MP4:ilst:${keyName}`,
          container: parentLabel,
          key: keyName,
          label: ITUNES_TAG_LABELS[keyName] || keyName,
          value: val,
          category,
          capability: item.type.charCodeAt(0) === 0 ? 'removable' : 'editable',
          risk,
          valueType: keyName === '©day' ? 'date' : 'text',
        })
      }
    }
  }

  const moovMeta = moovChildren.find((b) => b.type === 'meta')
  if (moovMeta) inspectMetaBox(moovMeta, 'MP4:meta/ilst')

  const udta = moovChildren.find((b) => b.type === 'udta')
  if (udta) {
    const udtaChildren = parseBoxes(udta.payload, 0, udta.payload.length)
    for (const ub of udtaChildren) {
      if (ub.type === 'meta') {
        inspectMetaBox(ub, 'MP4:udta/meta')
      } else {
        // QuickTime ©xyz or custom udta atoms (first 2 bytes may be string length + 2-byte lang if starts with ©)
        let val = ''
        if (ub.type.startsWith('©') && ub.payload.length >= 4) {
          const strLen = (ub.payload[0] << 8) | ub.payload[1]
          if (strLen > 0 && 4 + strLen <= ub.payload.length) {
            val = sanitizeTextValue(UTF8_DEC.decode(ub.payload.subarray(4, 4 + strLen)))
          }
        }
        if (!val) {
          val = sanitizeTextValue(UTF8_DEC.decode(ub.payload))
        }
        if (val) {
          const { category, risk } = classifyTag(ub.type, 'MP4:udta', val)
          pushField({
            uid: `MP4:udta:${ub.type}`,
            container: 'MP4:udta',
            key: ub.type,
            label: ITUNES_TAG_LABELS[ub.type] || ub.type,
            value: val,
            category,
            capability: 'editable',
            risk,
            valueType: 'text',
          })
        }
      }
    }
  }

  // Top-level uuid/XMP boxes
  for (const top of topBoxes) {
    if (top.type === 'uuid') {
      pushField({
        uid: `MP4:top:uuid`,
        container: 'MP4:uuid',
        key: 'UUIDMetadataBox',
        label: 'UUID / XMP Box',
        value: `Top-level UUID box (${top.payload.length} bytes)`,
        category: 'video_mp4',
        capability: 'removable',
        risk: 'medium',
        valueType: 'binary',
      })
    }
  }

  return {
    format: 'mp4',
    mimeType: 'video/mp4',
    sizeBytes: bytes.length,
    sha256,
    fields,
    summary: {
      durationSec,
      trackCount,
      videoCodec,
      audioCodec,
      hasGps: fields.some((f) => f.category === 'location'),
      hasAiMetadata: fields.some((f) => f.category === 'ai'),
    },
    warnings,
    capabilities: FORMAT_CAPABILITIES.mp4,
  }
}

const KEY_TO_FOURCC: Record<string, string> = {
  Title: '©nam',
  title: '©nam',
  Artist: '©ART',
  artist: '©ART',
  Author: '©ART',
  author: '©ART',
  Album: '©alb',
  album: '©alb',
  Comment: '©cmt',
  comment: '©cmt',
  Description: 'desc',
  description: 'desc',
  Copyright: '©cpy',
  copyright: '©cpy',
  Software: '©too',
  software: '©too',
  Encoder: '©too',
  Date: '©day',
  CreateDate: '©day',
  Genre: '©gen',
}

export async function processMp4(
  bytes: Uint8Array,
  before: UniversalInspection,
  op: EditOperation,
): Promise<Uint8Array> {
  const topBoxes = parseBoxes(bytes)
  const moovIdx = topBoxes.findIndex((b) => b.type === 'moov')
  if (moovIdx === -1) {
    throw new Error('INVALID_MP4: Missing mandatory "moov" container atom.')
  }
  if (topBoxes.some((b) => b.type === 'moof' || b.type === 'sidx') || topBoxes.filter((b) => b.type === 'mdat').length !== 1) {
    throw new Error('COMPLEX_MP4: Inspection only. This editor supports non-fragmented MP4 with one media-data box.')
  }
  const mdatBox = topBoxes.find((b) => b.type === 'mdat')

  const preset: PresetId = op.preset || 'custom_edit'
  const removalSet = new Set(op.removals)

  let nextCreateIso: string | null = null
  let nextModifyIso: string | null = null
  const ilstEntries = new Map<string, string>()

  for (const field of before.fields) {
    if (field.capability === 'structural') continue
    if (field.container === 'MP4:uuid') {
      // Top-level UUID metadata boxes are stripped when cleaning unless custom_edit keeps them untouched
      continue
    }
    if (removalSet.has(field.uid)) continue

    const updatedVal = op.updates[field.uid]
    const wasExplicitlyEdited = updatedVal !== undefined && updatedVal !== field.value

    if (!wasExplicitlyEdited && shouldRemoveFieldForPreset(field, preset)) {
      continue
    }

    let nextValue = updatedVal !== undefined ? sanitizeTextValue(updatedVal) : field.value
    if (!nextValue && updatedVal !== undefined) continue

    if ((op.normalizeTimestamps || preset === 'timestamp_normalize') && field.category === 'timestamps') {
      nextValue = normalizeDateString('mp4')
    }

    if (op.anonymize && (field.category === 'author' || field.category === 'software')) {
      if (field.key.toLowerCase().includes('author') || field.key.toLowerCase().includes('artist') || field.key === '©ART') {
        nextValue = 'Anonymous'
      } else {
        continue
      }
    }

    if (field.uid === 'MP4:mvhd:CreationTime') {
      nextCreateIso = nextValue
      continue
    }
    if (field.uid === 'MP4:mvhd:ModificationTime') {
      nextModifyIso = nextValue
      continue
    }

    const fourcc = KEY_TO_FOURCC[field.key] || (field.key.length === 4 ? field.key : '')
    if (fourcc) {
      ilstEntries.set(fourcc, nextValue)
    }
  }

  for (const addition of op.additions) {
    const cleanKey = sanitizeTextValue(addition.key)
    const cleanVal = sanitizeTextValue(addition.value)
    if (!cleanKey || !cleanVal) continue
    if (cleanKey === 'CreateDate' && addition.container === 'MP4:mvhd') {
      nextCreateIso = cleanVal
      continue
    }
    const fourcc = KEY_TO_FOURCC[cleanKey] || (cleanKey.length === 4 ? cleanKey : '©cmt')
    ilstEntries.set(fourcc, cleanVal)
  }

  // Rebuild moov children cleanly
  const moov = topBoxes[moovIdx]
  const moovChildren = parseBoxes(moov.payload, 0, moov.payload.length)
  const rebuiltMoovChildren: IsoBox[] = []

  for (const child of moovChildren) {
    if (child.type === 'udta' || child.type === 'meta') {
      // Replaced cleanly below if ilstEntries is non-empty
      continue
    }
    if (child.type === 'mvhd') {
      const mvhdCopy = child.payload.slice()
      const version = mvhdCopy[0]
      if (version === 0 && mvhdCopy.length >= 12) {
        writeUint32(
          mvhdCopy,
          4,
          nextCreateIso ? isoToMacTimestamp(nextCreateIso) : 0,
        )
        writeUint32(
          mvhdCopy,
          8,
          nextModifyIso ? isoToMacTimestamp(nextModifyIso) : 0,
        )
      } else if (version === 1 && mvhdCopy.length >= 20) {
        writeUint64(
          mvhdCopy,
          4,
          nextCreateIso ? isoToMacTimestamp(nextCreateIso) : 0,
        )
        writeUint64(
          mvhdCopy,
          12,
          nextModifyIso ? isoToMacTimestamp(nextModifyIso) : 0,
        )
      }
      rebuiltMoovChildren.push({ ...child, payload: mvhdCopy })
      continue
    }
    if (child.type === 'trak') {
      // Strip track-level udta atoms
      const trakChildren = parseBoxes(child.payload, 0, child.payload.length).filter(
        (tb) => tb.type !== 'udta',
      )
      const trakPayload = concatUint8(trakChildren.map((tb) => buildBox(tb.type, tb.payload)))
      rebuiltMoovChildren.push({ ...child, payload: trakPayload })
      continue
    }
    rebuiltMoovChildren.push(child)
  }

  // Append clean udta -> meta -> (hdlr + ilst) if we have tags to write
  if (ilstEntries.size > 0) {
    // Minimal 'hdlr' for 'mdir' / 'appl'
    const hdlrPayload = new Uint8Array(25)
    // version/flags = 0
    hdlrPayload.set(UTF8_ENC.encode('mdirappl'), 8)
    const hdlrBox = buildBox('hdlr', hdlrPayload)

    const ilstItems = Array.from(ilstEntries.entries()).map(([tag, val]) => buildIlstItemBox(tag, val))
    const ilstBox = buildBox('ilst', concatUint8(ilstItems))

    const metaPayload = concatUint8([new Uint8Array(4), hdlrBox, ilstBox])
    const metaBox = buildBox('meta', metaPayload)
    const udtaBox = buildBox('udta', metaBox)
    rebuiltMoovChildren.push({
      type: 'udta',
      offset: 0,
      size: udtaBox.length,
      headerSize: 8,
      payload: metaBox,
    })
  }

  let newMoovPayload = concatUint8(rebuiltMoovChildren.map((c) => buildBox(c.type, c.payload)))
  let newMoovBox = buildBox('moov', newMoovPayload)

  // Calculate size delta if moov is placed before mdat, and patch stco/co64 chunk offsets so playback remains 100% intact!
  const deltaBytes = newMoovBox.length - moov.size
  if (mdatBox && moov.offset < mdatBox.offset && deltaBytes !== 0) {
    const tempMoov: IsoBox = {
      type: 'moov',
      offset: moov.offset,
      size: newMoovBox.length,
      headerSize: 8,
      payload: newMoovPayload,
    }
    newMoovBox = adjustChunkOffsetsInBox(tempMoov, deltaBytes, mdatBox.offset)
  }

  const finalTopBoxes: Uint8Array[] = []
  const stripTopUuid = preset !== 'custom_edit' || before.fields.some((f) => f.container === 'MP4:uuid' && removalSet.has(f.uid))
  for (let i = 0; i < topBoxes.length; i++) {
    const box = topBoxes[i]
    if (i === moovIdx) {
      finalTopBoxes.push(newMoovBox)
    } else if (box.type === 'uuid' && stripTopUuid) {
      continue
    } else {
      finalTopBoxes.push(buildBox(box.type, box.payload))
    }
  }

  return concatUint8(finalTopBoxes)
}
