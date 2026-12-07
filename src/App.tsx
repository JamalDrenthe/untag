import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertCircle,
  ArrowDownToLine,
  AudioLines,
  Check,
  ChevronDown,
  Coins,
  FileAudio2,
  FolderArchive,
  Globe2,
  Image as ImageIcon,
  Library,
  Music2,
  Plus,
  Settings2,
  Upload,
  X,
  Zap,
} from 'lucide-react'
import { PortalHomePage, type LandingCategory } from './PortalHomePage'
import { LandingPage } from './LandingPage'
import { CategoryLandingPage } from './CategoryLandingPage'
import { AuthPage } from './AuthPage'
import { UntaggedLibraryView } from './UntaggedLibraryView'
import { CreditsShopView } from './CreditsShopView'
import { ProfileDefaultsView } from './ProfileDefaultsView'
import { HamburgerDrawer, HamburgerTrigger } from './components/HamburgerMenu'
import { UniversalStudio, type UniversalSavedAssetPayload } from './components/UniversalStudio'
import { SonicWaveBars, snappySpring, studioSpring } from './components/MotionPrimitives'
import { zipSync } from 'fflate'
import {
  DEFAULT_PROFILE,
  PROFILE_FIELDS,
  TAG_FIELDS,
  analyzeAudio,
  formatDuration,
  suggest,
  type AudioAnalysis,
  type AudioFormat,
  type Inspection,
  type Profile,
  type TagSet,
} from './lib/untag'
import {
  DEFAULT_STORAGE_QUOTA_BYTES,
  buildCleanFilename,
  computeStorageStatsFromRecords,
  ensureUserAccount,
  fetchCreditTransactions,
  fetchUntaggedTracks,
  inspectDirtyTagsRemoved,
  sanitizeProfileForFirestore,
  saveUserProfileDefaults,
  spendCreditAndRecordUntaggedTrack,
  uploadCleanedAudioToAccount,
  type AccountStorageStats,
  type CreditTransaction,
  type SavedPaymentCard,
  type UntaggedTrackRecord,
} from './lib/untag/account'
import { auth, firebaseConfigured } from './lib/firebase'
import { onAuthStateChanged, signOut, type User } from 'firebase/auth'
import { fieldName, groupName, metadataLabel, metadataValue, translate, type Language } from './translations'

type Theme = 'dark' | 'light'
type AppRoute = 'landing' | 'music' | 'beeld' | 'zip' | 'login' | 'register' | 'dashboard'
type DashboardTab = 'studio' | 'untagged' | 'credits' | 'profile'

interface AudioEntry {
  id: string
  file: File
  inspection?: Inspection
  tags?: TagSet
  result?: Inspection
  cleaned?: Blob
  local: boolean
  working: boolean
  cleaning: boolean
  analyzing?: boolean
  analysis?: AudioAnalysis
  analysisError?: string
  error?: string
  savedTrackId?: string
}

function parseRouteFromLocation(): { route: AppRoute; tab: DashboardTab } {
  if (typeof window === 'undefined') return { route: 'landing', tab: 'studio' }
  const hash = window.location.hash.toLowerCase().replace(/^#\/?/, '')
  const path = window.location.pathname.toLowerCase().replace(/^\/+|\/+$/g, '')
  const target = hash || path

  if (target === 'music' || target === 'audio') {
    return { route: 'music', tab: 'studio' }
  }
  if (target === 'beeld' || target === 'media' || target === 'image') {
    return { route: 'beeld', tab: 'studio' }
  }
  if (target === 'zip' || target === 'archive') {
    return { route: 'zip', tab: 'studio' }
  }
  if (target === 'login' || target === 'signin') {
    return { route: 'login', tab: 'studio' }
  }
  if (target === 'register' || target === 'signup') {
    return { route: 'register', tab: 'studio' }
  }
  if (target === 'untagged' || target === 'dashboard/untagged') {
    return { route: 'dashboard', tab: 'untagged' }
  }
  if (target === 'credits' || target === 'dashboard/credits') {
    return { route: 'dashboard', tab: 'credits' }
  }
  if (target === 'profile' || target === 'dashboard/profile') {
    return { route: 'dashboard', tab: 'profile' }
  }
  if (target === 'app' || target === 'dashboard' || target === 'studio' || target === 'dashboard/studio' || window.location.search.includes('app')) {
    return { route: 'dashboard', tab: 'studio' }
  }
  return { route: 'landing', tab: 'studio' }
}

function readStoredProfile(): Profile {
  try {
    const stored = localStorage.getItem('untag-profile')
    return stored ? sanitizeProfileForFirestore(JSON.parse(stored), DEFAULT_PROFILE) : DEFAULT_PROFILE
  } catch {
    return DEFAULT_PROFILE
  }
}

function imageBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  }
  return btoa(binary)
}

function base64Url(value: string): string {
  const bytes = new TextEncoder().encode(value)
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function base64Bytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

function workerRequest<T>(request: {
  operation: 'inspect' | 'clean'
  bytes: ArrayBuffer
  filename: string
  format?: AudioFormat
  tags?: TagSet
}): Promise<T> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./lib/untag/audio.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (event: MessageEvent<{ result?: T; error?: string }>) => {
      worker.terminate()
      if (event.data.error) reject(new Error(event.data.error))
      else resolve(event.data.result as T)
    }
    worker.onerror = (event) => {
      worker.terminate()
      reject(new Error(event.message || 'Audio worker failed.'))
    }
    worker.postMessage(request, [request.bytes])
  })
}

async function inspectOnDevice(file: File): Promise<Inspection> {
  const bytes = await file.arrayBuffer()
  return workerRequest<Inspection>({ operation: 'inspect', bytes, filename: file.name })
}

async function inspectThroughApi(file: File): Promise<Inspection> {
  const response = await fetch('/api/inspect', {
    method: 'POST',
    headers: { 'X-Filename': file.name, 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  })
  if (!response.ok) throw new Error(await responseMessage(response))
  return response.json() as Promise<Inspection>
}

async function responseMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string }
    return body.error || `Request failed (${response.status}).`
  } catch {
    return `Request failed (${response.status}).`
  }
}

