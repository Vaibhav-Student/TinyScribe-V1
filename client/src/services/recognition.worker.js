import { filename, getAsset, isAllowedPack, packs, vad } from './assets'
import { MAX_PCM_SAMPLES } from './audio'
import { loadEngine } from './engine'

const MAX_ERROR_LENGTH = 200
let recognize = null
let busy = false

function validateBaseUrl(base) {
  if (typeof base !== 'string') throw Error('Invalid asset base URL.')
  const url = new URL(base)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw Error('Unsupported asset protocol.')
  }
  if (self.location.origin !== 'null' && url.origin !== self.location.origin) {
    throw Error('Cross-origin asset base URL rejected.')
  }
  return url.href
}

function toSafeErrorMessage(error) {
  if (
    error instanceof Error &&
    !(error instanceof TypeError) &&
    !(error instanceof RangeError) &&
    !(error instanceof SyntaxError) &&
    !(error instanceof WebAssembly.RuntimeError) &&
    typeof error.message === 'string'
  ) {
    const cleaned = error.message.replace(/[\r\n\u0000-\u001F\u007F]+/g, ' ').trim()
    if (cleaned) return cleaned.slice(0, MAX_ERROR_LENGTH)
  }
  return 'TinyASR encountered an unexpected error. Please retry.'
}

self.onmessage = async ({ data }) => {
  if (!data || typeof data !== 'object') {
    postMessage({ type: 'error', message: 'Invalid worker message.' })
    return
  }
  if (busy) {
    postMessage({ type: 'error', message: 'TinyASR is already busy.' })
    return
  }
  busy = true
  try {
    if (data.type === 'init') {
      if (!isAllowedPack(data.pack)) throw Error('Unsupported language pack.')
      const base = validateBaseUrl(data.base)
      recognize = null
      const report = message => postMessage({ type: 'loading', message })
      const get = name => getAsset(base, name, report)
      const wasm = await get('tinyasr.wasm')
      const detector = await get(vad)
      const pack = await get(filename(data.pack))
      report('Starting TinyASR')
      recognize = await loadEngine(wasm, pack, detector)
      postMessage({ type: 'ready' })
    } else if (data.type === 'transcribe') {
      if (!recognize) throw Error('TinyASR is not ready.')
      if (typeof data.language !== 'string' || !Object.hasOwn(packs, data.language)) {
        throw Error('Unsupported language.')
      }
      if (!(data.pcm instanceof Float32Array) || !data.pcm.length || data.pcm.length > MAX_PCM_SAMPLES) {
        throw Error('Invalid or oversized audio data.')
      }
      const result = recognize(data.pcm, data.language, value => postMessage({ type: 'progress', value }))
      postMessage({ type: 'result', result })
    } else {
      throw Error('Unsupported worker request.')
    }
  } catch (error) {
    postMessage({ type: 'error', message: toSafeErrorMessage(error) })
  } finally {
    busy = false
  }
}
