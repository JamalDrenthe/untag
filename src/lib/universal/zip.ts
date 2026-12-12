import { configure, Uint8ArrayReader, Uint8ArrayWriter, ZipReader, ZipWriter } from '@zip.js/zip.js'
import { detectFormatFromBytes, FORMAT_CAPABILITIES, sha256Hex } from './detect'
import { DEFAULT_ZIP_CLEAN_OPTIONS, sanitizeTextValue } from './presets'
import type {
  EditOperation,
  MetadataField,
  NestedVerificationReport,
  PresetId,
  UniversalFormat,
  UniversalInspection,
  ZipCleanOptions,
} from './types'

// Safe inside both Web Workers and Node.js test environments
configure({ useWebWorkers: false })

const UTF8_DEC = new TextDecoder('utf-8')
const UTF8_ENC = new TextEncoder()
const ZIP_NEUTRAL_DATE = new Date('1980-01-01T00:00:00Z')

interface RawCentralEntry {
  filename: string
  comment: string
  versionMadeBy: number
  flags: number
  method: number
  dosTime: number
  dosDate: number
  compressedSize: number
  uncompressedSize: number
  extraFieldIds: number[]
  uid?: number
  gid?: number
  encrypted: boolean
}

interface RawZipDirectory {
  archiveComment: string
  entries: RawCentralEntry[]
}

const OS_HOST_MAP: Record<number, string> = {
  0: 'MS-DOS / FAT',
  3: 'UNIX / Linux',
  7: 'Macintosh',
  10: 'Windows NTFS',
  19: 'macOS / Darwin',
}

const EXTRA_FIELD_LABELS: Record<number, string> = {
  0x000a: 'NTFS Timestamps (0x000a)',
  0x000d: 'Unix Attributes (0x000d)',
  0x5455: 'Extended Timestamp UT (0x5455)',
  0x7855: 'Info-ZIP Unix UID/GID (0x7855)',
  0x7875: 'Info-ZIP New Unix UID/GID (0x7875)',
  0x7075: 'Info-ZIP Unicode Path (0x7075)',
  0x0001: 'Zip64 Extended Info (0x0001)',
}

export function isOsJunkZipEntry(path: string): boolean {
  const norm = path.replace(/\\/g, '/')
  if (norm === '__MACOSX' || norm.startsWith('__MACOSX/') || norm.includes('/__MACOSX/')) {
    return true
  }
  const base = norm.split('/').filter(Boolean).pop() || ''
  const lower = base.toLowerCase()
  return (
    lower === '.ds_store' ||
    lower === 'thumbs.db' ||
    lower === 'desktop.ini' ||
    base.startsWith('._')
  )
}

export function isZipSlipPath(path: string): boolean {
  const norm = path.replace(/\\/g, '/')
  if (norm.startsWith('/') || /^[a-zA-Z]:/.test(norm)) return true
  const segments = norm.split('/')
  return segments.some((s) => s === '..')
}

export function sanitizeZipEntryPath(path: string): string {
  const norm = path.replace(/\\/g, '/').replace(/^[a-zA-Z]:/, '').replace(/^\/+/, '')
  const safeSegments = norm
    .split('/')
    .filter((s) => s && s !== '.' && s !== '..')
    .map((s) => s.replace(/\0/g, '').trim())
    .filter(Boolean)
  return safeSegments.join('/') || 'unnamed_entry'
}

