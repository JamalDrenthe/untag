import { describe, expect, it } from 'vitest'
import appletConfig from '../firebase-applet-config.json'
import { privateAudioObjectKey, onRequestGet, onRequestPut, onRequestDelete } from '../functions/api/audio'

describe('Untag Firebase cutover', () => {
  it('uses the owner-managed Firebase project and default Firestore database', () => {
    expect(appletConfig.projectId).toBe('untag-dev')
    expect(appletConfig.authDomain).toBe('untag-dev.firebaseapp.com')
    expect(appletConfig.firestoreDatabaseId).toBe('')
    expect(appletConfig.storageBucket).toBe('')
  })

  it('namespaces new objects without using legacy object paths', () => {
    const key = privateAudioObjectKey(appletConfig.projectId, 'sample-user', 'sample-id', 'sample.wav')
    expect(key).toBe('projects/untag-dev/users/sample-user/untagged/sample-id/sample.wav')
    expect(key).not.toBe('users/sample-user/untagged/sample-id/sample.wav')
  })

  it.each([
    ['GET', onRequestGet],
    ['PUT', onRequestPut],
    ['DELETE', onRequestDelete],
  ])('does not access private storage for a guest %s operation', async (method, handler) => {
    const request = new Request('https://untag.example/api/audio?trackId=sample-id&filename=sample.wav', { method })
    const reject = async () => { throw new Error('Private storage should not be reached') }
    const result = await handler({request, env: {UNTAG_AUDIO: {put: reject, get: reject, delete: reject}}})
    expect(result.status).toBe(401)
    expect(result.headers.get('cache-control')).toBe('no-store')
  })
})
