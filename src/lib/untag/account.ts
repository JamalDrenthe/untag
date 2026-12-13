import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore'
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage'
import type { User } from 'firebase/auth'
import { OperationType, db, handleFirestoreError, storage } from '../firebase'
import {
  DEFAULT_PROFILE,
  type AudioFormat,
  type AudioInfo,
  type MetadataItem,
  type Profile,
  type TagSet,
} from './types'
import type { FileSummary, ProcessResult, UniversalFormat } from '../universal/types'

export const DEFAULT_STORAGE_QUOTA_BYTES = 500 * 1024 * 1024 // 500 MB per account
export const STORAGE_1GB_BYTES = 1024 * 1024 * 1024 // 1 GB expansion (1,073,741,824 bytes)
export const STORAGE_1TB_BYTES = 1024 * 1024 * 1024 * 1024 // 1 TB expansion (1,099,511,627,776 bytes)

export type UntaggedCategory = 'music' | 'beeld' | 'zip'
export type UntaggedFormat = AudioFormat | UniversalFormat

export interface StoragePackage {
  id: 'storage_1gb' | 'storage_1tb'
  txType: 'purchase_storage_1gb' | 'purchase_storage_1tb'
  addBytes: number
  labelNl: string
  labelEn: string
  priceEur: number
  taglineNl: string
  taglineEn: string
  featuresNl: string[]
  featuresEn: string[]
  popular?: boolean
}

export const STORAGE_PACKAGES: StoragePackage[] = [
  {
    id: 'storage_1gb',
    txType: 'purchase_storage_1gb',
    addBytes: STORAGE_1GB_BYTES,
    labelNl: '+1 GB Opslag',
    labelEn: '+1 GB Storage',
    priceEur: 2.99,
    taglineNl: 'Extra persoonlijke kluisruimte bovenop je gratis 500 MB.',
    taglineEn: 'Extra personal vault capacity on top of your free 500 MB.',
    featuresNl: [
      '+1 GB extra voor Music, Beeld en Zip in Untagged',
      'Direct beschikbaar naast jouw standaard 500 MB geheugen',
      'Eenmalige uitbreiding zonder maandelijkse kosten',
    ],
    featuresEn: [
      '+1 GB extra space for Music, Beeld, and Zip in Untagged',
      'Added immediately on top of your 500 MB base storage',
      'One-time expansion with no monthly subscription',
    ],
  },
  {
    id: 'storage_1tb',
    txType: 'purchase_storage_1tb',
    addBytes: STORAGE_1TB_BYTES,
    labelNl: '+1 TB Opslag',
    labelEn: '+1 TB Storage',
    priceEur: 19.99,
    popular: true,
    taglineNl: 'Studioarchief voor grote WAV masters, video en volledige projectbundels.',
    taglineEn: 'Studio archive for large WAV masters, MP4 video, and full project bundles.',
    featuresNl: [
      '+1 TB extra geheugen voor al je Audio, Beeld en Zip projecten',
      'Ruimte voor duizenden foto’s, PDF dossiers, MP4 reels en ZIP bundels',
      'Blijvend actief op jouw account naast je standaard 500 MB',
    ],
    featuresEn: [
      '+1 TB extra memory for all Audio, Beeld, and Zip projects',
      'Space for thousands of photos, PDF packs, MP4 reels, and ZIP bundles',
      'Permanent capacity added on top of your 500 MB base storage',
    ],
  },
]

export interface CreditPackage {
  id: 'starter' | 'producer' | 'studio'
  txType: 'purchase_starter' | 'purchase_producer' | 'purchase_studio'
  credits: 10 | 50 | 200
  priceEur: number
  perCreditEur: string
  popular?: boolean
  nameNl: string
  nameEn: string
  taglineNl: string
  taglineEn: string
  featuresNl: string[]
  featuresEn: string[]
}

export const CREDIT_PACKAGES: CreditPackage[] = [
  {
    id: 'starter',
    txType: 'purchase_starter',
    credits: 10,
    priceEur: 4.99,
    perCreditEur: '€ 0,50',
    nameNl: 'Starter',
    nameEn: 'Starter',
    taglineNl: 'Voor losse Audio releases, Beeld bestanden en Zip bundels.',
    taglineEn: 'For individual Audio tracks, Beeld assets, and Zip bundles.',
    featuresNl: [
      '10 Music credits voor MP3 & WAV untaggen zonder kwaliteitsverlies',
      'Inclusief Beeld (JPG, PNG, PDF, MP4) en Zip archief opschonen',
      '500 MB gratis accountopslag (uitbreidbaar met +1 GB of +1 TB)',
      'Suno, Udio, EXIF, GPS en __MACOSX verwijdering',
      'Credits verlopen nooit',
    ],
    featuresEn: [
      '10 Music credits for bit-perfect MP3 & WAV untagging',
      'Includes Beeld (JPG, PNG, PDF, MP4) and Zip archive cleaning',
      '500 MB free account storage (expandable by +1 GB or +1 TB)',
      'Suno, Udio, EXIF, GPS, and __MACOSX removal',
      'Credits never expire',
    ],
  },
  {
    id: 'producer',
    txType: 'purchase_producer',
    credits: 50,
    priceEur: 14.99,
    perCreditEur: '€ 0,30',
    popular: true,
    nameNl: 'Producer',
    nameEn: 'Producer',
    taglineNl: 'Meest gekozen voor complete releases met Audio, Beeld en Zip.',
    taglineEn: 'Most popular for complete releases across Audio, Beeld, and Zip.',
    featuresNl: [
      '50 Music credits voor MP3 & WAV masters (40% voordeliger)',
      'Onbeperkt Beeld (JPG, PNG, PDF, MP4) en Zip pakketten zuiveren',
      '500 MB gratis accountopslag (uitbreidbaar met +1 GB of +1 TB)',
      'Batch verwerking, directe ZIP export & vaste producer defaults',
      'Volledige auditrapporten bewaard in jouw Untagged bibliotheek',
    ],
    featuresEn: [
      '50 Music credits for MP3 & WAV masters (40% savings)',
      'Unlimited Beeld (JPG, PNG, PDF, MP4) and Zip bundle sanitization',
      '500 MB free account storage (expandable by +1 GB or +1 TB)',
      'Batch processing, instant ZIP export & persistent producer defaults',
      'Full audit reports saved inside your Untagged library',
    ],
  },
  {
    id: 'studio',
    txType: 'purchase_studio',
    credits: 200,
    priceEur: 39.99,
    perCreditEur: '€ 0,20',
    nameNl: 'Studio',
    nameEn: 'Studio',
    taglineNl: 'Voor labels en teams die Audio, Beeld en Zip catalogi beheren.',
    taglineEn: 'For labels and teams managing Audio, Beeld, and Zip catalogs.',
    featuresNl: [
      '200 Music credits voor grote MP3 & WAV catalogi (€ 0,20 per track)',
      'Volledige toegang tot Beeld (EXIF, PDF, MP4) en Deep Zip opschoning',
      '500 MB accountopslag standaard inbegrepen, uitbreidbaar tot +1 TB',
      'Bestanden tot 100 MB per stuk zonder hercodering of kwaliteitsverlies',
      'Volledige transactiehistorie & prioriteit in jouw Untagged archief',
    ],
    featuresEn: [
      '200 Music credits for large MP3 & WAV catalogs (€ 0.20 per track)',
      'Full access to Beeld (EXIF, PDF, MP4) and Deep Zip cleaning',
      '500 MB account storage included, expandable up to +1 TB',
      'Files up to 100 MB each with zero re-encoding or quality loss',
      'Complete transaction history & priority Untagged archive',
    ],
  },
]

export type CardBrand = 'Visa' | 'Mastercard' | 'Amex' | 'Discover' | 'Card'

export interface SavedPaymentCard {
  brand: CardBrand
  last4: string
  expMonth: number
  expYear: number
  cardholderName: string
  status: 'pending' | 'verified'
  savedAt: string
  verifiedAt?: string
}

export interface CardInputPayload {
  cardholderName: string
  cardNumber: string
  expiry: string
  cvc: string
}

export type CardValidationError =
  | 'INVALID_NAME'
  | 'INVALID_CARD_NUMBER'
  | 'INVALID_EXPIRY'
  | 'EXPIRED_CARD'
  | 'INVALID_CVC'

export interface AccountStorageStats {
  totalMusicCleaned: number
  totalBeeldCleaned: number
  totalZipCleaned: number
  storageUsedBytes: number
  storageMusicBytes: number
  storageBeeldBytes: number
  storageZipBytes: number
  storageQuotaBytes: number
}

export interface UserAccountData extends AccountStorageStats {
  profile: Profile
  credits: number
  totalUntagged: number
  paymentCard?: SavedPaymentCard | null
  cardVerificationBonusGranted?: boolean
  email?: string
  displayName?: string
  createdAt?: string
  updatedAt?: string
}

