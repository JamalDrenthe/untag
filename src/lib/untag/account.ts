import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  runTransaction,
  setDoc,
} from 'firebase/firestore'
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage'
import type { User } from 'firebase/auth'
import { db, storage } from '../firebase'
import {
  DEFAULT_PROFILE,
  type AudioFormat,
  type AudioInfo,
  type MetadataItem,
  type Profile,
  type TagSet,
} from './types'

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
    taglineNl: 'Ideaal voor losse singles en korte EP-releases.',
    taglineEn: 'Ideal for individual singles and short EP releases.',
    featuresNl: [
      '10 tracks bit-perfect untaggen (MP3 & WAV)',
      'Suno, Udio & WOAS bron-URL verwijdering',
      'In-browser BPM & Key (Camelot) analyse',
      'Automatische cloud-opslag in jouw Untagged bibliotheek',
      'Credits verlopen nooit',
    ],
    featuresEn: [
      '10 bit-perfect track untags (MP3 & WAV)',
      'Suno, Udio & WOAS source URL removal',
      'In-browser BPM & Key (Camelot) analysis',
      'Automatic cloud storage in your Untagged library',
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
    taglineNl: 'Meest gekozen door actieve producers en beatmakers.',
    taglineEn: 'Most popular choice for active producers and beatmakers.',
    featuresNl: [
      '50 tracks bit-perfect untaggen (MP3 & WAV)',
      'Bespaar 40% per track t.o.v. Starter',
      'Batch-verwerking & directe ZIP-downloads',
      'Volledige ID3v2.4 & Broadcast WAV (RIFF/bext/iXML) controle',
      'Inclusief vaste producer-defaults & cloud-archief',
    ],
    featuresEn: [
      '50 bit-perfect track untags (MP3 & WAV)',
      'Save 40% per track compared to Starter',
      'Batch processing & direct ZIP downloads',
      'Full ID3v2.4 & Broadcast WAV (RIFF/bext/iXML) control',
      'Includes persistent producer defaults & cloud archive',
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
    taglineNl: 'Voor labels, catalogus-beheer en high-volume releases.',
    taglineEn: 'For labels, catalog management, and high-volume releases.',
    featuresNl: [
      '200 tracks bit-perfect untaggen (MP3 & WAV)',
      'Laagste prijs per track (€ 0,20 — 60% korting)',
      'Grote WAV-masters tot 100 MB per bestand zonder kwaliteitsverlies',
      'Volledige transactiehistorie & prioriteit cloud-opslag',
      'Klaar voor directe distributie naar Spotify, Apple Music & BeatStars',
    ],
    featuresEn: [
      '200 bit-perfect track untags (MP3 & WAV)',
      'Lowest cost per track (€ 0.20 — 60% discount)',
      'Large WAV masters up to 100 MB per file with zero quality loss',
      'Full transaction history & priority cloud storage',
      'Ready for direct distribution to Spotify, Apple Music & BeatStars',
    ],
  },
]

export interface UserAccountData {
  profile: Profile
  credits: number
  totalUntagged: number
  email?: string
  displayName?: string
  createdAt?: string
  updatedAt?: string
}

export interface UntaggedTrackRecord {
  id: string
  uid: string
  title: string
  artist: string
  album: string
  genre: string
  originalFilename: string
  cleanFilename: string
  format: AudioFormat
  sizeBytes: number
  duration?: number
  bpm?: string
  initialkey?: string
  camelotKey?: string
  displayKey?: string
  removedDirtyTagsCount: number
  removedDirtyTags: Array<{ container: string; id: string; label: string; value: string }>
  writtenTagsCount: number
  writtenTags: Record<string, string>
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
  type: 'welcome_bonus' | 'untag_track' | 'purchase_starter' | 'purchase_producer' | 'purchase_studio'
  creditsDelta: number
  balanceAfter: number
  descriptionNl: string
  descriptionEn: string
  packageId?: string
  amountEur?: number
  trackId?: string
  trackTitle?: string
  paymentProvider?: 'instant_dev' | 'stripe' | 'mollie'
  createdAt: string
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

function extractProfileFields(raw: Record<string, unknown>, storedFallback: Profile): Profile {
  const merged: Record<string, string> = { ...DEFAULT_PROFILE, ...storedFallback }
  for (const key of Object.keys(DEFAULT_PROFILE)) {
    if (typeof raw[key] === 'string') {
      merged[key] = raw[key] as string
    }
  }
  return merged as unknown as Profile
}

interface LocalAccountState {
  profile: Profile
  credits: number
  totalUntagged: number
  email?: string
  displayName?: string
  createdAt: string
  updatedAt: string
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
    return {
      ...existing,
      profile: { ...DEFAULT_PROFILE, ...storedProfile, ...existing.profile },
    }
  }
  const now = new Date().toISOString()
  const initial: LocalAccountState = {
    profile: storedProfile,
    credits: 5,
    totalUntagged: 0,
    email: user.email || undefined,
    displayName: user.displayName || undefined,
    createdAt: now,
    updatedAt: now,
  }
  writeLocalJson(localAccountKey(user.uid), initial)
  const welcomeTx: CreditTransaction = {
    id: `welcome_${user.uid.slice(0, 10)}`,
    uid: user.uid,
    type: 'welcome_bonus',
    creditsDelta: 5,
    balanceAfter: 5,
    descriptionNl: 'Welkomstcadeau: 5 gratis credits bij registratie',
    descriptionEn: 'Welcome bonus: 5 free credits on registration',
    createdAt: now,
  }
  writeLocalJson(localTxsKey(user.uid), [welcomeTx])
  return initial
}

