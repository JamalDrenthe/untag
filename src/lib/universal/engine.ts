import {
  buildCleanUniversalFilename,
  detectFormatFromBytes,
  MAX_UNIVERSAL_FILE_BYTES,
  mimeTypeForFormat,
} from './detect'
import { inspectJpeg, processJpeg } from './jpeg'
import { inspectMp4, processMp4 } from './mp4'
import { inspectPdf, processPdf } from './pdf'
import { inspectPng, processPng } from './png'
import { DEFAULT_ZIP_CLEAN_OPTIONS } from './presets'
import type {
  EditOperation,
  MetadataField,
  NestedVerificationReport,
  PresetId,
  ProcessResult,
  UniversalInspection,
  VerificationChange,
  VerificationReport,
  ZipCleanOptions,
} from './types'
import { inspectZip, processZip } from './zip'

const provenanceText = /c2pa|content credentials|digitalSourceType|trainedAlgorithmicMedia|generativeAI|made with (?:suno|udio)|(?:suno\.com|udio\.com)\//i

function hasProvenanceText(value: string) {
  return provenanceText.test(value)
}

function hasEmbeddedProvenance(bytes: Uint8Array) {
  // Conservative, bounded scan: recognize common manifest identifiers even
  // where the metadata parser does not expose them as editable fields.
  const decoder = new TextDecoder('latin1')
  const chunkSize = 1024 * 1024
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const sample = decoder.decode(bytes.subarray(offset, offset + chunkSize + 64))
    if (hasProvenanceText(sample) || /jumbjumd|caBX/.test(sample)) return true
  }
  return false
}

export async function inspectUniversalFile(
  bytes: Uint8Array,
  filename = '',
): Promise<UniversalInspection> {
  if (bytes.byteLength > MAX_UNIVERSAL_FILE_BYTES) {
    throw new Error('FILE_TOO_LARGE: Files must be 100 MB or smaller.')
  }
  const format = detectFormatFromBytes(bytes, filename)
  switch (format) {
    case 'jpg':
    case 'jpeg':
      return inspectJpeg(bytes, format)
    case 'png':
      return inspectPng(bytes)
    case 'pdf':
      return inspectPdf(bytes)
    case 'mp4':
      return inspectMp4(bytes)
    case 'zip':
      return inspectZip(bytes)
  }
}

function buildVerificationReport(
  before: UniversalInspection,
  after: UniversalInspection,
  presetUsed: PresetId,
  nestedReports?: NestedVerificationReport[],
): VerificationReport {
  const beforeMap = new Map<string, MetadataField>()
  for (const f of before.fields) beforeMap.set(f.uid, f)

  const afterMap = new Map<string, MetadataField>()
  for (const f of after.fields) afterMap.set(f.uid, f)

  const removed: VerificationChange[] = []
  const modified: VerificationChange[] = []
  const added: VerificationChange[] = []
  const preserved: VerificationChange[] = []
  const remaining: VerificationChange[] = []

  for (const bField of before.fields) {
    if (bField.capability === 'structural') continue
    const match = afterMap.get(bField.uid)
    if (!match) {
      removed.push({
        uid: bField.uid,
        key: bField.key,
        container: bField.container,
        category: bField.category,
        before: bField.value,
        status: 'removed',
      })
    } else if (match.value !== bField.value) {
      modified.push({
        uid: bField.uid,
        key: bField.key,
        container: bField.container,
        category: bField.category,
        before: bField.value,
        after: match.value,
        status: 'modified',
      })
      remaining.push({
        uid: match.uid,
        key: match.key,
        container: match.container,
        category: match.category,
        after: match.value,
        status: 'remaining',
      })
    } else {
      preserved.push({
        uid: bField.uid,
        key: bField.key,
        container: bField.container,
        category: bField.category,
        before: bField.value,
        after: match.value,
        status: 'preserved',
      })
      remaining.push({
        uid: match.uid,
        key: match.key,
        container: match.container,
        category: match.category,
        after: match.value,
        status: 'remaining',
      })
    }
  }

  for (const aField of after.fields) {
    if (aField.capability === 'structural') continue
    if (!beforeMap.has(aField.uid)) {
      added.push({
        uid: aField.uid,
        key: aField.key,
        container: aField.container,
        category: aField.category,
        after: aField.value,
        status: 'added',
      })
      remaining.push({
        uid: aField.uid,
        key: aField.key,
        container: aField.container,
        category: aField.category,
        after: aField.value,
        status: 'remaining',
      })
    }
  }

  // Structural / Content Integrity check per format
  let contentIntegrityOk = true
  let contentIntegrityDetails = ''

  if (before.format === 'jpg' || before.format === 'jpeg' || before.format === 'png') {
    const sameDims =
      before.summary.width === after.summary.width &&
      before.summary.height === after.summary.height
    contentIntegrityOk = sameDims
    contentIntegrityDetails = sameDims
      ? `Image dimensions match (${after.summary.width ?? '?'} x ${after.summary.height ?? '?'} px)`
      : `Dimension mismatch (${before.summary.width}x${before.summary.height} vs ${after.summary.width}x${after.summary.height})`
  } else if (before.format === 'pdf') {
    const samePages = before.summary.pageCount === after.summary.pageCount
    contentIntegrityOk = samePages
    contentIntegrityDetails = samePages
      ? `Rebuilt PDF reopened (${after.summary.pageCount} page(s))`
      : `Page count mismatch (${before.summary.pageCount} vs ${after.summary.pageCount})`
  } else if (before.format === 'mp4') {
    const sameTracks = before.summary.trackCount === after.summary.trackCount
    contentIntegrityOk = sameTracks
    contentIntegrityDetails = sameTracks
      ? `ISO-BMFF track count matches (${after.summary.trackCount} track(s), ${after.summary.durationSec ?? 0}s)`
      : `Track count mismatch (${before.summary.trackCount} vs ${after.summary.trackCount})`
  } else if (before.format === 'zip') {
    const validZip = (after.summary.junkEntryCount ?? 0) === 0 || presetUsed === 'timestamp_normalize'
    contentIntegrityOk = after.summary.entryCount !== undefined
    contentIntegrityDetails = validZip
      ? `ZIP archive verified (${after.summary.entryCount} entries, ${after.summary.junkEntryCount ?? 0} junk entries)`
      : `ZIP archive rebuilt (${after.summary.entryCount} entries)`
  }

  return {
    format: before.format,
    presetUsed,
    originalSizeBytes: before.sizeBytes,
    outputSizeBytes: after.sizeBytes,
    originalSha256: before.sha256,
    outputSha256: after.sha256,
    originalFieldCount: before.fields.filter((f) => f.capability !== 'structural').length,
    outputFieldCount: after.fields.filter((f) => f.capability !== 'structural').length,
    removedCount: removed.length,
    modifiedCount: modified.length,
    addedCount: added.length,
    preservedCount: preserved.length,
    remainingCount: remaining.length,
    removed,
    modified,
    added,
    preserved,
    remaining,
    contentIntegrityOk,
    contentIntegrityDetails,
    warnings: Array.from(new Set([...before.warnings, ...after.warnings])),
    nestedReports,
  }
}

