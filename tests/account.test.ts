import { describe, expect, it } from 'vitest'
import {
  CREDIT_PACKAGES,
  DEFAULT_STORAGE_QUOTA_BYTES,
  STORAGE_1GB_BYTES,
  STORAGE_1TB_BYTES,
  STORAGE_PACKAGES,
  buildCleanFilename,
  buildUniversalUntaggedRecord,
  computeStorageStatsFromRecords,
  detectCardBrand,
  hasStorageRoom,
  inferRecordCategory,
  inspectDirtyTagsRemoved,
  isValidLuhn,
  sanitizeProfileForFirestore,
  validateCardInput,
  type UntaggedTrackRecord,
} from '../src/lib/untag/account'
import { DEFAULT_PROFILE, type MetadataItem, type TagSet } from '../src/lib/untag'
import type { ProcessResult } from '../src/lib/universal/types'

describe('Phase 2 Account, Untagged Library & Credits helpers', () => {
  it('defines three credit packages covering Audio, Beeld, and Zip plus +1 GB and +1 TB storage upgrades', () => {
    expect(CREDIT_PACKAGES).toHaveLength(3)
    expect(CREDIT_PACKAGES.map((p) => p.credits)).toEqual([10, 50, 200])
    expect(CREDIT_PACKAGES.map((p) => p.id)).toEqual(['starter', 'producer', 'studio'])
    for (const pkg of CREDIT_PACKAGES) {
      const joinedNl = `${pkg.taglineNl} ${pkg.featuresNl.join(' ')}`
      expect(joinedNl).toMatch(/Audio|Music/i)
      expect(joinedNl).toMatch(/Beeld/i)
      expect(joinedNl).toMatch(/Zip/i)
      expect(joinedNl).toMatch(/500 MB/i)
    }

    expect(STORAGE_PACKAGES).toHaveLength(2)
    expect(STORAGE_PACKAGES.map((s) => s.id)).toEqual(['storage_1gb', 'storage_1tb'])
    expect(STORAGE_PACKAGES[0].addBytes).toBe(STORAGE_1GB_BYTES)
    expect(STORAGE_PACKAGES[1].addBytes).toBe(STORAGE_1TB_BYTES)
    expect(STORAGE_1GB_BYTES).toBe(1073741824)
    expect(STORAGE_1TB_BYTES).toBe(1099511627776)
  })

  it('builds a clean filename from artist and title tags while preserving format extension', () => {
    const baseTags: TagSet = {
      ...DEFAULT_PROFILE,
      title: 'Midnight Groove',
      subtitle: '',
      track: '1',
      date: '2026',
      originaldate: '',
      releasedate: '',
      lyrics: '',
      artist: 'Jamal Drenthe',
    }
    expect(buildCleanFilename('suno_raw_uuid_123.mp3', baseTags)).toBe(
      'Jamal Drenthe - Midnight Groove.mp3',
    )
    expect(buildCleanFilename('master_bounce.WAV', baseTags)).toBe(
      'Jamal Drenthe - Midnight Groove.wav',
    )
  })

  it('identifies dirty AI/Suno, WOAS, and private/RIFF chunks removed during untagging', () => {
    const items: MetadataItem[] = [
      { container: 'ID3v2.x', id: 'TIT2', label: 'Title', value: 'Clean Song' },
      { container: 'ID3v2.x', id: 'TENC', label: 'Encoded by', value: 'Made with Suno v4' },
      { container: 'ID3v2.x', id: 'WOAS', label: 'Official audio source webpage', value: 'https://suno.com/song/123' },
      { container: 'ID3v2.x', id: 'PRIV', label: 'Private data', value: 'watermark_binary' },
      { container: 'RIFF iXML', id: 'iXML', label: 'iXML metadata', value: '<BWFXML />' },
    ]
    const removed = inspectDirtyTagsRemoved(items)
    expect(removed).toHaveLength(4)
    expect(removed.map((r) => r.id)).toEqual(['TENC', 'WOAS', 'PRIV', 'iXML'])
  })

  it('validates credit card details with Luhn check and returns only masked metadata', () => {
    expect(detectCardBrand('4242 4242 4242 4242')).toBe('Visa')
    expect(detectCardBrand('5555 5555 5555 4444')).toBe('Mastercard')
    expect(isValidLuhn('4242 4242 4242 4242')).toBe(true)
    expect(isValidLuhn('4242 4242 4242 4241')).toBe(false)

    const valid = validateCardInput(
      {
        cardholderName: 'Jamal Drenthe',
        cardNumber: '4242 4242 4242 4242',
        expiry: '12/28',
        cvc: '123',
      },
      new Date('2026-06-01T00:00:00Z'),
    )
    expect(valid.valid).toBe(true)
    if (valid.valid) {
      expect(valid.card).toEqual({
        brand: 'Visa',
        last4: '4242',
        expMonth: 12,
        expYear: 2028,
        cardholderName: 'Jamal Drenthe',
      })
      expect('cardNumber' in valid.card).toBe(false)
      expect('cvc' in valid.card).toBe(false)
    }

    const expired = validateCardInput(
      {
        cardholderName: 'Jamal Drenthe',
        cardNumber: '4242 4242 4242 4242',
        expiry: '01/25',
        cvc: '123',
      },
      new Date('2026-06-01T00:00:00Z'),
    )
    expect(expired).toEqual({ valid: false, errorCode: 'EXPIRED_CARD' })
  })

  it('infers categories, enforces 500 MB storage quota, and aggregates Music/Beeld/Zip usage', () => {
    expect(DEFAULT_STORAGE_QUOTA_BYTES).toBe(500 * 1024 * 1024)
    expect(inferRecordCategory({ format: 'mp3' })).toBe('music')
    expect(inferRecordCategory({ format: 'jpg' })).toBe('beeld')
    expect(inferRecordCategory({ format: 'pdf' })).toBe('beeld')
    expect(inferRecordCategory({ format: 'zip' })).toBe('zip')

    expect(hasStorageRoom(400 * 1024 * 1024, DEFAULT_STORAGE_QUOTA_BYTES, 50 * 1024 * 1024)).toBe(true)
    expect(hasStorageRoom(480 * 1024 * 1024, DEFAULT_STORAGE_QUOTA_BYTES, 25 * 1024 * 1024)).toBe(false)

    const sampleRecords = [
      { format: 'wav', sizeBytes: 1000 },
      { format: 'jpg', sizeBytes: 2500 },
      { format: 'pdf', sizeBytes: 1500 },
      { format: 'zip', sizeBytes: 4000 },
    ] as UntaggedTrackRecord[]

    const stats = computeStorageStatsFromRecords(sampleRecords)
    expect(stats.totalMusicCleaned).toBe(1)
    expect(stats.totalBeeldCleaned).toBe(2)
    expect(stats.totalZipCleaned).toBe(1)
    expect(stats.storageMusicBytes).toBe(1000)
    expect(stats.storageBeeldBytes).toBe(4000)
    expect(stats.storageZipBytes).toBe(4000)
    expect(stats.storageUsedBytes).toBe(9000)
  })

  it('builds Firestore-safe untagged records for Beeld and Zip outputs', () => {
    const mockResult: ProcessResult = {
      bytes: new Uint8Array([1, 2, 3]),
      mimeType: 'image/jpeg',
      outputFilename: 'campaign_clean.jpg',
      before: {
        format: 'jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 5000,
        sha256: 'abc',
        summary: { width: 1200, height: 800 },
        fields: [],
        capabilities: {
          format: 'jpg',
          engineName: 'JPEG Binary Processor',
          lossless: true,
          supportsRead: true,
          supportsEdit: true,
          supportsAdd: true,
          supportsRemove: true,
          notesNl: 'Lossless',
          notesEn: 'Lossless',
        },
        warnings: [],
      },
      after: {
        format: 'jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 3200,
        sha256: 'def',
        summary: { width: 1200, height: 800 },
        fields: [],
        capabilities: {
          format: 'jpg',
          engineName: 'JPEG Binary Processor',
          lossless: true,
          supportsRead: true,
          supportsEdit: true,
          supportsAdd: true,
          supportsRemove: true,
          notesNl: 'Lossless',
          notesEn: 'Lossless',
        },
        warnings: [],
      },
      report: {
        format: 'jpg',
        presetUsed: 'privacy_clean',
        originalSizeBytes: 5000,
        outputSizeBytes: 3200,
        originalSha256: 'abc',
        outputSha256: 'def',
        originalFieldCount: 2,
        outputFieldCount: 1,
        removedCount: 1,
        modifiedCount: 1,
        addedCount: 0,
        preservedCount: 0,
        remainingCount: 0,
        removed: [
          {
            uid: '1',
            container: 'EXIF',
            key: 'GPSLatitude',
            category: 'location',
            before: '52.37',
            status: 'removed',
          },
        ],
        modified: [
          {
            uid: '2',
            container: 'EXIF',
            key: 'Copyright',
            category: 'author',
            before: 'Old',
            after: 'Jamal Drenthe',
            status: 'modified',
          },
        ],
        added: [],
        preserved: [],
        remaining: [],
        contentIntegrityOk: true,
        contentIntegrityDetails: 'JPEG image segments identical',
        warnings: [],
      },
    }

    const record = buildUniversalUntaggedRecord({
      id: 'asset-1',
      uid: 'user-1',
      originalFilename: 'campaign_raw.jpg',
      result: mockResult,
      storageResult: { storageProvider: 'firebase', storageKey: 'users/user-1/untagged/asset-1/campaign_clean.jpg' },
      createdAt: '2026-12-06T12:00:00Z',
    })

    expect(record.category).toBe('beeld')
    expect(record.sizeBytes).toBe(3200)
    expect(record.removedDirtyTagsCount).toBe(1)
    expect(record.writtenTags.Copyright).toBe('Jamal Drenthe')
    expect(record.duration).toBeUndefined()
  })

  it('strips unexpected legacy keys and clamps oversized fields in sanitizeProfileForFirestore', () => {
    const dirty = {
      ...DEFAULT_PROFILE,
      artist: 'Valid Artist',
      title: 'Unexpected TagSet Key',
      cover: null,
      credits: 999,
      disc: '1'.repeat(80),
      comment: 'x'.repeat(700),
      unknownLegacyField: 'bad',
    }
    const clean = sanitizeProfileForFirestore(dirty)
    expect(Object.keys(clean).sort()).toEqual(Object.keys(DEFAULT_PROFILE).sort())
    expect(clean.artist).toBe('Valid Artist')
    expect(clean.disc).toHaveLength(40)
    expect(clean.comment).toHaveLength(500)
    expect('title' in clean).toBe(false)
    expect('cover' in clean).toBe(false)
    expect('credits' in clean).toBe(false)
    expect('unknownLegacyField' in clean).toBe(false)
  })
})
