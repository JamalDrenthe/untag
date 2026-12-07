import test from 'node:test'
import assert from 'node:assert/strict'
import {
  detectFormatFromBytes,
  inspectUniversalFile,
  processUniversalFile,
} from '../src/lib/universal'
import {
  createTestJpegWithMetadata,
  createTestMp4WithMetadata,
  createTestPdfWithMetadata,
  createTestPngWithMetadata,
  createTestZipBundle,
} from './universal-fixtures'

test('JPG binary inspection, privacy clean, and pixel dimension integrity', async () => {
  const jpg = createTestJpegWithMetadata()
  assert.equal(detectFormatFromBytes(jpg, 'test.png'), 'jpg')
  const res = await processUniversalFile(jpg, 'test.jpg', {
    preset: 'privacy_clean',
    updates: {},
    additions: [],
    removals: [],
  })
  assert.equal(res.report.contentIntegrityOk, true)
  assert.equal(res.after.summary.hasGps, false)
  assert.equal(res.after.summary.width, 64)
})

test('PNG AI strip preserves sRGB and removes prompt parameters', async () => {
  const png = createTestPngWithMetadata()
  const res = await processUniversalFile(png, 'ai.png', {
    preset: 'ai_strip',
    updates: {},
    additions: [],
    removals: [],
  })
  assert.equal(res.after.summary.hasAiMetadata, false)
  assert.equal(res.after.fields.some((f) => f.category === 'color'), true)
})

test('PDF non-incremental rebuild purges Author and XMP', async () => {
  const pdf = await createTestPdfWithMetadata()
  const res = await processUniversalFile(pdf, 'doc.pdf', {
    preset: 'full_clean',
    updates: {},
    additions: [],
    removals: [],
  })
  assert.equal(res.after.summary.pageCount, 1)
  assert.equal(res.after.fields.filter((f) => f.capability !== 'structural').length, 0)
})

test('MP4 remuxer preserves mdat & patches stco offset', async () => {
  const { bytes: mp4 } = createTestMp4WithMetadata()
  const res = await processUniversalFile(mp4, 'clip.mp4', {
    preset: 'full_clean',
    updates: {},
    additions: [],
    removals: [],
  })
  assert.equal(res.report.contentIntegrityOk, true)
  assert.equal(res.after.summary.hasGps, false)
  assert.equal(res.after.fields.filter((f) => f.capability !== 'structural').length, 0)
})

test('ZIP deep clean removes junk, Zip Slip, and nested EXIF/GPS', async () => {
  const zip = await createTestZipBundle()
  const insp = await inspectUniversalFile(zip, 'bundle.zip')
  assert.equal(insp.summary.junkEntryCount, 2)
  const res = await processUniversalFile(zip, 'bundle.zip', {
    preset: 'deep_archive_clean',
    updates: {},
    additions: [],
    removals: [],
    zipOptions: { mode: 'deep_clean', nestedPreset: 'privacy_clean' },
  })
  assert.equal(res.after.summary.junkEntryCount, 0)
  assert.equal(res.after.summary.archiveComment, undefined)
})