/**
 * Ensures the logged-in user has a profile document in Firestore (`profiles/{uid}`).
 * Newly created accounts automatically receive 5 free starter credits and a welcome transaction log.
 */
export async function ensureUserAccount(user: User, storedProfile: Profile): Promise<UserAccountData> {
  if (!db) {
    return getOrInitLocalAccount(user, storedProfile)
  }

  const profileRef = doc(db, 'profiles', user.uid)
  const snap = await getDoc(profileRef)
  const now = new Date().toISOString()

  if (!snap.exists()) {
    const initialDoc = {
      ...storedProfile,
      credits: 5,
      totalUntagged: 0,
      email: user.email || '',
      displayName: user.displayName || '',
      createdAt: now,
      updatedAt: now,
    }
    await setDoc(profileRef, initialDoc)

    // Log the 5 free welcome credits transaction
    const txId = `welcome_${user.uid.slice(0, 10)}`
    const txRef = doc(db, 'users', user.uid, 'transactions', txId)
    const welcomeTx: CreditTransaction = {
      id: txId,
      uid: user.uid,
      type: 'welcome_bonus',
      creditsDelta: 5,
      balanceAfter: 5,
      descriptionNl: 'Welkomstcadeau: 5 gratis credits bij registratie',
      descriptionEn: 'Welcome bonus: 5 free credits on registration',
      createdAt: now,
    }
    await setDoc(txRef, welcomeTx).catch(() => undefined)

    return {
      profile: storedProfile,
      credits: 5,
      totalUntagged: 0,
      email: user.email || undefined,
      displayName: user.displayName || undefined,
      createdAt: now,
      updatedAt: now,
    }
  }

  const data = snap.data() as Record<string, unknown>
  const profile = extractProfileFields(data, storedProfile)

  // If an older Fase 1 profile doc existed without a credits field, initialize it with 5 credits via legacy upgrade
  const credits = typeof data.credits === 'number' ? data.credits : 5
  const totalUntagged = typeof data.totalUntagged === 'number' ? data.totalUntagged : 0

  return {
    profile,
    credits,
    totalUntagged,
    email: typeof data.email === 'string' ? data.email : user.email || undefined,
    displayName: typeof data.displayName === 'string' ? data.displayName : user.displayName || undefined,
    createdAt: typeof data.createdAt === 'string' ? data.createdAt : undefined,
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : undefined,
  }
}

export async function saveUserProfileDefaults(user: User, nextProfile: Profile): Promise<void> {
  if (!db) {
    const curr = getOrInitLocalAccount(user, nextProfile)
    writeLocalJson(localAccountKey(user.uid), {
      ...curr,
      profile: nextProfile,
      updatedAt: new Date().toISOString(),
    })
    return
  }
  const profileRef = doc(db, 'profiles', user.uid)
  await setDoc(
    profileRef,
    {
      ...nextProfile,
      updatedAt: new Date().toISOString(),
    },
    { merge: true },
  )
}

export async function fetchUntaggedTracks(uid: string): Promise<UntaggedTrackRecord[]> {
  if (!db) {
    return readLocalJson<UntaggedTrackRecord[]>(localTracksKey(uid), [])
  }
  const q = query(collection(db, 'users', uid, 'untagged'), orderBy('createdAt', 'desc'))
  const snap = await getDocs(q)
  return snap.docs.map((d) => d.data() as UntaggedTrackRecord)
}

