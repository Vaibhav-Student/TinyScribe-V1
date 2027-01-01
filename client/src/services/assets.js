export const revision = '82df8aaa266baacd80f54f80459028dd24e55b31'
export const packs = { en:'en-es-it-pt', es:'en-es-it-pt', hi:'hi-mr-ur', mr:'hi-mr-ur', ur:'hi-mr-ur' }
export const vad = 'silero_vad.onnx.gz'
export const filename = pack => pack + '.tzf.gz'
export const upstream = name => 'https://raw.githubusercontent.com/dkaraush/tinyasr/' + revision + '/models/' + name

export async function getAsset(base, name, report) {
  const url = new URL(name + '?v=' + revision, base)
  let cache
  try { cache = await caches.open('soundline-tinyasr-v1') } catch { /* Private browsing */ }
  let response = await cache?.match(url).catch(() => null)
  const cached = !!response
  if (!response) {
    report('Downloading ' + (name.endsWith('.tzf.gz') ? 'language pack' : 'TinyASR'))
    response = await fetch(url)
    if ((!response.ok || response.headers.get('content-type')?.includes('text/html')) && name.endsWith('.gz')) {
      // Local Vite development before the Pages asset preparation step.
      response = await fetch(upstream(name))
    }
    if (!response.ok) throw Error('Cannot download ' + name + '. Check your connection and retry.')
  }
  const raw = new Uint8Array(await response.arrayBuffer())
  try {
    let data = raw
    if (name.endsWith('.gz') && raw[0] === 31 && raw[1] === 139) {
      const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))
      data = new Uint8Array(await new Response(stream).arrayBuffer())
    } else if (name.endsWith('.wasm') && !WebAssembly.validate(raw)) throw Error('This browser needs WebAssembly SIMD support.')
    if (!cached && cache) await cache.put(url, new Response(raw)).catch(() => {})
    return data
  } catch (error) {
    await cache?.delete(url).catch(() => {})
    throw error
  }
}