async function inspectBlob(blob: Blob, filename: string): Promise<{ result: Inspection; local: boolean }> {
  try {
    const response = await fetch('/api/inspect', {
      method: 'POST',
      headers: { 'X-Filename': filename, 'Content-Type': blob.type || 'application/octet-stream' },
      body: blob,
    })
    if (!response.ok) throw new Error(await responseMessage(response))
    return { result: (await response.json()) as Inspection, local: false }
  } catch {
    const bytes = await blob.arrayBuffer()
    return { result: await workerRequest<Inspection>({ operation: 'inspect', bytes, filename }), local: true }
  }
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function userFacingError(error: unknown, language: Language): string {
  const message = error instanceof Error ? error.message : ''
  if (/INSUFFICIENT_CREDITS/i.test(message)) {
    return language === 'nl'
      ? 'Je hebt onvoldoende credits (0) om deze track te untaggen. Koop nieuwe credits om door te gaan.'
      : 'You have insufficient credits (0) to untag this track. Buy new credits to continue.'
  }
  if (/STORAGE_QUOTA_EXCEEDED/i.test(message)) {
    return language === 'nl'
      ? 'Je accountopslag zit vol. Verwijder eerst een eerder opgeschoond bestand in jouw Untagged bibliotheek.'
      : 'Your account storage quota is full. Delete a previously saved item in your Untagged library first.'
  }
  if (/RF64/i.test(message)) return language === 'nl' ? 'RF64 WAV bestanden worden niet ondersteund.' : 'RF64 WAV files are not supported.'
  if (/Only MP3 and WAV/i.test(message)) return language === 'nl' ? 'Alleen MP3 en WAV bestanden worden ondersteund.' : 'Only MP3 and WAV files are supported.'
  if (/100 MB/i.test(message)) return language === 'nl' ? 'Bestanden mogen maximaal 100 MB zijn.' : 'Files must be 100 MB or smaller.'
  return message || (language === 'nl' ? 'Verwerken is niet gelukt.' : 'Processing failed.')
}

function App() {
  const initialLocation = parseRouteFromLocation()
  const [route, setRoute] = useState<AppRoute>(initialLocation.route)
  const [activeTab, setActiveTab] = useState<DashboardTab>(initialLocation.tab)
  const [language, setLanguage] = useState<Language>(() => (localStorage.getItem('untag-language') as Language) || 'nl')
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem('untag-theme') as Theme) || 'dark')
  const [profile, setProfile] = useState<Profile>(readStoredProfile)
  const [credits, setCredits] = useState<number>(5)
  const [totalUntagged, setTotalUntagged] = useState<number>(0)
  const [paymentCard, setPaymentCard] = useState<SavedPaymentCard | null>(null)
  const [cardVerificationBonusGranted, setCardVerificationBonusGranted] = useState<boolean>(false)
  const [untaggedTracks, setUntaggedTracks] = useState<UntaggedTrackRecord[]>([])
  const [transactions, setTransactions] = useState<CreditTransaction[]>([])
  const [storageStats, setStorageStats] = useState<AccountStorageStats>({
    totalMusicCleaned: 0,
    totalBeeldCleaned: 0,
    totalZipCleaned: 0,
    storageUsedBytes: 0,
    storageMusicBytes: 0,
    storageBeeldBytes: 0,
    storageZipBytes: 0,
    storageQuotaBytes: DEFAULT_STORAGE_QUOTA_BYTES,
  })
  const [entries, setEntries] = useState<AudioEntry[]>([])
  const [dragging, setDragging] = useState(false)
  const [notice, setNotice] = useState('')
  const [insufficientCreditsPrompt, setInsufficientCreditsPrompt] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const [authReady, setAuthReady] = useState(!firebaseConfigured)
  const [zipBusy, setZipBusy] = useState(false)
  const [toast, setToast] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [studioCategory, setStudioCategory] = useState<'music' | 'beeld' | 'zip'>('music')
  const inputRef = useRef<HTMLInputElement>(null)
  const t = (key: Parameters<typeof translate>[1]) => translate(language, key)
  const isNl = language === 'nl'

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast(''), 2800)
  }, [])

  const navigate = useCallback((nextRoute: AppRoute, nextTab?: DashboardTab) => {
    setRoute(nextRoute)
    if (nextTab) setActiveTab(nextTab)
    if (typeof window !== 'undefined') {
      if (nextRoute === 'landing') {
        window.location.hash = ''
      } else if (nextRoute === 'music' || nextRoute === 'beeld' || nextRoute === 'zip') {
        window.location.hash = nextRoute
      } else if (nextRoute === 'login') {
        window.location.hash = 'login'
      } else if (nextRoute === 'register') {
        window.location.hash = 'register'
      } else if (nextRoute === 'dashboard') {
        const tabSlug = nextTab || 'studio'
        window.location.hash = tabSlug === 'studio' ? 'dashboard' : tabSlug
      }
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }, [])

  useEffect(() => {
    const handleHashChange = () => {
      const parsed = parseRouteFromLocation()
      setRoute(parsed.route)
      setActiveTab(parsed.tab)
    }
    window.addEventListener('hashchange', handleHashChange)
    window.addEventListener('popstate', handleHashChange)
    return () => {
      window.removeEventListener('hashchange', handleHashChange)
      window.removeEventListener('popstate', handleHashChange)
    }
  }, [])

  const groups = useMemo(() => [...new Set(TAG_FIELDS.map(({ group }) => group))], [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('untag-theme', theme)
  }, [theme])

  useEffect(() => {
    localStorage.setItem('untag-language', language)
    document.documentElement.lang = language
  }, [language])

  const refreshAccountLibrary = useCallback(async (uid: string) => {
    const [tracksList, txList] = await Promise.all([
      fetchUntaggedTracks(uid).catch(() => []),
      fetchCreditTransactions(uid).catch(() => []),
    ])
    setUntaggedTracks(tracksList)
    setTransactions(txList)
  }, [])

  useEffect(() => {
    if (!auth) {
      try {
        const raw = localStorage.getItem('untag_local_user')
        if (raw) {
          const parsed = JSON.parse(raw) as { uid: string; email?: string; displayName?: string }
          setUser({
            uid: parsed.uid || 'local-studio-user',
            email: parsed.email || 'studio@local.dev',
            displayName: parsed.displayName || 'Producer',
            getIdToken: async () => '',
          } as unknown as User)
        }
      } catch {
        // Ignore invalid local user cache
      }
      setAuthReady(true)
      return
    }
    return onAuthStateChanged(auth, (nextUser) => {
      if (nextUser) {
        setUser(nextUser)
        setAuthReady(true)
        return
      }
      try {
        const params = new URLSearchParams(window.location.search)
        const raw = localStorage.getItem('untag_local_user')
        if (raw || params.get('autostart') === '1') {
          const parsed = raw
            ? (JSON.parse(raw) as { uid: string; email?: string; displayName?: string })
            : { uid: 'local-studio-user', email: 'studio@local.dev', displayName: 'Producer' }
          setUser({
            uid: parsed.uid || 'local-studio-user',
            email: parsed.email || 'studio@local.dev',
            displayName: parsed.displayName || 'Producer',
            getIdToken: async () => '',
          } as unknown as User)
          setAuthReady(true)
          return
        }
      } catch {
        // Ignore invalid local user cache
      }
      setUser(null)
      setAuthReady(true)
    })
  }, [])

  // Load account profile, credit balance, storage stats, payment card status, untagged library, and transactions when logged in
  useEffect(() => {
    if (!user) {
      setUntaggedTracks([])
      setTransactions([])
      setStorageStats({
        totalMusicCleaned: 0,
        totalBeeldCleaned: 0,
        totalZipCleaned: 0,
        storageUsedBytes: 0,
        storageMusicBytes: 0,
        storageBeeldBytes: 0,
        storageZipBytes: 0,
        storageQuotaBytes: DEFAULT_STORAGE_QUOTA_BYTES,
      })
      return
    }
    void ensureUserAccount(user, readStoredProfile())
      .then((accountData) => {
        setProfile(accountData.profile)
        setCredits(accountData.credits)
        setTotalUntagged(accountData.totalUntagged)
        setPaymentCard(accountData.paymentCard ?? null)
        setCardVerificationBonusGranted(Boolean(accountData.cardVerificationBonusGranted))
        setStorageStats({
          totalMusicCleaned: accountData.totalMusicCleaned,
          totalBeeldCleaned: accountData.totalBeeldCleaned,
          totalZipCleaned: accountData.totalZipCleaned,
          storageUsedBytes: accountData.storageUsedBytes,
          storageMusicBytes: accountData.storageMusicBytes,
          storageBeeldBytes: accountData.storageBeeldBytes,
          storageZipBytes: accountData.storageZipBytes,
          storageQuotaBytes: accountData.storageQuotaBytes,
        })
        localStorage.setItem('untag-profile', JSON.stringify(accountData.profile))
      })
      .catch(() => undefined)
    void refreshAccountLibrary(user.uid)
  }, [user, refreshAccountLibrary])

  // Enforce protected dashboard: redirect unauthenticated visitors to login page
  useEffect(() => {
    if (!authReady) return
    if (route === 'dashboard' && !user) {
      navigate('login')
    } else if ((route === 'login' || route === 'register') && user) {
      navigate('dashboard', activeTab)
    }
  }, [authReady, route, user, navigate, activeTab])

  const setEntry = useCallback((id: string, update: Partial<AudioEntry>) => {
    setEntries((current) => current.map((entry) => (entry.id === id ? { ...entry, ...update } : entry)))
  }, [])

  const runAnalysis = useCallback(
    async (entry: AudioEntry, autoApply = false) => {
      if (entry.analyzing) return
      setEntry(entry.id, { analyzing: true, analysisError: undefined })
      try {
        const analysis = await analyzeAudio(entry.file)
        setEntries((current) =>
          current.map((item) => {
            if (item.id !== entry.id) return item
            const shouldFillBpm = autoApply && item.tags && !item.tags.bpm
            const shouldFillKey = autoApply && item.tags && !item.tags.initialkey
            const nextTags =
              item.tags && (shouldFillBpm || shouldFillKey)
                ? {
                    ...item.tags,
                    bpm: shouldFillBpm ? String(analysis.bpm) : item.tags.bpm,
                    initialkey: shouldFillKey ? analysis.standardKey : item.tags.initialkey,
                  }
                : item.tags
            return {
              ...item,
              analyzing: false,
              analysis,
              analysisError: undefined,
              tags: nextTags,
            }
          }),
        )
        showToast(`${analysis.bpm} BPM • ${analysis.displayKey}`)
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Analysis failed'
        console.warn('Audio analysis error:', err)
        setEntry(entry.id, { analyzing: false, analysisError: message })
      }
    },
    [setEntry, showToast],
  )

  const applyAnalysis = useCallback(
    (entry: AudioEntry) => {
      if (!entry.analysis || !entry.tags) return
      setEntries((current) =>
        current.map((item) => {
          if (item.id !== entry.id || !item.tags || !item.analysis) return item
          return {
            ...item,
            tags: {
              ...item.tags,
              bpm: String(item.analysis.bpm),
              initialkey: item.analysis.standardKey,
            },
          }
        }),
      )
      showToast(isNl ? 'BPM & Key overgenomen in metadata' : 'BPM & Key applied to metadata')
    },
    [isNl, showToast],
  )

  const processFile = useCallback(
    async (entry: AudioEntry) => {
      try {
        let inspection: Inspection
        let local = false
        try {
          inspection = await inspectThroughApi(entry.file)
        } catch {
          inspection = await inspectOnDevice(entry.file)
          local = true
        }
        setEntry(entry.id, {
          inspection,
          tags: suggest(inspection, entry.file.name, profile),
          local,
          working: false,
        })
        void runAnalysis(entry, true)
      } catch (error) {
        setEntry(entry.id, { working: false, error: userFacingError(error, language) })
      }
    },
    [profile, setEntry, language, runAnalysis],
  )

  const analyzeAll = useCallback(async () => {
    const unanalyzed = entries.filter((item) => !item.analysis && !item.analyzing)
    for (const item of unanalyzed) {
      await runAnalysis(item, true)
    }
  }, [entries, runAnalysis])

  const addFiles = useCallback(
    (files: FileList | File[]) => {
      const supported = Array.from(files).filter((file) => /\.(mp3|wav)$/i.test(file.name))
      const oversized = supported.filter((file) => file.size > 100 * 1024 * 1024)
      if (oversized.length) setNotice(t('fileTooLarge'))
      if (supported.length !== files.length) setNotice(t('maxFiles'))
      const accepted = supported.filter((file) => file.size <= 100 * 1024 * 1024)
      const added = accepted.map((file) => ({
        id: crypto.randomUUID(),
        file,
        local: false,
        working: true,
        cleaning: false,
      }))
      setEntries((current) => [...current, ...added])
      added.forEach((entry) => void processFile(entry))
    },
    [processFile, language],
  )

  const updateTag = (id: string, key: keyof TagSet, value: string | TagSet['cover']) => {
    setEntries((current) =>
      current.map((entry) =>
        entry.id === id && entry.tags ? { ...entry, tags: { ...entry.tags, [key]: value } } : entry,
      ),
    )
  }

  const applyShared = (entry: AudioEntry) => {
    if (!entry.tags) return
    const shared = Object.fromEntries(
      PROFILE_FIELDS.map(({ key }) => [key, entry.tags?.[key]]),
    ) as Partial<TagSet>
    setEntries((current) =>
      current.map((other) =>
        other.id !== entry.id && other.tags ? { ...other, tags: { ...other.tags, ...shared } } : other,
      ),
    )
    showToast(isNl ? 'Gedeelde metadata toegepast' : 'Shared metadata applied')
  }

  const cleanEntry = async (entry: AudioEntry, shouldDownload = true): Promise<Blob | undefined> => {
    if (!entry.tags || !entry.inspection) return undefined

    // 1. Check credit balance first (1 track untag = 1 credit)
    if (credits < 1) {
      setInsufficientCreditsPrompt(true)
      setEntry(entry.id, {
        error: isNl
          ? 'Onvoldoende credits (0). Koop nieuwe credits om deze track te untaggen.'
          : 'Insufficient credits (0). Buy credits to untag this track.',
      })
      return undefined
    }

    setInsufficientCreditsPrompt(false)
    setEntry(entry.id, { cleaning: true, error: undefined })

    try {
      let output: Blob
      let local = true

      // Bit-perfect client-side cleaning in browser Web Worker (zero re-encoding), with Edge API fallback
      try {
        const bytes = await entry.file.arrayBuffer()
        const cleaned = await workerRequest<ArrayBuffer>({
          operation: 'clean',
          bytes,
          filename: entry.file.name,
          format: entry.inspection.format,
          tags: entry.tags,
        })
        output = new Blob([cleaned], {
          type: entry.inspection.format === 'wav' ? 'audio/wav' : 'audio/mpeg',
        })
        local = true
      } catch {
        let response: Response
        if (entry.tags.cover?.data) {
          const form = new FormData()
          const tags = { ...entry.tags, cover: null }
          form.append('file', entry.file, entry.file.name)
          form.append('tags', JSON.stringify(tags))
          form.append(
            'cover',
            new File([base64Bytes(entry.tags.cover.data)], 'cover-image', {
              type: entry.tags.cover.mime,
            }),
          )
          response = await fetch('/api/clean', { method: 'POST', body: form })
        } else {
          response = await fetch('/api/clean', {
            method: 'POST',
            headers: {
              'X-Filename': entry.file.name,
              'X-Tags': base64Url(JSON.stringify(entry.tags)),
              'Content-Type': entry.file.type || 'application/octet-stream',
            },
            body: entry.file,
          })
        }
        if (!response.ok) throw new Error(await responseMessage(response))
        output = await response.blob()
        local = false
      }

      const inspected = await inspectBlob(output, entry.file.name)
      local ||= inspected.local

      const cleanFilename = buildCleanFilename(entry.file.name, entry.tags)
      const trackId = crypto.randomUUID()

      // Save cleaned audio file (R2 / Firebase Storage / Local Vault) + metadata + deduct 1 credit
      if (user) {
        const storageResult = await uploadCleanedAudioToAccount(user, trackId, cleanFilename, output)
        const removedDirty = inspectDirtyTagsRemoved(entry.inspection.items)
        const writtenTags = Object.fromEntries(
          Object.entries(entry.tags)
            .filter(([key, val]) => key !== 'cover' && typeof val === 'string' && val.trim() !== '')
            .map(([k, v]) => [k, String(v)]),
        )

        const trackRecord: UntaggedTrackRecord = {
          id: trackId,
          uid: user.uid,
          category: 'music',
          title: entry.tags.title || cleanFilename.replace(/\.(mp3|wav)$/i, ''),
          artist: entry.tags.artist || profile.artist || 'Jamal Drenthe',
          album: entry.tags.album || '',
          genre: entry.tags.genre || '',
          originalFilename: entry.file.name,
          cleanFilename,
          format: entry.inspection.format,
          sizeBytes: output.size,
          duration: entry.inspection.duration,
          bpm: entry.tags.bpm || (entry.analysis ? String(entry.analysis.bpm) : undefined),
          initialkey: entry.tags.initialkey || entry.analysis?.standardKey,
          camelotKey: entry.analysis?.camelot,
          displayKey: entry.analysis?.displayKey || entry.tags.initialkey,
          removedDirtyTagsCount: removedDirty.length,
          removedDirtyTags: removedDirty,
          writtenTagsCount: Object.keys(writtenTags).length,
          writtenTags,
          resultItems: inspected.result.items,
          audioInfo: inspected.result.audio,
          storageProvider: storageResult.storageProvider,
          storageKey: storageResult.storageKey,
          downloadUrl: storageResult.downloadUrl,
          createdAt: new Date().toISOString(),
        }

        const { newCredits, transaction, storage } = await spendCreditAndRecordUntaggedTrack(
          user,
          trackRecord,
        )
        setCredits(newCredits)
        setTotalUntagged((prev) => prev + 1)
        setUntaggedTracks((prev) => [trackRecord, ...prev])
        setTransactions((prev) => [transaction, ...prev])
        setStorageStats(storage)
      }

      setEntry(entry.id, {
        cleaned: output,
        result: inspected.result,
        cleaning: false,
        local: entry.local || local,
        savedTrackId: trackId,
      })

      if (shouldDownload) download(output, cleanFilename)
      showToast(
        isNl
          ? `Track opgeschoond & opgeslagen in Untagged (-1 credit)`
          : `Track cleaned & saved to Untagged (-1 credit)`,
      )
      return output
    } catch (error) {
      if (error instanceof Error && /INSUFFICIENT_CREDITS/i.test(error.message)) {
        setInsufficientCreditsPrompt(true)
      }
      setEntry(entry.id, { cleaning: false, error: userFacingError(error, language) })
      return undefined
    }
  }

  const cleanAll = async () => {
    const pending = entries.filter((entry) => entry.inspection && !entry.cleaned)
    for (const entry of pending) await cleanEntry(entry)
  }

  const downloadZip = async () => {
    setZipBusy(true)
    try {
      const files: Record<string, Uint8Array> = {}
      for (const entry of entries.filter((item) => item.inspection)) {
        const blob = entry.cleaned ?? (await cleanEntry(entry, false))
        if (!blob) continue
        const cleanName = entry.tags ? buildCleanFilename(entry.file.name, entry.tags) : entry.file.name
        const duplicate = entries.filter((candidate) => candidate.file.name === entry.file.name).length > 1
        const extension = cleanName.match(/(\.[^.]+)$/)?.[1] ?? ''
        const base = cleanName.replace(/(\.[^.]+)$/, '')
        const filename = duplicate ? `${base}-${entry.id.slice(0, 6)}${extension}` : cleanName
        files[filename] = new Uint8Array(await blob.arrayBuffer())
      }
      if (Object.keys(files).length) download(new Blob([zipSync(files)]), 'untag-cleaned.zip')
    } finally {
      setZipBusy(false)
    }
  }

  const saveProfile = async (next: Profile) => {
    setProfile(next)
    localStorage.setItem('untag-profile', JSON.stringify(next))
    if (user) {
      try {
        await saveUserProfileDefaults(user, next)
      } catch {
        setNotice(t('saveError'))
      }
    }
    showToast(t('saved'))
  }

  const handleCover = async (id: string, file?: File) => {
    if (!file) return
    if (file.size > 10 * 1024 * 1024 || !['image/jpeg', 'image/png'].includes(file.type)) {
      setNotice(isNl ? 'Kies een afbeelding tot 10 MB.' : 'Choose an image up to 10 MB.')
      return
    }
    const data = imageBase64(new Uint8Array(await file.arrayBuffer()))
    updateTag(id, 'cover', { mime: file.type, data })
  }

  const handleDrop = (event: DragEvent) => {
    event.preventDefault()
    setDragging(false)
    addFiles(event.dataTransfer.files)
  }

  const handleLandingDrop = useCallback(
    (files: FileList) => {
      addFiles(files)
      if (user) {
        navigate('dashboard', 'studio')
      } else {
        navigate('login')
      }
    },
    [addFiles, user, navigate],
  )

  const handleLocalAuth = useCallback((email: string, displayName?: string) => {
    const localSession = {
      uid: 'local-studio-user',
      email: email || 'studio@local.dev',
      displayName: displayName || 'Producer',
    }
    try {
      localStorage.setItem('untag_local_user', JSON.stringify(localSession))
    } catch {
      // Ignore storage error
    }
    setUser({
      ...localSession,
      getIdToken: async () => '',
    } as unknown as User)
  }, [])

  const handleSignOut = async () => {
    if (auth) {
      await signOut(auth)
    } else {
      try {
        localStorage.removeItem('untag_local_user')
      } catch {
        // Ignore
      }
      setUser(null)
    }
    navigate('landing')
    showToast(isNl ? 'Je bent uitgelogd' : 'Signed out')
  }

  const logo = theme === 'dark' ? '/jdlogo-dark-transparent.png' : '/jdlogo-mark-light.png'
  const readyCount = entries.filter(({ cleaned }) => cleaned).length

  const toastNode = (
    <AnimatePresence>
      {toast && (
        <motion.div
          key="global-toast"
          initial={{ opacity: 0, y: 20, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.95 }}
          transition={snappySpring}
          className="toast"
          role="status"
        >
          <Check size={15} />
          <span>{toast}</span>
        </motion.div>
      )}
    </AnimatePresence>
  )

  const handleSelectCategory = useCallback(
    (category: LandingCategory) => {
      navigate(category)
    },
    [navigate],
  )

  const handleUniversalAssetSaved = useCallback((payload: UniversalSavedAssetPayload) => {
    setUntaggedTracks((prev) => [payload.record, ...prev.filter((item) => item.id !== payload.record.id)])
    setTransactions((prev) => [payload.transaction, ...prev.filter((t) => t.id !== payload.transaction.id)])
    setTotalUntagged((prev) => prev + 1)
    setStorageStats(payload.storage)
  }, [])

  const handleTracksChanged = useCallback(
    (deletedId?: string, nextStorage?: AccountStorageStats) => {
      if (deletedId) {
        setUntaggedTracks((prev) => {
          const remaining = prev.filter((item) => item.id !== deletedId)
          if (nextStorage) {
            setStorageStats(nextStorage)
          } else {
            setStorageStats((curr) => computeStorageStatsFromRecords(remaining, curr.storageQuotaBytes))
          }
          return remaining
        })
      }
      if (user) {
        void refreshAccountLibrary(user.uid)
      }
    },
    [refreshAccountLibrary, user],
  )

  // 1a. Portal Front Page (`/`) with logo + untag + selection menu (Music / Beeld / Zip)
  if (route === 'landing') {
    return (
      <div className="app-shell">
        <PortalHomePage
          language={language}
          theme={theme}
          onSwitchLanguage={(nextLang) => setLanguage(nextLang)}
          onSwitchTheme={(nextTheme) => setTheme(nextTheme)}
          onSelectCategory={handleSelectCategory}
          onOpenApp={() => navigate(user ? 'dashboard' : 'login', 'studio')}
          onLogin={() => navigate('login')}
          onRegister={() => navigate('register')}
          isAuthenticated={Boolean(user)}
        />
        {toastNode}
      </div>
    )
  }

  // 1b. Music Landing Page (`#music`)
  if (route === 'music') {
    return (
      <div className="app-shell">
        <LandingPage
          language={language}
          theme={theme}
          onSwitchLanguage={(nextLang) => setLanguage(nextLang)}
          onSwitchTheme={(nextTheme) => setTheme(nextTheme)}
          onGoPortal={() => navigate('landing')}
          onSelectCategory={handleSelectCategory}
          onOpenApp={() => navigate(user ? 'dashboard' : 'login', 'studio')}
          onLogin={() => navigate('login')}
          onRegister={() => navigate('register')}
          isAuthenticated={Boolean(user)}
          onDropFiles={handleLandingDrop}
        />
        {toastNode}
      </div>
    )
  }

  // 1c. Beeld (`#beeld`) & Zip (`#zip`) Landing Pages
  if (route === 'beeld' || route === 'zip') {
    return (
      <div className="app-shell">
        <CategoryLandingPage
          category={route}
          language={language}
          theme={theme}
          onSwitchLanguage={(nextLang) => setLanguage(nextLang)}
          onSwitchTheme={(nextTheme) => setTheme(nextTheme)}
          onGoPortal={() => navigate('landing')}
          onSelectCategory={handleSelectCategory}
          onOpenApp={() => {
            setStudioCategory(route)
            navigate(user ? 'dashboard' : 'login', 'studio')
          }}
          onLogin={() => {
            setStudioCategory(route)
            navigate('login')
          }}
          onRegister={() => {
            setStudioCategory(route)
            navigate('register')
          }}
          isAuthenticated={Boolean(user)}
          user={user}
          storageStats={storageStats}
          onAssetSaved={handleUniversalAssetSaved}
          onOpenLibrary={() => navigate(user ? 'dashboard' : 'login', 'untagged')}
        />
        {toastNode}
      </div>
    )
  }

  // 2. Standalone Login & Register Pages (`/login`, `#login`, `/register`, `#register`)
  if (route === 'login' || route === 'register' || !user) {
    return (
      <div className="app-shell">
        <AuthPage
          mode={route === 'register' ? 'register' : 'login'}
          language={language}
          theme={theme}
          onSwitchLanguage={(nextLang) => setLanguage(nextLang)}
          onSwitchTheme={(nextTheme) => setTheme(nextTheme)}
          onSwitchMode={(nextMode) => navigate(nextMode)}
          onBackToLanding={() => navigate('landing')}
          onSelectCategory={handleSelectCategory}
          onSuccess={() => navigate('dashboard', 'studio')}
          onLocalAuth={handleLocalAuth}
        />
        {toastNode}
      </div>
    )
  }

  // 3. Protected Studio Dashboard (`#dashboard`, `#untagged`, `#credits`, `#profile`)
  return (
    <div className="app-shell">
      {/* Sticky Minimalist Header with Always-On Hamburger Menu */}
      <header className="landing-nav dashboard-sticky-nav">
        <div className="landing-nav-inner">
          <a
            className="brand whitespace-nowrap shrink-0"
            href="/"
            onClick={(e) => {
              e.preventDefault()
              navigate('dashboard', 'studio')
            }}
            aria-label="untag dashboard"
          >
            <img src={logo} className="brand-mark" alt="JD" />
            <span className="brand-word">
              untag<span className="brand-period">.</span>
            </span>
          </a>

          {/* Always-On Hamburger Menu Only */}
          <div className="landing-nav-actions">
            <HamburgerTrigger
              isOpen={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
              language={language}
            />
          </div>
        </div>
      </header>

      <HamburgerDrawer
        isOpen={menuOpen}
        onClose={() => setMenuOpen(false)}
        context="dashboard"
        language={language}
        theme={theme}
        onSwitchLanguage={(nextLang) => setLanguage(nextLang)}
        onSwitchTheme={(nextTheme) => setTheme(nextTheme)}
        isAuthenticated={true}
        userEmail={user.email || undefined}
        credits={credits}
        studioQueueCount={entries.length}
        untaggedCount={untaggedTracks.length}
        activeDashboardTab={activeTab}
        onNavigateDashboardTab={(tab) => navigate('dashboard', tab)}
        onSelectLandingCategory={handleSelectCategory}
        onGoLanding={() => navigate('landing')}
        onSignOut={() => void handleSignOut()}
      />

      <main className="dashboard-main">
        {/* Tab 1: Studio (Untaggen) */}
        {activeTab === 'studio' && (
          <motion.div
            key="tab-studio"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={studioSpring}
          >
            {/* Studio Category Switcher (Music / Beeld / Zip) — 3 equal columns on mobile & desktop */}
            <div className="dashboard-studio-switcher" role="tablist" aria-label={isNl ? 'Studio type' : 'Studio mode'}>
              <button
                type="button"
                role="tab"
                aria-selected={studioCategory === 'music'}
                className={`dashboard-studio-switch-btn ${studioCategory === 'music' ? 'is-active' : ''}`}
                onClick={() => setStudioCategory('music')}
              >
                <Music2 size={16} className="shrink-0" />
                <span className="switch-btn-copy">
                  <strong>Music</strong>
                  <small>MP3 / WAV</small>
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={studioCategory === 'beeld'}
                className={`dashboard-studio-switch-btn ${studioCategory === 'beeld' ? 'is-active' : ''}`}
                onClick={() => setStudioCategory('beeld')}
              >
                <ImageIcon size={16} className="shrink-0" />
                <span className="switch-btn-copy">
                  <strong>Beeld</strong>
                  <small>JPG · PNG · PDF · MP4</small>
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={studioCategory === 'zip'}
                className={`dashboard-studio-switch-btn ${studioCategory === 'zip' ? 'is-active' : ''}`}
                onClick={() => setStudioCategory('zip')}
              >
                <FolderArchive size={16} className="shrink-0" />
                <span className="switch-btn-copy">
                  <strong>Zip</strong>
                  <small>ZIP Archief</small>
                </span>
              </button>
            </div>

            <section className="hero studio-hero-compact">
              <div className="hero-copy">
                <div className="eyebrow">
                  <span className="eyebrow-mark">
                    {studioCategory === 'music' ? (
                      <SonicWaveBars bars={3} />
                    ) : studioCategory === 'beeld' ? (
                      <ImageIcon size={14} />
                    ) : (
                      <FolderArchive size={14} />
                    )}
                  </span>
                  <span>
                    {studioCategory === 'music'
                      ? `${t('kicker')} • 1 TRACK = 1 CREDIT`
                      : studioCategory === 'beeld'
                        ? isNl
                          ? 'BEELD STUDIO • JPG · PNG · PDF · MP4'
                          : 'VISUAL STUDIO • JPG · PNG · PDF · MP4'
                        : isNl
                          ? 'ZIP STUDIO • ARCHIEF & DEEP CLEAN'
                          : 'ZIP STUDIO • ARCHIVE & DEEP CLEAN'}
                  </span>
                </div>
                <h1>
                  {studioCategory === 'music'
                    ? t('headline')
                    : studioCategory === 'beeld'
                      ? isNl
                        ? 'Verwijder en bewerk metadata in foto, PDF en video.'
                        : 'Strip and edit metadata in photos, PDF, and video.'
                      : isNl
                        ? 'Zuiver ZIP archieven en ingesloten bestanden.'
                        : 'Sanitize ZIP archives and nested files.'}
                </h1>
                <p>
                  {studioCategory === 'music'
                    ? t('intro')
                    : studioCategory === 'beeld'
                      ? isNl
                        ? 'Inspecteer verborgen EXIF, GPS, XMP, PDF auteursvelden en MP4 containers. Vul optioneel schone gegevens in en download zonder hercompressie.'
                        : 'Inspect hidden EXIF, GPS, XMP, PDF author fields, and MP4 containers. Optionally write clean fields and download with zero recompression.'
                      : isNl
                        ? 'Wis macOS systeemrommel (__MACOSX, .DS_Store), archiefcommentaar en tijdstempels of schoon ingesloten bestanden direct mee op.'
                        : 'Remove macOS system junk (__MACOSX, .DS_Store), archive comments, and timestamps, or recursively clean nested files in one pass.'}
                </p>
                <div className="hero-proof">
                  <span>
                    <Check size={15} />
                    {studioCategory === 'music'
                      ? isNl
                        ? '100% Bitperfect (Geen hercodering)'
                        : '100% Bit-perfect (No re-encoding)'
                      : studioCategory === 'beeld'
                        ? isNl
                          ? 'Originele pixels, pagina’s en videostreams blijven intact'
                          : 'Original pixels, pages, and video streams stay untouched'
                        : isNl
                          ? 'Archive Mode en recursieve Deep Clean in je browser'
                          : 'Archive Mode and recursive Deep Clean in your browser'}
                  </span>
                  <span>
                    <Check size={15} />
                    {isNl
                      ? 'Automatisch bewaard in jouw 500 MB Untagged bibliotheek'
                      : 'Automatically saved to your 500 MB Untagged library'}
                  </span>
                </div>
              </div>
              <div className="hero-orbit" aria-hidden="true">
                <div className="orbit-ring orbit-one" />
                <div className="orbit-ring orbit-two" />
                <div className="orbit-ring orbit-three" />
                <div className="orbit-core">
                  {studioCategory === 'music' ? (
                    <AudioLines size={30} />
                  ) : studioCategory === 'beeld' ? (
                    <ImageIcon size={30} />
                  ) : (
                    <FolderArchive size={30} />
                  )}
                </div>
              </div>
            </section>

            {studioCategory !== 'music' ? (
              <UniversalStudio
                key={studioCategory}
                category={studioCategory}
                language={language}
                user={user}
                storageStats={storageStats}
                onAssetSaved={handleUniversalAssetSaved}
                onOpenLibrary={() => navigate('dashboard', 'untagged')}
                onNotice={(msg) => showToast(msg)}
              />
            ) : (
              <>
            {/* Insufficient Credits Alert Banner */}
            <AnimatePresence>
              {(insufficientCreditsPrompt || credits === 0) && (
                <motion.div
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="insufficient-credits-banner"
                  role="alert"
                >
                  <div className="insufficient-credits-text">
                    <AlertCircle size={18} className="shrink-0" />
                    <div>
                      <strong>
                        {isNl
                          ? 'Je credit-saldo is 0 credits'
                          : 'Your credit balance is 0 credits'}
                      </strong>
                      <p>
                        {isNl
                          ? 'Het untaggen en opslaan van 1 track kost 1 credit. Vul je saldo aan om direct verder te gaan met opschonen.'
                          : 'Untagging and saving 1 track costs 1 credit. Top up your balance to continue cleaning tracks immediately.'}
                      </p>
                    </div>
                  </div>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    className="primary-button"
                    onClick={() => navigate('dashboard', 'credits')}
                  >
                    <Coins size={15} />
                    <span>{isNl ? 'Credits kopen' : 'Buy Credits'}</span>
                  </motion.button>
                </motion.div>
              )}
            </AnimatePresence>

            <motion.section
              whileHover={{ y: -1 }}
              transition={snappySpring}
              className={`upload-panel ${dragging ? 'is-dragging' : ''}`}
              onDragOver={(event) => {
                event.preventDefault()
                setDragging(true)
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false)
              }}
              onDrop={handleDrop}
            >
              <input
                ref={inputRef}
                type="file"
                accept=".mp3,.wav,audio/mpeg,audio/wav"
                multiple
                hidden
                onChange={(event) => {
                  if (event.target.files) addFiles(event.target.files)
                  event.target.value = ''
                }}
              />
              <motion.div
                className="upload-icon"
                animate={dragging ? { scale: 1.12, rotate: -4 } : { scale: 1, rotate: 0 }}
                transition={snappySpring}
              >
                <Upload size={22} />
              </motion.div>
              <h2>{t('dropTitle')}</h2>
              <p>{t('dropSubtitle')}</p>
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                className="primary-button choose-button"
                onClick={() => inputRef.current?.click()}
              >
                <Plus size={17} />
                {t('choose')}
              </motion.button>
              <span className="format-note">
                {t('formats')} •{' '}
                {isNl
                  ? `Beschikbaar saldo: ${credits} credits`
                  : `Available balance: ${credits} credits`}
              </span>
            </motion.section>

            <AnimatePresence>
              {notice && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  className="notice-banner"
                  role="status"
                >
                  <span>{notice}</span>
                  <button onClick={() => setNotice('')} aria-label={t('close')}>
                    <X size={15} />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {entries.length === 0 ? (
              <div className="empty-state">
                <div className="empty-symbol">
                  <FileAudio2 size={21} />
                </div>
                <p>{t('emptyQueue')}</p>
              </div>
            ) : (
              <section className="file-list">
                <div className="list-heading">
                  <div>
                    <div className="section-eyebrow">
                      {isNl ? 'STUDIO WERKRUIMTE' : 'STUDIO WORKSPACE'}
                    </div>
                    <h2>
                      {isNl ? 'Geladen tracks' : 'Loaded tracks'}{' '}
                      <span className="count-pill">{entries.length}</span>
                    </h2>
                  </div>
                  <div className="batch-actions">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.97 }}
                      className="soft-button"
                      onClick={() => void analyzeAll()}
                      title={t('analyze')}
                    >
                      <AudioLines size={15} />
                      <span>{t('analyze')}</span>
                    </motion.button>
                    {entries.length > 1 && (
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.97 }}
                        className="soft-button"
                        onClick={() => void cleanAll()}
                      >
                        <Zap size={15} />
                        <span>
                          {t('clean')} ({entries.filter((e) => !e.cleaned).length} credits)
                        </span>
                      </motion.button>
                    )}
                    {entries.length > 1 && (
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.97 }}
                        className="primary-button zip-button"
                        onClick={() => void downloadZip()}
                        disabled={zipBusy}
                      >
                        {zipBusy ? <span className="spinner" /> : <ArrowDownToLine size={16} />}
                        <span>{t('downloadZip')}</span>
                      </motion.button>
                    )}
                  </div>
                </div>

                <AnimatePresence initial={false}>
                  {entries.map((entry) => (
                    <motion.article
                      layout="position"
                      initial={{ opacity: 0, y: 16 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.97 }}
                      transition={studioSpring}
                      className="file-card"
                      key={entry.id}
                    >
                      <div className="file-card-header">
                      <div className="file-heading">
                        <div className="file-icon">
                          <Music2 size={19} />
                        </div>
                        <div className="file-title-block">
                          <h3 title={entry.file.name}>{entry.file.name}</h3>
                          <div className="file-meta">
                            <span className="format-chip">
                              {entry.inspection?.format.toUpperCase() ?? 'AUDIO'}
                            </span>
                            {entry.inspection && <span>{formatBytes(entry.file.size)}</span>}
                            {entry.inspection && <span>{formatDuration(entry.inspection.duration)}</span>}
                            {entry.inspection && (
                              <AudioSummary inspection={entry.inspection} language={language} t={t} />
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="file-status">
                        {entry.working ? (
                          <>
                            <span className="spinner" />
                            {t('working')}
                          </>
                        ) : entry.error ? (
                          <span className="status-error">{t('failed')}</span>
                        ) : entry.cleaned ? (
                          <span className="status-done">
                            <Check size={14} />
                            {isNl ? 'Ge-untagged & Opgeslagen' : 'Untagged & Saved'}
                          </span>
                        ) : (
                          <span className="status-ready">
                            <span />
                            {isNl ? 'Klaar (1 credit)' : 'Ready (1 credit)'}
                          </span>
                        )}
                        <button
                          className="remove-file"
                          onClick={() =>
                            setEntries((current) => current.filter(({ id }) => id !== entry.id))
                          }
                          aria-label={t('remove')}
                          title={t('remove')}
                        >
                          <X size={16} />
                        </button>
                      </div>
                    </div>

                    {entry.analyzing ? (
                      <div className="analysis-strip">
                        <div className="analysis-left">
                          <span className="analysis-brand">
                            <AudioLines size={13} className="spinner" /> DSP Engine
                          </span>
                          <span className="analysis-confidence">{t('analyzing')}</span>
                        </div>
                      </div>
                    ) : entry.analysis ? (
                      <div className="analysis-strip">
                        <div className="analysis-left">
                          <span className="analysis-brand">
                            <AudioLines size={13} /> DSP Engine
                          </span>
                          <span className="analysis-pill">
                            <b>{entry.analysis.bpm}</b> BPM
                          </span>
                          <span className="analysis-pill">{entry.analysis.displayKey}</span>
                          {entry.analysis.danceability !== undefined && (
                            <span className="analysis-pill">
                              Dance: {Math.round(entry.analysis.danceability * 100)}%
                            </span>
                          )}
                          <span className="analysis-confidence">
                            Key: {Math.round(entry.analysis.confidenceKey * 100)}% · BPM:{' '}
                            {Math.round(entry.analysis.confidenceBpm * 100)}%
                          </span>
                        </div>
                        <div>
                          {entry.tags &&
                          (entry.tags.bpm !== String(entry.analysis.bpm) ||
                            entry.tags.initialkey !== entry.analysis.standardKey) ? (
                            <button
                              className="text-button analysis-btn"
                              onClick={() => applyAnalysis(entry)}
                            >
                              <Check size={12} />
                              {t('applyAnalysis')}
                            </button>
                          ) : (
                            <span className="success-label">
                              <Check size={12} />
                              {t('analysisDone')}
                            </span>
                          )}
                        </div>
                      </div>
                    ) : null}

                    {entry.local && (
                      <div className="local-note">
                        <Zap size={13} />
                        {t('local')}
                      </div>
                    )}
                    {entry.error && (
                      <div
                        className="error-note"
                        style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}
                      >
                        <span>{entry.error}</span>
                        {credits < 1 && (
                          <button
                            type="button"
                            className="text-button"
                            onClick={() => navigate('dashboard', 'credits')}
                          >
                            <Coins size={12} />
                            <span>{isNl ? 'Koop Credits' : 'Buy Credits'}</span>
                          </button>
                        )}
                      </div>
                    )}
                    {entry.analysisError && (
                      <div
                        className="error-note"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px',
                        }}
                      >
                        <span>
                          {isNl
                            ? `Analyse mislukt: ${entry.analysisError}`
                            : `Analysis failed: ${entry.analysisError}`}
                        </span>
                        <button
                          className="text-button"
                          style={{ height: '24px', padding: '0 6px' }}
                          onClick={() => void runAnalysis(entry, false)}
                        >
                          {isNl ? 'Opnieuw' : 'Retry'}
                        </button>
                      </div>
                    )}

                    {entry.inspection && (
                      <>
                        <section className="metadata-section found-section">
                          <div className="section-title-line">
                            <h4>
                              <span className="section-icon">
                                <AudioLines size={15} />
                              </span>
                              {t('found')}{' '}
                              <span className="subtle-count">{entry.inspection.items.length}</span>
                            </h4>
                            {entry.inspection.suno?.id && (
                              <span className="ai-badge">
                                <FileAudio2 size={12} />
                                {t('aiSuno')}
                              </span>
                            )}
                          </div>
                          {entry.inspection.items.length === 0 ? (
                            <p className="no-metadata">{t('noMetadata')}</p>
                          ) : (
                            <div className="table-wrap">
                              <table className="metadata-table">
                                <thead>
                                  <tr>
                                    <th>{t('container')}</th>
                                    <th>{t('id')}</th>
                                    <th>{t('field')}</th>
                                    <th>{t('value')}</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {entry.inspection.items.map((item, index) => {
                                    const isSuno = /suno|made with/i.test(item.value)
                                    const isWoas = item.id === 'WOAS' || item.id === 'WAS'
                                    const long = item.value.length > 170
                                    return (
                                      <tr
                                        key={`${item.id}-${index}`}
                                        className={isSuno || isWoas ? 'suno-row' : ''}
                                      >
                                        <td>
                                          <span className="container-chip">{item.container}</span>
                                        </td>
                                        <td>
                                          <code>{item.id}</code>
                                        </td>
                                        <td>{metadataLabel(language, item.label)}</td>
                                        <td>
                                          {long ? (
                                            <details className="long-value">
                                              <summary>
                                                {metadataValue(language, item.value.slice(0, 130))}...
                                                <ChevronDown size={13} />
                                              </summary>
                                              <p>{metadataValue(language, item.value)}</p>
                                            </details>
                                          ) : (
                                            <span className="metadata-value">
                                              {metadataValue(language, item.value)}
                                            </span>
                                          )}
                                          {isSuno && <span className="inline-ai">{t('aiSuno')}</span>}
                                          {(isWoas || isSuno) && (
                                            <span
                                              className="inline-clean-hint"
                                              title={
                                                isNl
                                                  ? 'Wordt in de bounce vervangen door jouw ingestelde profielwaarde'
                                                  : 'Replaced in bounce by your configured profile'
                                              }
                                            >
                                              <Check size={10} /> {t('willBeCleaned')}
                                            </span>
                                          )}
                                        </td>
                                      </tr>
                                    )
                                  })}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </section>

                        <section className="metadata-section edit-section">
                          <div className="section-title-line edit-heading">
                            <h4>
                              <span className="section-icon">
                                <Settings2 size={15} />
                              </span>
                              {t('newTags')}
                            </h4>
                            <div style={{ display: 'flex', gap: '8px' }}>
                              <button
                                className="text-button"
                                onClick={() => void runAnalysis(entry, false)}
                                disabled={entry.analyzing}
                              >
                                <AudioLines size={14} />
                                {t('analyze')}
                              </button>
                              {entries.length > 1 && (
                                <button className="text-button" onClick={() => applyShared(entry)}>
                                  <Zap size={14} />
                                  {t('applyAll')}
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="tag-groups">
                            {groups.map((group) => (
                              <fieldset className="tag-group" key={group}>
                                <legend>{groupName(language, group)}</legend>
                                <div className="field-grid">
                                  {TAG_FIELDS.filter((field) => field.group === group).map(
                                    ({ key }) => {
                                      const currentValue = entry.tags?.[key]
                                      const multiline = key === 'lyrics' || key === 'comment'
                                      return (
                                        <label
                                          className={`form-field ${multiline ? 'wide-field' : ''}`}
                                          key={key}
                                        >
                                          <span>{fieldName(language, key)}</span>
                                          {multiline ? (
                                            <textarea
                                              rows={key === 'lyrics' ? 4 : 2}
                                              value={typeof currentValue === 'string' ? currentValue : ''}
                                              onChange={(event) =>
                                                updateTag(entry.id, key, event.target.value)
                                              }
                                            />
                                          ) : (
                                            <input
                                              type="text"
                                              value={typeof currentValue === 'string' ? currentValue : ''}
                                              onChange={(event) =>
                                                updateTag(entry.id, key, event.target.value)
                                              }
                                            />
                                          )}
                                        </label>
                                      )
                                    },
                                  )}
                                </div>
                              </fieldset>
                            ))}
                            <fieldset className="tag-group cover-group">
                              <legend>{t('cover')}</legend>
                              <div className="cover-control">
                                <label className="cover-picker">
                                  <Upload size={15} />
                                  <span>{t('cover')}</span>
                                  <input
                                    type="file"
                                    accept="image/jpeg,image/png"
                                    hidden
                                    onChange={(event) => {
                                      void handleCover(entry.id, event.target.files?.[0])
                                      event.target.value = ''
                                    }}
                                  />
                                </label>
                                <span>
                                  {entry.tags?.cover ? entry.tags.cover.mime : t('coverHint')}
                                </span>
                                {entry.tags?.cover && (
                                  <button
                                    className="text-button remove-cover"
                                    onClick={() => updateTag(entry.id, 'cover', null)}
                                  >
                                    <X size={13} />
                                    {t('removeCover')}
                                  </button>
                                )}
                              </div>
                            </fieldset>
                          </div>

                          <div className="card-actions">
                            {entry.cleaned && (
                              <button
                                type="button"
                                className="soft-button"
                                onClick={() => navigate('dashboard', 'untagged')}
                              >
                                <Library size={15} />
                                <span>
                                  {isNl ? 'Bekijk in Untagged bibliotheek' : 'View in Untagged library'}
                                </span>
                              </button>
                            )}
                            <button
                              className="primary-button clean-button"
                              disabled={entry.working || entry.cleaning || !entry.tags}
                              onClick={() => void cleanEntry(entry)}
                            >
                              {entry.cleaning ? (
                                <span className="spinner" />
                              ) : entry.cleaned ? (
                                <ArrowDownToLine size={16} />
                              ) : (
                                <Zap size={16} />
                              )}
                              <span>
                                {entry.cleaning
                                  ? t('cleaning')
                                  : entry.cleaned
                                    ? `${t('cleanAgain')} (1 credit)`
                                    : `${t('clean')} (1 credit)`}
                              </span>
                            </button>
                          </div>
                        </section>

                        {entry.result && (
                          <section className="metadata-section result-section">
                            <div className="section-title-line">
                              <h4>
                                <span className="section-icon result-icon">
                                  <Check size={15} />
                                </span>
                                {t('result')}{' '}
                                <span className="subtle-count">{entry.result.items.length}</span>
                              </h4>
                              <span className="result-proof">
                                <Check size={13} />
                                {isNl
                                  ? 'Opnieuw gecontroleerd & opgeslagen in Untagged'
                                  : 'Re-inspected & saved to Untagged'}
                              </span>
                            </div>
                            <div className="result-tags">
                              {entry.result.items.map((item, index) => (
                                <span className="result-tag" key={`${item.id}-${index}`}>
                                  <b>{item.id}</b>
                                  <span>
                                    {item.value.length > 55
                                      ? `${item.value.slice(0, 55)}...`
                                      : item.value}
                                  </span>
                                </span>
                              ))}
                            </div>
                          </section>
                        )}
                      </>
                    )}
                  </motion.article>
                  ))}
                </AnimatePresence>
                {readyCount > 0 && (
                  <div className="ready-footer">
                    <Check size={15} />
                    {readyCount}{' '}
                    {isNl
                      ? 'bestand(en) klaar & opgeslagen in Untagged'
                      : 'file(s) ready & saved to Untagged'}
                  </div>
                )}
              </section>
            )}
              </>
            )}
          </motion.div>
        )}

        {/* Tab 2: Untagged Library */}
        {activeTab === 'untagged' && (
          <UntaggedLibraryView
            user={user}
            tracks={untaggedTracks}
            storageStats={storageStats}
            language={language}
            onTracksChanged={handleTracksChanged}
            onGoToStudio={() => navigate('dashboard', 'studio')}
            onUpgradeStorage={() => navigate('dashboard', 'credits')}
            onToast={showToast}
          />
        )}

        {/* Tab 3: Credits & Shop */}
        {activeTab === 'credits' && (
          <CreditsShopView
            user={user}
            credits={credits}
            totalUntagged={totalUntagged}
            storageStats={storageStats}
            paymentCard={paymentCard}
            cardVerificationBonusGranted={cardVerificationBonusGranted}
            transactions={transactions}
            language={language}
            onCardVerified={(card, newBalance, tx) => {
              setPaymentCard(card)
              setCardVerificationBonusGranted(true)
              setCredits(newBalance)
              if (tx) {
                setTransactions((prev) => [tx, ...prev])
              }
              setInsufficientCreditsPrompt(false)
            }}
            onPurchaseSuccess={(newBalance, tx) => {
              setCredits(newBalance)
              setTransactions((prev) => [tx, ...prev])
              setInsufficientCreditsPrompt(false)
            }}
            onStorageUpgraded={(newQuotaBytes, tx) => {
              setStorageStats((prev) => ({ ...prev, storageQuotaBytes: newQuotaBytes }))
              setTransactions((prev) => [tx, ...prev])
            }}
            onToast={showToast}
          />
        )}

        {/* Tab 4: Profile Defaults */}
        {activeTab === 'profile' && (
          <ProfileDefaultsView
            profile={profile}
            userEmail={user.email || undefined}
            language={language}
            onSaveProfile={saveProfile}
          />
        )}
      </main>

      <footer className="footer">
        <a
          className="footer-brand"
          href="https://www.jamaldrenthe.com"
          target="_blank"
          rel="noreferrer"
        >
          <img src={logo} alt="JD" />
          <span>{t('footerBrand')}</span>
        </a>
        <p>
          <span className="privacy-dot" />
          {isNl
            ? '100% bitperfecte verwerking van audio, beeld en zip in je browser, gekoppeld aan jouw 500 MB Untagged bibliotheek.'
            : '100% bit-perfect in-browser processing for audio, visuals, and zip, linked to your 500 MB Untagged library.'}
        </p>
        <a
          className="footer-link"
          href="https://www.jamaldrenthe.com"
          target="_blank"
          rel="noreferrer"
        >
          jamaldrenthe.com <Globe2 size={13} />
        </a>
      </footer>

      {toastNode}
    </div>
  )
}

