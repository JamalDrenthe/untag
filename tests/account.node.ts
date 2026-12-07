import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CREDIT_PACKAGES,
  DEFAULT_STORAGE_QUOTA_BYTES,
  STORAGE_1GB_BYTES,
  STORAGE_1TB_BYTES,
  STORAGE_PACKAGES,
  buildUniversalUntaggedRecord,
  computeStorageStatsFromRecords,
  hasStorageRoom,
  inferRecordCategory,
  sanitizeProfileForFirestore,
  type UntaggedTrackRecord,
} from '../src/lib/untag/account'
import { DEFAULT_PROFILE } from '../src/lib/untag'
import type { ProcessResult } from '../src/lib/universal/types'

test('inferRecordCategory classifies Music, Beeld, and Zip formats accurately', () => {
  assert.equal(inferRecordCategory({ format: 'mp3' }), 'music')
  assert.equal(inferRecordCategory({ format: 'wav' }), 'music')
  assert.equal(inferRecordCategory({ format: 'jpg' }), 'beeld')
  assert.equal(inferRecordCategory({ format: 'jpeg' }), 'beeld')
  assert.equal(inferRecordCategory({ format: 'png' }), 'beeld')
  assert.equal(inferRecordCategory({ format: 'pdf' }), 'beeld')
  assert.equal(inferRecordCategory({ format: 'mp4' }), 'beeld')
  assert.equal(inferRecordCategory({ format: 'zip' }), 'zip')
})

test('hasStorageRoom enforces 500 MB account quota boundaries', () => {
  assert.equal(DEFAULT_STORAGE_QUOTA_BYTES, 500 * 1024 * 1024)
  assert.equal(hasStorageRoom(0, DEFAULT_STORAGE_QUOTA_BYTES, 1024), true)
  assert.equal(
    hasStorageRoom(DEFAULT_STORAGE_QUOTA_BYTES - 1024, DEFAULT_STORAGE_QUOTA_BYTES, 1024),
    true,
  )
  assert.equal(
    hasStorageRoom(DEFAULT_STORAGE_QUOTA_BYTES - 1024, DEFAULT_STORAGE_QUOTA_BYTES, 2048),
    false,
  )
})

test('computeStorageStatsFromRecords aggregates counts and bytes across Music, Beeld, and Zip', () => {
  const records = [
    { format: 'mp3', sizeBytes: 1200 },
    { format: 'png', sizeBytes: 3400 },
    { format: 'mp4', sizeBytes: 5600 },
    { format: 'zip', sizeBytes: 8000 },
  ] as UntaggedTrackRecord[]

  const stats = computeStorageStatsFromRecords(records)
  assert.equal(stats.totalMusicCleaned, 1)
  assert.equal(stats.totalBeeldCleaned, 2)
  assert.equal(stats.totalZipCleaned, 1)
  assert.equal(stats.storageMusicBytes, 1200)
  assert.equal(stats.storageBeeldBytes, 9000)
  assert.equal(stats.storageZipBytes, 8000)
  assert.equal(stats.storageUsedBytes, 18200)
})

test('buildUniversalUntaggedRecord strips undefined fields and records nested zip audit items', () => {
  const zipResult: ProcessResult = {
    bytes: new Uint8Array([80, 75, 5, 6]),
    mimeType: 'application/zip',
    outputFilename: 'bundle_clean.zip',
    before: {
      format: 'zip',
      mimeType: 'application/zip',
      sizeBytes: 2400,
      sha256: '111',
      summary: { entryCount: 3, junkEntryCount: 1 },
      fields: [],
      capabilities: {
        format: 'zip',
        engineName: 'ZIP Processor',
        lossless: true,
        supportsRead: true,
        supportsEdit: false,
        supportsAdd: false,
        supportsRemove: true,
        notesNl: 'Lossless',
        notesEn: 'Lossless',
      },
      warnings: [],
    },
    after: {
      format: 'zip',
      mimeType: 'application/zip',
      sizeBytes: 1800,
      sha256: '222',
      summary: { entryCount: 2, junkEntryCount: 1 },
      fields: [],
      capabilities: {
        format: 'zip',
        engineName: 'ZIP Processor',
        lossless: true,
        supportsRead: true,
        supportsEdit: false,
        supportsAdd: false,
        supportsRemove: true,
        notesNl: 'Lossless',
        notesEn: 'Lossless',
      },
      warnings: [],
    },
    report: {
      format: 'zip',
      presetUsed: 'deep_archive_clean',
      originalSizeBytes: 2400,
      outputSizeBytes: 1800,
      originalSha256: '111',
      outputSha256: '222',
      originalFieldCount: 2,
      outputFieldCount: 0,
      removedCount: 2,
      modifiedCount: 0,
      addedCount: 0,
      preservedCount: 0,
      remainingCount: 0,
      removed: [
        {
          uid: 'r1',
          container: 'ZIP',
          key: '__MACOSX/._cover.png',
          category: 'archive_zip',
          before: '120 bytes',
          status: 'removed',
        },
      ],
      modified: [],
      added: [],
      preserved: [],
      remaining: [],
      nestedReports: [
        { path: '__MACOSX/._cover.png', format: 'other', status: 'removed_junk', removedCount: 1 },
        { path: 'cover.png', format: 'png', status: 'cleaned', removedCount: 1, remainingCount: 0 },
      ],
      contentIntegrityOk: true,
      contentIntegrityDetails: 'Archive reconstructed deterministically',
      warnings: [],
    },
  }

  const record = buildUniversalUntaggedRecord({
    id: 'zip-1',
    uid: 'user-1',
    originalFilename: 'bundle.zip',
    result: zipResult,
    storageResult: { storageProvider: 'local', storageKey: 'local/zip-1/bundle_clean.zip' },
    createdAt: '2026-12-06T12:00:00Z',
  })

  assert.equal(record.category, 'zip')
  assert.equal(record.format, 'zip')
  assert.equal(record.sizeBytes, 1800)
  assert.equal(record.nestedReports?.length, 2)
  assert.equal('duration' in record, false)
})

test('STORAGE_PACKAGES define +1 GB and +1 TB upgrades and CREDIT_PACKAGES cover Audio, Beeld, and Zip', () => {
  assert.equal(STORAGE_PACKAGES.length, 2)
  assert.equal(STORAGE_PACKAGES[0].addBytes, STORAGE_1GB_BYTES)
  assert.equal(STORAGE_PACKAGES[1].addBytes, STORAGE_1TB_BYTES)
  assert.equal(DEFAULT_STORAGE_QUOTA_BYTES + STORAGE_1GB_BYTES, 1598029824)
  for (const pkg of CREDIT_PACKAGES) {
    const combined = `${pkg.taglineNl} ${pkg.featuresNl.join(' ')}`
    assert.match(combined, /Beeld/i)
    assert.match(combined, /Zip/i)
    assert.match(combined, /500 MB/i)
  }
})

test('sanitizeProfileForFirestore removes extra legacy keys and clamps oversized fields', () => {
  const clean = sanitizeProfileForFirestore({
    ...DEFAULT_PROFILE,
    artist: 'Studio Test',
    title: 'Should Be Stripped',
    cover: { mime: 'image/png', data: 'abc' },
    genre: 'g'.repeat(200),
  })
  assert.deepEqual(Object.keys(clean).sort(), Object.keys(DEFAULT_PROFILE).sort())
  assert.equal(clean.artist, 'Studio Test')
  assert.equal(clean.genre.length, 120)
  assert.equal('title' in clean, false)
  assert.equal('cover' in clean, false)
})
