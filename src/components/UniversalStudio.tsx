import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { zipSync } from 'fflate'
import {
  AlertTriangle,
  ArrowDownToLine,
  Check,
  Cloud,
  Copy,
  FileCode2,
  FileImage,
  FileText,
  Film,
  FolderArchive,
  Library,
  LogIn,
  Plus,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react'
import type { User } from 'firebase/auth'
import {
  buildUniversalUntaggedRecord,
  hasStorageRoom,
  recordUniversalCleanedAsset,
  uploadCleanedAssetToAccount,
  type AccountStorageStats,
  type CreditTransaction,
  type UntaggedTrackRecord,
} from '../lib/untag/account'
import {
  CATEGORY_LABELS,
  DEFAULT_ZIP_CLEAN_OPTIONS,
  buildCleanUniversalFilename,
  shouldRemoveFieldForPreset,
  type AddedMetadataField,
  type EditOperation,
  type MetadataField,
  type PresetId,
  type ProcessResult,
  type UniversalCategoryRoute,
  type UniversalFormat,
  type UniversalInspection,
  type ZipCleanOptions,
} from '../lib/universal'
import { inspectFileInWorker, processFileInWorker } from '../lib/universal/workerClient'
import type { Language } from '../translations'
import { snappySpring, studioSpring } from './MotionPrimitives'

interface CleanBeeldFields {
  title: string
  author: string
  copyright: string
  description: string
  keywords: string
}

const EMPTY_CLEAN_FIELDS: CleanBeeldFields = {
  title: '',
  author: '',
  copyright: '',
  description: '',
  keywords: '',
}

const BEELD_MODES: Array<{
  id: PresetId
  labelNl: string
  labelEn: string
  descNl: string
  descEn: string
}> = [
  {
    id: 'privacy_clean',
    labelNl: 'Privacy Schoon',
    labelEn: 'Privacy Clean',
    descNl: 'Wist GPS locatie, camera ID, en andere geselecteerde privévelden.',
    descEn: 'Strips GPS location, device ID, and other selected private fields.',
  },
  {
    id: 'full_clean',
    labelNl: 'Volledig Schoon',
    labelEn: 'Full Clean',
    descNl: 'Verwijdert ondersteunde niet-essentiële velden. Bestanden met herkende herkomstgegevens blijven ongewijzigd.',
    descEn: 'Removes supported non-essential fields. Files with detected provenance stay unchanged.',
  },
  {
    id: 'copyright_only',
    labelNl: 'Alleen Copyright',
    labelEn: 'Copyright Only',
    descNl: 'Wist alle metadata behalve rechten en auteursvermelding.',
    descEn: 'Strips everything except rights and author attribution.',
  },
]

interface UniversalStudioEntry {
  id: string
  file: File
  previewUrl?: string
  inspection?: UniversalInspection
  working: boolean
  processing: boolean
  error?: string
  preset: PresetId
  cleanFields: CleanBeeldFields
  updates: Record<string, string>
  additions: AddedMetadataField[]
  removals: string[]
  preserveColorProfile: boolean
  sanitizePdfExtras: boolean
  zipOptions: ZipCleanOptions
  outputFilename: string
  result?: ProcessResult
  savingToAccount?: boolean
  savedAssetId?: string
  storageProvider?: 'r2' | 'firebase' | 'local'
  saveError?: string
  newKey: string
  newValue: string
  newContainer: string
}

export interface UniversalSavedAssetPayload {
  record: UntaggedTrackRecord
  transaction: CreditTransaction
  storage: AccountStorageStats
}

interface UniversalStudioProps {
  category: UniversalCategoryRoute
  language: Language
  user?: User | null
  storageStats?: AccountStorageStats
  onAssetSaved?: (payload: UniversalSavedAssetPayload) => void
  onRequestAuth?: () => void
  onOpenLibrary?: () => void
  onNotice?: (message: string) => void
}

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} B`
}

function downloadBlob(bytes: Uint8Array, mimeType: string, filename: string) {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  const blob = new Blob([copy.buffer], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1200)
}

function formatIcon(format?: UniversalFormat) {
  switch (format) {
    case 'jpg':
    case 'jpeg':
    case 'png':
      return FileImage
    case 'pdf':
      return FileText
    case 'mp4':
      return Film
    case 'zip':
      return FolderArchive
    default:
      return FileCode2
  }
}

function defaultContainerForFormat(format: UniversalFormat): string {
  switch (format) {
    case 'jpg':
    case 'jpeg':
      return 'EXIF'
    case 'png':
      return 'PNG:iTXt'
    case 'pdf':
      return 'PDF:Info'
    case 'mp4':
      return 'MP4:ilst'
    case 'zip':
      return 'ZIP:Archive'
  }
}

function findMatchingField(
  fields: MetadataField[],
  candidateKeys: string[],
): MetadataField | undefined {
  const lowerCandidates = candidateKeys.map((k) => k.toLowerCase())
  return fields.find(
    (f) => f.capability === 'editable' && lowerCandidates.includes(f.key.toLowerCase()),
  )
}

function resolveKeyForFormat(
  format: UniversalFormat,
  slot: keyof CleanBeeldFields,
): { container: string; key: string; matchKeys: string[] } {
  switch (slot) {
    case 'title':
      return {
        container:
          format === 'mp4'
            ? 'MP4:ilst'
            : format === 'pdf'
              ? 'PDF:Info'
              : format === 'png'
                ? 'PNG:iTXt'
                : 'XMP',
        key: format === 'mp4' ? '©nam' : 'Title',
        matchKeys: ['Title', '©nam'],
      }
    case 'author':
      return {
        container:
          format === 'mp4'
            ? 'MP4:ilst'
            : format === 'pdf'
              ? 'PDF:Info'
              : format === 'png'
                ? 'PNG:iTXt'
                : 'EXIF',
        key:
          format === 'mp4'
            ? '©ART'
            : format === 'pdf' || format === 'png'
              ? 'Author'
              : 'Artist',
        matchKeys: ['Artist', 'Author', '©ART'],
      }
    case 'copyright':
      return {
        container:
          format === 'mp4'
            ? 'MP4:ilst'
            : format === 'pdf'
              ? 'PDF:Info'
              : format === 'png'
                ? 'PNG:iTXt'
                : 'EXIF',
        key: format === 'mp4' ? '©cpy' : 'Copyright',
        matchKeys: ['Copyright', '©cpy', 'cprt'],
      }
    case 'description':
      return {
        container:
          format === 'mp4'
            ? 'MP4:ilst'
            : format === 'pdf'
              ? 'PDF:Info'
              : format === 'png'
                ? 'PNG:iTXt'
                : 'EXIF',
        key:
          format === 'mp4'
            ? '©cmt'
            : format === 'pdf'
              ? 'Subject'
              : format === 'png'
                ? 'Description'
                : 'ImageDescription',
        matchKeys: ['ImageDescription', 'Description', 'Subject', 'desc', '©cmt'],
      }
    case 'keywords':
      return {
        container: format === 'pdf' ? 'PDF:Info' : defaultContainerForFormat(format),
        key: 'Keywords',
        matchKeys: ['Keywords'],
      }
  }
}

export function UniversalStudio({
  category,
  language,
  user,
  storageStats,
  onAssetSaved,
  onRequestAuth,
  onOpenLibrary,
  onNotice,
}: UniversalStudioProps) {
  const isNl = language === 'nl'
  const isZipPage = category === 'zip'
  const [entries, setEntries] = useState<UniversalStudioEntry[]>([])
  const [dragging, setDragging] = useState(false)
  const [studioAlert, setStudioAlert] = useState('')
  const [batchBusy, setBatchBusy] = useState(false)
  const [batchZipBusy, setBatchZipBusy] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const entriesRef = useRef<UniversalStudioEntry[]>([])
  entriesRef.current = entries

  useEffect(() => {
    return () => {
      for (const item of entriesRef.current) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
      }
    }
  }, [])

  const acceptAttr = isZipPage
    ? '.zip,application/zip,application/x-zip-compressed'
    : '.jpg,.jpeg,.png,.pdf,.mp4,image/jpeg,image/png,application/pdf,video/mp4'

  const updateEntry = useCallback(
    (
      id: string,
      patch: Partial<UniversalStudioEntry> | ((prev: UniversalStudioEntry) => UniversalStudioEntry),
    ) => {
      setEntries((prev) =>
        prev.map((item) => {
          if (item.id !== id) return item
          return typeof patch === 'function' ? patch(item) : { ...item, ...patch }
        }),
      )
    },
    [],
  )

  const addFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const incoming = Array.from(fileList)
      if (!incoming.length) return
      setStudioAlert('')

      for (const file of incoming) {
        const lower = file.name.toLowerCase()
        if (isZipPage && !lower.endsWith('.zip')) {
          setStudioAlert(
            isNl
              ? `Alleen ZIP bestanden zijn toegestaan op de Zip pagina (${file.name}).`
              : `Only ZIP archives are accepted on the Zip page (${file.name}).`,
          )
          continue
        }
        if (!isZipPage && lower.endsWith('.zip')) {
          setStudioAlert(
            isNl
              ? `Gebruik de Zip Studio voor ZIP archieven (${file.name}).`
              : `Use the Zip Studio for ZIP archives (${file.name}).`,
          )
          continue
        }

        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
        const isRasterImg =
          /\.(jpe?g|png)$/i.test(file.name) || /^image\/(jpeg|png)$/i.test(file.type)
        const previewUrl = isRasterImg ? URL.createObjectURL(file) : undefined

        const draft: UniversalStudioEntry = {
          id,
          file,
          previewUrl,
          working: true,
          processing: false,
          preset: isZipPage ? 'archive_clean' : 'privacy_clean',
          cleanFields: { ...EMPTY_CLEAN_FIELDS },
          updates: {},
          additions: [],
          removals: [],
          preserveColorProfile: true,
          sanitizePdfExtras: false,
          zipOptions: { ...DEFAULT_ZIP_CLEAN_OPTIONS },
          outputFilename: file.name,
          newKey: '',
          newValue: '',
          newContainer: isZipPage ? 'ZIP:Archive' : 'EXIF',
        }

        setEntries((prev) => [draft, ...prev])

        try {
          const inspection = await inspectFileInWorker(file)
          if (isZipPage && inspection.format !== 'zip') {
            throw new Error(
              isNl
                ? 'Bestand is geen geldig ZIP archief.'
                : 'File header is not a valid ZIP archive.',
            )
          }
          if (!isZipPage && inspection.format === 'zip') {
            throw new Error(
              isNl
                ? 'ZIP bestanden worden in de Zip Studio verwerkt.'
                : 'ZIP archives must be processed in Zip Studio.',
            )
          }

          updateEntry(id, {
            working: false,
            inspection,
            preset: inspection.format === 'zip' ? 'archive_clean' : 'privacy_clean',
            outputFilename: buildCleanUniversalFilename(file.name, inspection.format),
            newContainer: defaultContainerForFormat(inspection.format),
          })
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : isNl ? 'Inspectie mislukt.' : 'Inspection failed.'
          updateEntry(id, { working: false, error: msg })
        }
      }
    },
    [isNl, isZipPage, updateEntry],
  )

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragging(false)
    if (e.dataTransfer?.files?.length) {
      void addFiles(e.dataTransfer.files)
    }
  }

  const removeEntry = (id: string) => {
    setEntries((prev) => {
      const target = prev.find((i) => i.id === id)
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl)
      return prev.filter((i) => i.id !== id)
    })
  }

  const buildOpForEntry = (entry: UniversalStudioEntry): EditOperation => {
    const inspection = entry.inspection
    const nextUpdates = { ...entry.updates }
    const nextAdditions = [...entry.additions]
    const removalSet = new Set(entry.removals)

    if (inspection && inspection.format !== 'zip') {
      const slots: Array<keyof CleanBeeldFields> = [
        'title',
        'author',
        'copyright',
        'description',
        'keywords',
      ]
      for (const slot of slots) {
        const value = entry.cleanFields[slot].trim()
        if (!value) continue
        const target = resolveKeyForFormat(inspection.format, slot)
        const match = findMatchingField(inspection.fields, target.matchKeys)
        if (match) {
          nextUpdates[match.uid] = value
          removalSet.delete(match.uid)
        } else if (!nextAdditions.some((a) => a.key.toLowerCase() === target.key.toLowerCase())) {
          nextAdditions.push({ container: target.container, key: target.key, value })
        }
      }
    }

    return {
      preset: entry.preset,
      updates: nextUpdates,
      additions: nextAdditions,
      removals: Array.from(removalSet),
      anonymize: false,
      normalizeTimestamps: false,
      imageOptions: { preserveColorProfile: entry.preserveColorProfile },
      pdfOptions: {
        flattenRevisions: true,
        sanitizeAnnotationsAndFiles: entry.sanitizePdfExtras,
      },
      zipOptions: entry.zipOptions,
    }
  }

  const processEntry = useCallback(
    async (entry: UniversalStudioEntry) => {
      if (!entry.inspection || entry.processing || entry.working) return
      updateEntry(entry.id, {
        processing: true,
        error: undefined,
        saveError: undefined,
      })

      const editOp = buildOpForEntry(entry)

      try {
        const result = await processFileInWorker(entry.file, editOp)
        const finalName = entry.outputFilename.trim() || result.outputFilename
        const finalResult = { ...result, outputFilename: finalName }

        updateEntry(entry.id, {
          processing: false,
          result: finalResult,
          savingToAccount: Boolean(user),
          savedAssetId: undefined,
          saveError: undefined,
        })

        if (user) {
          const byteCount = finalResult.bytes.byteLength
          if (
            storageStats &&
            !hasStorageRoom(storageStats.storageUsedBytes, storageStats.storageQuotaBytes, byteCount)
          ) {
            updateEntry(entry.id, {
              savingToAccount: false,
              saveError: isNl
                ? 'Onvoldoende accountopslag vrij om dit bestand op te slaan. Verwijder oudere bestanden of breid uit met +1 GB of +1 TB.'
                : 'Not enough account storage remaining to save this asset. Delete older items or upgrade by +1 GB or +1 TB.',
            })
            onNotice?.(
              isNl
                ? `${finalName} lokaal opgeschoond, maar accountopslag zit vol.`
                : `${finalName} cleaned locally, but account storage is full.`,
            )
            return
          }

          try {
            const copy = new Uint8Array(finalResult.bytes.byteLength)
            copy.set(finalResult.bytes)
            const blob = new Blob([copy.buffer], { type: finalResult.mimeType })
            const assetId = crypto.randomUUID()
            const storageResult = await uploadCleanedAssetToAccount(user, assetId, finalName, blob)
            const record = buildUniversalUntaggedRecord({
              id: assetId,
              uid: user.uid,
              originalFilename: entry.file.name,
              result: finalResult,
              storageResult,
            })
            const { transaction, storage } = await recordUniversalCleanedAsset(user, record)
            updateEntry(entry.id, {
              savingToAccount: false,
              savedAssetId: assetId,
              storageProvider: storageResult.storageProvider,
            })
            onAssetSaved?.({ record, transaction, storage })
            onNotice?.(
              isNl
                ? `${finalName} opgeschoond en opgeslagen in jouw Untagged bibliotheek.`
                : `${finalName} cleaned and saved to your Untagged library.`,
            )
          } catch (saveErr) {
            const msg = saveErr instanceof Error ? saveErr.message : ''
            const quotaMsg = /STORAGE_QUOTA_EXCEEDED/i.test(msg)
              ? isNl
                ? 'Onvoldoende accountopslag vrij. Breid opslag uit met +1 GB of +1 TB bij Bundels.'
                : 'Account storage limit reached. Upgrade by +1 GB or +1 TB in Bundles.'
              : isNl
                ? 'Bestand is opgeschoond en lokaal beschikbaar, maar opslaan in accountopslag is mislukt.'
                : 'File was cleaned locally, but saving to your account vault failed.'
            updateEntry(entry.id, {
              savingToAccount: false,
              saveError: quotaMsg,
            })
          }
        } else {
          onNotice?.(
            isNl
              ? `${finalName} gecontroleerd en opgeschoond (${result.report.removedCount} velden verwijderd).`
              : `${finalName} verified and cleaned (${result.report.removedCount} fields removed).`,
          )
        }
      } catch (err) {
        updateEntry(entry.id, {
          processing: false,
          savingToAccount: false,
          error:
            err instanceof Error ? err.message : isNl ? 'Verwerking mislukt.' : 'Processing failed.',
        })
      }
    },
    [isNl, onAssetSaved, onNotice, storageStats, updateEntry, user],
  )

  const processAll = async () => {
    const ready = entries.filter((e) => e.inspection && !e.working && !e.processing)
    if (!ready.length) return
    setBatchBusy(true)
    for (const entry of ready) {
      await processEntry(entry)
    }
    setBatchBusy(false)
  }

  const downloadAllAsZip = async () => {
    setBatchZipBusy(true)
    try {
      const filesMap: Record<string, Uint8Array> = {}
      const usedNames = new Set<string>()
      for (const entry of entries) {
        if (!entry.inspection) continue
        let res = entry.result
        if (!res) {
          res = await processFileInWorker(entry.file, buildOpForEntry(entry))
        }
        let name = entry.outputFilename.trim() || res.outputFilename
        while (usedNames.has(name)) {
          const dot = name.lastIndexOf('.')
          name = dot > 0 ? `${name.slice(0, dot)}_copy${name.slice(dot)}` : `${name}_copy`
        }
        usedNames.add(name)
        filesMap[name] = res.bytes
      }
      const zipped = zipSync(filesMap, { level: 6 })
      downloadBlob(
        zipped,
        'application/zip',
        isZipPage ? 'untag_zip_batch.zip' : 'untag_beeld_batch.zip',
      )
    } finally {
      setBatchZipBusy(false)
    }
  }

  const copyCleanFieldsToAll = (source: UniversalStudioEntry) => {
    setEntries((prev) =>
      prev.map((target) => {
        if (target.id === source.id || !target.inspection || target.inspection.format === 'zip') {
          return target
        }
        return {
          ...target,
          cleanFields: { ...source.cleanFields },
        }
      }),
    )
    onNotice?.(
      isNl
        ? 'Schone metadata gekopieerd naar alle geladen Beeld bestanden.'
        : 'Clean metadata copied to all loaded Beeld files.',
    )
  }

  const availableFormatsNote = isZipPage ? 'ZIP' : 'JPG · JPEG · PNG · PDF · MP4'
  const freeStorageBytes = storageStats
    ? Math.max(0, storageStats.storageQuotaBytes - storageStats.storageUsedBytes)
    : null

  return (
    <section id="studio" className="universal-studio-section">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={acceptAttr}
        hidden
        data-testid="universal-file-input"
        onChange={(e) => {
          if (e.target.files?.length) void addFiles(e.target.files)
          e.target.value = ''
        }}
      />

      {/* Upload Dropzone */}
      <div
        className={`upload-panel universal-dropzone ${dragging ? 'is-dragging' : ''}`}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        <div className="upload-icon">
          {isZipPage ? <FolderArchive size={22} /> : <FileImage size={22} />}
        </div>
        <h2>
          {isZipPage
            ? isNl
              ? 'Sleep ZIP archieven hierheen'
              : 'Drop ZIP archives here'
            : isNl
              ? 'Sleep JPG, PNG, PDF of MP4 bestanden hierheen'
              : 'Drop JPG, PNG, PDF, or MP4 files here'}
        </h2>
        <p>
          {isZipPage
            ? isNl
              ? 'Inspecteer archiefcommentaar, systeemrommel, extra UID velden en kies Archive Mode of Deep Archive Mode. Alles draait lokaal in je browser.'
              : 'Inspect archive comments, OS junk, extra UID fields, and choose Archive Mode or Deep Archive Mode. Runs locally in your browser.'
            : isNl
              ? 'Zie direct welke verborgen GPS, camera, PDF of AI data in je bestand zit, vul optioneel schone gegevens in en download een schoon bestand zonder hercompressie.'
              : 'See hidden GPS, camera, PDF, or AI data immediately, optionally fill clean attributes, and download a sanitized file with zero recompression.'}
        </p>

        <button
          type="button"
          className="primary-button choose-button"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload size={16} />
          <span>{isNl ? 'Selecteer bestand(en)' : 'Choose file(s)'}</span>
        </button>

        <div className="format-note">
          {availableFormatsNote} · MAX 100 MB · {isNl ? 'In de browser' : 'In browser memory'}
          {user && storageStats && freeStorageBytes !== null && (
            <>
              {' '}
              · {isNl ? 'Accountopslag:' : 'Account vault:'} {formatSize(freeStorageBytes)}{' '}
              {isNl ? 'vrij' : 'free'}
            </>
          )}
        </div>
      </div>

      {studioAlert && (
        <div className="error-note" role="alert">
          <AlertTriangle size={15} />
          <span>{studioAlert}</span>
          <button
            type="button"
            className="text-button"
            onClick={() => setStudioAlert('')}
            aria-label={isNl ? 'Sluit melding' : 'Dismiss'}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Loaded Files Queue or Format Capability Overview */}
      {entries.length > 0 ? (
        <div className="universal-queue">
          <div className="list-heading">
            <div>
              <div className="section-eyebrow">
                {isZipPage ? 'ZIP STUDIO' : 'BEELD STUDIO'}
              </div>
              <h2>
                {isNl ? 'Geladen bestanden' : 'Loaded files'}{' '}
                <span className="count-pill tabular-nums">{entries.length}</span>
              </h2>
            </div>

            <div className="batch-actions">
              <button
                type="button"
                className="soft-button"
                disabled={batchBusy}
                onClick={() => void processAll()}
              >
                {batchBusy ? <span className="spinner" /> : <Zap size={15} />}
                <span>{isNl ? 'Alles opschonen' : 'Clean all'}</span>
              </button>

              {entries.length > 1 && (
                <button
                  type="button"
                  className="primary-button"
                  disabled={batchZipBusy}
                  onClick={() => void downloadAllAsZip()}
                >
                  {batchZipBusy ? <span className="spinner" /> : <ArrowDownToLine size={15} />}
                  <span>{isNl ? 'Download als ZIP' : 'Download as ZIP'}</span>
                </button>
              )}
            </div>
          </div>

          <AnimatePresence initial={false}>
            {entries.map((entry) => (
              <UniversalFileCard
                key={entry.id}
                entry={entry}
                isNl={isNl}
                totalLoaded={entries.length}
                isAuthenticated={Boolean(user)}
                onOpenLibrary={onOpenLibrary}
                onRequestAuth={onRequestAuth}
                onUpdate={(patch) => updateEntry(entry.id, patch)}
                onRemove={() => removeEntry(entry.id)}
                onProcess={() => void processEntry(entry)}
                onCopyToAll={() => copyCleanFieldsToAll(entry)}
              />
            ))}
          </AnimatePresence>
        </div>
      ) : (
        <div className="universal-empty-guide">
          <div className="universal-empty-guide-head">
            <span className="section-eyebrow">
              {isZipPage
                ? isNl
                  ? 'WAT KUN JE INZIEN EN OPSCHONEN?'
                  : 'WHAT CAN YOU INSPECT AND CLEAN?'
                : isNl
                  ? 'WAT KUN JE PER FORMAAT INZIEN EN AANPASSEN?'
                  : 'WHAT CAN YOU INSPECT AND EDIT PER FORMAT?'}
            </span>
          </div>

          {!isZipPage ? (
            <div className="universal-guide-grid universal-guide-grid-4">
              <div className="universal-guide-card">
                <div className="universal-guide-top">
                  <strong>JPG / JPEG</strong>
                  <span>EXIF · GPS · IPTC · XMP</span>
                </div>
                <p>
                  {isNl
                    ? 'Wist GPS locatie, cameramodel, serienummer en thumbnails. Pas auteur, titel, copyright en beschrijving direct aan.'
                    : 'Strips GPS location, camera model, serial number, and thumbnails. Edit author, title, copyright, and description.'}
                </p>
              </div>

              <div className="universal-guide-card">
                <div className="universal-guide-top">
                  <strong>PNG</strong>
                  <span>tEXt · iTXt · zTXt · eXIf</span>
                </div>
                <p>
                  {isNl
                    ? 'Verwijdert AI prompts (Stable Diffusion, ComfyUI), softwaretags en XMP blokken met behoud van transparantie en kleurprofiel.'
                    : 'Removes AI prompts (Stable Diffusion, ComfyUI), software tags, and XMP while preserving transparency and color profile.'}
                </p>
              </div>

              <div className="universal-guide-card">
                <div className="universal-guide-top">
                  <strong>PDF</strong>
                  <span>Info Dict · XMP · Revisies</span>
                </div>
                <p>
                  {isNl
                    ? 'Herschrijft de PDF structuur zonder verborgen revisiehistorie en laat auteur, titel, onderwerp en keywords invullen.'
                    : 'Rebuilds PDF structure without hidden revision history and lets you set author, title, subject, and keywords.'}
                </p>
              </div>

              <div className="universal-guide-card">
                <div className="universal-guide-top">
                  <strong>MP4</strong>
                  <span>moov · udta · meta · ilst</span>
                </div>
                <p>
                  {isNl
                    ? 'Remuxt de container zonder video of audio opnieuw te coderen; wist GPS atoms, encodersporen en schrijft schone tags.'
                    : 'Remuxes container without re-encoding video or audio; strips GPS atoms, encoder trails, and writes clean tags.'}
                </p>
              </div>
            </div>
          ) : (
            <div className="universal-guide-grid universal-guide-grid-2">
              <div className="universal-guide-card">
                <div className="universal-guide-top">
                  <strong>Archive Clean</strong>
                  <span>Headers · __MACOSX · .DS_Store</span>
                </div>
                <p>
                  {isNl
                    ? 'Verwijdert macOS en Windows systeemrommel, archiefcommentaren, extra UID en GID velden en normaliseert tijdstempels.'
                    : 'Removes macOS and Windows OS junk, archive comments, extra UID/GID fields, and normalizes timestamps.'}
                </p>
              </div>

              <div className="universal-guide-card">
                <div className="universal-guide-top">
                  <strong>Deep Archive Clean</strong>
                  <span>Recursief · JPG · PNG · PDF · MP4</span>
                </div>
                <p>
                  {isNl
                    ? 'Schoont naast de ZIP structuur ook automatisch alle ondersteunde foto, PDF en videobestanden binnen het archief op.'
                    : 'Cleans the ZIP structure and recursively sanitizes all supported photo, PDF, and video files inside the archive.'}
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

function UniversalFileCard({
  entry,
  isNl,
  totalLoaded,
  isAuthenticated,
  onOpenLibrary,
  onRequestAuth,
  onUpdate,
  onRemove,
  onProcess,
  onCopyToAll,
}: {
  entry: UniversalStudioEntry
  isNl: boolean
  totalLoaded: number
  isAuthenticated: boolean
  onOpenLibrary?: () => void
  onRequestAuth?: () => void
  onUpdate: (patch: Partial<UniversalStudioEntry>) => void
  onRemove: () => void
  onProcess: () => void
  onCopyToAll: () => void
}) {
  const inspection = entry.inspection
  const Icon = formatIcon(inspection?.format)
  const isZip = inspection?.format === 'zip'
  const removalSet = useMemo(() => new Set(entry.removals), [entry.removals])

  // Show actual inspectable metadata fields (filter out pure structural placeholders like Width/Height shown in the header)
  const inspectableFields = useMemo(() => {
    if (!inspection) return []
    return inspection.fields.filter((f) => f.capability !== 'structural')
  }, [inspection])

  const privacyRiskCount = useMemo(
    () =>
      inspectableFields.filter(
        (f) => f.risk === 'high' || f.risk === 'medium' || f.category === 'ai',
      ).length,
    [inspectableFields],
  )

  const willBeRemovedCount = useMemo(() => {
    return inspectableFields.filter((f) => {
      if (f.capability === 'read-only') return false
      if (removalSet.has(f.uid)) return true
      const edited = entry.updates[f.uid] !== undefined && entry.updates[f.uid] !== f.value
      if (edited) return false
      return shouldRemoveFieldForPreset(f, entry.preset, {
        preserveColorProfile: entry.preserveColorProfile,
      })
    }).length
  }, [entry.preserveColorProfile, entry.preset, entry.updates, inspectableFields, removalSet])

  const toggleRemoval = (uid: string) => {
    const next = new Set(entry.removals)
    if (next.has(uid)) next.delete(uid)
    else next.add(uid)
    onUpdate({ removals: Array.from(next), preset: 'custom_edit' })
  }

  const handleAddField = () => {
    const k = entry.newKey.trim()
    const v = entry.newValue.trim()
    if (!k || !v) return
    onUpdate({
      additions: [...entry.additions, { container: entry.newContainer, key: k, value: v }],
      newKey: '',
      newValue: '',
    })
  }

  return (
    <motion.article
      layout="position"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={studioSpring}
      className="file-card universal-file-card"
    >
      {/* Card Header */}
      <div className="file-card-header">
        <div className="file-heading">
          {entry.previewUrl ? (
            <img
              src={entry.previewUrl}
              alt={entry.file.name}
              className="universal-thumb-preview"
            />
          ) : (
            <div className="file-icon">
              <Icon size={19} />
            </div>
          )}

          <div className="file-title-block">
            <h3 title={entry.file.name}>{entry.file.name}</h3>
            <div className="file-meta tabular-nums">
              <span className="format-chip">
                {inspection?.format.toUpperCase() ?? 'DETECTING'}
              </span>
              <span>{formatSize(entry.file.size)}</span>
              {inspection?.summary.width && inspection?.summary.height && (
                <span>
                  {inspection.summary.width} × {inspection.summary.height} px
                </span>
              )}
              {inspection?.summary.pageCount !== undefined && (
                <span>
                  {inspection.summary.pageCount} {isNl ? 'pagina’s' : 'pages'}
                </span>
              )}
              {inspection?.summary.trackCount !== undefined && (
                <span>
                  {inspection.summary.trackCount} tracks · {inspection.summary.durationSec ?? 0}s
                </span>
              )}
              {inspection?.summary.entryCount !== undefined && (
                <span>
                  {inspection.summary.entryCount} items
                  {inspection.summary.junkEntryCount
                    ? ` · ${inspection.summary.junkEntryCount} OS rommel`
                    : ''}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="file-status">
          {entry.working ? (
            <span className="status-ready">
              <span className="spinner" />
              {isNl ? 'Analyseren' : 'Inspecting'}
            </span>
          ) : entry.processing ? (
            <span className="status-ready">
              <span className="spinner" />
              {isNl ? 'Opschonen' : 'Cleaning'}
            </span>
          ) : entry.result ? (
            <span className="status-done">
              <Check size={14} />
              {isNl ? 'Opgeschoond' : 'Cleaned'}
            </span>
          ) : (
            <span className="status-ready tabular-nums">
              <span />
              {inspection
                ? `${inspectableFields.length} ${isNl ? 'velden' : 'fields'}`
                : isNl
                  ? 'Klaar'
                  : 'Ready'}
            </span>
          )}

          <button
            type="button"
            className="remove-file"
            onClick={onRemove}
            aria-label={isNl ? 'Verwijder bestand' : 'Remove file'}
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {entry.error && (
        <div className="error-note" style={{ margin: '14px 18px 0' }}>
          <AlertTriangle size={15} />
          <span>{entry.error}</span>
        </div>
      )}

      {inspection && (
        <div className="universal-card-body">
          {/* Clear Inspection Summary Strip (mirrors Music's analysis-strip) */}
          <div className="analysis-strip universal-summary-strip">
            <div className="analysis-values">
              <div className="analysis-metric">
                <span>{isNl ? 'Gevonden metadata' : 'Detected metadata'}</span>
                <strong>
                  {inspectableFields.length} {isNl ? 'velden' : 'fields'}
                </strong>
              </div>
              <div className="analysis-metric">
                <span>{isNl ? 'Privacy & tracking' : 'Privacy & tracking'}</span>
                <strong style={{ color: privacyRiskCount > 0 ? 'var(--danger)' : 'var(--mint)' }}>
                  {privacyRiskCount > 0
                    ? `${privacyRiskCount} ${isNl ? 'risico’s' : 'risks'}`
                    : isNl
                      ? 'Geen risico’s'
                      : 'No risks'}
                </strong>
              </div>
              <div className="analysis-metric">
                <span>{isNl ? 'Wordt gewist' : 'Will be stripped'}</span>
                <strong style={{ color: willBeRemovedCount > 0 ? 'var(--mint)' : undefined }}>
                  {willBeRemovedCount} {isNl ? 'velden' : 'fields'}
                </strong>
              </div>
              {inspection.summary.colorProfile && (
                <div className="analysis-metric">
                  <span>{isNl ? 'Kleurprofiel' : 'Color profile'}</span>
                  <strong>{inspection.summary.colorProfile}</strong>
                </div>
              )}
            </div>
          </div>

          {inspection.warnings.length > 0 && (
            <div className="universal-warnings-box">
              {inspection.warnings.map((w, idx) => (
                <div key={idx} className="universal-warning-line">
                  <AlertTriangle size={14} />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* Mode Selection (3 clear modes for Beeld, 2 clean modes for Zip) */}
          <div className="universal-control-panel">
            <div className="universal-panel-head">
              <span className="section-eyebrow">
                {isZip
                  ? isNl
                    ? 'ZIP OPSCHONINGSMODUS'
                    : 'ZIP CLEANING MODE'
                  : isNl
                    ? 'WAT WIL JE DOEN?'
                    : 'CHOOSE CLEANING MODE'}
              </span>
              <span className="universal-engine-tag">{inspection.capabilities.engineName}</span>
            </div>

            {!isZip ? (
              <>
                <div className="universal-preset-grid universal-preset-grid-3" role="radiogroup">
                  {BEELD_MODES.map((m) => {
                    const active = entry.preset === m.id
                    return (
                      <button
                        key={m.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        className={`universal-preset-btn ${active ? 'is-active' : ''}`}
                        onClick={() => onUpdate({ preset: m.id })}
                      >
                        <strong>{isNl ? m.labelNl : m.labelEn}</strong>
                        <span>{isNl ? m.descNl : m.descEn}</span>
                      </button>
                    )
                  })}
                </div>

                {(inspection.format === 'jpg' ||
                  inspection.format === 'jpeg' ||
                  inspection.format === 'png' ||
                  inspection.format === 'pdf') && (
                  <div className="universal-options-row">
                    {(inspection.format === 'jpg' ||
                      inspection.format === 'jpeg' ||
                      inspection.format === 'png') && (
                      <label className="universal-check">
                        <input
                          type="checkbox"
                          checked={entry.preserveColorProfile}
                          onChange={(e) => onUpdate({ preserveColorProfile: e.target.checked })}
                        />
                        <span>
                          {isNl ? 'Behoud kleurprofiel (ICC / sRGB)' : 'Preserve color profile (ICC / sRGB)'}
                        </span>
                      </label>
                    )}

                    {inspection.format === 'pdf' && (
                      <label className="universal-check">
                        <input
                          type="checkbox"
                          checked={entry.sanitizePdfExtras}
                          onChange={(e) => onUpdate({ sanitizePdfExtras: e.target.checked })}
                        />
                        <span>
                          {isNl
                            ? 'Verwijder ook annotaties en ingesloten bijlagen'
                            : 'Also strip annotations and embedded attachments'}
                        </span>
                      </label>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className="universal-zip-panel" style={{ borderTop: 'none', paddingTop: 0 }}>
                <div className="universal-zip-mode-switch">
                  <button
                    type="button"
                    className={`universal-mode-btn ${entry.zipOptions.mode === 'archive_only' ? 'is-active' : ''}`}
                    onClick={() =>
                      onUpdate({
                        preset: 'archive_clean',
                        zipOptions: { ...entry.zipOptions, mode: 'archive_only' },
                      })
                    }
                  >
                    <strong>Archive Metadata Mode</strong>
                    <span>
                      {isNl
                        ? 'Schoont archiefheaders, __MACOSX, .DS_Store, UID/GID en tijdstempels; bestanden blijven bitidentiek.'
                        : 'Cleans archive headers, __MACOSX, .DS_Store, UID/GID, and timestamps; file payloads stay untouched.'}
                    </span>
                  </button>

                  <button
                    type="button"
                    className={`universal-mode-btn ${entry.zipOptions.mode === 'deep_clean' ? 'is-active' : ''}`}
                    onClick={() =>
                      onUpdate({
                        preset: 'deep_archive_clean',
                        zipOptions: { ...entry.zipOptions, mode: 'deep_clean' },
                      })
                    }
                  >
                    <strong>Deep Archive Metadata Mode</strong>
                    <span>
                      {isNl
                        ? 'Verwerkt ook alle ondersteunde JPG, PNG, PDF, MP4 en geneste ZIP bestanden recursief.'
                        : 'Also recursively cleans supported JPG, PNG, PDF, MP4, and nested ZIP files inside.'}
                    </span>
                  </button>
                </div>

                <div className="universal-options-row">
                  <label className="universal-check">
                    <input
                      type="checkbox"
                      checked={entry.zipOptions.removeOsJunk}
                      onChange={(e) =>
                        onUpdate({
                          zipOptions: { ...entry.zipOptions, removeOsJunk: e.target.checked },
                        })
                      }
                    />
                    <span>
                      {isNl
                        ? 'Verwijder __MACOSX / .DS_Store / Thumbs.db'
                        : 'Remove __MACOSX / .DS_Store / Thumbs.db'}
                    </span>
                  </label>

                  <label className="universal-check">
                    <input
                      type="checkbox"
                      checked={entry.zipOptions.stripExtraFields}
                      onChange={(e) =>
                        onUpdate({
                          zipOptions: { ...entry.zipOptions, stripExtraFields: e.target.checked },
                        })
                      }
                    />
                    <span>
                      {isNl ? 'Strip extra UID/GID & NTFS velden' : 'Strip extra UID/GID & NTFS fields'}
                    </span>
                  </label>

                  <label className="universal-check">
                    <input
                      type="checkbox"
                      checked={entry.zipOptions.normalizeTimestamps}
                      onChange={(e) =>
                        onUpdate({
                          zipOptions: {
                            ...entry.zipOptions,
                            normalizeTimestamps: e.target.checked,
                          },
                        })
                      }
                    />
                    <span>
                      {isNl ? 'Normaliseer ZIP tijdstempels' : 'Normalize ZIP timestamps'}
                    </span>
                  </label>

                  <label className="universal-check">
                    <input
                      type="checkbox"
                      checked={entry.zipOptions.clearArchiveComment}
                      onChange={(e) =>
                        onUpdate({
                          zipOptions: {
                            ...entry.zipOptions,
                            clearArchiveComment: e.target.checked,
                          },
                        })
                      }
                    />
                    <span>{isNl ? 'Wis archiefcommentaar' : 'Clear archive comment'}</span>
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Section 1: Gevonden metadata (mirrors Music's found-section) */}
          <section className="metadata-section found-section universal-clean-subpanel">
            <div className="section-title-line">
              <h4>
                <span className="section-icon">
                  <ShieldCheck size={15} />
                </span>
                <span>
                  {isZip
                    ? isNl
                      ? 'Gevonden archiefsporen'
                      : 'Detected archive trails'
                    : isNl
                      ? 'Gevonden verborgen metadata'
                      : 'Found hidden metadata'}{' '}
                  <span className="subtle-count">{inspectableFields.length}</span>
                </span>
              </h4>
            </div>

            {inspectableFields.length === 0 ? (
              <p className="no-metadata">
                {isNl
                  ? 'Geen verborgen metadata of privacysporen aangetroffen in dit bestand.'
                  : 'No hidden metadata or privacy trails found in this file.'}
              </p>
            ) : (
              <div className="table-wrap">
                <table className="metadata-table universal-meta-table">
                  <thead>
                    <tr>
                      <th>{isNl ? 'Bron' : 'Source'}</th>
                      <th>{isNl ? 'Wat is het?' : 'What was found'}</th>
                      <th>{isNl ? 'Waarde' : 'Value'}</th>
                      <th>{isNl ? 'Actie' : 'Action'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inspectableFields.map((field: MetadataField) => {
                      const isExplicitRemoved = removalSet.has(field.uid)
                      const editedVal = entry.updates[field.uid]
                      const wasEdited = editedVal !== undefined && editedVal !== field.value
                      const presetRemoves =
                        !wasEdited &&
                        shouldRemoveFieldForPreset(field, entry.preset, {
                          preserveColorProfile: entry.preserveColorProfile,
                        })
                      const markedForRemoval = isExplicitRemoved || presetRemoves
                      const displayValue = editedVal !== undefined ? editedVal : field.value
                      const catLabel = isNl
                        ? CATEGORY_LABELS[field.category].nl
                        : CATEGORY_LABELS[field.category].en

                      return (
                        <tr
                          key={field.uid}
                          className={
                            markedForRemoval
                              ? 'universal-row-removing'
                              : field.risk === 'high'
                                ? 'suno-row'
                                : ''
                          }
                        >
                          <td>
                            <span className="container-chip">{field.container}</span>
                          </td>
                          <td>
                            <div className="universal-key-cell">
                              <strong>{field.label || field.key}</strong>
                              <span className="universal-cat-sub">
                                {catLabel} · <code>{field.key}</code>
                              </span>
                              {field.risk === 'high' && (
                                <span className="universal-risk-tag is-high">
                                  {isNl ? 'Privacyrisico' : 'Privacy risk'}
                                </span>
                              )}
                            </div>
                          </td>
                          <td>
                            {field.capability === 'editable' && !markedForRemoval ? (
                              <input
                                type="text"
                                className="universal-inline-input"
                                value={displayValue}
                                aria-label={`${field.label || field.key}`}
                                onChange={(e) =>
                                  onUpdate({
                                    updates: { ...entry.updates, [field.uid]: e.target.value },
                                  })
                                }
                              />
                            ) : (
                              <span
                                className={`metadata-value ${markedForRemoval ? 'line-through opacity-55' : ''}`}
                              >
                                {displayValue.length > 140
                                  ? `${displayValue.slice(0, 140)}...`
                                  : displayValue}
                              </span>
                            )}
                          </td>
                          <td>
                            <div className="universal-action-cell">
                              {field.capability === 'read-only' ? (
                                <span className="universal-cap-label">
                                  {isNl ? 'Alleen lezen' : 'Read only'}
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  className={`universal-row-toggle ${markedForRemoval ? 'is-undo' : ''}`}
                                  onClick={() => toggleRemoval(field.uid)}
                                >
                                  {markedForRemoval ? (
                                    <>
                                      <RotateCcw size={12} />
                                      <span>{isNl ? 'Wordt gewist · Herstel' : 'Stripped · Keep'}</span>
                                    </>
                                  ) : (
                                    <>
                                      <Trash2 size={12} />
                                      <span>{isNl ? 'Blijft · Wis' : 'Kept · Strip'}</span>
                                    </>
                                  )}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Section 2: Schone metadata invullen (Beeld only, mirrors Music's edit-section) */}
          {!isZip && inspection.capabilities.supportsEdit && (
            <section className="metadata-section edit-section universal-clean-subpanel">
              <div className="section-title-line edit-heading">
                <h4>
                  <span className="section-icon">
                    <Settings2 size={15} />
                  </span>
                  <span>
                    {isNl
                      ? 'Schone metadata invullen (optioneel)'
                      : 'Fill clean metadata (optional)'}
                  </span>
                </h4>
                {totalLoaded > 1 && (
                  <button type="button" className="text-button" onClick={onCopyToAll}>
                    <Copy size={13} />
                    <span>{isNl ? 'Kopieer naar alles' : 'Copy to all'}</span>
                  </button>
                )}
              </div>

              <p className="beeld-clean-hint">
                {isNl
                  ? 'Laat leeg om het bestand volledig schoon te maken, of vul hieronder zelf titel, auteur of copyright in.'
                  : 'Leave blank for a completely clean file, or enter your own title, author, or copyright below.'}
              </p>

              <div className="field-grid">
                <label className="form-field">
                  <span>{isNl ? 'Titel' : 'Title'}</span>
                  <input
                    type="text"
                    placeholder={isNl ? 'Bijv. Studio Shoot 2026' : 'E.g. Studio Shoot 2026'}
                    value={entry.cleanFields.title}
                    onChange={(e) =>
                      onUpdate({
                        cleanFields: { ...entry.cleanFields, title: e.target.value },
                      })
                    }
                  />
                </label>

                <label className="form-field">
                  <span>{isNl ? 'Auteur / Fotograaf' : 'Author / Creator'}</span>
                  <input
                    type="text"
                    placeholder="Jamal Drenthe"
                    value={entry.cleanFields.author}
                    onChange={(e) =>
                      onUpdate({
                        cleanFields: { ...entry.cleanFields, author: e.target.value },
                      })
                    }
                  />
                </label>

                <label className="form-field">
                  <span>Copyright</span>
                  <input
                    type="text"
                    placeholder="© 2026 Jamal Drenthe"
                    value={entry.cleanFields.copyright}
                    onChange={(e) =>
                      onUpdate({
                        cleanFields: { ...entry.cleanFields, copyright: e.target.value },
                      })
                    }
                  />
                </label>

                <label className="form-field">
                  <span>{isNl ? 'Beschrijving' : 'Description'}</span>
                  <input
                    type="text"
                    placeholder={isNl ? 'Korte omschrijving of bijschrift' : 'Short description or caption'}
                    value={entry.cleanFields.description}
                    onChange={(e) =>
                      onUpdate({
                        cleanFields: { ...entry.cleanFields, description: e.target.value },
                      })
                    }
                  />
                </label>

                {inspection.format === 'pdf' && (
                  <label className="form-field wide-field">
                    <span>{isNl ? 'Trefwoorden (PDF)' : 'Keywords (PDF)'}</span>
                    <input
                      type="text"
                      placeholder={isNl ? 'Bijv. persmap, release, 2026' : 'E.g. press kit, release, 2026'}
                      value={entry.cleanFields.keywords}
                      onChange={(e) =>
                        onUpdate({
                          cleanFields: { ...entry.cleanFields, keywords: e.target.value },
                        })
                      }
                    />
                  </label>
                )}
              </div>

              {entry.additions.length > 0 && (
                <div className="result-tags" style={{ marginTop: 10 }}>
                  {entry.additions.map((added, idx) => (
                    <span key={`add-${idx}`} className="result-tag">
                      <b>{added.key}</b>
                      <span>{added.value}</span>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() =>
                          onUpdate({
                            additions: entry.additions.filter((_, i) => i !== idx),
                          })
                        }
                        aria-label={isNl ? 'Verwijder veld' : 'Remove field'}
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {inspection.capabilities.supportsAdd && (
                <details className="beeld-advanced-add">
                  <summary>
                    <Sparkles size={13} />
                    <span>{isNl ? 'Extra los veld toevoegen (optioneel)' : 'Add extra tag field (optional)'}</span>
                  </summary>
                  <div className="universal-add-field-bar" style={{ marginTop: 10 }}>
                    <input
                      type="text"
                      className="universal-add-input"
                      placeholder={isNl ? 'Tag naam (bijv. Artist, Copyright)' : 'Tag key (e.g. Artist, Copyright)'}
                      value={entry.newKey}
                      onChange={(e) => onUpdate({ newKey: e.target.value })}
                    />
                    <input
                      type="text"
                      className="universal-add-input universal-add-val"
                      placeholder={isNl ? 'Waarde' : 'Value'}
                      value={entry.newValue}
                      onChange={(e) => onUpdate({ newValue: e.target.value })}
                    />
                    <button type="button" className="soft-button" onClick={handleAddField}>
                      <Plus size={14} />
                      <span>{isNl ? 'Toevoegen' : 'Add'}</span>
                    </button>
                  </div>
                </details>
              )}
            </section>
          )}

          {/* Execute & Output Filename Bar */}
          <div className="universal-execute-bar">
            <label className="universal-filename-field">
              <span>{isNl ? 'Uitvoerbestandsnaam' : 'Output filename'}</span>
              <input
                type="text"
                value={entry.outputFilename}
                onChange={(e) => onUpdate({ outputFilename: e.target.value })}
              />
            </label>

            <div className="universal-execute-actions">
              <span className="universal-pending-hint tabular-nums">
                {willBeRemovedCount > 0
                  ? isNl
                    ? `${willBeRemovedCount} verborgen veld(en) worden gewist`
                    : `${willBeRemovedCount} hidden field(s) will be removed`
                  : isNl
                    ? 'Klaar om op te schonen'
                    : 'Ready to clean'}
              </span>

              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                transition={snappySpring}
                className="primary-button"
                disabled={entry.processing || entry.working || !!inspection.summary.encrypted}
                onClick={onProcess}
              >
                {entry.processing ? <span className="spinner" /> : <Zap size={16} />}
                <span>
                  {entry.processing
                    ? isNl
                      ? 'Bezig met opschonen...'
                      : 'Cleaning...'
                    : entry.result
                      ? isNl
                        ? 'Opnieuw opschonen'
                        : 'Clean again'
                      : isNl
                        ? 'Opschonen & Verifiëren'
                        : 'Clean & Verify'}
                </span>
              </motion.button>
            </div>
          </div>

          {/* Independent Verification Report (Before & After) */}
          {entry.result && (
            <section className="metadata-section result-section universal-verification-panel">
              <div className="section-title-line">
                <h4>
                  <span className="section-icon result-icon">
                    <ShieldCheck size={15} />
                  </span>
                  {isNl ? 'Resultaat na opschonen' : 'Result after cleaning'}
                </h4>

                <button
                  type="button"
                  className="primary-button"
                  onClick={() =>
                    downloadBlob(
                      entry.result!.bytes,
                      entry.result!.mimeType,
                      entry.result!.outputFilename,
                    )
                  }
                >
                  <ArrowDownToLine size={15} />
                  <span>{isNl ? 'Download schoon bestand' : 'Download cleaned file'}</span>
                </button>
              </div>

              <div className="universal-report-metrics tabular-nums">
                <div className="universal-metric-box">
                  <span>{isNl ? 'Bestandsgrootte' : 'File Size'}</span>
                  <strong>
                    {formatSize(entry.result.report.originalSizeBytes)} →{' '}
                    {formatSize(entry.result.report.outputSizeBytes)}
                  </strong>
                </div>
                <div className="universal-metric-box">
                  <span>{isNl ? 'Verwijderd' : 'Removed'}</span>
                  <strong className="text-mint">{entry.result.report.removedCount}</strong>
                </div>
                <div className="universal-metric-box">
                  <span>{isNl ? 'Ingevuld' : 'Written'}</span>
                  <strong>
                    {entry.result.report.modifiedCount + entry.result.report.addedCount}
                  </strong>
                </div>
                <div className="universal-metric-box">
                  <span>{isNl ? 'Resterend' : 'Remaining'}</span>
                  <strong>{entry.result.report.remainingCount}</strong>
                </div>
              </div>

              <div className="universal-integrity-row">
                <Check size={15} className="text-mint" />
                <span>{entry.result.report.contentIntegrityDetails}</span>
              </div>

              {/* Account Vault Sync Status */}
              {isAuthenticated ? (
                entry.savingToAccount ? (
                  <div className="universal-account-sync">
                    <span className="spinner" />
                    <span>
                      {isNl
                        ? 'Bezig met opslaan in jouw Untagged bibliotheek...'
                        : 'Saving to your Untagged library...'}
                    </span>
                  </div>
                ) : entry.saveError ? (
                  <div className="error-note" style={{ marginTop: 12 }}>
                    <AlertTriangle size={14} />
                    <span>{entry.saveError}</span>
                  </div>
                ) : entry.savedAssetId ? (
                  <div className="universal-account-sync is-saved">
                    <div className="universal-account-sync-info">
                      <Cloud size={15} className="text-mint" />
                      <span>
                        {isNl
                          ? 'Opgeslagen in jouw Untagged bibliotheek en auditgeschiedenis.'
                          : 'Saved to your Untagged library and audit history.'}
                      </span>
                    </div>
                    {onOpenLibrary && (
                      <button type="button" className="soft-button" onClick={onOpenLibrary}>
                        <Library size={14} />
                        <span>{isNl ? 'Bekijk in Untagged' : 'Open Untagged'}</span>
                      </button>
                    )}
                  </div>
                ) : null
              ) : (
                <div className="universal-account-sync">
                  <div className="universal-account-sync-info">
                    <Cloud size={15} className="text-mint" />
                    <span>
                      {isNl
                        ? 'Log in om al je opgeschoonde Beeld en Zip bestanden te bewaren in je 500 MB accountopslag.'
                        : 'Sign in to archive all cleaned Beeld and Zip assets in your 500 MB account vault.'}
                    </span>
                  </div>
                  {onRequestAuth && (
                    <button type="button" className="soft-button" onClick={onRequestAuth}>
                      <LogIn size={14} />
                      <span>{isNl ? 'Inloggen' : 'Sign in'}</span>
                    </button>
                  )}
                </div>
              )}

              {/* Nested ZIP item breakdown */}
              {entry.result.report.nestedReports && entry.result.report.nestedReports.length > 0 && (
                <div className="universal-nested-list">
                  <div className="section-eyebrow" style={{ marginBottom: 8 }}>
                    {isNl ? 'VERWERKTE ARCHIEFBESTANDEN' : 'PROCESSED ARCHIVE ENTRIES'}
                  </div>
                  {entry.result.report.nestedReports.map((item, idx) => (
                    <div key={`${item.path}-${idx}`} className="universal-nested-row">
                      <code className="universal-nested-path">{item.path}</code>
                      <span className="universal-nested-status">
                        {item.status === 'removed_junk'
                          ? isNl
                            ? 'OS rommel gewist'
                            : 'OS junk removed'
                          : item.status === 'cleaned'
                            ? isNl
                              ? `Opgeschoond (${item.removedCount ?? 0} gewist)`
                              : `Cleaned (${item.removedCount ?? 0} removed)`
                            : item.status === 'skipped'
                              ? item.reason || (isNl ? 'Overgeslagen' : 'Skipped')
                              : isNl
                                ? 'Inhoud behouden'
                                : 'Payload preserved'}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Remaining fields summary if any */}
              {entry.result.report.remaining.length > 0 && (
                <div className="result-tags" style={{ marginTop: 12 }}>
                  {entry.result.report.remaining.map((rem, idx) => (
                    <span className="result-tag" key={`${rem.uid}-${idx}`}>
                      <b>{rem.key}</b>
                      <span>
                        {(rem.after || '').length > 48
                          ? `${(rem.after || '').slice(0, 48)}...`
                          : rem.after}
                      </span>
                    </span>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </motion.article>
  )
}
