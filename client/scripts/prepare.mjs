import { readFile, writeFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { loadEngine } from '../src/services/engine.js'
import {
  filename,
  getMaxUncompressedBytes,
  packs,
  readAssetResponse,
  upstream,
  vad,
  verify
} from '../src/services/assets.js'

const folder = new URL('../public/tinyasr/', import.meta.url)
const maxOutputLength = getMaxUncompressedBytes()

async function asset(name) {
  const path = new URL(name, folder)
  try {
    return gunzipSync(await verify(name, await readFile(path)), { maxOutputLength })
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  console.log('Downloading', name)
  const response = await fetch(upstream(name), { signal: AbortSignal.timeout(180000) })
  if (!response.ok) throw Error(name + ': ' + response.status)
  if (new URL(response.url).protocol !== 'https:') throw Error('Insecure asset response URL for ' + name)
  const compressed = await verify(name, await readAssetResponse(name, response))
  const data = gunzipSync(compressed, { maxOutputLength })
  await writeFile(path, compressed)
  return data
}

const wasm = await verify('tinyasr.wasm', await readFile(new URL('tinyasr.wasm', folder)))
const detector = await asset(vad)
for (const name of new Set(Object.values(packs))) {
  const run = await loadEngine(wasm, await asset(filename(name)), detector)
  for (const [language, pack] of Object.entries(packs)) {
    if (pack !== name) continue
    const result = run(new Float32Array(16000), language, () => {})
    if (result.words.length) throw Error('Unexpected speech in silent audio')
    console.log(language, 'passed offline recognition smoke test')
  }
}
