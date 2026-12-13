import { initializeApp, getApps } from 'firebase/app'
import { getAuth, GoogleAuthProvider } from 'firebase/auth'
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore'
import { getStorage } from 'firebase/storage'
import appletConfig from '../../firebase-applet-config.json'

const env: Record<string, string | undefined> =
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {}

const hasProvisionedConfig = Boolean(
  appletConfig.projectId && appletConfig.projectId !== 'remixed-project-id' && appletConfig.apiKey,
)

const config = hasProvisionedConfig
  ? {
      apiKey: appletConfig.apiKey || '',
      authDomain: appletConfig.authDomain || '',
      projectId: appletConfig.projectId || '',
      storageBucket: appletConfig.storageBucket || '',
      appId: appletConfig.appId || '',
      messagingSenderId: appletConfig.messagingSenderId || '',
      firestoreDatabaseId: appletConfig.firestoreDatabaseId || undefined,
    }
  : {
      apiKey: env.VITE_FIREBASE_API_KEY || appletConfig.apiKey || '',
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || appletConfig.authDomain || '',
      projectId: env.VITE_FIREBASE_PROJECT_ID || appletConfig.projectId || '',
      storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || appletConfig.storageBucket || '',
      appId: env.VITE_FIREBASE_APP_ID || appletConfig.appId || '',
      messagingSenderId: appletConfig.messagingSenderId || '',
      firestoreDatabaseId: appletConfig.firestoreDatabaseId || undefined,
    }

export const firebaseConfigured = Boolean(
  config.apiKey && config.authDomain && config.projectId && config.appId,
)

const app = firebaseConfigured ? getApps()[0] ?? initializeApp(config) : undefined
export const auth = app ? getAuth(app) : undefined
export const db = app
  ? config.firestoreDatabaseId
    ? getFirestore(app, config.firestoreDatabaseId)
    : getFirestore(app)
  : undefined
export const storage = app && config.storageBucket ? getStorage(app) : undefined
export const googleProvider = new GoogleAuthProvider()

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string
  operationType: OperationType
  path: string | null
  authInfo: {
    userId?: string | null
    email?: string | null
    emailVerified?: boolean | null
    isAnonymous?: boolean | null
    tenantId?: string | null
    providerInfo?: {
      providerId?: string | null
      email?: string | null
    }[]
  }
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo))
  throw new Error(JSON.stringify(errInfo))
}

async function testConnection() {
  if (!db || typeof window === 'undefined') return
  try {
    await getDocFromServer(doc(db, 'test', 'connection'))
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.')
    }
  }
}

void testConnection()
