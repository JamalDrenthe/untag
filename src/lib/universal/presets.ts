import type {
  CapabilityStatus,
  ExternalMetadataExport,
  MetadataCategory,
  MetadataField,
  PresetDefinition,
  PresetId,
  PrivacyRisk,
  UniversalFormat,
  UniversalInspection,
  ZipCleanOptions,
} from './types'

export const UNIVERSAL_PRESETS: PresetDefinition[] = [
  {
    id: 'full_clean',
    labelNl: 'Volledig Opschonen',
    labelEn: 'Full Clean',
    descNl: 'Verwijdert alle herkenbare niet-essentiële metadata, GPS, apparaat-ID’s, AI-prompts en historie.',
    descEn: 'Removes all non-essential metadata, GPS, device IDs, AI prompts, and edit history.',
    formats: ['jpg', 'jpeg', 'png', 'pdf', 'mp4', 'zip'],
  },
  {
    id: 'privacy_clean',
    labelNl: 'Privacy Clean',
    labelEn: 'Privacy Clean',
    descNl: 'Wist GPS, auteursnamen, apparaatinformatie, serienummers, software en OS-sporen terwijl technische info en kleurprofielen blijven.',
    descEn: 'Strips GPS, authors, device IDs, serial numbers, software, and OS traces while keeping technical info and color profiles.',
    formats: ['jpg', 'jpeg', 'png', 'pdf', 'mp4', 'zip'],
  },
  {
    id: 'social_publish',
    labelNl: 'Social & Publicatie Clean',
    labelEn: 'Social & Publish Clean',
    descNl: 'Behoudt titel/beschrijving/alt-tekst waar gewenst, verwijdert GPS, serienummers, werkpaden en thumbnails.',
    descEn: 'Preserves title/description where desired while stripping GPS, serials, local paths, and thumbnails.',
    formats: ['jpg', 'jpeg', 'png', 'pdf', 'mp4'],
  },
  {
    id: 'copyright_only',
    labelNl: 'Alleen Copyright Behouden',
    labelEn: 'Copyright Only',
    descNl: 'Wist alle metadata behalve expliciete rechten-, copyright- en auteursvermelding.',
    descEn: 'Strips everything except explicit copyright and rights attribution.',
    formats: ['jpg', 'jpeg', 'png', 'pdf', 'mp4'],
  },
  {
    id: 'minimal_clean',
    labelNl: 'Minimaal Opschonen',
    labelEn: 'Minimal Clean',
    descNl: 'Verwijdert alleen verborgen tracking, XMP-historie, thumbnails en AI-tags, met behoud van basisgegevens.',
    descEn: 'Removes hidden tracking, XMP history, thumbnails, and AI tags while keeping basic fields.',
    formats: ['jpg', 'jpeg', 'png', 'pdf', 'mp4'],
  },
  {
    id: 'ai_strip',
    labelNl: 'AI-metadata Verwijderen',
    labelEn: 'Strip AI Metadata',
    descNl: 'Verwijdert gericht Stable Diffusion, ComfyUI, Midjourney en XMP AI-prompts of generatieparameters.',
    descEn: 'Targets Stable Diffusion, ComfyUI, Midjourney, and XMP AI prompts or generation parameters.',
    formats: ['jpg', 'jpeg', 'png', 'pdf', 'mp4'],
  },
  {
    id: 'timestamp_normalize',
    labelNl: 'Tijdstempels Normaliseren',
    labelEn: 'Normalize Timestamps',
    descNl: 'Zet aanmaak-, opname- en wijzigingsdatums naar een neutrale UTC-standaarddatum (2020-01-01 / 1980-01-01).',
    descEn: 'Normalizes creation, capture, and modification timestamps to a neutral UTC baseline.',
    formats: ['jpg', 'jpeg', 'png', 'pdf', 'mp4', 'zip'],
  },
  {
    id: 'archive_clean',
    labelNl: 'Archief Opschonen (ZIP)',
    labelEn: 'Archive Clean (ZIP)',
    descNl: 'Verwijdert __MACOSX, .DS_Store, Thumbs.db, archiefcommentaren, extra OS-velden en normaliseert tijdstempels.',
    descEn: 'Removes __MACOSX, .DS_Store, Thumbs.db, archive comments, extra OS fields, and normalizes timestamps.',
    formats: ['zip'],
  },
  {
    id: 'deep_archive_clean',
    labelNl: 'Diepe Archiefopschoning (ZIP)',
    labelEn: 'Deep Archive Clean (ZIP)',
    descNl: 'Schoont zowel de ZIP-container als alle ondersteunde geneste JPG, PNG, PDF, MP4 en ZIP bestanden recursief.',
    descEn: 'Recursively cleans both the ZIP container and all nested JPG, PNG, PDF, MP4, and ZIP files.',
    formats: ['zip'],
  },
  {
    id: 'custom_edit',
    labelNl: 'Eigen Selectie / Bewerkt',
    labelEn: 'Custom Selection / Edited',
    descNl: 'Past uitsluitend jouw handmatige bewerkingen, toevoegingen en verwijderingen toe.',
    descEn: 'Applies only your manual edits, additions, and selected removals.',
    formats: ['jpg', 'jpeg', 'png', 'pdf', 'mp4', 'zip'],
  },
]

