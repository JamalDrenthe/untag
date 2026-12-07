export type UniversalFormat = 'jpg' | 'jpeg' | 'png' | 'pdf' | 'mp4' | 'zip'
export type UniversalCategoryRoute = 'beeld' | 'zip'

export type MetadataCategory =
  | 'location'
  | 'device'
  | 'software'
  | 'author'
  | 'timestamps'
  | 'descriptions'
  | 'ai'
  | 'technical'
  | 'thumbnails'
  | 'color'
  | 'system'
  | 'document_pdf'
  | 'video_mp4'
  | 'archive_zip'

export type CapabilityStatus =
  | 'editable'
  | 'removable'
  | 'read-only'
  | 'structural'
  | 'unsupported'
  | 'requires-native'

export type PrivacyRisk = 'high' | 'medium' | 'low' | 'none'

export interface MetadataField {
  uid: string
  container: string
  key: string
  label: string
  value: string
  category: MetadataCategory
  capability: CapabilityStatus
  risk: PrivacyRisk
  valueType: 'text' | 'date' | 'number' | 'binary' | 'boolean'
  note?: string
  entryPath?: string
}

export type PresetId =
  | 'full_clean'
  | 'privacy_clean'
  | 'social_publish'
  | 'copyright_only'
  | 'minimal_clean'
  | 'ai_strip'
  | 'timestamp_normalize'
  | 'archive_clean'
  | 'deep_archive_clean'
  | 'custom_edit'

export interface PresetDefinition {
  id: PresetId
  labelNl: string
  labelEn: string
  descNl: string
  descEn: string
  formats: UniversalFormat[]
}

export interface FileSummary {
  width?: number
  height?: number
  colorProfile?: string
  hasThumbnail?: boolean
  hasGps?: boolean
  hasAiMetadata?: boolean
  pageCount?: number
  encrypted?: boolean
  digitallySigned?: boolean
  pdfVersion?: string
  durationSec?: number
  trackCount?: number
  videoCodec?: string
  audioCodec?: string
  entryCount?: number
  junkEntryCount?: number
  encryptedEntryCount?: number
  nestedMediaCount?: number
  totalUncompressedBytes?: number
  archiveComment?: string
}

export interface FormatCapabilityInfo {
  format: UniversalFormat
  engineName: string
  lossless: boolean
  supportsRead: boolean
  supportsEdit: boolean
  supportsAdd: boolean
  supportsRemove: boolean
  notesNl: string
  notesEn: string
}

export interface UniversalInspection {
  format: UniversalFormat
  mimeType: string
  sizeBytes: number
  sha256: string
  fields: MetadataField[]
  summary: FileSummary
  warnings: string[]
  capabilities: FormatCapabilityInfo
}

export interface ZipCleanOptions {
  mode: 'archive_only' | 'deep_clean'
  removeOsJunk: boolean
  stripExtraFields: boolean
  normalizeTimestamps: boolean
  clearArchiveComment: boolean
  clearEntryComments: boolean
  nestedPreset: PresetId
  maxDepth: number
  maxEntries: number
  maxUncompressedBytes: number
  maxCompressionRatio: number
}

export interface PdfCleanOptions {
  flattenRevisions: boolean
  sanitizeAnnotationsAndFiles: boolean
}

export interface ImageCleanOptions {
  preserveColorProfile: boolean
}

export interface AddedMetadataField {
  container?: string
  key: string
  value: string
  category?: MetadataCategory
}

export interface EditOperation {
  preset?: PresetId
  updates: Record<string, string>
  additions: AddedMetadataField[]
  removals: string[]
  anonymize?: boolean
  normalizeTimestamps?: boolean
  zipOptions?: Partial<ZipCleanOptions>
  pdfOptions?: Partial<PdfCleanOptions>
  imageOptions?: Partial<ImageCleanOptions>
}

export interface VerificationChange {
  uid: string
  key: string
  container: string
  category: MetadataCategory
  before?: string
  after?: string
  status: 'removed' | 'modified' | 'added' | 'preserved' | 'remaining'
}

export interface NestedVerificationReport {
  path: string
  format: UniversalFormat | 'other'
  status: 'cleaned' | 'preserved' | 'skipped' | 'removed_junk'
  reason?: string
  removedCount?: number
  remainingCount?: number
}

export interface VerificationReport {
  format: UniversalFormat
  presetUsed: PresetId
  originalSizeBytes: number
  outputSizeBytes: number
  originalSha256: string
  outputSha256: string
  originalFieldCount: number
  outputFieldCount: number
  removedCount: number
  modifiedCount: number
  addedCount: number
  preservedCount: number
  remainingCount: number
  removed: VerificationChange[]
  modified: VerificationChange[]
  added: VerificationChange[]
  preserved: VerificationChange[]
  remaining: VerificationChange[]
  contentIntegrityOk: boolean
  contentIntegrityDetails: string
  warnings: string[]
  nestedReports?: NestedVerificationReport[]
}

export interface ProcessResult {
  bytes: Uint8Array
  mimeType: string
  outputFilename: string
  before: UniversalInspection
  after: UniversalInspection
  report: VerificationReport
}

export interface ExternalMetadataExport {
  schema: 'untag-universal-metadata/v1'
  exportedAt: string
  filename: string
  format: UniversalFormat
  sha256: string
  fields: Array<{
    container: string
    key: string
    label: string
    value: string
    category: MetadataCategory
    capability: CapabilityStatus
  }>
}
