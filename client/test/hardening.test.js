import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { getAsset, verify, vad, upstream } from '../src/services/assets.js'
import { decode } from '../src/services/audio.js'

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