export const DEFAULT_ZIP_CLEAN_OPTIONS: ZipCleanOptions = {
  mode: 'archive_only',
  removeOsJunk: true,
  stripExtraFields: true,
  normalizeTimestamps: true,
  clearArchiveComment: true,
  clearEntryComments: true,
  nestedPreset: 'privacy_clean',
  maxDepth: 3,
  maxEntries: 500,
  maxUncompressedBytes: 250 * 1024 * 1024,
  maxCompressionRatio: 100,
}

export const CATEGORY_LABELS: Record<MetadataCategory, { nl: string; en: string }> = {
  location: { nl: 'Locatiegegevens (GPS)', en: 'Location (GPS)' },
  device: { nl: 'Apparaat & Camera', en: 'Device & Camera' },
  software: { nl: 'Software & Tools', en: 'Software & Tools' },
  author: { nl: 'Auteur & Rechten', en: 'Author & Rights' },
  timestamps: { nl: 'Datums & Tijdstempels', en: 'Dates & Timestamps' },
  descriptions: { nl: 'Beschrijvingen & Keywords', en: 'Descriptions & Keywords' },
  ai: { nl: 'AI & Generatieparameters', en: 'AI & Generation Parameters' },
  technical: { nl: 'Technische Parameters', en: 'Technical Parameters' },
  thumbnails: { nl: 'Thumbnails & Previews', en: 'Thumbnails & Previews' },
  color: { nl: 'Kleurprofielen', en: 'Color Profiles' },
  system: { nl: 'Systeem en OS sporen', en: 'System & OS Traces' },
  document_pdf: { nl: 'Documentstructuur (PDF)', en: 'Document Structure (PDF)' },
  video_mp4: { nl: 'Video / Container (MP4)', en: 'Video / Container (MP4)' },
  archive_zip: { nl: 'Archiefstructuur (ZIP)', en: 'Archive Structure (ZIP)' },
}

