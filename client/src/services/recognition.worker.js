import { getAsset, filename, vad } from './assets'
import { loadEngine } from './engine'

let recognize
self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'init') {
      const report = message => postMessage({ type:'loading', message })
      const get = name => getAsset(data.base, name, report)
      const wasm = await get('tinyasr.wasm')
      const detector = await get(vad)
      const pack = await get(filename(data.pack))
      report('Starting TinyASR')
      recognize = await loadEngine(wasm, pack, detector)
      postMessage({ type:'ready' })
    } else {
      const result = recognize(data.pcm, data.language, value => postMessage({ type:'progress', value }))
      postMessage({ type:'result', result })
    }
  } catch (error) {
    postMessage({ type:'error', message:error.message })
  }
}
