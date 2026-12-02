import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowDownToLine,
  AudioLines,
  Calendar,
  Check,
  ChevronDown,
  Cloud,
  FileAudio2,
  FolderArchive,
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
  deleteUntaggedTrack,
  downloadCleanedAudioBlob,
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
  language: Language
  onTracksChanged: () => void
  onGoToStudio: () => void
  onToast: (msg: string) => void
}

function formatBytes(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`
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

export function UntaggedLibraryView({
  user,
  tracks,
  language,
  onTracksChanged,
  onGoToStudio,
  onToast,
}: UntaggedLibraryViewProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [formatFilter, setFormatFilter] = useState<'all' | 'mp3' | 'wav'>('all')
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({})
  const [playingTrackId, setPlayingTrackId] = useState<string | null>(null)
  const [audioUrls, setAudioUrls] = useState<Record<string, string>>({})
  const [loadingAudioId, setLoadingAudioId] = useState<string | null>(null)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [zipBusy, setZipBusy] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const audioRefs = useRef<Record<string, HTMLAudioElement | null>>({})
  const isNl = language === 'nl'

  useEffect(() => {
    return () => {
      Object.values(audioUrls).forEach((url) => URL.revokeObjectURL(url))
    }
  }, [audioUrls])

  const filteredTracks = tracks.filter((track) => {
    if (formatFilter !== 'all' && track.format !== formatFilter) return false
    if (!searchQuery.trim()) return true
    const q = searchQuery.toLowerCase()
    return (
      track.title.toLowerCase().includes(q) ||
      track.artist.toLowerCase().includes(q) ||
      track.cleanFilename.toLowerCase().includes(q) ||
      track.originalFilename.toLowerCase().includes(q) ||
      (track.genre || '').toLowerCase().includes(q) ||
      (track.displayKey || '').toLowerCase().includes(q)
    )
  })

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const ensureAudioObjectUrl = useCallback(
    async (track: UntaggedTrackRecord): Promise<string> => {
      if (audioUrls[track.id]) return audioUrls[track.id]
      setLoadingAudioId(track.id)
      try {
        const blob = await downloadCleanedAudioBlob(user, track)
        const url = URL.createObjectURL(blob)
        setAudioUrls((prev) => ({ ...prev, [track.id]: url }))
        return url
      } finally {
        setLoadingAudioId(null)
      }
    },
    [audioUrls, user],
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

      const url = await ensureAudioObjectUrl(track)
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

  const handleDownloadTrack = async (track: UntaggedTrackRecord) => {
    setDownloadingId(track.id)
    try {
      const blob = await downloadCleanedAudioBlob(user, track)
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
          const blob = await downloadCleanedAudioBlob(user, track)
          const duplicate = targets.filter((c) => c.cleanFilename === track.cleanFilename).length > 1
          const ext = track.cleanFilename.match(/(\.[^.]+)$/)?.[1] ?? `.${track.format}`
          const base = track.cleanFilename.replace(/(\.[^.]+)$/, '')
          const name = duplicate ? `${base}-${track.id.slice(0, 6)}${ext}` : track.cleanFilename
          files[name] = new Uint8Array(await blob.arrayBuffer())
        } catch {
          // Skip track if blob unavailable
        }
      }
      if (Object.keys(files).length > 0) {
        triggerDownload(new Blob([zipSync(files)]), 'untagged-library.zip')
        onToast(
          isNl
            ? `${Object.keys(files).length} track(s) geëxporteerd als ZIP`
            : `Exported ${Object.keys(files).length} track(s) as ZIP`,
        )
      }
    } finally {
      setZipBusy(false)
    }
  }

  const handleDeleteTrack = async (track: UntaggedTrackRecord) => {
    setDeletingId(track.id)
    try {
      await deleteUntaggedTrack(user, track)
      onTracksChanged()
      onToast(isNl ? 'Track verwijderd uit bibliotheek' : 'Track removed from library')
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
              ? 'Al jouw bit-perfect opgeschoonde MP3- en WAV-tracks, inclusief BPM & Key analyse en geschreven ID3v2.4 / RIFF metadata.'
              : 'All your bit-perfect cleaned MP3 and WAV tracks, including BPM & Key analysis and written ID3v2.4 / RIFF metadata.'}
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
            <span>{isNl ? 'Nieuwe track' : 'New track'}</span>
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
                  ? isNl
                    ? `ZIP (${selectedCount})`
                    : `ZIP (${selectedCount})`
                  : isNl
                    ? 'Alles als ZIP'
                    : 'All as ZIP'}
              </span>
            </motion.button>
          )}
        </div>
      </div>

      {/* Filter & Search Bar with Shared Layout Filter Pill */}
      {tracks.length > 0 && (
        <div className="library-toolbar">
          <div className="library-search">
            <Search size={15} className="library-search-icon" />
            <input
              type="text"
              placeholder={
                isNl
                  ? 'Zoek op titel, artiest, bestandsnaam, BPM of toonsoort...'
                  : 'Search by title, artist, filename, BPM, or key...'
              }
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="library-filter-pills" role="tablist">
            {(['all', 'mp3', 'wav'] as const).map((fmt) => {
              const active = formatFilter === fmt
              return (
                <button
                  key={fmt}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`library-filter-pill ${active ? 'active' : ''}`}
                  onClick={() => setFormatFilter(fmt)}
                >
                  {active && (
                    <motion.span
                      layoutId="libraryFilterPill"
                      className="library-filter-pill-bg"
                      transition={snappySpring}
                    />
                  )}
                  <span className="library-filter-pill-text">
                    {fmt === 'all' ? (isNl ? 'Alle' : 'All') : fmt.toUpperCase()}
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
                ? 'Nog geen ge-untaggede tracks in jouw bibliotheek'
                : 'No untagged tracks in your library yet'
              : isNl
                ? 'Geen tracks gevonden voor deze zoekopdracht'
                : 'No tracks found matching your search'}
          </h3>
          <p>
            {tracks.length === 0
              ? isNl
                ? 'Ga naar de Studio om je eerste MP3 of WAV bestand te zuiveren van verborgen Suno/WOAS tags. Het opgeschoonde bestand wordt hier automatisch bewaard.'
                : 'Go to the Studio to sanitize your first MP3 or WAV file from hidden Suno/WOAS tags. The cleaned master will be saved here automatically.'
              : isNl
                ? 'Pas je zoekopdracht of formaatfilter aan om je tracks te bekijken.'
                : 'Adjust your search query or format filter to see your tracks.'}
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
              <span>{isNl ? 'Open Studio & Untag Track' : 'Open Studio & Untag Track'}</span>
            </motion.button>
          )}
        </motion.div>
      ) : (
        <div className="untagged-list">
          <AnimatePresence initial={false}>
            {filteredTracks.map((track) => {
              const isExpanded = Boolean(expandedIds[track.id])
              const isSelected = Boolean(selectedIds[track.id])
              const isPlaying = playingTrackId === track.id
              const isLoadingAudio = loadingAudioId === track.id
              const writtenEntries = Object.entries(track.writtenTags || {}).filter(([, val]) =>
                Boolean(val),
              )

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
                        aria-label={`Select ${track.title}`}
                      />
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.92 }}
                        className={`play-preview-btn ${isPlaying ? 'is-playing' : ''}`}
                        onClick={() => void handleTogglePlay(track)}
                        title={isNl ? 'Beluister opgeschoonde audio' : 'Preview cleaned audio'}
                      >
                        {isLoadingAudio ? (
                          <span className="spinner" />
                        ) : isPlaying ? (
                          <Pause size={16} />
                        ) : (
                          <Play size={16} />
                        )}
                      </motion.button>

                      <div className="file-title-block">
                        <div className="untagged-title-row">
                          <h3 title={track.title || track.cleanFilename}>
                            {track.title || track.cleanFilename}
                          </h3>
                          <span className="artist-badge">{track.artist || 'Jamal Drenthe'}</span>
                          {isPlaying && <SonicWaveBars bars={4} />}
                        </div>

                        <div className="file-meta">
                          <span className="format-chip">{track.format.toUpperCase()}</span>
                          <span>{formatBytes(track.sizeBytes)}</span>
                          {track.duration ? <span>{formatDuration(track.duration)}</span> : null}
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
                          <span className="inline-clean-hint" style={{ marginLeft: 0 }}>
                            <ShieldCheck size={10} />
                            {track.removedDirtyTagsCount}{' '}
                            {isNl ? 'tags gewist' : 'tags stripped'}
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
                  <CollapsePanel isOpen={Boolean(isPlaying || audioUrls[track.id])}>
                    <div className="library-audio-player-bar">
                      <div className="player-label">
                        <Music2 size={13} className="text-mint" />
                        <span>{track.cleanFilename}</span>
                      </div>
                      <audio
                        ref={(el) => {
                          audioRefs.current[track.id] = el
                        }}
                        src={audioUrls[track.id]}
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
                        <div className="detail-box">
                          <span className="detail-label">
                            {isNl ? 'BPM & Toonsoort' : 'BPM & Musical Key'}
                          </span>
                          <strong>
                            {track.bpm ? `${track.bpm} BPM` : '—'} •{' '}
                            {track.displayKey || track.initialkey || '—'}
                            {track.camelotKey && !track.displayKey?.includes(track.camelotKey)
                              ? ` (${track.camelotKey})`
                              : ''}
                          </strong>
                        </div>
                        <div className="detail-box">
                          <span className="detail-label">
                            {isNl ? 'Audio & Opslag' : 'Audio & Storage'}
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

                      {track.removedDirtyTags && track.removedDirtyTags.length > 0 && (
                        <div className="details-subblock">
                          <h5>
                            <ShieldCheck size={14} className="text-mint" />
                            <span>
                              {isNl
                                ? `Verwijderde vervuilde & AI-tags (${track.removedDirtyTags.length})`
                                : `Removed dirty & AI tags (${track.removedDirtyTags.length})`}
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

                      {track.resultItems && track.resultItems.length > 0 && (
                        <div className="details-subblock">
                          <h5>
                            <Check size={14} className="text-mint" />
                            <span>
                              {isNl
                                ? `Bit-perfect geverifieerde container frames (${track.resultItems.length})`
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
