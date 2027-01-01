export const revision = '82df8aaa266baacd80f54f80459028dd24e55b31'
export const packs = { en:'en-es-it-pt', es:'en-es-it-pt', hi:'hi-mr-ur', mr:'hi-mr-ur', ur:'hi-mr-ur' }
export const vad = 'silero_vad.onnx.gz'
export const filename = pack => pack + '.tzf.gz'
export const upstream = name => 'https://raw.githubusercontent.com/dkaraush/tinyasr/' + revision + '/models/' + name

// Exact distribution bytes from the Git tree at revision (models/ and web/).
const hashes = new Map([
  ['tinyasr.wasm', 'feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7'],
  [vad, '4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13'],
  ['en-es-it-pt.tzf.gz', '7f2dcfcf16abd076769291aff538afa48ae08697c1ec69b90c7b9896f28b2e20'],
  ['hi-mr-ur.tzf.gz', '5f537351717b1770462a9d5b5c073e02a8f861b7610afcf517f7b7127cff3840']
])

export async function verify(name, bytes) {
  if (!hashes.has(name)) throw Error('Unknown TinyASR asset')
  if (!globalThis.crypto?.subtle) throw Error('Model verification requires HTTPS or localhost.')
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  const hex = Array.from(digest, b => b.toString(16).padStart(2, '0')).join('')
  if (hex !== hashes.get(name)) throw Error('Integrity check failed for ' + name)
  return bytes
}

async function read(name, response) {
  if (!response.ok) throw Error('Cannot download ' + name)
  return verify(name, new Uint8Array(await response.arrayBuffer()))
}

export async function getAsset(base, name, report) {
  if (!hashes.has(name)) throw Error('Unknown TinyASR asset')
  const url = new URL(name + '?v=' + revision, base)
  let cache, raw
  try {
    cache = await caches.open('soundline-tinyasr-v1')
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
    await cache?.put(url, new Response(raw)).catch(() => {})
  }
  if (name.endsWith('.wasm')) {
    if (!WebAssembly.validate(raw)) throw Error('This browser needs WebAssembly SIMD support.')
    return raw
  }
  const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}