export interface UntaggedTrackRecord {
  id: string
  uid: string
  category?: UntaggedCategory
  title: string
  artist: string
  album: string
  genre: string
  originalFilename: string
  cleanFilename: string
  format: UntaggedFormat
  mimeType?: string
  sizeBytes: number
  originalSizeBytes?: number
  duration?: number
  bpm?: string
  initialkey?: string
  camelotKey?: string
  displayKey?: string
  presetUsed?: string
  originalSha256?: string
  outputSha256?: string
  removedDirtyTagsCount: number
  removedDirtyTags: Array<{ container: string; id: string; label: string; value: string }>
  writtenTagsCount: number
  writtenTags: Record<string, string>
  modifiedCount?: number
  addedCount?: number
  remainingCount?: number
  contentIntegrityOk?: boolean
  contentIntegrityDetails?: string
  summary?: FileSummary
  modifiedTags?: Array<{ container: string; key: string; before: string; after: string }>
  addedTags?: Array<{ container: string; key: string; after: string }>
  remainingTags?: Array<{ container: string; key: string; after: string }>
  nestedReports?: Array<{
    path: string
    format: string
    status: string
    removedCount?: number
    remainingCount?: number
  }>
  resultItems: MetadataItem[]
  audioInfo: AudioInfo
  storageProvider: 'r2' | 'firebase' | 'local'
  storageKey?: string
  downloadUrl?: string
  createdAt: string
}

export interface CreditTransaction {
  id: string
  uid: string
  type:
    | 'welcome_bonus'
    | 'card_verification_bonus'
    | 'untag_track'
    | 'untag_beeld'
    | 'untag_zip'
    | 'purchase_starter'
    | 'purchase_producer'
    | 'purchase_studio'
    | 'purchase_storage_1gb'
    | 'purchase_storage_1tb'
  creditsDelta: number
  balanceAfter: number
  descriptionNl: string
  descriptionEn: string
  category?: UntaggedCategory
  sizeBytes?: number
  storageDeltaBytes?: number
  packageId?: string
  amountEur?: number
  trackId?: string
  trackTitle?: string
  paymentProvider?: 'instant_dev' | 'stripe' | 'mollie' | 'card_verification'
  createdAt: string
}

export function inferRecordCategory(record: Pick<UntaggedTrackRecord, 'category' | 'format'>): UntaggedCategory {
  if (record.category === 'music' || record.category === 'beeld' || record.category === 'zip') {
    return record.category
  }
  if (record.format === 'zip') return 'zip'
  if (record.format === 'mp3' || record.format === 'wav') return 'music'
  return 'beeld'
}

export function hasStorageRoom(usedBytes: number, quotaBytes: number, incomingBytes: number): boolean {
  const safeQuota = quotaBytes > 0 ? quotaBytes : DEFAULT_STORAGE_QUOTA_BYTES
  return Math.max(0, usedBytes) + Math.max(0, incomingBytes) <= safeQuota
}

export function computeStorageStatsFromRecords(
  records: UntaggedTrackRecord[],
  quotaBytes = DEFAULT_STORAGE_QUOTA_BYTES,
): AccountStorageStats {
  let totalMusicCleaned = 0
  let totalBeeldCleaned = 0
  let totalZipCleaned = 0
  let storageMusicBytes = 0
  let storageBeeldBytes = 0
  let storageZipBytes = 0

  for (const item of records) {
    const cat = inferRecordCategory(item)
    const bytes = Math.max(0, Number(item.sizeBytes) || 0)
    if (cat === 'music') {
      totalMusicCleaned += 1
      storageMusicBytes += bytes
    } else if (cat === 'zip') {
      totalZipCleaned += 1
      storageZipBytes += bytes
    } else {
      totalBeeldCleaned += 1
      storageBeeldBytes += bytes
    }
  }

  return {
    totalMusicCleaned,
    totalBeeldCleaned,
    totalZipCleaned,
    storageMusicBytes,
    storageBeeldBytes,
    storageZipBytes,
    storageUsedBytes: storageMusicBytes + storageBeeldBytes + storageZipBytes,
    storageQuotaBytes: quotaBytes > 0 ? quotaBytes : DEFAULT_STORAGE_QUOTA_BYTES,
  }
}

function clampString(value: string | undefined, maxLen: number): string {
  if (!value) return ''
  return value.length > maxLen ? value.slice(0, maxLen) : value
}

function stripUndefinedDeep<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((entry) => stripUndefinedDeep(entry)) as unknown as T
  }
  if (input && typeof input === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v)
      }
    }
    return out as T
  }
  return input
}

export function buildUniversalUntaggedRecord(params: {
  id: string
  uid: string
  originalFilename: string
  result: ProcessResult
  storageResult: { storageProvider: 'r2' | 'firebase' | 'local'; storageKey?: string; downloadUrl?: string }
  createdAt?: string
}): UntaggedTrackRecord {
  const { id, uid, originalFilename, result, storageResult } = params
  const format = result.after.format
  const category: UntaggedCategory = format === 'zip' ? 'zip' : 'beeld'
  const cleanFilename = clampString(result.outputFilename || originalFilename, 260)
  const title = clampString(
    cleanFilename.replace(/\.(jpg|jpeg|png|pdf|mp4|zip)$/i, ''),
    260,
  )

  const removedDirtyTags = result.report.removed.slice(0, 60).map((change) => ({
    container: clampString(change.container, 80),
    id: clampString(change.key, 80),
    label: clampString(change.category, 80),
    value: clampString(change.before || '', 260),
  }))

  const modifiedTags = result.report.modified.slice(0, 50).map((change) => ({
    container: clampString(change.container, 80),
    key: clampString(change.key, 80),
    before: clampString(change.before || '', 200),
    after: clampString(change.after || '', 200),
  }))

  const addedTags = result.report.added.slice(0, 50).map((change) => ({
    container: clampString(change.container, 80),
    key: clampString(change.key, 80),
    after: clampString(change.after || '', 200),
  }))

  const remainingTags = result.report.remaining.slice(0, 50).map((change) => ({
    container: clampString(change.container, 80),
    key: clampString(change.key, 80),
    after: clampString(change.after || '', 200),
  }))

  const writtenTags: Record<string, string> = {}
  for (const mod of modifiedTags) {
    writtenTags[mod.key] = mod.after
  }
  for (const add of addedTags) {
    writtenTags[add.key] = add.after
  }

  const nestedReports = result.report.nestedReports?.slice(0, 60).map((item) => ({
    path: clampString(item.path, 220),
    format: String(item.format),
    status: String(item.status),
    removedCount: item.removedCount ?? 0,
    remainingCount: item.remainingCount ?? 0,
  }))

  return stripUndefinedDeep<UntaggedTrackRecord>({
    id,
    uid,
    category,
    title,
    artist: '',
    album: '',
    genre: '',
    originalFilename: clampString(originalFilename, 260),
    cleanFilename,
    format,
    mimeType: clampString(result.mimeType, 120),
    sizeBytes: Math.max(0, result.report.outputSizeBytes),
    originalSizeBytes: Math.max(0, result.report.originalSizeBytes),
    duration: result.after.summary.durationSec,
    presetUsed: clampString(result.report.presetUsed, 64),
    originalSha256: clampString(result.report.originalSha256, 128),
    outputSha256: clampString(result.report.outputSha256, 128),
    removedDirtyTagsCount: result.report.removedCount,
    removedDirtyTags,
    writtenTagsCount: Object.keys(writtenTags).length,
    writtenTags,
    modifiedCount: result.report.modifiedCount,
    addedCount: result.report.addedCount,
    remainingCount: result.report.remainingCount,
    contentIntegrityOk: result.report.contentIntegrityOk,
    contentIntegrityDetails: clampString(result.report.contentIntegrityDetails, 480),
    summary: result.after.summary,
    modifiedTags,
    addedTags,
    remainingTags,
    nestedReports,
    resultItems: [],
    audioInfo: {},
    storageProvider: storageResult.storageProvider,
    storageKey: storageResult.storageKey ? clampString(storageResult.storageKey, 400) : undefined,
    downloadUrl: storageResult.downloadUrl ? clampString(storageResult.downloadUrl, 1200) : undefined,
    createdAt: params.createdAt || new Date().toISOString(),
  })
}

const LOCAL_IDB_NAME = 'untag_audio_vault'
const LOCAL_IDB_STORE = 'audio_blobs'