export function classifyTag(key: string, container = '', value = ''): {
  category: MetadataCategory
  risk: PrivacyRisk
} {
  const lowerKey = key.toLowerCase()
  const lowerContainer = container.toLowerCase()
  const lowerVal = value.toLowerCase()

  if (
    lowerKey.includes('gps') ||
    lowerKey === '©xyz' ||
    lowerKey.includes('latitude') ||
    lowerKey.includes('longitude') ||
    lowerKey.includes('location') ||
    lowerContainer === 'gps'
  ) {
    return { category: 'location', risk: 'high' }
  }

  if (
    lowerKey.includes('prompt') ||
    lowerKey === 'parameters' ||
    lowerKey === 'workflow' ||
    lowerKey.includes('negative_prompt') ||
    lowerKey.includes('seed') ||
    lowerKey.includes('cfg') ||
    lowerKey.includes('comfy') ||
    lowerKey.includes('stable diffusion') ||
    lowerKey.includes('midjourney') ||
    /steps:\s*\d+,\s*sampler:/i.test(lowerVal) ||
    lowerVal.includes('"class_type"')
  ) {
    return { category: 'ai', risk: 'medium' }
  }

  if (
    lowerKey.includes('serial') ||
    lowerKey.includes('make') ||
    lowerKey.includes('model') ||
    lowerKey.includes('lens') ||
    lowerKey.includes('body') ||
    lowerKey.includes('makernote') ||
    lowerKey.includes('cameraowner') ||
    lowerKey.includes('ownername')
  ) {
    return { category: 'device', risk: lowerKey.includes('serial') || lowerKey.includes('owner') ? 'high' : 'medium' }
  }

  if (
    lowerKey.includes('software') ||
    lowerKey.includes('creator') ||
    lowerKey.includes('creatortool') ||
    lowerKey.includes('producer') ||
    lowerKey.includes('encoder') ||
    lowerKey === '©too' ||
    lowerKey.includes('processing') ||
    lowerKey.includes('history')
  ) {
    return { category: 'software', risk: 'medium' }
  }

  if (
    lowerKey.includes('author') ||
    lowerKey.includes('artist') ||
    lowerKey.includes('copyright') ||
    lowerKey.includes('rights') ||
    lowerKey === '©art' ||
    lowerKey === '©cpy' ||
    lowerKey.includes('by-line') ||
    lowerKey.includes('credit')
  ) {
    return { category: 'author', risk: 'medium' }
  }

  if (
    lowerKey.includes('date') ||
    lowerKey.includes('time') ||
    lowerKey === '©day' ||
    lowerContainer === 'png:time' ||
    lowerKey.includes('mtime')
  ) {
    return { category: 'timestamps', risk: 'low' }
  }

  if (
    lowerKey.includes('icc') ||
    lowerContainer === 'icc' ||
    lowerKey === 'iccp' ||
    lowerKey === 'srgb' ||
    lowerKey === 'gama' ||
    lowerKey === 'chrm'
  ) {
    return { category: 'color', risk: 'none' }
  }

  if (lowerKey.includes('thumb') || lowerKey.includes('preview')) {
    return { category: 'thumbnails', risk: 'high' }
  }

  if (
    lowerContainer.includes('zip:junk') ||
    lowerContainer.includes('zip:extra') ||
    lowerKey.includes('uid') ||
    lowerKey.includes('gid') ||
    lowerKey.includes('__macosx') ||
    lowerKey.includes('.ds_store')
  ) {
    return { category: 'system', risk: 'high' }
  }

  if (lowerContainer.startsWith('pdf:')) {
    return {
      category:
        lowerKey === 'title' || lowerKey === 'subject' || lowerKey === 'keywords'
          ? 'descriptions'
          : 'document_pdf',
      risk: lowerKey.includes('id') || lowerKey.includes('xmp') ? 'medium' : 'low',
    }
  }

  if (lowerContainer.startsWith('mp4:')) {
    return {
      category:
        lowerKey === '©nam' || lowerKey === '©alb' || lowerKey === '©cmt' || lowerKey === 'desc'
          ? 'descriptions'
          : 'video_mp4',
      risk: lowerKey === 'udta' || lowerKey === 'meta' ? 'medium' : 'low',
    }
  }

  if (lowerContainer.startsWith('zip:')) {
    return { category: 'archive_zip', risk: lowerKey.includes('comment') ? 'medium' : 'low' }
  }

  if (
    lowerKey.includes('title') ||
    lowerKey.includes('description') ||
    lowerKey.includes('caption') ||
    lowerKey.includes('subject') ||
    lowerKey.includes('keyword') ||
    lowerKey.includes('comment')
  ) {
    return { category: 'descriptions', risk: 'low' }
  }

  if (
    lowerKey.includes('iso') ||
    lowerKey.includes('exposure') ||
    lowerKey.includes('fnumber') ||
    lowerKey.includes('focal') ||
    lowerKey.includes('width') ||
    lowerKey.includes('height') ||
    lowerKey.includes('shutter') ||
    lowerKey.includes('aperture')
  ) {
    return { category: 'technical', risk: 'none' }
  }

  return { category: 'descriptions', risk: 'low' }
}

export function shouldRemoveFieldForPreset(
  field: MetadataField,
  preset: PresetId,
  options?: { preserveColorProfile?: boolean },
): boolean {
  if (field.capability === 'structural' || field.capability === 'read-only') {
    return false
  }

  if (field.category === 'color' && (options?.preserveColorProfile ?? true)) {
    return false
  }

  switch (preset) {
    case 'full_clean':
      return true

    case 'privacy_clean':
      return (
        field.category === 'location' ||
        field.category === 'device' ||
        field.category === 'software' ||
        field.category === 'author' ||
        field.category === 'timestamps' ||
        field.category === 'ai' ||
        field.category === 'thumbnails' ||
        field.category === 'system' ||
        field.key.toLowerCase().includes('xmp') ||
        field.key.toLowerCase().includes('comment') ||
        field.key.toLowerCase().includes('documentid')
      )

    case 'social_publish':
      return (
        field.category === 'location' ||
        field.category === 'device' ||
        field.category === 'software' ||
        field.category === 'ai' ||
        field.category === 'thumbnails' ||
        field.category === 'system' ||
        field.category === 'timestamps'
      )

    case 'copyright_only': {
      const k = field.key.toLowerCase()
      const isCopyright =
        k.includes('copyright') || k === 'rights' || k === '©cpy' || k === 'author' || k === 'artist'
      return !isCopyright
    }

    case 'minimal_clean':
      return (
        field.category === 'location' ||
        field.category === 'thumbnails' ||
        field.category === 'ai' ||
        field.category === 'system' ||
        field.key.toLowerCase().includes('history') ||
        field.key.toLowerCase().includes('serial') ||
        field.key.toLowerCase().includes('makernote')
      )

    case 'ai_strip':
      return field.category === 'ai'

    case 'timestamp_normalize':
      return false

    case 'archive_clean':
    case 'deep_archive_clean':
      return (
        field.category === 'system' ||
        field.key.toLowerCase().includes('comment') ||
        field.container.startsWith('ZIP:Extra')
      )

    case 'custom_edit':
      return false
  }
}