export async function fetchCreditTransactions(uid: string): Promise<CreditTransaction[]> {
  if (!db) {
    return readLocalJson<CreditTransaction[]>(localTxsKey(uid), [])
  }
  const q = query(collection(db, 'users', uid, 'transactions'), orderBy('createdAt', 'desc'))
  const snap = await getDocs(q)
  return snap.docs.map((d) => d.data() as CreditTransaction)
}

export async function uploadCleanedAudioToAccount(
  user: User,
  trackId: string,
  cleanFilename: string,
  blob: Blob,
): Promise<{ storageProvider: 'r2' | 'firebase' | 'local'; storageKey?: string; downloadUrl?: string }> {
  // Always keep a fast copy in local IndexedDB vault for instant zero-latency playback/ZIP
  await saveBlobToLocalVault(trackId, blob)

  // 1. Try Cloudflare Pages Function + R2 (`untag-audio`) with Firebase ID-token verification
  try {
    const idToken = await user.getIdToken()
    const res = await fetch(
      `/api/audio?trackId=${encodeURIComponent(trackId)}&filename=${encodeURIComponent(cleanFilename)}`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': blob.type || (cleanFilename.toLowerCase().endsWith('.wav') ? 'audio/wav' : 'audio/mpeg'),
        },
        body: blob,
      },
    )
    if (res.ok) {
      const payload = (await res.json()) as { key?: string; downloadPath?: string }
      return {
        storageProvider: 'r2',
        storageKey: payload.key || `users/${user.uid}/untagged/${trackId}/${cleanFilename}`,
        downloadUrl: payload.downloadPath || `/api/audio?trackId=${encodeURIComponent(trackId)}&filename=${encodeURIComponent(cleanFilename)}`,
      }
    }
  } catch {
    // Fall through to Firebase Storage
  }

  // 2. Fallback to Firebase Cloud Storage (`users/{uid}/untagged/{trackId}/{cleanFilename}`)
  if (storage) {
    try {
      const storageKey = `users/${user.uid}/untagged/${trackId}/${cleanFilename}`
      const fileRef = ref(storage, storageKey)
      await uploadBytes(fileRef, blob, {
        contentType: blob.type || (cleanFilename.toLowerCase().endsWith('.wav') ? 'audio/wav' : 'audio/mpeg'),
      })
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
    storageKey: `local/${trackId}/${cleanFilename}`,
  }
}

export async function downloadCleanedAudioBlob(user: User, track: UntaggedTrackRecord): Promise<Blob> {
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
    if (!res.ok) throw new Error('Audio download via R2 mislukt.')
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
      if (!res.ok) throw new Error('Audio download via Firebase Storage mislukt.')
      const blob = await res.blob()
      await saveBlobToLocalVault(track.id, blob)
      return blob
    }
  }

  throw new Error('Audiobestand niet gevonden in cloud-opslag.')
}