function openLocalVault(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'))
      return
    }
    const req = indexedDB.open(LOCAL_IDB_NAME, 1)
    req.onupgradeneeded = () => {
      const dbInstance = req.result
      if (!dbInstance.objectStoreNames.contains(LOCAL_IDB_STORE)) {
        dbInstance.createObjectStore(LOCAL_IDB_STORE)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function saveBlobToLocalVault(trackId: string, blob: Blob): Promise<void> {
  try {
    const idb = await openLocalVault()
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(LOCAL_IDB_STORE, 'readwrite')
      tx.objectStore(LOCAL_IDB_STORE).put(blob, trackId)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    // Ignore local IndexedDB errors if quota exceeded
  }
}

export async function getBlobFromLocalVault(trackId: string): Promise<Blob | null> {
  try {
    const idb = await openLocalVault()
    return await new Promise<Blob | null>((resolve, reject) => {
      const tx = idb.transaction(LOCAL_IDB_STORE, 'readonly')
      const req = tx.objectStore(LOCAL_IDB_STORE).get(trackId)
      req.onsuccess = () => resolve((req.result as Blob) || null)
      req.onerror = () => reject(req.error)
    })
  } catch {
    return null
  }
}

export async function deleteBlobFromLocalVault(trackId: string): Promise<void> {
  try {
    const idb = await openLocalVault()
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(LOCAL_IDB_STORE, 'readwrite')
      tx.objectStore(LOCAL_IDB_STORE).delete(trackId)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    // Ignore
  }
}

const PROFILE_MAX_LENGTHS: Record<keyof Profile, number> = {
  grouping: 300,
  artist: 300,
  album_artist: 300,
  conductor: 300,
  remixer: 300,
  composer: 300,
  lyricist: 300,
  original_artist: 300,
  album: 300,
  disc: 40,
  compilation: 20,
  genre: 120,
  bpm: 40,
  initialkey: 40,
  mood: 120,
  'title-sort': 300,
  'artist-sort': 300,
  'album-sort': 300,
  'composer-sort': 300,
  language: 40,
  media_type: 80,
  isrc: 80,
  publisher: 300,
  copyright: 300,
  producer_rights: 300,
  encoded_by: 300,
  comment: 500,
  website: 300,
  audio_source_url: 300,
}

export function sanitizeProfileForFirestore(raw: unknown, fallback: Profile = DEFAULT_PROFILE): Profile {
  const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const clean: Record<string, string> = {}
  for (const key of Object.keys(DEFAULT_PROFILE) as Array<keyof Profile>) {
    const val = source[key]
    const fallbackVal = typeof fallback[key] === 'string' ? fallback[key] : DEFAULT_PROFILE[key]
    const strVal = typeof val === 'string' ? val : fallbackVal
    clean[key] = clampString(strVal, PROFILE_MAX_LENGTHS[key])
  }
  return clean as unknown as Profile
}

function extractProfileFields(raw: Record<string, unknown>, storedFallback: Profile): Profile {
  const safeFallback = sanitizeProfileForFirestore(storedFallback, DEFAULT_PROFILE)
  return sanitizeProfileForFirestore(raw, safeFallback)
}

interface LocalAccountState extends AccountStorageStats {
  profile: Profile
  credits: number
  totalUntagged: number
  paymentCard?: SavedPaymentCard | null
  cardVerificationBonusGranted?: boolean
  email?: string
  displayName?: string
  createdAt: string
  updatedAt: string
}

export function detectCardBrand(cardNumber: string): CardBrand {
  const digits = cardNumber.replace(/\D/g, '')
  if (/^4/.test(digits)) return 'Visa'
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard'
  if (/^3[47]/.test(digits)) return 'Amex'
  if (/^(6011|65|64[4-9])/.test(digits)) return 'Discover'
  return 'Card'
}

export function isValidLuhn(cardNumber: string): boolean {
  const digits = cardNumber.replace(/\D/g, '')
  if (digits.length < 13 || digits.length > 19) return false
  let sum = 0
  let shouldDouble = false
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = Number(digits[i])
    if (shouldDouble) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
    shouldDouble = !shouldDouble
  }
  return sum % 10 === 0
}

export function validateCardInput(
  input: CardInputPayload,
  referenceDate = new Date(),
):
  | { valid: true; card: Omit<SavedPaymentCard, 'status' | 'savedAt' | 'verifiedAt'> }
  | { valid: false; errorCode: CardValidationError } {
  const cardholderName = input.cardholderName.trim()
  if (cardholderName.length < 2) {
    return { valid: false, errorCode: 'INVALID_NAME' }
  }

  const digits = input.cardNumber.replace(/\D/g, '')
  if (!isValidLuhn(digits)) {
    return { valid: false, errorCode: 'INVALID_CARD_NUMBER' }
  }

  const expiryMatch = input.expiry.trim().match(/^(0?[1-9]|1[0-2])\s*\/\s*(\d{2}|\d{4})$/)
  if (!expiryMatch) {
    return { valid: false, errorCode: 'INVALID_EXPIRY' }
  }

  const expMonth = Number(expiryMatch[1])
  const rawYear = Number(expiryMatch[2])
  const expYear = rawYear < 100 ? 2000 + rawYear : rawYear

  const currentYear = referenceDate.getFullYear()
  const currentMonth = referenceDate.getMonth() + 1
  if (expYear < currentYear || (expYear === currentYear && expMonth < currentMonth)) {
    return { valid: false, errorCode: 'EXPIRED_CARD' }
  }

  const brand = detectCardBrand(digits)
  const cvcDigits = input.cvc.replace(/\D/g, '')
  const expectedCvcLength = brand === 'Amex' ? 4 : 3
  if (
    cvcDigits.length !== expectedCvcLength &&
    !(brand === 'Card' && (cvcDigits.length === 3 || cvcDigits.length === 4))
  ) {
    return { valid: false, errorCode: 'INVALID_CVC' }
  }

  return {
    valid: true,
    card: {
      brand,
      last4: digits.slice(-4),
      expMonth,
      expYear,
      cardholderName,
    },
  }
}

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    if (typeof localStorage === 'undefined') return fallback
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function writeLocalJson(key: string, value: unknown): void {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Ignore storage quota errors
  }
}

function localAccountKey(uid: string): string {
  return `untag_local_account_${uid}`
}

function localTracksKey(uid: string): string {
  return `untag_local_tracks_${uid}`
}

function localTxsKey(uid: string): string {
  return `untag_local_txs_${uid}`
}

function getOrInitLocalAccount(user: User, storedProfile: Profile): LocalAccountState {
  const existing = readLocalJson<LocalAccountState | null>(localAccountKey(user.uid), null)
  if (existing) {
    const hydrated: LocalAccountState = {
      ...existing,
      profile: { ...DEFAULT_PROFILE, ...storedProfile, ...existing.profile },
      totalMusicCleaned: existing.totalMusicCleaned ?? existing.totalUntagged ?? 0,
      totalBeeldCleaned: existing.totalBeeldCleaned ?? 0,
      totalZipCleaned: existing.totalZipCleaned ?? 0,
      storageUsedBytes: existing.storageUsedBytes ?? 0,
      storageMusicBytes: existing.storageMusicBytes ?? 0,
      storageBeeldBytes: existing.storageBeeldBytes ?? 0,
      storageZipBytes: existing.storageZipBytes ?? 0,
      storageQuotaBytes: existing.storageQuotaBytes ?? DEFAULT_STORAGE_QUOTA_BYTES,
    }
    return hydrated
  }
  const now = new Date().toISOString()
  const initial: LocalAccountState = {
    profile: storedProfile,
    credits: 5,
    totalUntagged: 0,
    totalMusicCleaned: 0,
    totalBeeldCleaned: 0,
    totalZipCleaned: 0,
    storageUsedBytes: 0,
    storageMusicBytes: 0,
    storageBeeldBytes: 0,
    storageZipBytes: 0,
    storageQuotaBytes: DEFAULT_STORAGE_QUOTA_BYTES,
    paymentCard: null,
    cardVerificationBonusGranted: false,
    email: user.email || undefined,
    displayName: user.displayName || undefined,
    createdAt: now,
    updatedAt: now,
  }
  writeLocalJson(localAccountKey(user.uid), initial)
  return initial
}

/**
 * Ensures the logged-in user has a profile document in Firestore (`profiles/{uid}`)
 * including Music, Beeld, and Zip storage quota fields.
 */
