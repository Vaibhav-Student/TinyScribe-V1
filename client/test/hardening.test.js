import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import {
  filename,
  getAsset,
  isAllowedAsset,
  isAllowedPack,
  readAssetResponse,
  upstream,
  vad,
  verify
} from '../src/services/assets.js'
import { decode } from '../src/services/audio.js'
import { loadEngine } from '../src/services/engine.js'
import { toSrt } from '../src/services/srtFormatter.js'

const base = 'https://example.org/TinyScribe-V1/tinyasr/'
const name = 'tinyasr.wasm'
const wasm = await readFile(new URL('../public/tinyasr/' + name, import.meta.url))
const corrupt = Buffer.from(wasm)
corrupt[100] ^= 1

test('accept exact WASM and reject changed or unknown bytes', async () => {
  assert.equal(await verify(name, wasm), wasm)
  await assert.rejects(verify(name, corrupt), /Integrity/)
  await assert.rejects(verify('other', wasm), /Unknown/)
})

test('evict bad cache, restore verified bytes, then work offline', async t => {
  let entry = corrupt, deletes = 0, requests = 0
  globalThis.caches = { open: async () => ({
    match: async () => new Response(entry),
    delete: async () => { deletes++ },
    put: async (_, response) => { entry = await response.arrayBuffer() }
  }) }
  t.after(() => { delete globalThis.caches })
  t.mock.method(globalThis, 'fetch', async () => {
    requests++
    return new Response(wasm)
  })
  for (let i = 0; i < 2; i++)
    assert.deepEqual(Buffer.from(await getAsset(base, name, () => {})), wasm)
  assert.equal(deletes, 1)
  assert.equal(requests, 1)
})

test('reject corrupt mirror and upstream without caching either', async t => {
  let puts = 0
  globalThis.caches = { open: async () => ({
    match: async () => undefined, put: async () => { puts++ }
  }) }
  t.after(() => { delete globalThis.caches })
  const urls = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.deepEqual(options, { cache: 'no-store' })
    urls.push(String(url))
    return new Response(corrupt)
  })
  await assert.rejects(getAsset(base, vad, () => {}), /Integrity/)
  assert.equal(urls.length, 2)
  assert.equal(urls[1], upstream(vad))
  assert.equal(puts, 0)
})

function wave(frames) {
  const b = Buffer.alloc(44 + frames)
  b.write('RIFF')
  b.writeUInt32LE(b.length - 8, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22)
  b.writeUInt32LE(8000, 24)
  b.writeUInt32LE(8000, 28)
  b.writeUInt16LE(1, 32)
  b.writeUInt16LE(8, 34)
  b.write('data', 36)
  b.writeUInt32LE(frames, 40)
  return b
}

test('WAV and MP3 preflight, stereo mix, and decoded length guard', async t => {
  let calls = 0, length = 2
  globalThis.OfflineAudioContext = class {
    async decodeAudioData() {
      calls++
      return { length, sampleRate: 16000, numberOfChannels: 2,
        getChannelData: i => i ? [1,0] : [0,-1] }
    }
  }
  t.after(() => { delete globalThis.OfflineAudioContext })
  const frame = Buffer.alloc(417)
  frame.set([0xff, 0xfb, 0x90, 0])
  for (const data of [wave(8000), frame])
    assert.deepEqual([...await decode(new Blob([data]))], [0.5, -0.5])
  assert.equal(calls, 2)
  length = 16000 * 601
  await assert.rejects(decode(new Blob([wave(80)])), /10 minutes/)
})

test('malformed, oversized and long inputs fail before decoding', async () => {
  for (const data of [Buffer.alloc(10), wave(100).subarray(0, 50), Buffer.from('ID3')])
    await assert.rejects(decode(new Blob([data])), /Cannot verify/)
  await assert.rejects(decode({size: 51 * 1024 ** 2}), /Cannot verify/)
  await assert.rejects(decode(new Blob([wave(601 * 8000)])), /10 minutes/)
  const frame = Buffer.alloc(384)
  frame.set([0xff, 0xfb, 0x94, 0]) // 128 kbps, 48 kHz stereo
  await assert.rejects(decode(new Blob([Buffer.alloc(384 * 24000, frame)])), /memory/)
})

test('reject invalid asset names, origins and oversized responses', async () => {
  assert.equal(isAllowedAsset('../secret'), false)
  assert.equal(isAllowedAsset('__proto__'), false)
  assert.equal(isAllowedPack('evil'), false)
  assert.throws(() => filename('../evil'))
  assert.throws(() => upstream('toString'))
  await assert.rejects(getAsset('file:///etc/passwd', name, () => {}))
  const oversized = new Response(new Uint8Array(4), {
    headers: { 'content-length': String(100 * 1024 ** 2) }
  })
  await assert.rejects(readAssetResponse(name, oversized), /size/)
})

test('SRT formatter blocks cue injection, control chars and invalid timestamps', () => {
  const srt = toSrt([
    { word: 'Hello\n\n99\n00:00:01,000 --> 00:00:02,000\nInjected', start: -1, end: -0.5, join: false },
    { word: 'world.', start: 0.5, end: 1.0, join: false },
    { word: 'bad', start: NaN, end: 2.0, join: false },
    { word: 'bad2', start: 2.0, end: Infinity, join: false },
    { word: 'hi\u0007', start: 2.0, end: 2.5, join: false }
  ])
  assert.equal(srt.includes('\n\n99\n'), false)
  assert.equal(srt.includes('NaN'), false)
  assert.equal(srt.includes('\u0007'), false)
  assert.equal(srt, '1\n00:00:00,000 --> 00:00:00,001\nHello 99 00:00:01,000 --> 00:00:02,000 Injected\n\n2\n00:00:00,500 --> 00:00:01,000\nworld.\n\n3\n00:00:02,000 --> 00:00:02,500\nhi\n')
})

test('WASM engine rejects invalid buffers and skips bad inputs when models exist', async () => {
  await assert.rejects(loadEngine(new Uint8Array(0), new Uint8Array(1), new Uint8Array(1)))
  const vadPath = new URL('../public/tinyasr/' + vad, import.meta.url)
  const packPath = new URL('../public/tinyasr/en-es-it-pt.tzf.gz', import.meta.url)
  if (!existsSync(vadPath) || !existsSync(packPath)) return
  const detector = gunzipSync(await readFile(vadPath))
  const pack = gunzipSync(await readFile(packPath))
  const run = await loadEngine(wasm, pack, detector)
  assert.throws(() => run(new Float32Array(0), 'en', () => {}))
  assert.throws(() => run(new Float32Array(1600), 'constructor', () => {}))
  assert.throws(() => run(new Float32Array(1600), '../en', () => {}))
  assert.throws(() => run([0, 0, 0], 'en', () => {}))
  assert.deepEqual(run(new Float32Array(16000), 'en', () => {}).words, [])
})
