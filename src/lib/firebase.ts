import { initializeApp, getApps } from 'firebase/app'
import { getAuth, GoogleAuthProvider } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { getStorage } from 'firebase/storage'

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyDnwoljjioDBdieazMjUzJ-9InWQeUedjU',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'untag-dev.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'untag-dev',
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'untag-dev.firebasestorage.app',
  appId:
    import.meta.env.VITE_FIREBASE_APP_ID || '1:679066005365:web:ffcb45f51566484211ed3c',
}

export const firebaseConfigured = Boolean(
  config.apiKey && config.authDomain && config.projectId && config.appId,
)

const app = firebaseConfigured ? getApps()[0] ?? initializeApp(config) : undefined
export const auth = app ? getAuth(app) : undefined
export const db = app ? getFirestore(app) : undefined
export const storage = app ? getStorage(app) : undefined
export const googleProvider = new GoogleAuthProvider()