export async function ensureUserAccount(user: User, storedProfile: Profile): Promise<UserAccountData> {
  if (!db || user.uid === 'local-studio-user') {
    return getOrInitLocalAccount(user, storedProfile)
  }

  const path = `profiles/${user.uid}`
  const profileRef = doc(db, 'profiles', user.uid)
  let snap
  try {
    snap = await getDoc(profileRef)
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path)
  }
  const now = new Date().toISOString()

  if (!snap.exists()) {
    const safeProfile = sanitizeProfileForFirestore(storedProfile, DEFAULT_PROFILE)
    const initialDoc = {
      ...safeProfile,
      credits: 5,
      totalUntagged: 0,
      totalMusicCleaned: 0,
      totalBeeldCleaned: 0,
      totalZipCleaned: 0,
      storageUsedBytes: 0,
      storageMusicBytes: 0,
      storageBeeldBytes: 0,
      storageZipBytes: 0,
      storageQuotaBytes: DEFAULT_STORAGE_QUOTA_BYTES,
      cardVerificationBonusGranted: false,
      email: clampString(user.email || '', 254),
      displayName: clampString(user.displayName || '', 140),
      createdAt: now,
      updatedAt: now,
    }
    try {
      await setDoc(profileRef, initialDoc)
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path)
    }

    return {
      profile: safeProfile,
      credits: 5,
      totalUntagged: 0,
      totalMusicCleaned: 0,
      totalBeeldCleaned: 0,
      totalZipCleaned: 0,
      storageUsedBytes: 0,
      storageMusicBytes: 0,
      storageBeeldBytes: 0,
      storageZipBytes: 0,
      storageQuotaBytes: DEFAULT_STORAGE_QUOTA_BYTES,
      paymentCard: null,
      cardVerificationBonusGranted: false,
      email: user.email || undefined,
      displayName: user.displayName || undefined,
      createdAt: now,
      updatedAt: now,
    }
  }

  const data = snap.data() as Record<string, unknown>
  const profile = extractProfileFields(data, storedProfile)
  const credits = typeof data.credits === 'number' ? data.credits : 5
  const totalUntagged = typeof data.totalUntagged === 'number' ? data.totalUntagged : 0
  const paymentCard =
    data.paymentCard && typeof data.paymentCard === 'object'
      ? (data.paymentCard as SavedPaymentCard)
      : null
  const cardVerificationBonusGranted = Boolean(data.cardVerificationBonusGranted)

  let totalMusicCleaned = typeof data.totalMusicCleaned === 'number' ? data.totalMusicCleaned : 0
  let totalBeeldCleaned = typeof data.totalBeeldCleaned === 'number' ? data.totalBeeldCleaned : 0
  let totalZipCleaned = typeof data.totalZipCleaned === 'number' ? data.totalZipCleaned : 0
  let storageUsedBytes = typeof data.storageUsedBytes === 'number' ? data.storageUsedBytes : 0
  let storageMusicBytes = typeof data.storageMusicBytes === 'number' ? data.storageMusicBytes : 0
  let storageBeeldBytes = typeof data.storageBeeldBytes === 'number' ? data.storageBeeldBytes : 0
  let storageZipBytes = typeof data.storageZipBytes === 'number' ? data.storageZipBytes : 0
  let storageQuotaBytes =
    typeof data.storageQuotaBytes === 'number' ? data.storageQuotaBytes : DEFAULT_STORAGE_QUOTA_BYTES

  // Backfill legacy account created before Beeld & Zip storage quota fields existed
  if (typeof data.storageQuotaBytes !== 'number') {
    const existingRecords = await fetchUntaggedTracks(user.uid).catch(() => [])
    const computed = computeStorageStatsFromRecords(existingRecords, DEFAULT_STORAGE_QUOTA_BYTES)
    totalMusicCleaned = computed.totalMusicCleaned
    totalBeeldCleaned = computed.totalBeeldCleaned
    totalZipCleaned = computed.totalZipCleaned
    storageUsedBytes = computed.storageUsedBytes
    storageMusicBytes = computed.storageMusicBytes
    storageBeeldBytes = computed.storageBeeldBytes
    storageZipBytes = computed.storageZipBytes
    storageQuotaBytes = computed.storageQuotaBytes
    try {
      await updateDoc(profileRef, {
        totalMusicCleaned,
        totalBeeldCleaned,
        totalZipCleaned,
        storageUsedBytes,
        storageMusicBytes,
        storageBeeldBytes,
        storageZipBytes,
        storageQuotaBytes,
        updatedAt: now,
      })
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path)
    }
  }

  return {
    profile,
    credits,
    totalUntagged,
    totalMusicCleaned,
    totalBeeldCleaned,
    totalZipCleaned,
    storageUsedBytes,
    storageMusicBytes,
    storageBeeldBytes,
    storageZipBytes,
    storageQuotaBytes,
    paymentCard,
    cardVerificationBonusGranted,
    email: typeof data.email === 'string' ? data.email : user.email || undefined,
    displayName: typeof data.displayName === 'string' ? data.displayName : user.displayName || undefined,
    createdAt: typeof data.createdAt === 'string' ? data.createdAt : undefined,
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : undefined,
  }
}

export async function saveUserProfileDefaults(user: User, nextProfile: Profile): Promise<void> {
  const safeProfile = sanitizeProfileForFirestore(nextProfile, DEFAULT_PROFILE)
  if (!db || user.uid === 'local-studio-user') {
    const curr = getOrInitLocalAccount(user, safeProfile)
    writeLocalJson(localAccountKey(user.uid), {
      ...curr,
      profile: safeProfile,
      updatedAt: new Date().toISOString(),
    })
    return
  }
  const path = `profiles/${user.uid}`
  const profileRef = doc(db, 'profiles', user.uid)
  try {
    await updateDoc(profileRef, {
      ...safeProfile,
      updatedAt: new Date().toISOString(),
    })
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path)
  }
}

export async function fetchUntaggedTracks(uid: string): Promise<UntaggedTrackRecord[]> {
  if (!db || uid === 'local-studio-user') {
    return readLocalJson<UntaggedTrackRecord[]>(localTracksKey(uid), [])
  }
  const path = `users/${uid}/untagged`
  try {
    const q = query(collection(db, 'users', uid, 'untagged'), where('uid', '==', uid), limit(200))
    const snap = await getDocs(q)
    return snap.docs
      .map((d) => d.data() as UntaggedTrackRecord)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path)
  }
}

export async function fetchCreditTransactions(uid: string): Promise<CreditTransaction[]> {
  if (!db || uid === 'local-studio-user') {
    return readLocalJson<CreditTransaction[]>(localTxsKey(uid), [])
  }
  const path = `users/${uid}/transactions`
  try {
    const q = query(collection(db, 'users', uid, 'transactions'), where('uid', '==', uid), limit(200))
    const snap = await getDocs(q)
    return snap.docs
      .map((d) => d.data() as CreditTransaction)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path)
  }
}

function inferMimeTypeForFilename(filename: string, fallbackType?: string): string {
  if (fallbackType && fallbackType !== 'application/octet-stream') return fallbackType
  const lower = filename.toLowerCase()
  if (lower.endsWith('.wav')) return 'audio/wav'
  if (lower.endsWith('.mp3')) return 'audio/mpeg'
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg'
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.pdf')) return 'application/pdf'
  if (lower.endsWith('.mp4')) return 'video/mp4'
  if (lower.endsWith('.zip')) return 'application/zip'
  return 'application/octet-stream'
}