function decodeDosDateTime(dosTime: number, dosDate: number): string {
  const sec = (dosTime & 0x1f) * 2
  const min = (dosTime >> 5) & 0x3f
  const hr = (dosTime >> 11) & 0x1f
  const day = Math.max(1, dosDate & 0x1f)
  const mon = Math.max(1, (dosDate >> 5) & 0x0f)
  const yr = 1980 + ((dosDate >> 9) & 0x7f)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${yr}-${pad(mon)}-${pad(day)}T${pad(hr)}:${pad(min)}:${pad(sec)}Z`
}

function parseExtraFieldIds(extra: Uint8Array): { ids: number[]; uid?: number; gid?: number } {
  const ids: number[] = []
  let uid: number | undefined
  let gid: number | undefined
  const view = new DataView(extra.buffer, extra.byteOffset, extra.byteLength)
  let pos = 0
  while (pos + 4 <= extra.length) {
    const id = view.getUint16(pos, true)
    const size = view.getUint16(pos + 2, true)
    if (pos + 4 + size > extra.length) break
    ids.push(id)

    // 0x7875 Info-ZIP New Unix Extra Field: version(1), uidSize(1), uid, gidSize(1), gid
    if (id === 0x7875 && size >= 5) {
      const uidSize = extra[pos + 4 + 1]
      if (uidSize > 0 && uidSize <= 4 && pos + 6 + uidSize < extra.length) {
        let u = 0
        for (let i = 0; i < uidSize; i++) u |= extra[pos + 6 + i] << (8 * i)
        uid = u
        const gidPos = pos + 6 + uidSize
        const gidSize = extra[gidPos]
        if (gidSize > 0 && gidSize <= 4 && gidPos + 1 + gidSize <= pos + 4 + size) {
          let g = 0
          for (let i = 0; i < gidSize; i++) g |= extra[gidPos + 1 + i] << (8 * i)
          gid = g
        }
      }
    }
    pos += 4 + size
  }
  return { ids, uid, gid }
}

function parseCentralDirectory(bytes: Uint8Array): RawZipDirectory {
  // Search EOCD signature PK\x05\x06 backwards (max comment 65535 + 22)
  const minStart = Math.max(0, bytes.length - 65557)
  let eocdOffset = -1
  for (let i = bytes.length - 22; i >= minStart; i--) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      eocdOffset = i
      break
    }
  }
  if (eocdOffset === -1) {
    throw new Error('INVALID_ZIP: End of Central Directory (EOCD) record not found.')
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const totalEntries = view.getUint16(eocdOffset + 10, true)
  const cdOffset = view.getUint32(eocdOffset + 16, true)
  const commentLen = view.getUint16(eocdOffset + 20, true)
  const archiveComment =
    commentLen > 0 && eocdOffset + 22 + commentLen <= bytes.length
      ? sanitizeTextValue(UTF8_DEC.decode(bytes.subarray(eocdOffset + 22, eocdOffset + 22 + commentLen)))
      : ''

  const entries: RawCentralEntry[] = []
  let pos = cdOffset
  for (let i = 0; i < totalEntries && pos + 46 <= bytes.length; i++) {
    if (
      bytes[pos] !== 0x50 ||
      bytes[pos + 1] !== 0x4b ||
      bytes[pos + 2] !== 0x01 ||
      bytes[pos + 3] !== 0x02
    ) {
      break
    }
    const versionMadeBy = view.getUint16(pos + 4, true)
    const flags = view.getUint16(pos + 8, true)
    const method = view.getUint16(pos + 10, true)
    const dosTime = view.getUint16(pos + 12, true)
    const dosDate = view.getUint16(pos + 14, true)
    const compressedSize = view.getUint32(pos + 20, true)
    const uncompressedSize = view.getUint32(pos + 24, true)
    const nameLen = view.getUint16(pos + 28, true)
    const extraLen = view.getUint16(pos + 30, true)
    const fileCommentLen = view.getUint16(pos + 32, true)

    const nameStart = pos + 46
    const extraStart = nameStart + nameLen
    const commentStart = extraStart + extraLen
    const nextPos = commentStart + fileCommentLen
    if (nextPos > bytes.length) break

    const filename = UTF8_DEC.decode(bytes.subarray(nameStart, extraStart))
    const extraBytes = bytes.subarray(extraStart, commentStart)
    const comment =
      fileCommentLen > 0
        ? sanitizeTextValue(UTF8_DEC.decode(bytes.subarray(commentStart, nextPos)))
        : ''
    const { ids, uid, gid } = parseExtraFieldIds(extraBytes)

    entries.push({
      filename,
      comment,
      versionMadeBy,
      flags,
      method,
      dosTime,
      dosDate,
      compressedSize,
      uncompressedSize,
      extraFieldIds: ids,
      uid,
      gid,
      encrypted: (flags & 0x01) !== 0,
    })

    pos = nextPos
  }

  return { archiveComment, entries }
}

function guessFormatByName(name: string): UniversalFormat | 'other' {
  const lower = name.toLowerCase()
  if (lower.endsWith('.jpg')) return 'jpg'
  if (lower.endsWith('.jpeg')) return 'jpeg'
  if (lower.endsWith('.png')) return 'png'
  if (lower.endsWith('.pdf')) return 'pdf'
  if (lower.endsWith('.mp4')) return 'mp4'
  if (lower.endsWith('.zip')) return 'zip'
  return 'other'
}

export async function inspectZip(bytes: Uint8Array): Promise<UniversalInspection> {
  const sha256 = await sha256Hex(bytes)
  const raw = parseCentralDirectory(bytes)
  const fields: MetadataField[] = []
  const warnings: string[] = []
  const seenUids = new Set<string>()

  const pushField = (field: MetadataField) => {
    let uid = field.uid
    let suffix = 1
    while (seenUids.has(uid)) uid = `${field.uid}#${++suffix}`
    seenUids.add(uid)
    fields.push({ ...field, uid })
  }

  let junkEntryCount = 0
  let encryptedEntryCount = 0
  let nestedMediaCount = 0
  let totalUncompressedBytes = 0
  let zipSlipCount = 0
  const hostOss = new Set<string>()
  const extraIdsPresent = new Set<number>()
  let detectedUid: number | undefined
  let detectedGid: number | undefined

  if (raw.archiveComment) {
    pushField({
      uid: 'ZIP:Archive:Comment',
      container: 'ZIP:Archive',
      key: 'ArchiveComment',
      label: 'ZIP Archiefcommentaar',
      value: raw.archiveComment,
      category: 'archive_zip',
      capability: 'editable',
      risk: 'medium',
      valueType: 'text',
    })
  }

  for (const entry of raw.entries) {
    totalUncompressedBytes += entry.uncompressedSize
    const hostCode = (entry.versionMadeBy >> 8) & 0xff
    if (OS_HOST_MAP[hostCode]) hostOss.add(OS_HOST_MAP[hostCode])

    if (entry.encrypted) encryptedEntryCount++
    if (isZipSlipPath(entry.filename)) zipSlipCount++

    const junk = isOsJunkZipEntry(entry.filename)
    if (junk) {
      junkEntryCount++
      pushField({
        uid: `ZIP:Junk:${entry.filename}`,
        container: 'ZIP:Junk',
        key: 'OSJunkEntry',
        label: 'OS Systeembestand',
        value: entry.filename,
        category: 'system',
        capability: 'removable',
        risk: 'high',
        valueType: 'text',
        entryPath: entry.filename,
      })
    } else if (!entry.filename.endsWith('/')) {
      const guessed = guessFormatByName(entry.filename)
      if (guessed !== 'other') nestedMediaCount++
    }

    if (entry.comment) {
      pushField({
        uid: `ZIP:EntryComment:${entry.filename}`,
        container: 'ZIP:Entry',
        key: 'EntryComment',
        label: `Commentaar (${entry.filename})`,
        value: entry.comment,
        category: 'archive_zip',
        capability: 'editable',
        risk: 'medium',
        valueType: 'text',
        entryPath: entry.filename,
      })
    }

    for (const id of entry.extraFieldIds) {
      if (id !== 0x0001) extraIdsPresent.add(id)
    }
    if (entry.uid !== undefined) detectedUid = entry.uid
    if (entry.gid !== undefined) detectedGid = entry.gid

    const ts = decodeDosDateTime(entry.dosTime, entry.dosDate)
    if (ts !== '1980-01-01T00:00:00Z' && !junk) {
      pushField({
        uid: `ZIP:EntryTime:${entry.filename}`,
        container: 'ZIP:Entry',
        key: 'EntryTimestamp',
        label: `Tijdstempel (${entry.filename})`,
        value: ts,
        category: 'timestamps',
        capability: 'editable',
        risk: 'low',
        valueType: 'date',
        entryPath: entry.filename,
      })
    }
  }

  if (hostOss.size > 0 && !(hostOss.size === 1 && hostOss.has('MS-DOS / FAT'))) {
    pushField({
      uid: 'ZIP:Archive:HostOS',
      container: 'ZIP:Extra',
      key: 'HostOSFingerprint',
      label: 'OS Host Vingerafdruk',
      value: Array.from(hostOss).join(', '),
      category: 'system',
      capability: 'removable',
      risk: 'medium',
      valueType: 'text',
    })
  }

  if (extraIdsPresent.size > 0 || detectedUid !== undefined) {
    const names = Array.from(extraIdsPresent).map(
      (id) => EXTRA_FIELD_LABELS[id] || `0x${id.toString(16).padStart(4, '0')}`,
    )
    const uidPart =
      detectedUid !== undefined ? ` (uid=${detectedUid}, gid=${detectedGid ?? '?'})` : ''
    pushField({
      uid: 'ZIP:Extra:Headers',
      container: 'ZIP:Extra',
      key: 'ExtraFields',
      label: 'Extra Header Velden (UID/NTFS/UT)',
      value: `${names.join(', ')}${uidPart}`,
      category: 'system',
      capability: 'removable',
      risk: 'high',
      valueType: 'text',
    })
  }

  if (encryptedEntryCount > 0) {
    warnings.push(
      `${encryptedEntryCount} encrypted ZIP entry/entries detected. Encrypted files cannot be deeply inspected or rewritten without password decryption.`,
    )
  }
  if (zipSlipCount > 0) {
    warnings.push(
      `${zipSlipCount} path-traversal (Zip Slip) entry name(s) detected; paths will be sanitized during reconstruction.`,
    )
  }

  pushField({
    uid: 'STRUCT:ZIP:Summary',
    container: 'ZIP:Structure',
    key: 'ArchiveContents',
    label: 'Archiefinhoud',
    value: `${raw.entries.length} items (${junkEntryCount} OS rommel, ${nestedMediaCount} ondersteunde mediabestanden)`,
    category: 'technical',
    capability: 'structural',
    risk: 'none',
    valueType: 'text',
  })

  return {
    format: 'zip',
    mimeType: 'application/zip',
    sizeBytes: bytes.length,
    sha256,
    fields,
    summary: {
      entryCount: raw.entries.length,
      junkEntryCount,
      encryptedEntryCount,
      nestedMediaCount,
      totalUncompressedBytes,
      archiveComment: raw.archiveComment || undefined,
    },
    warnings,
    capabilities: FORMAT_CAPABILITIES.zip,
  }
}

