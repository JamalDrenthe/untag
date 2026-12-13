import appletConfig from '../../firebase-applet-config.json'

interface Env {
  UNTAG_AUDIO?: {
    put: (key: string, value: ReadableStream | ArrayBuffer | Uint8Array, options?: Record<string, unknown>) => Promise<unknown>
    get: (key: string) => Promise<{ body: ReadableStream; httpMetadata?: { contentType?: string } } | null>
    delete: (key: string) => Promise<void>
  }
}

interface VerifiedUser {
  uid: string
  email?: string
}

const MAX_BYTES = 100 * 1024 * 1024
const NO_STORE = { 'Cache-Control': 'no-store' }

const ALLOWED_MIME_TYPES = new Set([
  'audio/mpeg',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'image/jpeg',
  'image/png',
  'application/pdf',
  'video/mp4',
  'application/zip',
  'application/x-zip-compressed',
  'application/octet-stream',
])

let cachedJwks: { keys: Array<JsonWebKey & { kid?: string }>; expiresAt: number } | null = null

function inferContentType(filename: string, headerType?: string | null): string {
  const normalizedHeader = (headerType || '').split(';')[0].trim().toLowerCase()
  if (normalizedHeader && ALLOWED_MIME_TYPES.has(normalizedHeader) && normalizedHeader !== 'application/octet-stream') {
    return normalizedHeader
  }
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

function base64UrlToBytes(input: string): Uint8Array {
  const base64 = input.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(input.length / 4) * 4, '=')
  const binary = atob(base64)
  return Uint8Array.from(binary, (c) => c.charCodeAt(0))
}

async function getGoogleJwks(): Promise<Array<JsonWebKey & { kid?: string }>> {
  const now = Date.now()
  if (cachedJwks && cachedJwks.expiresAt > now) {
    return cachedJwks.keys
  }
  const res = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
  if (!res.ok) throw new Error('Unable to fetch Firebase public keys.')
  const data = (await res.json()) as { keys: Array<JsonWebKey & { kid?: string }> }
  cachedJwks = { keys: data.keys, expiresAt: now + 3600 * 1000 }
  return data.keys
}

async function verifyFirebaseIdToken(request: Request, projectId: string): Promise<VerifiedUser> {
  const authHeader = request.headers.get('authorization') || ''
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
  if (!token) throw new Response(JSON.stringify({ error: 'Missing Authorization Bearer token.' }), { status: 401, headers: NO_STORE })

  const parts = token.split('.')
  if (parts.length !== 3) throw new Response(JSON.stringify({ error: 'Malformed ID token.' }), { status: 401, headers: NO_STORE })

  const header = JSON.parse(new TextDecoder().decode(base64UrlToBytes(parts[0]))) as { alg?: string; kid?: string }
  const payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(parts[1]))) as {
    iss?: string
    aud?: string
    sub?: string
    exp?: number
    email?: string
  }

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Response(JSON.stringify({ error: 'Invalid token algorithm.' }), { status: 401, headers: NO_STORE })
  }

  const nowSec = Math.floor(Date.now() / 1000)
  if (!payload.exp || payload.exp < nowSec) {
    throw new Response(JSON.stringify({ error: 'Token expired.' }), { status: 401, headers: NO_STORE })
  }
  if (payload.aud !== projectId || payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Response(JSON.stringify({ error: 'Invalid token audience or issuer.' }), { status: 401, headers: NO_STORE })
  }
  if (!payload.sub) {
    throw new Response(JSON.stringify({ error: 'Invalid token subject.' }), { status: 401, headers: NO_STORE })
  }

  const keys = await getGoogleJwks()
  const jwk = keys.find((k) => k.kid === header.kid)
  if (!jwk) {
    throw new Response(JSON.stringify({ error: 'Signing key not found.' }), { status: 401, headers: NO_STORE })
  }

  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify'],
  )

  const signedData = new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
  const signature = base64UrlToBytes(parts[2])
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    signature as unknown as BufferSource,
    signedData as unknown as BufferSource,
  )

  if (!valid) {
    throw new Response(JSON.stringify({ error: 'Invalid token signature.' }), { status: 401, headers: NO_STORE })
  }

  return { uid: payload.sub, email: payload.email }
}

// Do not adopt legacy objects from a different Firebase sign-in project.
export function privateAudioObjectKey(projectId: string, uid: string, trackId: string, filename: string): string {
  return `projects/${projectId}/users/${uid}/untagged/${trackId}/${filename}`
}

function sanitizeSegment(input: string): string {
  return input.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 140)
}