export async function uploadCleanedAssetToAccount(
  user: User,
  itemId: string,
  cleanFilename: string,
  blob: Blob,
): Promise<{ storageProvider: 'r2' | 'firebase' | 'local'; storageKey?: string; downloadUrl?: string }> {
  // Always keep a fast copy in local IndexedDB vault for instant zero-latency playback/preview/ZIP
  await saveBlobToLocalVault(itemId, blob)
  const contentType = inferMimeTypeForFilename(cleanFilename, blob.type)

  // 1. Try Cloudflare Pages Function + R2 (`UNTAG_AUDIO`) with Firebase ID-token verification
  try {
    const idToken = await user.getIdToken()
    if (idToken) {
      const res = await fetch(
        `/api/audio?trackId=${encodeURIComponent(itemId)}&filename=${encodeURIComponent(cleanFilename)}`,
        {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${idToken}`,
            'Content-Type': contentType,
          },
          body: blob,
        },
      )
      if (res.ok) {
        const payload = (await res.json()) as { key: string; downloadPath?: string }
        if (!payload.key) throw new Error('R2 did not return an object key.')
        return {
          storageProvider: 'r2',
          storageKey: payload.key,
          downloadUrl:
            payload.downloadPath ||
            `/api/audio?trackId=${encodeURIComponent(itemId)}&filename=${encodeURIComponent(cleanFilename)}`,
        }
      }
    }
  } catch {
    // Fall through to Firebase Storage
  }

  // 2. Fallback to Firebase Cloud Storage (`users/{uid}/untagged/{itemId}/{cleanFilename}`)
  if (storage) {
    try {
      const storageKey = `users/${user.uid}/untagged/${itemId}/${cleanFilename}`
      const fileRef = ref(storage, storageKey)
      await uploadBytes(fileRef, blob, { contentType })
      const url = await getDownloadURL(fileRef)
      return {
        storageProvider: 'firebase',
        storageKey,
        downloadUrl: url,
      }
    } catch {
      // Fall through to local vault
    }
  }

  return {
    storageProvider: 'local',
    storageKey: `local/${itemId}/${cleanFilename}`,
  }
}

// Legacy alias kept for backwards compatibility
export const uploadCleanedAudioToAccount = uploadCleanedAssetToAccount

export async function downloadCleanedAssetBlob(user: User, track: UntaggedTrackRecord): Promise<Blob> {
  // 1. Check fast local IndexedDB cache first
  const cached = await getBlobFromLocalVault(track.id)
  if (cached) return cached

  // 2. If stored in Cloudflare R2 via /api/audio
  if (track.storageProvider === 'r2') {
    const idToken = await user.getIdToken()
    const res = await fetch(
      `/api/audio?trackId=${encodeURIComponent(track.id)}&filename=${encodeURIComponent(track.cleanFilename)}`,
      {
        headers: { Authorization: `Bearer ${idToken}` },
      },
    )
    if (!res.ok) throw new Error('Download via R2 mislukt.')
    const blob = await res.blob()
    await saveBlobToLocalVault(track.id, blob)
    return blob
  }

  // 3. If stored in Firebase Storage
  if (track.storageProvider === 'firebase') {
    let url = track.downloadUrl
    if (!url && storage && track.storageKey) {
      url = await getDownloadURL(ref(storage, track.storageKey))
    }
    if (url) {
      const res = await fetch(url)
      if (!res.ok) throw new Error('Download via Firebase Storage mislukt.')
      const blob = await res.blob()
      await saveBlobToLocalVault(track.id, blob)
      return blob
    }
  }

  throw new Error('Bestand niet gevonden in cloud- of browseropslag.')
}

// Legacy alias kept for backwards compatibility
export const downloadCleanedAudioBlob = downloadCleanedAssetBlob

export async function deleteUntaggedTrack(
  user: User,
  track: UntaggedTrackRecord,
): Promise<AccountStorageStats | undefined> {
  await deleteBlobFromLocalVault(track.id)
  if (track.storageProvider === 'r2') {
    try {
      const idToken = await user.getIdToken()
      if (idToken) {
        await fetch(
          `/api/audio?trackId=${encodeURIComponent(track.id)}&filename=${encodeURIComponent(track.cleanFilename)}`,
          {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${idToken}` },
          },
        )
      }
    } catch {
      // Ignore remote cleanup error
    }
  } else if (track.storageProvider === 'firebase' && storage && track.storageKey) {
    try {
      await deleteObject(ref(storage, track.storageKey))
    } catch {
      // Ignore
    }
  }

  const cat = inferRecordCategory(track)
  const itemBytes = Math.max(0, Number(track.sizeBytes) || 0)
  const now = new Date().toISOString()

  if (!db) {
    const account = getOrInitLocalAccount(user, DEFAULT_PROFILE)
    const nextStats: AccountStorageStats = {
      totalMusicCleaned: account.totalMusicCleaned,
      totalBeeldCleaned: account.totalBeeldCleaned,
      totalZipCleaned: account.totalZipCleaned,
      storageUsedBytes: Math.max(0, account.storageUsedBytes - itemBytes),
      storageMusicBytes:
        cat === 'music' ? Math.max(0, account.storageMusicBytes - itemBytes) : account.storageMusicBytes,
      storageBeeldBytes:
        cat === 'beeld' ? Math.max(0, account.storageBeeldBytes - itemBytes) : account.storageBeeldBytes,
      storageZipBytes:
        cat === 'zip' ? Math.max(0, account.storageZipBytes - itemBytes) : account.storageZipBytes,
      storageQuotaBytes: account.storageQuotaBytes,
    }
    writeLocalJson(localAccountKey(user.uid), {
      ...account,
      ...nextStats,
      updatedAt: now,
    })
    const tracks = readLocalJson<UntaggedTrackRecord[]>(localTracksKey(user.uid), [])
    writeLocalJson(
      localTracksKey(user.uid),
      tracks.filter((item) => item.id !== track.id),
    )
    return nextStats
  }

  const profileRef = doc(db, 'profiles', user.uid)
  const trackRef = doc(db, 'users', user.uid, 'untagged', track.id)

  try {
    return await runTransaction(db, async (transaction) => {
      const profileSnap = await transaction.get(profileRef)
      const trackSnap = await transaction.get(trackRef)
      const actualBytes = trackSnap.exists()
        ? Math.max(0, Number(trackSnap.data().sizeBytes) || itemBytes)
        : itemBytes

      const data = profileSnap.exists() ? profileSnap.data() : {}
      const currUsed = typeof data.storageUsedBytes === 'number' ? data.storageUsedBytes : 0
      const currMusic = typeof data.storageMusicBytes === 'number' ? data.storageMusicBytes : 0
      const currBeeld = typeof data.storageBeeldBytes === 'number' ? data.storageBeeldBytes : 0
      const currZip = typeof data.storageZipBytes === 'number' ? data.storageZipBytes : 0
      const quota =
        typeof data.storageQuotaBytes === 'number' ? data.storageQuotaBytes : DEFAULT_STORAGE_QUOTA_BYTES

      const nextUsed = Math.max(0, currUsed - actualBytes)
      const nextMusic = cat === 'music' ? Math.max(0, currMusic - actualBytes) : currMusic
      const nextBeeld = cat === 'beeld' ? Math.max(0, currBeeld - actualBytes) : currBeeld
      const nextZip = cat === 'zip' ? Math.max(0, currZip - actualBytes) : currZip

      transaction.delete(trackRef)
      if (profileSnap.exists()) {
        transaction.update(profileRef, {
          storageUsedBytes: nextUsed,
          storageMusicBytes: nextMusic,
          storageBeeldBytes: nextBeeld,
          storageZipBytes: nextZip,
          updatedAt: now,
        })
      }

      return {
        totalMusicCleaned: typeof data.totalMusicCleaned === 'number' ? data.totalMusicCleaned : 0,
        totalBeeldCleaned: typeof data.totalBeeldCleaned === 'number' ? data.totalBeeldCleaned : 0,
        totalZipCleaned: typeof data.totalZipCleaned === 'number' ? data.totalZipCleaned : 0,
        storageUsedBytes: nextUsed,
        storageMusicBytes: nextMusic,
        storageBeeldBytes: nextBeeld,
        storageZipBytes: nextZip,
        storageQuotaBytes: quota,
      }
    })
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${user.uid}/untagged/${track.id}`)
  }
}

export function buildCleanFilename(originalFilename: string, tags: TagSet): string {
  const extMatch = originalFilename.match(/(\.(mp3|wav))$/i)
  const ext = extMatch ? extMatch[1].toLowerCase() : '.mp3'
  const cleanTitle = (tags.title || '').trim().replace(/[\\/:*?"<>|]/g, '')
  const cleanArtist = (tags.artist || '').trim().replace(/[\\/:*?"<>|]/g, '')
  if (cleanArtist && cleanTitle) {
    return `${cleanArtist} - ${cleanTitle}${ext}`
  }
  if (cleanTitle) {
    return `${cleanTitle}${ext}`
  }
  return originalFilename
}

export function inspectDirtyTagsRemoved(originalItems: MetadataItem[]): Array<{
  container: string
  id: string
  label: string
  value: string
}> {
  return originalItems
    .filter((item) => {
      const isSunoOrAi = /suno|udio|made with|ai-generated|chirp/i.test(item.value)
      const isWoas = item.id === 'WOAS' || item.id === 'WAS'
      const isPrivateOrCustom = ['PRIV', 'GEOB', 'UFID', 'TXXX', 'WXXX', 'TXX', 'WXX'].includes(item.id)
      const isRiffChunk =
        item.container === 'RIFF bext' ||
        item.container === 'RIFF iXML' ||
        item.container === 'RIFF other chunk'
      return isSunoOrAi || isWoas || isPrivateOrCustom || isRiffChunk
    })
    .map((item) => ({
      container: item.container,
      id: item.id,
      label: item.label,
      value: item.value.slice(0, 300),
    }))
}

/**
 * Atomically deducts 1 credit from the user's profile, saves the untagged Music track record,
 * updates storage quota counters, and writes an immutable transaction log entry in Firestore.
 */
export async function spendCreditAndRecordUntaggedTrack(
  user: User,
  trackRecord: UntaggedTrackRecord,
): Promise<{ newCredits: number; transaction: CreditTransaction; storage: AccountStorageStats }> {
  const normalizedRecord = stripUndefinedDeep<UntaggedTrackRecord>({
    ...trackRecord,
    category: 'music',
    removedDirtyTags: (trackRecord.removedDirtyTags || []).slice(0, 60),
    resultItems: (trackRecord.resultItems || []).slice(0, 80),
  })
  const addedBytes = Math.max(0, normalizedRecord.sizeBytes)

  if (!db) {
    const account = getOrInitLocalAccount(user, DEFAULT_PROFILE)
    if (account.credits < 1) {
      throw new Error('INSUFFICIENT_CREDITS')
    }
    if (!hasStorageRoom(account.storageUsedBytes, account.storageQuotaBytes, addedBytes)) {
      throw new Error('STORAGE_QUOTA_EXCEEDED')
    }
    const nextCredits = account.credits - 1
    const now = new Date().toISOString()
    const txId = `untag_${normalizedRecord.id}`
    const creditTx: CreditTransaction = {
      id: txId,
      uid: user.uid,
      type: 'untag_track',
      creditsDelta: -1,
      balanceAfter: nextCredits,
      descriptionNl: `Track ge-untagged: ${normalizedRecord.title || normalizedRecord.cleanFilename}`,
      descriptionEn: `Untagged track: ${normalizedRecord.title || normalizedRecord.cleanFilename}`,
      category: 'music',
      sizeBytes: addedBytes,
      trackId: normalizedRecord.id,
      trackTitle: clampString(normalizedRecord.title || normalizedRecord.cleanFilename, 260),
      createdAt: now,
    }
    const nextStorage: AccountStorageStats = {
      totalMusicCleaned: account.totalMusicCleaned + 1,
      totalBeeldCleaned: account.totalBeeldCleaned,
      totalZipCleaned: account.totalZipCleaned,
      storageUsedBytes: account.storageUsedBytes + addedBytes,
      storageMusicBytes: account.storageMusicBytes + addedBytes,
      storageBeeldBytes: account.storageBeeldBytes,
      storageZipBytes: account.storageZipBytes,
      storageQuotaBytes: account.storageQuotaBytes,
    }
    writeLocalJson(localAccountKey(user.uid), {
      ...account,
      ...nextStorage,
      credits: nextCredits,
      totalUntagged: account.totalUntagged + 1,
      updatedAt: now,
    })
    const tracks = readLocalJson<UntaggedTrackRecord[]>(localTracksKey(user.uid), [])
    writeLocalJson(localTracksKey(user.uid), [normalizedRecord, ...tracks])
    const txs = readLocalJson<CreditTransaction[]>(localTxsKey(user.uid), [])
    writeLocalJson(localTxsKey(user.uid), [creditTx, ...txs])
    return { newCredits: nextCredits, transaction: creditTx, storage: nextStorage }
  }

  const profileRef = doc(db, 'profiles', user.uid)
  const trackRef = doc(db, 'users', user.uid, 'untagged', normalizedRecord.id)
  const txId = `untag_${normalizedRecord.id}`
  const txRef = doc(db, 'users', user.uid, 'transactions', txId)

  try {
    return await runTransaction(db, async (transaction) => {
      const profileSnap = await transaction.get(profileRef)
      const data = profileSnap.exists() ? profileSnap.data() : {}
      const currentCredits = typeof data.credits === 'number' ? (data.credits as number) : 0
      const currentTotalUntagged =
        typeof data.totalUntagged === 'number' ? (data.totalUntagged as number) : 0
      const currentMusicCount =
        typeof data.totalMusicCleaned === 'number' ? (data.totalMusicCleaned as number) : 0
      const currentUsed =
        typeof data.storageUsedBytes === 'number' ? (data.storageUsedBytes as number) : 0
      const currentMusicBytes =
        typeof data.storageMusicBytes === 'number' ? (data.storageMusicBytes as number) : 0
      const quota =
        typeof data.storageQuotaBytes === 'number'
          ? (data.storageQuotaBytes as number)
          : DEFAULT_STORAGE_QUOTA_BYTES

      if (currentCredits < 1) {
        throw new Error('INSUFFICIENT_CREDITS')
      }
      if (!hasStorageRoom(currentUsed, quota, addedBytes)) {
        throw new Error('STORAGE_QUOTA_EXCEEDED')
      }

      const nextCredits = currentCredits - 1
      const nextUsed = currentUsed + addedBytes
      const nextMusicBytes = currentMusicBytes + addedBytes
      const now = new Date().toISOString()

      const creditTx: CreditTransaction = {
        id: txId,
        uid: user.uid,
        type: 'untag_track',
        creditsDelta: -1,
        balanceAfter: nextCredits,
        descriptionNl: clampString(
          `Track ge-untagged: ${normalizedRecord.title || normalizedRecord.cleanFilename}`,
          320,
        ),
        descriptionEn: clampString(
          `Untagged track: ${normalizedRecord.title || normalizedRecord.cleanFilename}`,
          320,
        ),
        category: 'music',
        sizeBytes: addedBytes,
        trackId: normalizedRecord.id,
        trackTitle: clampString(normalizedRecord.title || normalizedRecord.cleanFilename, 260),
        createdAt: now,
      }

      transaction.update(profileRef, {
        credits: nextCredits,
        totalUntagged: currentTotalUntagged + 1,
        totalMusicCleaned: currentMusicCount + 1,
        storageUsedBytes: nextUsed,
        storageMusicBytes: nextMusicBytes,
        updatedAt: now,
      })
      transaction.set(trackRef, normalizedRecord)
      transaction.set(txRef, creditTx)

      return {
        newCredits: nextCredits,
        transaction: creditTx,
        storage: {
          totalMusicCleaned: currentMusicCount + 1,
          totalBeeldCleaned:
            typeof data.totalBeeldCleaned === 'number' ? (data.totalBeeldCleaned as number) : 0,
          totalZipCleaned:
            typeof data.totalZipCleaned === 'number' ? (data.totalZipCleaned as number) : 0,
          storageUsedBytes: nextUsed,
          storageMusicBytes: nextMusicBytes,
          storageBeeldBytes:
            typeof data.storageBeeldBytes === 'number' ? (data.storageBeeldBytes as number) : 0,
          storageZipBytes:
            typeof data.storageZipBytes === 'number' ? (data.storageZipBytes as number) : 0,
          storageQuotaBytes: quota,
        },
      }
    })
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === 'INSUFFICIENT_CREDITS' || error.message === 'STORAGE_QUOTA_EXCEEDED')
    ) {
      throw error
    }
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}/untagged/${normalizedRecord.id}`)
  }
}