function formatBytes(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.round(bytes / 1024)} KB`
}

function AudioSummary({
  inspection,
  language,
  t,
}: {
  inspection: Inspection
  language: Language
  t: (key: Parameters<typeof translate>[1]) => string
}) {
  const parts = [
    inspection.audio.codec
      ? language === 'nl' && inspection.audio.codec === 'IEEE float'
        ? 'IEEE zwevendekomma'
        : inspection.audio.codec.replace(
            'WAVE codec',
            language === 'nl' ? 'WAVE-codec' : 'WAVE codec',
          )
      : inspection.audio.bitrate
        ? `${Math.round(inspection.audio.bitrate / 1000)} kbps`
        : '',
    inspection.audio.samplerate ? `${(inspection.audio.samplerate / 1000).toFixed(1)} kHz` : '',
    inspection.audio.channels
      ? `${inspection.audio.channels} ${t('channels').toLowerCase()}`
      : '',
    inspection.audio.bitsPerSample
      ? `${inspection.audio.bitsPerSample} ${t('bits').toLowerCase()}`
      : '',
  ].filter(Boolean)
  return parts.length ? (
    <span className="audio-details" title={`${t('audioInfo')}: ${parts.join(', ')}`}>
      {parts.join(' · ')}
    </span>
  ) : null
}

export default App
