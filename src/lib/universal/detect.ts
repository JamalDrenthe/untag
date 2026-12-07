import type { FormatCapabilityInfo, UniversalFormat } from './types'

export const MAX_UNIVERSAL_FILE_BYTES = 100 * 1024 * 1024 // 100 MB

export const FORMAT_CAPABILITIES: Record<UniversalFormat, FormatCapabilityInfo> = {
  jpg: {
    format: 'jpg',
    engineName: 'untag JPEG Segment Processor + exifr',
    lossless: true,
    supportsRead: true,
    supportsEdit: true,
    supportsAdd: true,
    supportsRemove: true,
    notesNl: 'Leest EXIF/GPS/IPTC/XMP/COM en herschrijft segmenten zonder pixel-hercompressie.',
    notesEn: 'Reads EXIF/GPS/IPTC/XMP/COM and rewrites segments with zero pixel recompression.',
  },
  jpeg: {
    format: 'jpeg',
    engineName: 'untag JPEG Segment Processor + exifr',
    lossless: true,
    supportsRead: true,
    supportsEdit: true,
    supportsAdd: true,
    supportsRemove: true,
    notesNl: 'Leest EXIF/GPS/IPTC/XMP/COM en herschrijft segmenten zonder pixel-hercompressie.',
    notesEn: 'Reads EXIF/GPS/IPTC/XMP/COM and rewrites segments with zero pixel recompression.',
  },
  png: {
    format: 'png',
    engineName: 'untag PNG Binary Chunk Processor',
    lossless: true,
    supportsRead: true,
    supportsEdit: true,
    supportsAdd: true,
    supportsRemove: true,
    notesNl: 'Verwerkt tEXt, zTXt, iTXt, eXIf en tIME met herberekening van CRC32 terwijl IDAT pixels identiek blijven.',
    notesEn: 'Processes tEXt, zTXt, iTXt, eXIf, and tIME with CRC32 recalculation while IDAT pixels remain untouched.',
  },
  pdf: {
    format: 'pdf',
    engineName: 'pdf-lib Non-Incremental Reconstructor',
    lossless: true,
    supportsRead: true,
    supportsEdit: true,
    supportsAdd: true,
    supportsRemove: true,
    notesNl: 'Reconstructie naar een schone niet-incrementele PDF verwijdert ook oude verborgen revisies.',
    notesEn: 'Reconstructs into a fresh non-incremental PDF to purge hidden incremental revisions.',
  },
  mp4: {
    format: 'mp4',
    engineName: 'untag ISO-BMFF Box Parser & Remuxer',
    lossless: true,
    supportsRead: true,
    supportsEdit: true,
    supportsAdd: true,
    supportsRemove: true,
    notesNl: 'Herschrijft moov/udta/meta/ilst en herberekent stco/co64 offsets zonder video- of audiotracks opnieuw te coderen.',
    notesEn: 'Rewrites moov/udta/meta/ilst and recalculates stco/co64 chunk offsets without transcoding.',
  },
  zip: {
    format: 'zip',
    engineName: 'untag Central Directory + Deep Archive Engine',
    lossless: true,
    supportsRead: true,
    supportsEdit: true,
    supportsAdd: false,
    supportsRemove: true,
    notesNl: 'Zuivert archiefcommentaar, extra velden, OS rommel en optioneel ook ingesloten bestanden.',
    notesEn: 'Sanitizes archive comments, extra fields, OS junk, and optionally nested files.',
  },
}

export function detectFormatFromBytes(bytes: Uint8Array, filename = ''): UniversalFormat {
  if (bytes.length < 8) {
    throw new Error('UNSUPPORTED_OR_EMPTY_FILE: File is too small to identify binary header.')
  }

  // 1. JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    const lower = filename.toLowerCase()
    return lower.endsWith('.jpeg') ? 'jpeg' : 'jpg'
  }

  // 2. PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png'
  }

  // 3. PDF: "%PDF-" (can appear within first 1024 bytes per PDF spec)
  const pdfLimit = Math.min(bytes.length - 5, 1024)
  for (let i = 0; i <= pdfLimit; i++) {
    if (
      bytes[i] === 0x25 &&
      bytes[i + 1] === 0x50 &&
      bytes[i + 2] === 0x44 &&
      bytes[i + 3] === 0x46 &&
      bytes[i + 4] === 0x2d
    ) {
      return 'pdf'
    }
  }

  // 4. MP4 / ISO-BMFF: "ftyp" at offset 4
  if (
    bytes.length >= 12 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    return 'mp4'
  }

  // 5. ZIP: PK\x03\x04 (local header), PK\x05\x06 (empty EOCD), PK\x07\x08 (spanned)
  if (
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) ||
      (bytes[2] === 0x05 && bytes[3] === 0x06) ||
      (bytes[2] === 0x07 && bytes[3] === 0x08))
  ) {
    return 'zip'
  }

  throw new Error(
    `UNSUPPORTED_FORMAT: Binary magic bytes do not match JPG, PNG, PDF, MP4, or ZIP (${filename || 'unknown'}).`,
  )
}

export function mimeTypeForFormat(format: UniversalFormat): string {
  switch (format) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg'
    case 'png':
      return 'image/png'
    case 'pdf':
      return 'application/pdf'
    case 'mp4':
      return 'video/mp4'
    case 'zip':
      return 'application/zip'
  }
}

export function normalizeSafeFilename(rawName: string): string {
  // Prevent path traversal & sanitize null bytes / control characters
  const stripped = rawName.replace(/\0/g, '').replace(/\\/g, '/')
  const parts = stripped.split('/').filter((segment) => segment && segment !== '.' && segment !== '..')
  const base = parts[parts.length - 1] || 'file'
  return base.replace(/[<>:"|?*]/g, '_').trim() || 'file'
}

export function buildCleanUniversalFilename(originalName: string, format: UniversalFormat): string {
  const safe = normalizeSafeFilename(originalName)
  const dot = safe.lastIndexOf('.')
  const stem = dot > 0 ? safe.slice(0, dot) : safe
  const cleanStem = stem.replace(/_clean$/i, '').replace(/-clean$/i, '') || 'untag'
  const ext = format === 'jpeg' ? 'jpeg' : format
  return `${cleanStem}_clean.${ext}`
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const copy = new Uint8Array(bytes.byteLength)
    copy.set(bytes)
    const digest = await globalThis.crypto.subtle.digest('SHA-256', copy.buffer)
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
  }
  // Deterministic FNV-1a fallback only when Web Crypto is absent
  let hash = 0x811c9dc5
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i]
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}