export function sanitizeTextValue(value: string): string {
  // Remove null bytes and dangerous control chars while keeping tabs/newlines
  return value.replace(/\0/g, '').replace(/[\x01-\x08\x0B\x0C\x0E-\x1F]/g, '').trim()
}

export function normalizeDateString(format: UniversalFormat): string {
  switch (format) {
    case 'jpg':
    case 'jpeg':
      return '2020:01:01 00:00:00'
    case 'png':
    case 'mp4':
      return '2020-01-01T00:00:00Z'
    case 'pdf':
      return '2020-01-01T00:00:00Z'
    case 'zip':
      return '1980-01-01T00:00:00Z'
  }
}

export function exportMetadataAsJson(inspection: UniversalInspection, filename: string): string {
  const payload: ExternalMetadataExport = {
    schema: 'untag-universal-metadata/v1',
    exportedAt: new Date().toISOString(),
    filename,
    format: inspection.format,
    sha256: inspection.sha256,
    fields: inspection.fields.map((f) => ({
      container: f.container,
      key: f.key,
      label: f.label,
      value: f.value,
      category: f.category,
      capability: f.capability,
    })),
  }
  return JSON.stringify(payload, null, 2)
}

export function exportMetadataAsCsv(inspection: UniversalInspection): string {
  const escape = (val: string) => `"${val.replace(/"/g, '""')}"`
  const header = ['Container', 'Key', 'Label', 'Category', 'Capability', 'Risk', 'Value']
    .map(escape)
    .join(',')
  const rows = inspection.fields.map((f) =>
    [f.container, f.key, f.label, f.category, f.capability, f.risk, f.value].map(escape).join(','),
  )
  return [header, ...rows].join('\n')
}

export function exportMetadataAsTxt(inspection: UniversalInspection, filename: string): string {
  const lines: string[] = [
    `untag Metadata Report — ${filename}`,
    `Format: ${inspection.format.toUpperCase()} (${inspection.mimeType})`,
    `Size: ${inspection.sizeBytes} bytes`,
    `SHA-256: ${inspection.sha256}`,
    `Fields: ${inspection.fields.length}`,
    '',
  ]
  for (const field of inspection.fields) {
    lines.push(`[${field.container}] ${field.key} (${field.category} | ${field.capability}): ${field.value}`)
  }
  return lines.join('\n')
}

export function parseImportedMetadataJson(rawJson: string): Array<{
  container?: string
  key: string
  value: string
  category?: MetadataCategory
}> {
  if (rawJson.length > 2 * 1024 * 1024) {
    throw new Error('JSON_IMPORT_TOO_LARGE: Imported metadata JSON exceeds 2 MB limit.')
  }
  const parsed = JSON.parse(rawJson) as unknown
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('INVALID_METADATA_JSON: Root must be a JSON object.')
  }

  const obj = parsed as Record<string, unknown>
  const out: Array<{ container?: string; key: string; value: string; category?: MetadataCategory }> = []

  if (Array.isArray(obj.fields)) {
    for (const item of obj.fields) {
      if (!item || typeof item !== 'object') continue
      const rec = item as Record<string, unknown>
      if (typeof rec.key !== 'string' || typeof rec.value !== 'string') continue
      const capability = rec.capability as CapabilityStatus | undefined
      if (capability === 'structural' || capability === 'read-only') continue
      const safeKey = sanitizeTextValue(rec.key).slice(0, 120)
      const safeVal = sanitizeTextValue(rec.value).slice(0, 8000)
      if (!safeKey) continue
      out.push({
        container: typeof rec.container === 'string' ? sanitizeTextValue(rec.container).slice(0, 40) : undefined,
        key: safeKey,
        value: safeVal,
      })
    }
    return out
  }

  // Also allow simple flat key/value object import
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'string' || typeof v === 'number') {
      const safeKey = sanitizeTextValue(k).slice(0, 120)
      const safeVal = sanitizeTextValue(String(v)).slice(0, 8000)
      if (safeKey) out.push({ key: safeKey, value: safeVal })
    }
  }
  return out
}
