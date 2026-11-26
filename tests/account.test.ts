import { describe, expect, it } from 'vitest'
import {
  CREDIT_PACKAGES,
  buildCleanFilename,
  inspectDirtyTagsRemoved,
} from '../src/lib/untag/account'
import { DEFAULT_PROFILE, type MetadataItem, type TagSet } from '../src/lib/untag'

describe('Phase 2 Account, Untagged Library & Credits helpers', () => {
  it('defines three credit packages: Starter (10), Producer (50), Studio (200)', () => {
    expect(CREDIT_PACKAGES).toHaveLength(3)
    expect(CREDIT_PACKAGES.map((p) => p.credits)).toEqual([10, 50, 200])
    expect(CREDIT_PACKAGES.map((p) => p.id)).toEqual(['starter', 'producer', 'studio'])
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
})