/**
 * Atomically saves a cleaned Beeld or Zip item to Firestore & updates account storage usage.
 */
export async function recordUniversalCleanedAsset(
  user: User,
  assetRecord: UntaggedTrackRecord,
): Promise<{ transaction: CreditTransaction; storage: AccountStorageStats }> {
  const category: 'beeld' | 'zip' = assetRecord.format === 'zip' ? 'zip' : 'beeld'
  const normalizedRecord = stripUndefinedDeep<UntaggedTrackRecord>({
    ...assetRecord,
    category,
    removedDirtyTags: (assetRecord.removedDirtyTags || []).slice(0, 60),
    modifiedTags: (assetRecord.modifiedTags || []).slice(0, 50),
    addedTags: (assetRecord.addedTags || []).slice(0, 50),
    remainingTags: (assetRecord.remainingTags || []).slice(0, 50),
    nestedReports: assetRecord.nestedReports?.slice(0, 60),
  })
  const addedBytes = Math.max(0, normalizedRecord.sizeBytes)
  const txType = category === 'zip' ? 'untag_zip' : 'untag_beeld'
  const labelNl = category === 'zip' ? 'Zip archief' : 'Beeld bestand'
  const labelEn = category === 'zip' ? 'Zip archive' : 'Visual asset'

  if (!db) {
    const account = getOrInitLocalAccount(user, DEFAULT_PROFILE)
    if (!hasStorageRoom(account.storageUsedBytes, account.storageQuotaBytes, addedBytes)) {
      throw new Error('STORAGE_QUOTA_EXCEEDED')
    }
    const now = new Date().toISOString()
    const txId = `untag_${normalizedRecord.id}`
    const creditTx: CreditTransaction = {
      id: txId,
      uid: user.uid,
      type: txType,
      creditsDelta: 0,
      balanceAfter: account.credits,
      descriptionNl: clampString(`${labelNl} opgeschoond: ${normalizedRecord.cleanFilename}`, 320),
      descriptionEn: clampString(`${labelEn} cleaned: ${normalizedRecord.cleanFilename}`, 320),
      category,
      sizeBytes: addedBytes,
      trackId: normalizedRecord.id,
      trackTitle: clampString(normalizedRecord.title || normalizedRecord.cleanFilename, 260),
      createdAt: now,
    }
    const nextStorage: AccountStorageStats = {
      totalMusicCleaned: account.totalMusicCleaned,
      totalBeeldCleaned: account.totalBeeldCleaned + (category === 'beeld' ? 1 : 0),
      totalZipCleaned: account.totalZipCleaned + (category === 'zip' ? 1 : 0),
      storageUsedBytes: account.storageUsedBytes + addedBytes,
      storageMusicBytes: account.storageMusicBytes,
      storageBeeldBytes: account.storageBeeldBytes + (category === 'beeld' ? addedBytes : 0),
      storageZipBytes: account.storageZipBytes + (category === 'zip' ? addedBytes : 0),
      storageQuotaBytes: account.storageQuotaBytes,
    }
    writeLocalJson(localAccountKey(user.uid), {
      ...account,
      ...nextStorage,
      totalUntagged: account.totalUntagged + 1,
      updatedAt: now,
    })
    const tracks = readLocalJson<UntaggedTrackRecord[]>(localTracksKey(user.uid), [])
    writeLocalJson(localTracksKey(user.uid), [normalizedRecord, ...tracks])
    const txs = readLocalJson<CreditTransaction[]>(localTxsKey(user.uid), [])
    writeLocalJson(localTxsKey(user.uid), [creditTx, ...txs])
    return { transaction: creditTx, storage: nextStorage }
  }

  const profileRef = doc(db, 'profiles', user.uid)
  const itemRef = doc(db, 'users', user.uid, 'untagged', normalizedRecord.id)
  const txId = `untag_${normalizedRecord.id}`
  const txRef = doc(db, 'users', user.uid, 'transactions', txId)

  try {
    return await runTransaction(db, async (transaction) => {
      const profileSnap = await transaction.get(profileRef)
      const data = profileSnap.exists() ? profileSnap.data() : {}
      const currentCredits = typeof data.credits === 'number' ? (data.credits as number) : 5
      const currentTotalUntagged =
        typeof data.totalUntagged === 'number' ? (data.totalUntagged as number) : 0
      const currentMusicCount =
        typeof data.totalMusicCleaned === 'number' ? (data.totalMusicCleaned as number) : 0
      const currentBeeldCount =
        typeof data.totalBeeldCleaned === 'number' ? (data.totalBeeldCleaned as number) : 0
      const currentZipCount =
        typeof data.totalZipCleaned === 'number' ? (data.totalZipCleaned as number) : 0
      const currentUsed =
        typeof data.storageUsedBytes === 'number' ? (data.storageUsedBytes as number) : 0
      const currentMusicBytes =
        typeof data.storageMusicBytes === 'number' ? (data.storageMusicBytes as number) : 0
      const currentBeeldBytes =
        typeof data.storageBeeldBytes === 'number' ? (data.storageBeeldBytes as number) : 0
      const currentZipBytes =
        typeof data.storageZipBytes === 'number' ? (data.storageZipBytes as number) : 0
      const quota =
        typeof data.storageQuotaBytes === 'number'
          ? (data.storageQuotaBytes as number)
          : DEFAULT_STORAGE_QUOTA_BYTES

      if (!hasStorageRoom(currentUsed, quota, addedBytes)) {
        throw new Error('STORAGE_QUOTA_EXCEEDED')
      }

      const nextUsed = currentUsed + addedBytes
      const nextBeeldCount = category === 'beeld' ? currentBeeldCount + 1 : currentBeeldCount
      const nextZipCount = category === 'zip' ? currentZipCount + 1 : currentZipCount
      const nextBeeldBytes = category === 'beeld' ? currentBeeldBytes + addedBytes : currentBeeldBytes
      const nextZipBytes = category === 'zip' ? currentZipBytes + addedBytes : currentZipBytes
      const now = new Date().toISOString()

      const activityTx: CreditTransaction = {
        id: txId,
        uid: user.uid,
        type: txType,
        creditsDelta: 0,
        balanceAfter: currentCredits,
        descriptionNl: clampString(`${labelNl} opgeschoond: ${normalizedRecord.cleanFilename}`, 320),
        descriptionEn: clampString(`${labelEn} cleaned: ${normalizedRecord.cleanFilename}`, 320),
        category,
        sizeBytes: addedBytes,
        trackId: normalizedRecord.id,
        trackTitle: clampString(normalizedRecord.title || normalizedRecord.cleanFilename, 260),
        createdAt: now,
      }

      const profilePatch =
        category === 'zip'
          ? {
              totalUntagged: currentTotalUntagged + 1,
              totalZipCleaned: nextZipCount,
              storageUsedBytes: nextUsed,
              storageZipBytes: nextZipBytes,
              updatedAt: now,
            }
          : {
              totalUntagged: currentTotalUntagged + 1,
              totalBeeldCleaned: nextBeeldCount,
              storageUsedBytes: nextUsed,
              storageBeeldBytes: nextBeeldBytes,
              updatedAt: now,
            }

      transaction.update(profileRef, profilePatch)
      transaction.set(itemRef, normalizedRecord)
      transaction.set(txRef, activityTx)

      return {
        transaction: activityTx,
        storage: {
          totalMusicCleaned: currentMusicCount,
          totalBeeldCleaned: nextBeeldCount,
          totalZipCleaned: nextZipCount,
          storageUsedBytes: nextUsed,
          storageMusicBytes: currentMusicBytes,
          storageBeeldBytes: nextBeeldBytes,
          storageZipBytes: nextZipBytes,
          storageQuotaBytes: quota,
        },
      }
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'STORAGE_QUOTA_EXCEEDED') {
      throw error
    }
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}/untagged/${normalizedRecord.id}`)
  }
}

/**
 * Saves masked credit card metadata (never raw card numbers or CVC) with pending status.
 */
export async function savePaymentCard(
  user: User,
  cardDetails: Omit<SavedPaymentCard, 'status' | 'savedAt' | 'verifiedAt'>,
): Promise<SavedPaymentCard> {
  const now = new Date().toISOString()
  const savedCard: SavedPaymentCard = {
    brand: cardDetails.brand,
    last4: cardDetails.last4,
    expMonth: cardDetails.expMonth,
    expYear: cardDetails.expYear,
    cardholderName: clampString(cardDetails.cardholderName, 140),
    status: 'pending',
    savedAt: now,
  }

  if (!db) {
    const account = getOrInitLocalAccount(user, DEFAULT_PROFILE)
    writeLocalJson(localAccountKey(user.uid), {
      ...account,
      paymentCard: savedCard,
      updatedAt: now,
    })
    return savedCard
  }

  const profileRef = doc(db, 'profiles', user.uid)
  try {
    await updateDoc(profileRef, {
      paymentCard: savedCard,
      updatedAt: now,
    })
    return savedCard
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `profiles/${user.uid}`)
  }
}

/**
 * Verifies the saved payment card and grants +5 bonus credits once per account.
 */
export async function verifyPaymentCardAndGrantBonus(user: User): Promise<{
  paymentCard: SavedPaymentCard
  newCredits: number
  bonusGranted: boolean
  transaction?: CreditTransaction
}> {
  const now = new Date().toISOString()

  if (!db) {
    const account = getOrInitLocalAccount(user, DEFAULT_PROFILE)
    if (!account.paymentCard) {
      throw new Error('NO_CARD_SAVED')
    }
    const verifiedCard: SavedPaymentCard = {
      ...account.paymentCard,
      status: 'verified',
      verifiedAt: now,
    }
    const alreadyGranted = Boolean(account.cardVerificationBonusGranted)
    const nextCredits = alreadyGranted ? account.credits : account.credits + 5
    let bonusTx: CreditTransaction | undefined

    if (!alreadyGranted) {
      bonusTx = {
        id: `card_verify_${user.uid.slice(0, 10)}`,
        uid: user.uid,
        type: 'card_verification_bonus',
        creditsDelta: 5,
        balanceAfter: nextCredits,
        descriptionNl: `Creditcard geverifieerd (${verifiedCard.brand} •••• ${verifiedCard.last4}) (+5 credits)`,
        descriptionEn: `Credit card verified (${verifiedCard.brand} •••• ${verifiedCard.last4}) (+5 credits)`,
        paymentProvider: 'card_verification',
        createdAt: now,
      }
      const txs = readLocalJson<CreditTransaction[]>(localTxsKey(user.uid), [])
      writeLocalJson(localTxsKey(user.uid), [bonusTx, ...txs])
    }

    writeLocalJson(localAccountKey(user.uid), {
      ...account,
      credits: nextCredits,
      paymentCard: verifiedCard,
      cardVerificationBonusGranted: true,
      updatedAt: now,
    })

    return {
      paymentCard: verifiedCard,
      newCredits: nextCredits,
      bonusGranted: !alreadyGranted,
      transaction: bonusTx,
    }
  }

  const profileRef = doc(db, 'profiles', user.uid)
  const txId = `card_verify_${user.uid.slice(0, 10)}`
  const txRef = doc(db, 'users', user.uid, 'transactions', txId)

  try {
    return await runTransaction(db, async (transaction) => {
      const profileSnap = await transaction.get(profileRef)
      if (!profileSnap.exists()) {
        throw new Error('PROFILE_NOT_FOUND')
      }
      const data = profileSnap.data()
      const currentCard = data.paymentCard as SavedPaymentCard | undefined
      if (!currentCard) {
        throw new Error('NO_CARD_SAVED')
      }

      const currentCredits = typeof data.credits === 'number' ? data.credits : 0
      const alreadyGranted = Boolean(data.cardVerificationBonusGranted)
      const nextCredits = alreadyGranted ? currentCredits : currentCredits + 5
      const verifiedCard: SavedPaymentCard = {
        ...currentCard,
        status: 'verified',
        verifiedAt: now,
      }

      let bonusTx: CreditTransaction | undefined
      if (!alreadyGranted) {
        bonusTx = {
          id: txId,
          uid: user.uid,
          type: 'card_verification_bonus',
          creditsDelta: 5,
          balanceAfter: nextCredits,
          descriptionNl: `Creditcard geverifieerd (${verifiedCard.brand} •••• ${verifiedCard.last4}) (+5 credits)`,
          descriptionEn: `Credit card verified (${verifiedCard.brand} •••• ${verifiedCard.last4}) (+5 credits)`,
          paymentProvider: 'card_verification',
          createdAt: now,
        }
        transaction.update(profileRef, {
          credits: nextCredits,
          paymentCard: verifiedCard,
          cardVerificationBonusGranted: true,
          updatedAt: now,
        })
        transaction.set(txRef, bonusTx)
      } else {
        transaction.update(profileRef, {
          paymentCard: verifiedCard,
          cardVerificationBonusGranted: true,
          credits: currentCredits,
          updatedAt: now,
        })
      }

      return {
        paymentCard: verifiedCard,
        newCredits: nextCredits,
        bonusGranted: !alreadyGranted,
        transaction: bonusTx,
      }
    })
  } catch (error) {
    if (error instanceof Error && ['PROFILE_NOT_FOUND', 'NO_CARD_SAVED'].includes(error.message)) {
      throw error
    }
    handleFirestoreError(error, OperationType.WRITE, `profiles/${user.uid}`)
  }
}

/**
 * Modular credit purchase handler.
 * Requires a saved & verified credit card on file before adding package credits.
 */
export async function purchaseCreditPackage(
  user: User,
  pkg: CreditPackage,
): Promise<{ newCredits: number; transaction: CreditTransaction }> {
  if (!db) {
    const account = getOrInitLocalAccount(user, DEFAULT_PROFILE)
    if (!account.paymentCard || account.paymentCard.status !== 'verified') {
      throw new Error('CARD_NOT_VERIFIED')
    }
    const nextCredits = account.credits + pkg.credits
    const now = new Date().toISOString()
    const txId = `pkg_${pkg.id}_${crypto.randomUUID().slice(0, 8)}`
    const creditTx: CreditTransaction = {
      id: txId,
      uid: user.uid,
      type: pkg.txType,
      creditsDelta: pkg.credits,
      balanceAfter: nextCredits,
      descriptionNl: `${pkg.nameNl} Pakket aangeschaft (${account.paymentCard.brand} •••• ${account.paymentCard.last4})`,
      descriptionEn: `Purchased ${pkg.nameEn} Package (${account.paymentCard.brand} •••• ${account.paymentCard.last4})`,
      packageId: pkg.id,
      amountEur: pkg.priceEur,
      paymentProvider: 'instant_dev',
      createdAt: now,
    }
    writeLocalJson(localAccountKey(user.uid), {
      ...account,
      credits: nextCredits,
      updatedAt: now,
    })
    const txs = readLocalJson<CreditTransaction[]>(localTxsKey(user.uid), [])
    writeLocalJson(localTxsKey(user.uid), [creditTx, ...txs])
    return { newCredits: nextCredits, transaction: creditTx }
  }

  const profileRef = doc(db, 'profiles', user.uid)
  const txId = `pkg_${pkg.id}_${crypto.randomUUID().slice(0, 8)}`
  const txRef = doc(db, 'users', user.uid, 'transactions', txId)

  try {
    return await runTransaction(db, async (transaction) => {
      const profileSnap = await transaction.get(profileRef)
      const data = profileSnap.exists() ? profileSnap.data() : {}
      const card = data.paymentCard as SavedPaymentCard | undefined
      if (!card || card.status !== 'verified') {
        throw new Error('CARD_NOT_VERIFIED')
      }

      const currentCredits = typeof data.credits === 'number' ? (data.credits as number) : 0
      const nextCredits = currentCredits + pkg.credits
      const now = new Date().toISOString()

      const creditTx: CreditTransaction = {
        id: txId,
        uid: user.uid,
        type: pkg.txType,
        creditsDelta: pkg.credits,
        balanceAfter: nextCredits,
        descriptionNl: `${pkg.nameNl} Pakket aangeschaft (${card.brand} •••• ${card.last4})`,
        descriptionEn: `Purchased ${pkg.nameEn} Package (${card.brand} •••• ${card.last4})`,
        packageId: pkg.id,
        amountEur: pkg.priceEur,
        paymentProvider: 'instant_dev',
        createdAt: now,
      }

      transaction.update(profileRef, {
        credits: nextCredits,
        updatedAt: now,
      })
      transaction.set(txRef, creditTx)

      return { newCredits: nextCredits, transaction: creditTx }
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'CARD_NOT_VERIFIED') {
      throw error
    }
    handleFirestoreError(error, OperationType.WRITE, `profiles/${user.uid}`)
  }
}

/**
 * Expands account storage quota by +1 GB or +1 TB using the verified card on file.
 */
export async function purchaseStoragePackage(
  user: User,
  pkg: StoragePackage,
): Promise<{ newQuotaBytes: number; transaction: CreditTransaction }> {
  if (!db) {
    const account = getOrInitLocalAccount(user, DEFAULT_PROFILE)
    if (!account.paymentCard || account.paymentCard.status !== 'verified') {
      throw new Error('CARD_NOT_VERIFIED')
    }
    const currentQuota = account.storageQuotaBytes || DEFAULT_STORAGE_QUOTA_BYTES
    const nextQuota = currentQuota + pkg.addBytes
    const now = new Date().toISOString()
    const txId = `stg_${pkg.id}_${crypto.randomUUID().slice(0, 8)}`
    const tx: CreditTransaction = {
      id: txId,
      uid: user.uid,
      type: pkg.txType,
      creditsDelta: 0,
      balanceAfter: account.credits,
      storageDeltaBytes: pkg.addBytes,
      descriptionNl: `Opslag uitgebreid met ${pkg.labelNl.replace(' Opslag', '')} (${account.paymentCard.brand} •••• ${account.paymentCard.last4})`,
      descriptionEn: `Storage expanded by ${pkg.labelEn.replace(' Storage', '')} (${account.paymentCard.brand} •••• ${account.paymentCard.last4})`,
      packageId: pkg.id,
      amountEur: pkg.priceEur,
      paymentProvider: 'instant_dev',
      createdAt: now,
    }
    writeLocalJson(localAccountKey(user.uid), {
      ...account,
      storageQuotaBytes: nextQuota,
      updatedAt: now,
    })
    const txs = readLocalJson<CreditTransaction[]>(localTxsKey(user.uid), [])
    writeLocalJson(localTxsKey(user.uid), [tx, ...txs])
    return { newQuotaBytes: nextQuota, transaction: tx }
  }

  const profileRef = doc(db, 'profiles', user.uid)
  const txId = `stg_${pkg.id}_${crypto.randomUUID().slice(0, 8)}`
  const txRef = doc(db, 'users', user.uid, 'transactions', txId)

  try {
    return await runTransaction(db, async (transaction) => {
      const profileSnap = await transaction.get(profileRef)
      const data = profileSnap.exists() ? profileSnap.data() : {}
      const card = data.paymentCard as SavedPaymentCard | undefined
      if (!card || card.status !== 'verified') {
        throw new Error('CARD_NOT_VERIFIED')
      }

      const currentQuota =
        typeof data.storageQuotaBytes === 'number'
          ? (data.storageQuotaBytes as number)
          : DEFAULT_STORAGE_QUOTA_BYTES
      const currentCredits = typeof data.credits === 'number' ? (data.credits as number) : 0
      const nextQuota = currentQuota + pkg.addBytes
      const now = new Date().toISOString()

      const tx: CreditTransaction = {
        id: txId,
        uid: user.uid,
        type: pkg.txType,
        creditsDelta: 0,
        balanceAfter: currentCredits,
        storageDeltaBytes: pkg.addBytes,
        descriptionNl: `Opslag uitgebreid met ${pkg.labelNl.replace(' Opslag', '')} (${card.brand} •••• ${card.last4})`,
        descriptionEn: `Storage expanded by ${pkg.labelEn.replace(' Storage', '')} (${card.brand} •••• ${card.last4})`,
        packageId: pkg.id,
        amountEur: pkg.priceEur,
        paymentProvider: 'instant_dev',
        createdAt: now,
      }

      transaction.update(profileRef, {
        storageQuotaBytes: nextQuota,
        updatedAt: now,
      })
      transaction.set(txRef, tx)

      return { newQuotaBytes: nextQuota, transaction: tx }
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'CARD_NOT_VERIFIED') {
      throw error
    }
    handleFirestoreError(error, OperationType.WRITE, `profiles/${user.uid}`)
  }
}
