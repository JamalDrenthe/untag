import { describe, expect, it } from 'vitest'
import {
  detectFormatFromBytes,
  exportMetadataAsCsv,
  exportMetadataAsJson,
  exportMetadataAsTxt,
  inspectUniversalFile,
  parseImportedMetadataJson,
  processUniversalFile,
} from '../src/lib/universal'
import {
  createTestJpegWithMetadata,
  createTestMp4WithMetadata,
  createTestPdfWithMetadata,
  createTestPngWithMetadata,
  createTestZipBundle,
} from './universal-fixtures'

describe('Universal Metadata Engine (JPG, PNG, PDF, MP4, ZIP)', () => {
  it('detects binary magic bytes accurately and rejects spoofed headers', () => {
    const jpg = createTestJpegWithMetadata()
    const png = createTestPngWithMetadata()
    expect(detectFormatFromBytes(jpg, 'fake.png')).toBe('jpg')
    expect(detectFormatFromBytes(png, 'fake.jpg')).toBe('png')
    expect(() => detectFormatFromBytes(new TextEncoder().encode('NOT_A_VALID_FILE'), 'bad.jpg')).toThrow(
      /UNSUPPORTED_FORMAT/,
    )
  })

  it('inspects, edits, strips, and verifies JPEG EXIF/GPS/XMP/COM without touching image dimensions', async () => {
    const jpg = createTestJpegWithMetadata()
    const before = await inspectUniversalFile(jpg, 'shoot.jpg')

    expect(before.format).toBe('jpg')
    expect(before.summary.width).toBe(64)
    expect(before.summary.height).toBe(48)
    expect(before.summary.hasGps).toBe(true)
    expect(before.fields.some((f) => f.key === 'Artist' && f.value === 'Secret Photographer')).toBe(true)
    expect(before.fields.some((f) => f.key === 'JPEGComment')).toBe(true)

    // Privacy Clean should strip GPS, Artist, Software, CreatorTool, Comment while keeping dimensions intact
    const cleaned = await processUniversalFile(jpg, 'shoot.jpg', {
      preset: 'privacy_clean',
      updates: {},
      additions: [],
      removals: [],
    })

    expect(cleaned.report.contentIntegrityOk).toBe(true)
    expect(cleaned.after.summary.width).toBe(64)
    expect(cleaned.after.summary.height).toBe(48)
    expect(cleaned.after.summary.hasGps).toBe(false)
    expect(cleaned.after.fields.some((f) => f.key === 'Artist')).toBe(false)
    expect(cleaned.after.fields.some((f) => f.key === 'JPEGComment')).toBe(false)

    // Copyright Only + Custom Edit test
    const copyrightOnly = await processUniversalFile(jpg, 'shoot.jpg', {
      preset: 'copyright_only',
      updates: { 'EXIF:Copyright': 'Copyright 2026 Verified' },
      additions: [{ container: 'XMP', key: 'dc:publisher', value: 'untag Studio' }],
      removals: [],
    })
    expect(copyrightOnly.after.summary.hasGps).toBe(false)
    expect(
      copyrightOnly.after.fields.some(
        (f) => f.key === 'Copyright' && f.value === 'Copyright 2026 Verified',
      ),
    ).toBe(true)
    expect(
      copyrightOnly.after.fields.some((f) => f.key === 'dc:publisher' && f.value === 'untag Studio'),
    ).toBe(true)
  })

  it('protects PNG origin metadata and edits descriptive tags on an unprotected PNG', async () => {
    const protectedPng = createTestPngWithMetadata()
    expect((await inspectUniversalFile(protectedPng, 'origin.png')).summary.hasAiMetadata).toBe(true)
    await expect(processUniversalFile(protectedPng, 'origin.png', {
      preset: 'full_clean', updates: {}, additions: [], removals: [],
    })).rejects.toThrow('PROTECTED_PROVENANCE')

    const png = createTestPngWithMetadata(false)
    const result = await processUniversalFile(png, 'image.png', {
      preset: 'custom_edit', updates: {}, additions: [{ key: 'Title', value: 'Studio image' }], removals: [],
    })
    expect(result.report.contentIntegrityOk).toBe(true)
    expect(result.after.summary.width).toBe(32)
    expect(result.after.fields.some((f) => f.category === 'color')).toBe(true)
    expect(result.after.fields.some((f) => f.key === 'Title' && f.value === 'Studio image')).toBe(true)
  })

  it('refuses to rebuild a ZIP containing encrypted entries', async () => {
    const { Uint8ArrayReader, Uint8ArrayWriter, ZipWriter } = await import('@zip.js/zip.js')
    const zip = new ZipWriter(new Uint8ArrayWriter())
    await zip.add('private.txt', new Uint8ArrayReader(new TextEncoder().encode('private')), {
      password: 'synthetic-fixture', zipCrypto: true,
    })
    const bytes = await zip.close()
    expect((await inspectUniversalFile(bytes, 'private.zip')).summary.encryptedEntryCount).toBe(1)
    await expect(processUniversalFile(bytes, 'private.zip', {
      updates: {}, additions: [], removals: [],
    })).rejects.toThrow('ENCRYPTED_ZIP')
  })

  it('refuses to rebuild PDFs with interactive forms', async () => {
    const { PDFDocument } = await import('pdf-lib')
    const doc = await PDFDocument.create()
    const page = doc.addPage()
    doc.getForm().createTextField('test').addToPage(page)
    const bytes = await doc.save()
    await expect(processUniversalFile(bytes, 'form.pdf', {
      updates: {}, additions: [], removals: [],
    })).rejects.toThrow('COMPLEX_PDF')
  })

  it('reconstructs PDF non-incrementally to purge Info, custom keys, and XMP streams', async () => {
    const pdf = await createTestPdfWithMetadata()
    const before = await inspectUniversalFile(pdf, 'contract.pdf')

    expect(before.summary.pageCount).toBe(1)
    expect(before.fields.some((f) => f.key === 'Author' && f.value === 'Jamal Drenthe')).toBe(true)
    expect(before.fields.some((f) => f.key === 'Company' && f.value === 'Internal Holdings BV')).toBe(true)
    expect(before.fields.some((f) => f.container === 'PDF:XMP')).toBe(true)

    const cleaned = await processUniversalFile(pdf, 'contract.pdf', {
      preset: 'full_clean',
      updates: {},
      additions: [],
      removals: [],
    })
    expect(cleaned.report.contentIntegrityOk).toBe(true)
    expect(cleaned.after.summary.pageCount).toBe(1)
    expect(cleaned.after.fields.filter((f) => f.capability !== 'structural').length).toBe(0)

    // Edit title & copyright only
    const edited = await processUniversalFile(pdf, 'contract.pdf', {
      preset: 'custom_edit',
      updates: { 'PDF:Info:Title': 'Public Release PDF' },
      additions: [],
      removals: ['PDF:Info:Author', 'PDF:Info:Company'],
    })
    expect(edited.after.fields.some((f) => f.key === 'Title' && f.value === 'Public Release PDF')).toBe(true)
    expect(edited.after.fields.some((f) => f.key === 'Author')).toBe(false)
  })

  it('losslessly strips/edits MP4 udta/meta/ilst tags and recalculates stco offsets without modifying mdat bytes', async () => {
    const { bytes: mp4, mdatPayload } = createTestMp4WithMetadata()
    const before = await inspectUniversalFile(mp4, 'reel.mp4')

    expect(before.summary.trackCount).toBe(1)
    expect(before.summary.durationSec).toBe(5)
    expect(before.summary.hasGps).toBe(true)
    expect(before.fields.some((f) => f.key === '©too' && f.value === 'Lavf60.16.100')).toBe(true)

    const cleaned = await processUniversalFile(mp4, 'reel.mp4', {
      preset: 'full_clean',
      updates: {},
      additions: [],
      removals: [],
    })

    expect(cleaned.report.contentIntegrityOk).toBe(true)
    expect(cleaned.after.summary.trackCount).toBe(1)
    expect(cleaned.after.summary.hasGps).toBe(false)
    expect(cleaned.after.fields.filter((f) => f.capability !== 'structural').length).toBe(0)

    // Verify stco chunk offset points directly to untouched mdatPayload bytes!
    const mdatStr = new TextDecoder().decode(cleaned.bytes)
    expect(mdatStr).toContain(new TextDecoder().decode(mdatPayload))
    const mdatPos = new TextDecoder('latin1').decode(cleaned.bytes).indexOf('mdat')
    const stcoPos = new TextDecoder('latin1').decode(cleaned.bytes).indexOf('stco')
    expect(mdatPos).toBeGreaterThan(0)
    expect(stcoPos).toBeGreaterThan(0)
    const dv = new DataView(cleaned.bytes.buffer, cleaned.bytes.byteOffset, cleaned.bytes.byteLength)
    const patchedPtr = dv.getUint32(stcoPos + 12, false)
    expect(patchedPtr).toBe(mdatPos + 4)
  })

  it('cleans ZIP junk entries, comments, timestamps, Zip Slip paths, and performs Deep Archive cleaning', async () => {
    const zipBytes = await createTestZipBundle()
    const before = await inspectUniversalFile(zipBytes, 'bundle.zip')

    expect(before.summary.junkEntryCount).toBe(2)
    expect(before.summary.archiveComment).toContain('PrivateRelease')
    expect(before.warnings.some((w) => w.includes('Zip Slip'))).toBe(true)

    const deepCleaned = await processUniversalFile(zipBytes, 'bundle.zip', {
      preset: 'deep_archive_clean',
      updates: {},
      additions: [],
      removals: [],
      zipOptions: {
        mode: 'deep_clean',
        nestedPreset: 'privacy_clean',
      },
    })

    expect(deepCleaned.after.summary.junkEntryCount).toBe(0)
    expect(deepCleaned.after.summary.archiveComment).toBeUndefined()
    expect(deepCleaned.report.nestedReports?.some((r) => r.status === 'removed_junk')).toBe(true)
    expect(
      deepCleaned.report.nestedReports?.some(
        (r) => r.path === 'media/photo.jpg' && r.status === 'cleaned' && (r.removedCount ?? 0) > 0,
      ),
    ).toBe(true)
    expect(
      deepCleaned.report.nestedReports?.some((r) => r.path === 'escape/evil.txt'),
    ).toBe(true)
  })

  it('exports JSON/CSV/TXT reports and validates imported metadata JSON safely', async () => {
    const png = createTestPngWithMetadata()
    const insp = await inspectUniversalFile(png, 'art.png')
    const json = exportMetadataAsJson(insp, 'art.png')
    const csv = exportMetadataAsCsv(insp)
    const txt = exportMetadataAsTxt(insp, 'art.png')

    expect(csv).toContain('Author')
    expect(txt).toContain('untag Metadata Report')

    const parsedAdditions = parseImportedMetadataJson(json)
    expect(parsedAdditions.some((a) => a.key === 'Author' && a.value === 'Jamal Studio')).toBe(true)
    // Structural fields must never be imported as editable additions
    expect(parsedAdditions.some((a) => a.key === 'ImageDimensions')).toBe(false)
  })
})