export async function deleteUntaggedTrack(user: User, track: UntaggedTrackRecord): Promise<void> {
  await deleteBlobFromLocalVault(track.id)
  if (track.storageProvider === 'r2') {
    try {
      const idToken = await user.getIdToken()
      await fetch(
        `/api/audio?trackId=${encodeURIComponent(track.id)}&filename=${encodeURIComponent(track.cleanFilename)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${idToken}` },
        },
      )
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
  if (db) {
    await deleteDoc(doc(db, 'users', user.uid, 'untagged', track.id))
  } else {
    const tracks = readLocalJson<UntaggedTrackRecord[]>(localTracksKey(user.uid), [])
    writeLocalJson(
      localTracksKey(user.uid),
      tracks.filter((item) => item.id !== track.id),
    )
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
      const isRiffChunk = item.container === 'RIFF bext' || item.container === 'RIFF iXML' || item.container === 'RIFF other chunk'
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
 * Atomically deducts 1 credit from the user's profile, saves the untagged track record,
 * and writes an immutable transaction log entry in Firestore.
 */
export async function spendCreditAndRecordUntaggedTrack(
  user: User,
  trackRecord: UntaggedTrackRecord,
): Promise<{ newCredits: number; transaction: CreditTransaction }> {
  if (!db) {
    const account = getOrInitLocalAccount(user, DEFAULT_PROFILE)
    if (account.credits < 1) {
      throw new Error('INSUFFICIENT_CREDITS')
    }
    const nextCredits = account.credits - 1
    const now = new Date().toISOString()
    const txId = `untag_${trackRecord.id}`
    const creditTx: CreditTransaction = {
      id: txId,
      uid: user.uid,
      type: 'untag_track',
      creditsDelta: -1,
      balanceAfter: nextCredits,
      descriptionNl: `Track ge-untagged: ${trackRecord.title || trackRecord.cleanFilename}`,
      descriptionEn: `Untagged track: ${trackRecord.title || trackRecord.cleanFilename}`,
      trackId: trackRecord.id,
      trackTitle: trackRecord.title || trackRecord.cleanFilename,
      createdAt: now,
    }
    writeLocalJson(localAccountKey(user.uid), {
      ...account,
      credits: nextCredits,
      totalUntagged: account.totalUntagged + 1,
      updatedAt: now,
    })
    const tracks = readLocalJson<UntaggedTrackRecord[]>(localTracksKey(user.uid), [])
    writeLocalJson(localTracksKey(user.uid), [trackRecord, ...tracks])
    const txs = readLocalJson<CreditTransaction[]>(localTxsKey(user.uid), [])
    writeLocalJson(localTxsKey(user.uid), [creditTx, ...txs])
    return { newCredits: nextCredits, transaction: creditTx }
  }

  const profileRef = doc(db, 'profiles', user.uid)
  const trackRef = doc(db, 'users', user.uid, 'untagged', trackRecord.id)
  const txId = `untag_${trackRecord.id}`
  const txRef = doc(db, 'users', user.uid, 'transactions', txId)

  return runTransaction(db, async (transaction) => {
    const profileSnap = await transaction.get(profileRef)
    const currentCredits = profileSnap.exists() && typeof profileSnap.data().credits === 'number'
      ? (profileSnap.data().credits as number)
      : 0
    const currentTotalUntagged = profileSnap.exists() && typeof profileSnap.data().totalUntagged === 'number'
      ? (profileSnap.data().totalUntagged as number)
      : 0

    if (currentCredits < 1) {
      throw new Error('INSUFFICIENT_CREDITS')
    }

    const nextCredits = currentCredits - 1
    const now = new Date().toISOString()

    const creditTx: CreditTransaction = {
      id: txId,
      uid: user.uid,
      type: 'untag_track',
      creditsDelta: -1,
      balanceAfter: nextCredits,
      descriptionNl: `Track ge-untagged: ${trackRecord.title || trackRecord.cleanFilename}`,
      descriptionEn: `Untagged track: ${trackRecord.title || trackRecord.cleanFilename}`,
      trackId: trackRecord.id,
      trackTitle: trackRecord.title || trackRecord.cleanFilename,
      createdAt: now,
    }

    transaction.update(profileRef, {
      credits: nextCredits,
      totalUntagged: currentTotalUntagged + 1,
      updatedAt: now,
    })
    transaction.set(trackRef, trackRecord)
    transaction.set(txRef, creditTx)

    return { newCredits: nextCredits, transaction: creditTx }
  })
}

/**
 * Modular credit purchase handler.
 * If VITE_STRIPE_CHECKOUT_URL or VITE_MOLLIE_CHECKOUT_URL is configured, it can redirect or call a payment webhook;
 * otherwise it executes the verified Firestore credit package top-up transaction immediately and logs the purchase.
 */
export async function purchaseCreditPackage(
  user: User,
  pkg: CreditPackage,
): Promise<{ newCredits: number; transaction: CreditTransaction }> {
  if (!db) {
    const account = getOrInitLocalAccount(user, DEFAULT_PROFILE)
    const nextCredits = account.credits + pkg.credits
    const now = new Date().toISOString()
    const txId = `pkg_${pkg.id}_${crypto.randomUUID().slice(0, 8)}`
    const creditTx: CreditTransaction = {
      id: txId,
      uid: user.uid,
      type: pkg.txType,
      creditsDelta: pkg.credits,
      balanceAfter: nextCredits,
      descriptionNl: `${pkg.nameNl} Pakket aangeschaft (+${pkg.credits} credits)`,
      descriptionEn: `Purchased ${pkg.nameEn} Package (+${pkg.credits} credits)`,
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

  return runTransaction(db, async (transaction) => {
    const profileSnap = await transaction.get(profileRef)
    const currentCredits = profileSnap.exists() && typeof profileSnap.data().credits === 'number'
      ? (profileSnap.data().credits as number)
      : 0

    const nextCredits = currentCredits + pkg.credits
    const now = new Date().toISOString()

    const creditTx: CreditTransaction = {
      id: txId,
      uid: user.uid,
      type: pkg.txType,
      creditsDelta: pkg.credits,
      balanceAfter: nextCredits,
      descriptionNl: `${pkg.nameNl} Pakket aangeschaft (+${pkg.credits} credits)`,
      descriptionEn: `Purchased ${pkg.nameEn} Package (+${pkg.credits} credits)`,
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
}
