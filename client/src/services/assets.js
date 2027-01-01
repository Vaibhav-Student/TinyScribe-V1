export const revision = '82df8aaa266baacd80f54f80459028dd24e55b31'
export const packs = { en:'en-es-it-pt', es:'en-es-it-pt', hi:'hi-mr-ur', mr:'hi-mr-ur', ur:'hi-mr-ur' }
export const vad = 'silero_vad.onnx.gz'

const ALLOWED_PACKS = new Set(Object.values(packs))
const CACHE_NAME = 'soundline-tinyasr-v1'
const MAX_UNCOMPRESSED_BYTES = 64 * 1024 * 1024
const UPSTREAM_ORIGIN = 'https://raw.githubusercontent.com'

// Exact distribution bytes from the Git tree at revision (models/ and web/).
const ASSET_MANIFEST = Object.freeze({
  'tinyasr.wasm': Object.freeze({
    sha256: 'feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7',
    maxBytes: 2 * 1024 * 1024,
    contentType: 'application/wasm'
  }),
  [vad]: Object.freeze({
    sha256: '4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13',
    maxBytes: 4 * 1024 * 1024,
    contentType: 'application/gzip'
  }),
  'en-es-it-pt.tzf.gz': Object.freeze({
    sha256: '7f2dcfcf16abd076769291aff538afa48ae08697c1ec69b90c7b9896f28b2e20',
    maxBytes: 40 * 1024 * 1024,
    contentType: 'application/gzip'
  }),
  'hi-mr-ur.tzf.gz': Object.freeze({
    sha256: '5f537351717b1770462a9d5b5c073e02a8f861b7610afcf517f7b7127cff3840',
    maxBytes: 40 * 1024 * 1024,
    contentType: 'application/gzip'
  })
})

export function isAllowedAsset(name) {
  return typeof name === 'string' && Object.hasOwn(ASSET_MANIFEST, name)
}

export function isAllowedPack(pack) {
  return typeof pack === 'string' && ALLOWED_PACKS.has(pack)
}

export function getMaxUncompressedBytes() {
  return MAX_UNCOMPRESSED_BYTES
}

export function filename(pack) {
  if (!isAllowedPack(pack)) throw Error('Unknown TinyASR language pack')
  return pack + '.tzf.gz'
}

export function upstream(name) {
  if (!isAllowedAsset(name)) throw Error('Unknown TinyASR asset')
  const url = new URL('/dkaraush/tinyasr/' + revision + '/models/' + name, UPSTREAM_ORIGIN)
  if (url.protocol !== 'https:' || url.origin !== UPSTREAM_ORIGIN) {
    throw Error('Invalid upstream asset URL.')
  }
  return url.href
}

async function readStreamBounded(stream, maxBytes, errorMessage) {
  const reader = stream.getReader()
  const chunks = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel().catch(() => {})
        throw Error(errorMessage)
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const result = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    result.set(chunk, offset)
    offset += chunk.byteLength
  }
  return result
}

export async function readAssetResponse(name, response) {
  if (!isAllowedAsset(name)) throw Error('Unknown TinyASR asset')
  const { maxBytes } = ASSET_MANIFEST[name]
  const lengthHeader = response.headers.get('content-length')
  if (lengthHeader !== null) {
    const declared = Number(lengthHeader)
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw Error('Asset exceeds expected size for ' + name)
    }
  }
  if (!response.body) {
    const data = new Uint8Array(await response.arrayBuffer())
    if (data.byteLength > maxBytes) throw Error('Asset exceeds expected size for ' + name)
    return data
  }
  return readStreamBounded(response.body, maxBytes, 'Asset exceeds expected size for ' + name)
}

export async function verify(name, bytes) {
  if (!isAllowedAsset(name)) throw Error('Unknown TinyASR asset')
  const { sha256, maxBytes } = ASSET_MANIFEST[name]
  if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0 || bytes.byteLength > maxBytes) {
    throw Error('Integrity check failed for ' + name)
  }
  if (!globalThis.crypto?.subtle) throw Error('Model verification requires HTTPS or localhost.')
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  const hex = Array.from(digest, b => b.toString(16).padStart(2, '0')).join('')
  if (hex !== sha256) throw Error('Integrity check failed for ' + name)
  return bytes
}

async function read(name, response) {
  if (!response.ok) throw Error('Cannot download ' + name)
  return verify(name, await readAssetResponse(name, response))
}

function buildLocalAssetUrl(base, name) {
  const baseUrl = new URL(base)
  if (baseUrl.protocol !== 'http:' && baseUrl.protocol !== 'https:') {
    throw Error('Unsupported asset base URL.')
  }
  const url = new URL(name + '?v=' + revision, baseUrl)
  if (url.origin !== baseUrl.origin) throw Error('Asset URL origin mismatch.')
  return url
}

export async function getAsset(base, name, report) {
  if (!isAllowedAsset(name)) throw Error('Unknown TinyASR asset')
  const url = buildLocalAssetUrl(base, name)
  const { contentType } = ASSET_MANIFEST[name]
  let cache, raw
  try {
    cache = await caches.open(CACHE_NAME)
    const hit = await cache.match(url)
    if (hit) raw = await read(name, hit)
  } catch {
    // A failed eviction must never make the entry trusted.
    await cache?.delete(url).catch(() => {})
  }
  if (!raw) {
    report('Downloading ' + (name.endsWith('.tzf.gz') ? 'language pack' : 'TinyASR'))
    try {
      raw = await read(name, await fetch(url, { cache: 'no-store' }))
    } catch (error) {
      if (!name.endsWith('.gz')) throw error
      // Vite may serve index.html for a missing pack. Also recover from stale mirrors.
      raw = await read(name, await fetch(upstream(name), { cache: 'no-store' }))
    }
    await cache?.put(url, new Response(raw, { headers: { 'Content-Type': contentType } })).catch(() => {})
  }
  if (name.endsWith('.wasm')) {
    if (!WebAssembly.validate(raw)) throw Error('This browser needs WebAssembly SIMD support.')
    return raw
  }
  if (raw.byteLength < 2 || raw[0] !== 31 || raw[1] !== 139) {
    throw Error('Invalid compressed asset header for ' + name)
  }
  const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))
  return readStreamBounded(stream, MAX_UNCOMPRESSED_BYTES, 'Decompressed asset exceeds size limit for ' + name)
}