async function processRecursive(
  bytes: Uint8Array,
  filename: string,
  op: EditOperation,
  depth = 0,
): Promise<ProcessResult> {
  const before = await inspectUniversalFile(bytes, filename)
  const preset: PresetId = op.preset || 'full_clean'
  if (before.format !== 'zip' && (
    before.summary.hasAiMetadata ||
    before.fields.some(({ key, value }) => hasProvenanceText(key) || hasProvenanceText(value)) ||
    hasEmbeddedProvenance(bytes)
  )) {
    throw new Error('PROTECTED_PROVENANCE: Detected origin or generation metadata. Inspection is available, but this file cannot be rewritten here.')
  }
  let outBytes: Uint8Array
  let nestedReports: NestedVerificationReport[] | undefined

  switch (before.format) {
    case 'jpg':
    case 'jpeg':
      outBytes = await processJpeg(bytes, before, op, before.format)
      break
    case 'png':
      outBytes = await processPng(bytes, before, op)
      break
    case 'pdf':
      outBytes = await processPdf(bytes, before, op)
      break
    case 'mp4':
      outBytes = await processMp4(bytes, before, op)
      break
    case 'zip': {
      const zipRes = await processZip(
        bytes,
        before,
        op,
        async (nestedBytes, nestedName, nestedPreset, nextDepth, zipOpts: ZipCleanOptions) => {
          const nestedResult = await processRecursive(
            nestedBytes,
            nestedName,
            {
              preset: nestedPreset,
              updates: {},
              additions: [],
              removals: [],
              zipOptions: zipOpts,
            },
            nextDepth,
          )
          return {
            bytes: nestedResult.bytes,
            removedCount: nestedResult.report.removedCount,
            remainingCount: nestedResult.report.remainingCount,
            format: nestedResult.before.format,
          }
        },
        depth,
      )
      outBytes = zipRes.bytes
      nestedReports = zipRes.nestedReports
      break
    }
  }

  // Independent binary re-inspection of generated output!
  const after = await inspectUniversalFile(outBytes, filename)
  const report = buildVerificationReport(before, after, preset, nestedReports)

  return {
    bytes: outBytes,
    mimeType: mimeTypeForFormat(before.format),
    outputFilename: buildCleanUniversalFilename(filename, before.format),
    before,
    after,
    report,
  }
}

export async function processUniversalFile(
  bytes: Uint8Array,
  filename: string,
  op: EditOperation,
): Promise<ProcessResult> {
  return processRecursive(bytes, filename, {
    preset: op.preset || 'full_clean',
    updates: op.updates || {},
    additions: op.additions || [],
    removals: op.removals || [],
    anonymize: op.anonymize,
    normalizeTimestamps: op.normalizeTimestamps,
    zipOptions: { ...DEFAULT_ZIP_CLEAN_OPTIONS, ...(op.zipOptions || {}) },
    pdfOptions: op.pdfOptions,
    imageOptions: op.imageOptions,
  })
}