export const onRequestPut = async ({ request, env }: { request: Request; env: Env }): Promise<Response> => {
  try {
    if (!env.UNTAG_AUDIO) {
      return Response.json({ error: 'R2 bucket binding UNTAG_AUDIO is not configured.' }, { status: 503, headers: NO_STORE })
    }
    const projectId = appletConfig.projectId
    const user = await verifyFirebaseIdToken(request, projectId)
    const url = new URL(request.url)
    const trackId = sanitizeSegment(url.searchParams.get('trackId') || '')
    const filename = sanitizeSegment(url.searchParams.get('filename') || 'clean.bin')
    if (!trackId) {
      return Response.json({ error: 'Missing trackId parameter.' }, { status: 400, headers: NO_STORE })
    }

    const rawHeaderType = request.headers.get('content-type')
    if (rawHeaderType) {
      const baseType = rawHeaderType.split(';')[0].trim().toLowerCase()
      if (!ALLOWED_MIME_TYPES.has(baseType) && !baseType.startsWith('audio/')) {
        return Response.json({ error: 'Unsupported file content type.' }, { status: 415, headers: NO_STORE })
      }
    }

    const contentLength = Number(request.headers.get('content-length') || 0)
    if (contentLength > MAX_BYTES) {
      return Response.json({ error: 'File exceeds 100 MB limit.' }, { status: 413, headers: NO_STORE })
    }

    const bytes = new Uint8Array(await request.arrayBuffer())
    if (bytes.byteLength > MAX_BYTES) {
      return Response.json({ error: 'File exceeds 100 MB limit.' }, { status: 413, headers: NO_STORE })
    }

    const contentType = inferContentType(filename, rawHeaderType)
    const key = privateAudioObjectKey(projectId, user.uid, trackId, filename)

    await env.UNTAG_AUDIO.put(key, bytes, {
      httpMetadata: { contentType },
      customMetadata: { uid: user.uid, trackId, filename },
    })

    return Response.json(
      {
        ok: true,
        key,
        storageProvider: 'r2',
        downloadPath: `/api/audio?trackId=${encodeURIComponent(trackId)}&filename=${encodeURIComponent(filename)}`,
      },
      { headers: NO_STORE },
    )
  } catch (err) {
    if (err instanceof Response) return err
    return Response.json({ error: err instanceof Error ? err.message : 'Upload failed.' }, { status: 500, headers: NO_STORE })
  }
}

export const onRequestGet = async ({ request, env }: { request: Request; env: Env }): Promise<Response> => {
  try {
    if (!env.UNTAG_AUDIO) {
      return Response.json({ error: 'R2 bucket binding UNTAG_AUDIO is not configured.' }, { status: 503, headers: NO_STORE })
    }
    const projectId = appletConfig.projectId
    const user = await verifyFirebaseIdToken(request, projectId)
    const url = new URL(request.url)
    const trackId = sanitizeSegment(url.searchParams.get('trackId') || '')
    const filename = sanitizeSegment(url.searchParams.get('filename') || 'clean.bin')
    if (!trackId) {
      return Response.json({ error: 'Missing trackId parameter.' }, { status: 400, headers: NO_STORE })
    }

    const key = privateAudioObjectKey(projectId, user.uid, trackId, filename)
    const object = await env.UNTAG_AUDIO.get(key)
    if (!object) {
      return Response.json({ error: 'File not found in R2.' }, { status: 404, headers: NO_STORE })
    }

    const contentType = inferContentType(filename, object.httpMetadata?.contentType)
    return new Response(object.body, {
      headers: {
        ...NO_STORE,
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
      },
    })
  } catch (err) {
    if (err instanceof Response) return err
    return Response.json({ error: err instanceof Error ? err.message : 'Download failed.' }, { status: 500, headers: NO_STORE })
  }
}

export const onRequestDelete = async ({ request, env }: { request: Request; env: Env }): Promise<Response> => {
  try {
    if (!env.UNTAG_AUDIO) {
      return Response.json({ error: 'R2 bucket binding UNTAG_AUDIO is not configured.' }, { status: 503, headers: NO_STORE })
    }
    const projectId = appletConfig.projectId
    const user = await verifyFirebaseIdToken(request, projectId)
    const url = new URL(request.url)
    const trackId = sanitizeSegment(url.searchParams.get('trackId') || '')
    const filename = sanitizeSegment(url.searchParams.get('filename') || 'clean.bin')
    if (!trackId) {
      return Response.json({ error: 'Missing trackId parameter.' }, { status: 400, headers: NO_STORE })
    }

    const key = privateAudioObjectKey(projectId, user.uid, trackId, filename)
    await env.UNTAG_AUDIO.delete(key)
    return Response.json({ ok: true }, { headers: NO_STORE })
  } catch (err) {
    if (err instanceof Response) return err
    return Response.json({ error: err instanceof Error ? err.message : 'Delete failed.' }, { status: 500, headers: NO_STORE })
  }
}
