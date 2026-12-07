import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowDownToLine,
  AudioLines,
  Calendar,
  Check,
  ChevronDown,
  Cloud,
  Eye,
  FileAudio2,
  FileImage,
  FileText,
  Film,
  FolderArchive,
  HardDrive,
  Music2,
  Pause,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import type { User } from 'firebase/auth'
import { zipSync } from 'fflate'
import { formatDuration } from './lib/untag'
import {
  DEFAULT_STORAGE_QUOTA_BYTES,
  computeStorageStatsFromRecords,
  deleteUntaggedTrack,
  downloadCleanedAssetBlob,
  inferRecordCategory,
  type AccountStorageStats,
  type UntaggedCategory,
  type UntaggedTrackRecord,
} from './lib/untag/account'
import { fieldName, metadataLabel, type Language } from './translations'
import {
  CollapsePanel,
  SonicWaveBars,
  snappySpring,
  studioSpring,
} from './components/MotionPrimitives'

interface UntaggedLibraryViewProps {
  user: User
  tracks: UntaggedTrackRecord[]
  storageStats?: AccountStorageStats
  language: Language
  onTracksChanged: (deletedId?: string, nextStorage?: AccountStorageStats) => void
  onGoToStudio: () => void
  onUpgradeStorage?: () => void
  onToast: (msg: string) => void
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }
  if (bytes >= 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`
  }
  return `${Math.max(0, bytes)} B`
}

function formatDate(iso: string, isNl: boolean): string {
  try {
    return new Date(iso).toLocaleDateString(isNl ? 'nl-NL' : 'en-US', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return iso
  }
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1200)
}

function categoryIcon(record: UntaggedTrackRecord) {
  const cat = inferRecordCategory(record)
  if (cat === 'zip') return FolderArchive
  if (cat === 'music') return Music2
  if (record.format === 'pdf') return FileText
  if (record.format === 'mp4') return Film
  return FileImage
}

function supportsVisualPreview(record: UntaggedTrackRecord): boolean {
  return (
    record.format === 'jpg' ||
    record.format === 'jpeg' ||
    record.format === 'png' ||
    record.format === 'mp4'
  )
}

export function UntaggedLibraryView({
  user,
  tracks,
  storageStats,
  language,
  onTracksChanged,
  onGoToStudio,
  onUpgradeStorage,
  onToast,
}: UntaggedLibraryViewProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<'all' | UntaggedCategory>('all')
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({})
  const [playingTrackId, setPlayingTrackId] = useState<string | null>(null)
  const [previewOpenIds, setPreviewOpenIds] = useState<Record<string, boolean>>({})
  const [assetUrls, setAssetUrls] = useState<Record<string, string>>({})
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [zipBusy, setZipBusy] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const audioRefs = useRef<Record<string, HTMLAudioElement | null>>({})
  const assetUrlsRef = useRef<Record<string, string>>({})
  assetUrlsRef.current = assetUrls
  const isNl = language === 'nl'

  useEffect(() => {
    return () => {
      Object.values(assetUrlsRef.current).forEach((url) => URL.revokeObjectURL(url))
    }
  }, [])

  const effectiveStorage = useMemo(() => {
    const computed = computeStorageStatsFromRecords(
      tracks,
      storageStats?.storageQuotaBytes || DEFAULT_STORAGE_QUOTA_BYTES,
    )
    if (!storageStats) return computed
    if (tracks.length > 0 && storageStats.storageUsedBytes === 0 && computed.storageUsedBytes > 0) {
      return computed
    }
    return storageStats
  }, [storageStats, tracks])

  const quotaBytes = effectiveStorage.storageQuotaBytes || DEFAULT_STORAGE_QUOTA_BYTES
  const freeBytes = Math.max(0, quotaBytes - effectiveStorage.storageUsedBytes)
  const musicPct = Math.min(100, (effectiveStorage.storageMusicBytes / quotaBytes) * 100)
  const beeldPct = Math.min(100 - musicPct, (effectiveStorage.storageBeeldBytes / quotaBytes) * 100)
  const zipPct = Math.min(
    100 - musicPct - beeldPct,
    (effectiveStorage.storageZipBytes / quotaBytes) * 100,
  )
  const totalUsedPct = Math.min(100, Math.round((effectiveStorage.storageUsedBytes / quotaBytes) * 100))

  const categoryCounts = useMemo(() => {
    let music = 0
    let beeld = 0
    let zip = 0
    for (const item of tracks) {
      const cat = inferRecordCategory(item)
      if (cat === 'music') music += 1
      else if (cat === 'zip') zip += 1
      else beeld += 1
    }
    return { all: tracks.length, music, beeld, zip }
  }, [tracks])

  const filteredTracks = tracks.filter((track) => {
    const cat = inferRecordCategory(track)
    if (categoryFilter !== 'all' && cat !== categoryFilter) return false
    if (!searchQuery.trim()) return true
    const q = searchQuery.toLowerCase()
    return (
      track.title.toLowerCase().includes(q) ||
      (track.artist || '').toLowerCase().includes(q) ||
      track.cleanFilename.toLowerCase().includes(q) ||
      track.originalFilename.toLowerCase().includes(q) ||
      (track.genre || '').toLowerCase().includes(q) ||
      (track.displayKey || '').toLowerCase().includes(q) ||
      track.format.toLowerCase().includes(q) ||
      (track.presetUsed || '').toLowerCase().includes(q) ||
      cat.includes(q)
    )
  })

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const ensureAssetObjectUrl = useCallback(
    async (track: UntaggedTrackRecord): Promise<string> => {
      if (assetUrls[track.id]) return assetUrls[track.id]
      setLoadingPreviewId(track.id)
      try {
        const blob = await downloadCleanedAssetBlob(user, track)
        const url = URL.createObjectURL(blob)
        setAssetUrls((prev) => ({ ...prev, [track.id]: url }))
        return url
      } finally {
        setLoadingPreviewId(null)
      }
    },
    [assetUrls, user],
  )

  const handleTogglePlay = async (track: UntaggedTrackRecord) => {
    try {
      const currentEl = audioRefs.current[track.id]
      if (playingTrackId === track.id && currentEl && !currentEl.paused) {
        currentEl.pause()
        setPlayingTrackId(null)
        return
      }

      if (playingTrackId && audioRefs.current[playingTrackId]) {
        audioRefs.current[playingTrackId]?.pause()
      }

      const url = await ensureAssetObjectUrl(track)
      setPlayingTrackId(track.id)
      window.setTimeout(() => {
        const el = audioRefs.current[track.id]
        if (el) {
          if (el.src !== url) el.src = url
          void el.play()
        }
      }, 45)
    } catch {
      onToast(
        isNl
          ? 'Kon audiobestand niet laden voor preview.'
          : 'Could not load audio file for preview.',
      )
    }
  }

  const handleToggleVisualPreview = async (track: UntaggedTrackRecord) => {
    if (previewOpenIds[track.id]) {
      setPreviewOpenIds((prev) => ({ ...prev, [track.id]: false }))
      return
    }
    try {
      await ensureAssetObjectUrl(track)
      setPreviewOpenIds((prev) => ({ ...prev, [track.id]: true }))
    } catch {
      onToast(
        isNl
          ? 'Kon opgeschoond bestand niet laden voor preview.'
          : 'Could not load cleaned file for preview.',
      )
    }
  }

  const handleDownloadTrack = async (track: UntaggedTrackRecord) => {
    setDownloadingId(track.id)
    try {
      const blob = await downloadCleanedAssetBlob(user, track)
      triggerDownload(blob, track.cleanFilename)
      onToast(isNl ? `${track.cleanFilename} gedownload` : `Downloaded ${track.cleanFilename}`)
    } catch {
      onToast(isNl ? 'Downloaden mislukt.' : 'Download failed.')
    } finally {
      setDownloadingId(null)
    }
  }

  const handleDownloadZip = async () => {
    const selectedList = filteredTracks.filter((t) => selectedIds[t.id])
    const targets = selectedList.length > 0 ? selectedList : filteredTracks
    if (targets.length === 0) return

    setZipBusy(true)
    try {
      const files: Record<string, Uint8Array> = {}
      for (const track of targets) {
        try {
          const blob = await downloadCleanedAssetBlob(user, track)
          const duplicate = targets.filter((c) => c.cleanFilename === track.cleanFilename).length > 1
          const ext = track.cleanFilename.match(/(\.[^.]+)$/)?.[1] ?? `.${track.format}`
          const base = track.cleanFilename.replace(/(\.[^.]+)$/, '')
          const name = duplicate ? `${base}_${track.id.slice(0, 6)}${ext}` : track.cleanFilename
          files[name] = new Uint8Array(await blob.arrayBuffer())
        } catch {
          // Skip asset if blob unavailable
        }
      }
      if (Object.keys(files).length > 0) {
        triggerDownload(new Blob([zipSync(files)]), 'untagged_library.zip')
        onToast(
          isNl
            ? `${Object.keys(files).length} bestand(en) geëxporteerd als ZIP`
            : `Exported ${Object.keys(files).length} item(s) as ZIP`,
        )
      }
    } finally {
      setZipBusy(false)
    }
  }

  const handleDeleteTrack = async (track: UntaggedTrackRecord) => {
    setDeletingId(track.id)
    try {
      const nextStorage = await deleteUntaggedTrack(user, track)
      onTracksChanged(track.id, nextStorage)
      onToast(
        isNl
          ? 'Bestand verwijderd en accountopslag vrijgemaakt'
          : 'Item deleted and account storage freed',
      )
    } catch {
      onToast(isNl ? 'Verwijderen mislukt' : 'Delete failed')
    } finally {
      setDeletingId(null)
    }
  }

  const selectedCount = filteredTracks.filter((t) => selectedIds[t.id]).length

  return (
    <motion.section
      className="dashboard-section"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={studioSpring}
    >
      <div className="dashboard-page-header">
        <div>
          <div className="section-eyebrow">
            {isNl ? 'PERSOONLIJK CLOUD ARCHIEF' : 'PERSONAL CLOUD ARCHIVE'}
          </div>
          <h2>
            {isNl ? 'Untagged Bibliotheek' : 'Untagged Library'}{' '}
            <span className="count-pill">{tracks.length}</span>
          </h2>
          <p className="dashboard-page-subtitle">
            {isNl
              ? 'Al jouw bewerkte Music, Beeld en Zip bestanden inclusief voor en na auditrapporten, previews en originele metadata.'
              : 'All your edited Music, Beeld, and Zip assets including before and after audit reports, previews, and preserved vault copies.'}
          </p>
        </div>

        <div className="batch-actions">
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            className="soft-button"
            onClick={onGoToStudio}
          >
            <Plus size={15} />
            <span>{isNl ? 'Nieuw bestand opschonen' : 'Clean new file'}</span>
          </motion.button>
          {filteredTracks.length > 0 && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              className="primary-button zip-button"
              onClick={() => void handleDownloadZip()}
              disabled={zipBusy}
            >
              {zipBusy ? <span className="spinner" /> : <FolderArchive size={16} />}
              <span>
                {selectedCount > 0
                  ? `ZIP (${selectedCount})`
                  : isNl
                    ? 'Alles als ZIP'
                    : 'All as ZIP'}
              </span>
            </motion.button>
          )}
        </div>
      </div>

      {/* Account Storage Quota Meter for Music, Beeld & Zip */}
      <div className="library-storage-card">
        <div className="library-storage-head">
          <div className="library-storage-title">
            <div className="library-storage-icon">
              <HardDrive size={17} />
            </div>
            <div>
              <div className="section-eyebrow">
                {isNl ? 'ACCOUNTOPSLAG (500 MB INBEGREPEN)' : 'ACCOUNT STORAGE (500 MB INCLUDED)'}
              </div>
              <h3>
                {formatBytes(effectiveStorage.storageUsedBytes)}{' '}
                <span className="library-storage-of">
                  {isNl ? 'van' : 'of'} {formatBytes(quotaBytes)} {isNl ? 'gebruikt' : 'used'}
                </span>
              </h3>
            </div>
          </div>

          <div className="library-storage-free tabular-nums">
            <span>
              {totalUsedPct}% · {formatBytes(freeBytes)} {isNl ? 'vrij' : 'free'}
            </span>
            {onUpgradeStorage && (
              <button
                type="button"
                className="soft-button library-upgrade-storage-btn"
                onClick={onUpgradeStorage}
              >
                <Plus size={13} />
                <span>{isNl ? 'Opslag uitbreiden (+1 GB / +1 TB)' : 'Upgrade (+1 GB / +1 TB)'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="library-storage-bar" role="progressbar" aria-valuenow={totalUsedPct} aria-valuemin={0} aria-valuemax={100}>
          {musicPct > 0 && (
            <div
              className="library-storage-seg is-music"
              style={{ width: `${Math.max(1.5, musicPct)}%` }}
              title={`Music: ${formatBytes(effectiveStorage.storageMusicBytes)}`}
            />
          )}
          {beeldPct > 0 && (
            <div
              className="library-storage-seg is-beeld"
              style={{ width: `${Math.max(1.5, beeldPct)}%` }}
              title={`Beeld: ${formatBytes(effectiveStorage.storageBeeldBytes)}`}
            />
          )}
          {zipPct > 0 && (
            <div
              className="library-storage-seg is-zip"
              style={{ width: `${Math.max(1.5, zipPct)}%` }}
              title={`Zip: ${formatBytes(effectiveStorage.storageZipBytes)}`}
            />
          )}
        </div>

        <div className="library-storage-legend tabular-nums">
          <span className="library-legend-item">
            <span className="library-legend-dot is-music" />
            <span>
              Music ({categoryCounts.music}) · {formatBytes(effectiveStorage.storageMusicBytes)}
            </span>
          </span>
          <span className="library-legend-item">
            <span className="library-legend-dot is-beeld" />
            <span>
              Beeld ({categoryCounts.beeld}) · {formatBytes(effectiveStorage.storageBeeldBytes)}
            </span>
          </span>
          <span className="library-legend-item">
            <span className="library-legend-dot is-zip" />
            <span>
              Zip ({categoryCounts.zip}) · {formatBytes(effectiveStorage.storageZipBytes)}
            </span>
          </span>
        </div>
      </div>

      {/* Filter & Search Bar with Category Tabs */}
      {tracks.length > 0 && (
        <div className="library-toolbar">
          <div className="library-search">
            <Search size={15} className="library-search-icon" />
            <input
              type="text"
              placeholder={
                isNl
                  ? 'Zoek op bestandsnaam, titel, formaat, preset, BPM of toonsoort...'
                  : 'Search filename, title, format, preset, BPM, or key...'
              }
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="library-filter-pills library-filter-pills-4" role="tablist">
            {(
              [
                { id: 'all', label: isNl ? 'Alle' : 'All', count: categoryCounts.all },
                { id: 'music', label: 'Music', count: categoryCounts.music },
                { id: 'beeld', label: 'Beeld', count: categoryCounts.beeld },
                { id: 'zip', label: 'Zip', count: categoryCounts.zip },
              ] as const
            ).map((tab) => {
              const active = categoryFilter === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`library-filter-pill ${active ? 'active' : ''}`}
                  onClick={() => setCategoryFilter(tab.id)}
                >
                  {active && (
                    <motion.span
                      layoutId="libraryFilterPill"
                      className="library-filter-pill-bg"
                      transition={snappySpring}
                    />
                  )}
                  <span className="library-filter-pill-text">
                    {tab.label} ({tab.count})
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {filteredTracks.length === 0 ? (
        <motion.div
          className="library-empty-card"
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={studioSpring}
        >
          <div className="upload-icon">
            <FileAudio2 size={24} />
          </div>
          <h3>
            {tracks.length === 0
              ? isNl
                ? 'Nog geen bewerkte bestanden in jouw bibliotheek'
                : 'No cleaned assets in your library yet'
              : isNl
                ? 'Geen bestanden gevonden voor dit filter'
                : 'No assets found matching this filter'}
          </h3>
          <p>
            {tracks.length === 0
              ? isNl
                ? 'Ga naar de Studio om MP3, WAV, JPG, PNG, PDF, MP4 of ZIP bestanden op te schonen. Elk verwerkt bestand en het auditrapport worden hier bewaard.'
                : 'Open the Studio to clean MP3, WAV, JPG, PNG, PDF, MP4, or ZIP files. Every processed item and its audit report will be archived here.'
              : isNl
                ? 'Pas je zoekopdracht of categoriefilter aan om al jouw bewerkte bestanden te bekijken.'
                : 'Adjust your search query or category filter to view your edited items.'}
          </p>
          {tracks.length === 0 && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              className="primary-button"
              style={{ marginTop: '16px' }}
              onClick={onGoToStudio}
            >
              <Plus size={16} />
              <span>{isNl ? 'Open Studio' : 'Open Studio'}</span>
            </motion.button>
          )}
        </motion.div>
      ) : (
        <div className="untagged-list">
          <AnimatePresence initial={false}>
            {filteredTracks.map((track) => {
              const cat = inferRecordCategory(track)
              const Icon = categoryIcon(track)
              const isExpanded = Boolean(expandedIds[track.id])
              const isSelected = Boolean(selectedIds[track.id])
              const isPlaying = playingTrackId === track.id
              const isPreviewOpen = Boolean(previewOpenIds[track.id])
              const isLoadingPreview = loadingPreviewId === track.id
              const writtenEntries = Object.entries(track.writtenTags || {}).filter(([, val]) =>
                Boolean(val),
              )
              const canVisualPreview = supportsVisualPreview(track)

              return (
                <motion.article
                  layout="position"
                  key={track.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.97 }}
                  transition={studioSpring}
                  className={`file-card untagged-card ${isSelected ? 'is-selected' : ''}`}
                >
                  <div className="untagged-card-header">
                    <div className="untagged-card-main">
                      <input
                        type="checkbox"
                        className="track-checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelect(track.id)}
                        aria-label={`Select ${track.title || track.cleanFilename}`}
                      />

                      {cat === 'music' ? (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.92 }}
                          className={`play-preview-btn ${isPlaying ? 'is-playing' : ''}`}
                          onClick={() => void handleTogglePlay(track)}
                          title={isNl ? 'Beluister opgeschoonde audio' : 'Preview cleaned audio'}
                        >
                          {isLoadingPreview ? (
                            <span className="spinner" />
                          ) : isPlaying ? (
                            <Pause size={16} />
                          ) : (
                            <Play size={16} />
                          )}
                        </motion.button>
                      ) : canVisualPreview ? (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.92 }}
                          className={`play-preview-btn ${isPreviewOpen ? 'is-playing' : ''}`}
                          onClick={() => void handleToggleVisualPreview(track)}
                          title={isNl ? 'Bekijk opgeschoond bestand' : 'Preview cleaned file'}
                        >
                          {isLoadingPreview ? (
                            <span className="spinner" />
                          ) : isPreviewOpen ? (
                            <Eye size={16} />
                          ) : (
                            <Icon size={17} />
                          )}
                        </motion.button>
                      ) : (
                        <div className="file-icon library-static-icon">
                          <Icon size={17} />
                        </div>
                      )}

                      <div className="file-title-block">
                        <div className="untagged-title-row">
                          <h3 title={track.title || track.cleanFilename}>
                            {track.title || track.cleanFilename}
                          </h3>
                          <span className={`library-cat-badge is-${cat}`}>
                            {cat === 'music' ? 'Music' : cat === 'beeld' ? 'Beeld' : 'Zip'}
                          </span>
                          {cat === 'music' && (
                            <span className="artist-badge">{track.artist || 'Jamal Drenthe'}</span>
                          )}
                          {cat !== 'music' && track.presetUsed && (
                            <span className="artist-badge">{track.presetUsed}</span>
                          )}
                          {isPlaying && <SonicWaveBars bars={4} />}
                        </div>

                        <div className="file-meta tabular-nums">
                          <span className="format-chip">{track.format.toUpperCase()}</span>
                          <span>{formatBytes(track.sizeBytes)}</span>
                          {cat === 'music' && track.duration ? (
                            <span>{formatDuration(track.duration)}</span>
                          ) : null}
                          {track.bpm && (
                            <span className="analysis-pill">
                              <b>{track.bpm}</b> BPM
                            </span>
                          )}
                          {(track.displayKey || track.initialkey) && (
                            <span className="analysis-pill">
                              {track.displayKey || track.initialkey}
                            </span>
                          )}
                          {track.summary?.width && track.summary?.height && (
                            <span>
                              {track.summary.width} × {track.summary.height} px
                            </span>
                          )}
                          {track.summary?.pageCount !== undefined && (
                            <span>
                              {track.summary.pageCount} {isNl ? 'pagina’s' : 'pages'}
                            </span>
                          )}
                          {track.summary?.trackCount !== undefined && (
                            <span>
                              {track.summary.trackCount} tracks · {track.summary.durationSec ?? 0}s
                            </span>
                          )}
                          {track.summary?.entryCount !== undefined && (
                            <span>
                              {track.summary.entryCount} items
                              {track.summary.junkEntryCount
                                ? ` · ${track.summary.junkEntryCount} OS rommel gewist`
                                : ''}
                            </span>
                          )}
                          <span className="inline-clean-hint" style={{ marginLeft: 0 }}>
                            <ShieldCheck size={10} />
                            {track.removedDirtyTagsCount}{' '}
                            {isNl ? 'velden gewist' : 'fields stripped'}
                          </span>
                          <span className="meta-date-inline">
                            <Calendar size={10} />
                            {formatDate(track.createdAt, isNl)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="untagged-card-actions">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        className="soft-button untagged-action-btn"
                        onClick={() => toggleExpand(track.id)}
                      >
                        <span>{isNl ? 'Details' : 'Details'}</span>
                        <motion.span
                          animate={{ rotate: isExpanded ? 180 : 0 }}
                          transition={snappySpring}
                          style={{ display: 'inline-flex' }}
                        >
                          <ChevronDown size={14} />
                        </motion.span>
                      </motion.button>

                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        className="primary-button untagged-action-btn"
                        onClick={() => void handleDownloadTrack(track)}
                        disabled={downloadingId === track.id}
                      >
                        {downloadingId === track.id ? (
                          <span className="spinner" />
                        ) : (
                          <ArrowDownToLine size={14} />
                        )}
                        <span>Download</span>
                      </motion.button>

                      <button
                        type="button"
                        className="remove-file"
                        onClick={() => void handleDeleteTrack(track)}
                        disabled={deletingId === track.id}
                        title={isNl ? 'Verwijder uit bibliotheek' : 'Remove from library'}
                      >
                        {deletingId === track.id ? (
                          <span className="spinner" />
                        ) : (
                          <Trash2 size={15} />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Built-in Audio Preview Player */}
                  {cat === 'music' && (
                    <CollapsePanel isOpen={Boolean(isPlaying || assetUrls[track.id])}>
                      <div className="library-audio-player-bar">
                        <div className="player-label">
                          <Music2 size={13} className="text-mint" />
                          <span>{track.cleanFilename}</span>
                        </div>
                        <audio
                          ref={(el) => {
                            audioRefs.current[track.id] = el
                          }}
                          src={assetUrls[track.id]}
                          controls
                          onPlay={() => setPlayingTrackId(track.id)}
                          onPause={() => {
                            if (playingTrackId === track.id) setPlayingTrackId(null)
                          }}
                          onEnded={() => {
                            if (playingTrackId === track.id) setPlayingTrackId(null)
                          }}
                          className="native-audio-element"
                        />
                      </div>
                    </CollapsePanel>
                  )}

                  {/* Built-in Beeld Image/Video Preview */}
                  {canVisualPreview && (
                    <CollapsePanel isOpen={Boolean(isPreviewOpen && assetUrls[track.id])}>
                      <div className="library-media-preview-bar">
                        {track.format === 'mp4' ? (
                          <video
                            src={assetUrls[track.id]}
                            controls
                            className="library-media-video"
                          />
                        ) : (
                          <img
                            src={assetUrls[track.id]}
                            alt={track.cleanFilename}
                            className="library-media-img"
                          />
                        )}
                      </div>
                    </CollapsePanel>
                  )}

                  {/* Expandable Metadata & File Details Panel */}
                  <CollapsePanel isOpen={isExpanded}>
                    <div className="untagged-details-panel">
                      <div className="details-summary-grid">
                        <div className="detail-box">
                          <span className="detail-label">
                            {isNl ? 'Originele bestandsnaam' : 'Original filename'}
                          </span>
                          <code>{track.originalFilename}</code>
                        </div>
                        <div className="detail-box">
                          <span className="detail-label">
                            {isNl ? 'Schone bestandsnaam' : 'Clean filename'}
                          </span>
                          <code className="text-mint">{track.cleanFilename}</code>
                        </div>

                        {cat === 'music' ? (
                          <div className="detail-box">
                            <span className="detail-label">
                              {isNl ? 'BPM & Toonsoort' : 'BPM & Musical Key'}
                            </span>
                            <strong>
                              {track.bpm ? `${track.bpm} BPM` : isNl ? 'Onbekend' : 'N/A'} •{' '}
                              {track.displayKey || track.initialkey || (isNl ? 'Onbekend' : 'N/A')}
                              {track.camelotKey && !track.displayKey?.includes(track.camelotKey)
                                ? ` (${track.camelotKey})`
                                : ''}
                            </strong>
                          </div>
                        ) : (
                          <div className="detail-box">
                            <span className="detail-label">
                              {isNl ? 'Preset & Controlehash' : 'Preset & Output SHA256'}
                            </span>
                            <strong>
                              {track.presetUsed || 'clean'}
                              {track.outputSha256 ? ` · ${track.outputSha256.slice(0, 12)}` : ''}
                            </strong>
                          </div>
                        )}

                        <div className="detail-box">
                          <span className="detail-label">
                            {isNl ? 'Formaat & Opslag' : 'Format & Storage'}
                          </span>
                          <strong>
                            {track.format.toUpperCase()} • {formatBytes(track.sizeBytes)} •{' '}
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                color: 'var(--mint)',
                              }}
                            >
                              <Cloud size={11} />
                              {track.storageProvider === 'r2'
                                ? 'Cloudflare R2 Vault'
                                : track.storageProvider === 'firebase'
                                  ? 'Firebase Cloud Storage'
                                  : 'Browser Vault'}
                            </span>
                          </strong>
                        </div>
                      </div>

                      {track.contentIntegrityDetails && (
                        <div className="universal-integrity-row" style={{ marginTop: 0 }}>
                          <Check size={14} className="text-mint" />
                          <span>{track.contentIntegrityDetails}</span>
                        </div>
                      )}

                      {track.removedDirtyTags && track.removedDirtyTags.length > 0 && (
                        <div className="details-subblock">
                          <h5>
                            <ShieldCheck size={14} className="text-mint" />
                            <span>
                              {isNl
                                ? `Verwijderde metadata (${track.removedDirtyTags.length})`
                                : `Removed metadata (${track.removedDirtyTags.length})`}
                            </span>
                          </h5>
                          <div className="result-tags">
                            {track.removedDirtyTags.map((dirty, idx) => (
                              <span key={`${dirty.id}-${idx}`} className="result-tag dirty-removed-tag">
                                <b>
                                  {dirty.container} · {dirty.id}
                                </b>
                                <span>
                                  {metadataLabel(language, dirty.label)}: {dirty.value}
                                </span>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {cat === 'music' && writtenEntries.length > 0 && (
                        <div className="details-subblock">
                          <h5>
                            <AudioLines size={14} className="text-mint" />
                            <span>
                              {isNl
                                ? `Geschreven schone ID3v2.4 / RIFF metadata (${writtenEntries.length})`
                                : `Written clean ID3v2.4 / RIFF metadata (${writtenEntries.length})`}
                            </span>
                          </h5>
                          <div className="written-tags-grid">
                            {writtenEntries.map(([key, val]) => (
                              <div key={key} className="written-tag-cell">
                                <span className="written-tag-key">{fieldName(language, key)}</span>
                                <span className="written-tag-val">{val}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {cat !== 'music' && writtenEntries.length > 0 && (
                        <div className="details-subblock">
                          <h5>
                            <Check size={14} className="text-mint" />
                            <span>
                              {isNl
                                ? `Aangepaste en toegevoegde velden (${writtenEntries.length})`
                                : `Edited and added fields (${writtenEntries.length})`}
                            </span>
                          </h5>
                          <div className="written-tags-grid">
                            {writtenEntries.map(([key, val]) => (
                              <div key={key} className="written-tag-cell">
                                <span className="written-tag-key">{key}</span>
                                <span className="written-tag-val">{val}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {track.nestedReports && track.nestedReports.length > 0 && (
                        <div className="details-subblock">
                          <h5>
                            <FolderArchive size={14} className="text-mint" />
                            <span>
                              {isNl
                                ? `Archiefonderdelen (${track.nestedReports.length})`
                                : `Archive entries (${track.nestedReports.length})`}
                            </span>
                          </h5>
                          <div className="universal-nested-list" style={{ marginTop: 0 }}>
                            {track.nestedReports.map((item, idx) => (
                              <div key={`${item.path}-${idx}`} className="universal-nested-row">
                                <code className="universal-nested-path">{item.path}</code>
                                <span className="universal-nested-status">
                                  {item.status}
                                  {item.removedCount ? ` (${item.removedCount} gewist)` : ''}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {track.remainingTags && track.remainingTags.length > 0 && (
                        <div className="details-subblock">
                          <h5>
                            <Check size={14} className="text-mint" />
                            <span>
                              {isNl
                                ? `Behouden metadata (${track.remainingTags.length})`
                                : `Remaining metadata (${track.remainingTags.length})`}
                            </span>
                          </h5>
                          <div className="result-tags">
                            {track.remainingTags.map((item, idx) => (
                              <span className="result-tag" key={`${item.key}-${idx}`}>
                                <b>
                                  {item.container} · {item.key}
                                </b>
                                <span>
                                  {item.after.length > 65 ? `${item.after.slice(0, 65)}...` : item.after}
                                </span>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {track.resultItems && track.resultItems.length > 0 && (
                        <div className="details-subblock">
                          <h5>
                            <Check size={14} className="text-mint" />
                            <span>
                              {isNl
                                ? `Bitperfect geverifieerde container frames (${track.resultItems.length})`
                                : `Bit-perfect verified container frames (${track.resultItems.length})`}
                            </span>
                          </h5>
                          <div className="result-tags">
                            {track.resultItems.map((item, index) => (
                              <span className="result-tag" key={`${item.id}-${index}`}>
                                <b>{item.id}</b>
                                <span>
                                  {item.value.length > 65
                                    ? `${item.value.slice(0, 65)}...`
                                    : item.value}
                                </span>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </CollapsePanel>
                </motion.article>
              )
            })}
          </AnimatePresence>
        </div>
      )}
    </motion.section>
  )
}