export type NestedCleanerFn = (
  nestedBytes: Uint8Array,
  filename: string,
  nestedPreset: PresetId,
  depth: number,
  options: ZipCleanOptions,
) => Promise<{ bytes: Uint8Array; removedCount: number; remainingCount: number; format: UniversalFormat }>

export async function processZip(
  bytes: Uint8Array,
  _before: UniversalInspection,
  op: EditOperation,
  cleanNestedFile: NestedCleanerFn,
  currentDepth = 0,
): Promise<{ bytes: Uint8Array; nestedReports: NestedVerificationReport[] }> {
  const raw = parseCentralDirectory(bytes)
  if (raw.entries.some((entry) => entry.encrypted)) {
    throw new Error('ENCRYPTED_ZIP: Inspection only. Rewriting would risk losing password-protected entries.')
  }
  const preset: PresetId = op.preset || 'archive_clean'
  const mergedOpts: ZipCleanOptions = {
    ...DEFAULT_ZIP_CLEAN_OPTIONS,
    ...(op.zipOptions || {}),
  }
  if (preset === 'deep_archive_clean') {
    mergedOpts.mode = 'deep_clean'
  }
  if (preset === 'full_clean' || preset === 'privacy_clean' || preset === 'archive_clean') {
    mergedOpts.removeOsJunk = true
    mergedOpts.stripExtraFields = true
    mergedOpts.normalizeTimestamps = true
    mergedOpts.clearArchiveComment = true
    mergedOpts.clearEntryComments = true
  }
  if (preset === 'timestamp_normalize') {
    mergedOpts.normalizeTimestamps = true
    mergedOpts.removeOsJunk = false
    mergedOpts.clearArchiveComment = false
    mergedOpts.clearEntryComments = false
    mergedOpts.stripExtraFields = false
  }

  const removalSet = new Set(op.removals)

  if (raw.entries.length > mergedOpts.maxEntries) {
    throw new Error(
      `ZIP_LIMIT_EXCEEDED: Archive contains ${raw.entries.length} entries (limit ${mergedOpts.maxEntries}).`,
    )
  }

  // Archive comment resolution
  let outputArchiveComment = raw.archiveComment
  const editedArchiveComment = op.updates['ZIP:Archive:Comment']
  if (editedArchiveComment !== undefined) {
    outputArchiveComment = sanitizeTextValue(editedArchiveComment)
  } else if (
    removalSet.has('ZIP:Archive:Comment') ||
    mergedOpts.clearArchiveComment ||
    preset === 'full_clean' ||
    preset === 'privacy_clean' ||
    preset === 'archive_clean' ||
    preset === 'deep_archive_clean'
  ) {
    outputArchiveComment = ''
  }

  const reader = new ZipReader(new Uint8ArrayReader(bytes), {
    normalizeFilename: sanitizeZipEntryPath,
    checkLocalFilename: false,
  })
  const entries = await reader.getEntries()

  const writerStream = new Uint8ArrayWriter()
  const writer = new ZipWriter(writerStream, {
    zip64: false,
    msDosCompatible: mergedOpts.stripExtraFields,
  })

  const nestedReports: NestedVerificationReport[] = []
  let cumulativeUncompressed = 0

  for (const entry of entries) {
    const rawName = entry.filename

    // Check OS Junk removal
    const junkUid = `ZIP:Junk:${rawName}`
    if (
      isOsJunkZipEntry(rawName) &&
      (mergedOpts.removeOsJunk || removalSet.has(junkUid))
    ) {
      nestedReports.push({
        path: rawName,
        format: 'other',
        status: 'removed_junk',
        reason: 'OS system clutter (__MACOSX / .DS_Store / Thumbs.db)',
      })
      continue
    }

    const safeName = sanitizeZipEntryPath(rawName)

    if (entry.directory) {
      await writer.add(safeName.endsWith('/') ? safeName : `${safeName}/`, undefined, {
        directory: true,
        lastModDate: mergedOpts.normalizeTimestamps ? ZIP_NEUTRAL_DATE : entry.lastModDate,
      })
      continue
    }

    // ZIP Bomb / Compression Ratio Check
    cumulativeUncompressed += entry.uncompressedSize
    if (cumulativeUncompressed > mergedOpts.maxUncompressedBytes) {
      await reader.close()
      throw new Error(
        `ZIP_BOMB_PROTECTION: Uncompressed archive payload exceeds safety limit (${Math.round(mergedOpts.maxUncompressedBytes / (1024 * 1024))} MB).`,
      )
    }
    if (
      entry.compressedSize > 0 &&
      entry.uncompressedSize / entry.compressedSize > mergedOpts.maxCompressionRatio
    ) {
      await reader.close()
      throw new Error(
        `ZIP_BOMB_PROTECTION: Entry "${safeName}" compression ratio exceeds ${mergedOpts.maxCompressionRatio}x limit.`,
      )
    }

    let payload: Uint8Array = await entry.getData!(new Uint8ArrayWriter())
    let entryStatus: NestedVerificationReport['status'] = 'preserved'
    let entryFormat: UniversalFormat | 'other' = 'other'
    let nestedRemovedCount = 0
    let nestedRemainingCount = 0
    let reason: string | undefined

    if (mergedOpts.mode === 'deep_clean') {
      try {
        const detected = detectFormatFromBytes(payload, safeName)
        entryFormat = detected
        if (detected === 'zip' && currentDepth >= mergedOpts.maxDepth) {
          entryStatus = 'skipped'
          reason = `Max nesting depth (${mergedOpts.maxDepth}) reached`
        } else {
          const cleanedNested = await cleanNestedFile(
            payload,
            safeName,
            mergedOpts.nestedPreset,
            currentDepth + 1,
            mergedOpts,
          )
          payload = cleanedNested.bytes
          entryStatus = 'cleaned'
          nestedRemovedCount = cleanedNested.removedCount
          nestedRemainingCount = cleanedNested.remainingCount
        }
      } catch (error) {
        // Never replace a nested file when processing was refused or failed.
        entryStatus = entryFormat === 'other' ? 'preserved' : 'skipped'
        if (entryStatus === 'skipped') reason = error instanceof Error ? error.message : 'Nested processing failed'
      }
    }

    // Entry comment handling
    const commentUid = `ZIP:EntryComment:${rawName}`
    let entryComment = entry.comment || ''
    if (op.updates[commentUid] !== undefined) {
      entryComment = sanitizeTextValue(op.updates[commentUid])
    } else if (mergedOpts.clearEntryComments || removalSet.has(commentUid)) {
      entryComment = ''
    }

    // Entry timestamp handling
    const timeUid = `ZIP:EntryTime:${rawName}`
    let entryDate = entry.lastModDate || ZIP_NEUTRAL_DATE
    if (op.updates[timeUid]) {
      const parsedDate = new Date(op.updates[timeUid])
      if (!Number.isNaN(parsedDate.getTime())) entryDate = parsedDate
    } else if (mergedOpts.normalizeTimestamps || op.normalizeTimestamps) {
      entryDate = ZIP_NEUTRAL_DATE
    }

    await writer.add(safeName, new Uint8ArrayReader(payload), {
      lastModDate: entryDate,
      comment: entryComment || undefined,
      // Explicitly omit extra fields & OS attributes by passing clean metadata
      extendedTimestamp: !mergedOpts.stripExtraFields,
    })

    nestedReports.push({
      path: safeName,
      format: entryFormat,
      status: entryStatus,
      reason,
      removedCount: entryStatus === 'cleaned' ? nestedRemovedCount : undefined,
      remainingCount: entryStatus === 'cleaned' ? nestedRemainingCount : undefined,
    })
  }

  await reader.close()
  const outBytes = await writer.close(
    outputArchiveComment ? UTF8_ENC.encode(outputArchiveComment) : undefined,
  )
  return { bytes: outBytes, nestedReports }
}
