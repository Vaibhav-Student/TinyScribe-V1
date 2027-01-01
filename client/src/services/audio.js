const rate = 16000
const seconds = 600
const maxBytes = 50 * 1024 ** 2
const maxWorkingBytes = 256 * 1024 ** 2

export const MAX_PCM_SAMPLES = rate * seconds

export class AudioError extends Error {}

function requireValid(ok) {
  if (!ok) throw new AudioError('Cannot verify this recording. Choose a valid mono or stereo MP3 or PCM WAV.')
}

function checkBudget(bytes, frames, hz, channels) {
  requireValid(frames > 0 && Number.isSafeInteger(frames) && hz >= 8000 && hz <= 96000 &&
    (channels === 1 || channels === 2))
  if (frames > hz * seconds) throw new AudioError('Choose a recording up to 10 minutes long.')
  // Estimate source floats, resampled channels and the final mono copy.
  const output = Math.ceil(frames * rate / hz)
  if (bytes + 4 * (frames * channels + output * (channels + 1)) > maxWorkingBytes)
    throw new AudioError('This recording needs too much memory. Try a shorter or mono file.')
}

function checkWave(view) {
  const u32 = i => view.getUint32(i, true)
  const u16 = i => view.getUint16(i, true)
  requireValid(view.byteLength >= 44 && u32(4) + 8 === view.byteLength &&
    view.getUint32(8) === 0x57415645) // WAVE
  let hz, channels, stride, size
  let i = 12
  while (i + 8 <= view.byteLength) {
    const id = view.getUint32(i)
    const n = u32(i + 4)
    i += 8
    requireValid(i + n <= view.byteLength)
    if (id === 0x666d7420) { // fmt
      requireValid(!stride && n >= 16)
      const format = u16(i)
      channels = u16(i + 2)
      hz = u32(i + 4)
      stride = u16(i + 12)
      const bits = u16(i + 14)
      requireValid((format === 1 && [8,16,24,32].includes(bits)) || (format === 3 && bits === 32))
      requireValid(stride > 0 && stride === bits * channels / 8 && u32(i + 8) === hz * stride)
    } else if (id === 0x64617461) { // data
      requireValid(stride && size === undefined)
      size = n
    }
    i += n + (n & 1)
  }
  requireValid(i === view.byteLength)
  checkBudget(i, size / stride, hz, channels)
}

// Count actual Layer III frames, including VBR. Never trust a tag's duration.
const mpeg1 = [0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]
const mpeg2 = [0,8,16,24,32,40,48,56,64,80,96,112,128,144,160]
function checkMp3(view) {
  let i = 0, frames = 0, hz, channels
  let end = view.byteLength
  if (end >= 10 && view.getUint32(0) >>> 8 === 0x494433) { // ID3v2
    let size = 0
    for (let j = 6; j < 10; j++) {
      const b = view.getUint8(j)
      requireValid(b < 128)
      size = size * 128 + b
    }
    i = 10 + size + (view.getUint8(3) === 4 && (view.getUint8(5) & 16) ? 10 : 0)
  }
  if (end >= 128 && view.getUint32(end - 128) >>> 8 === 0x544147) end -= 128
  while (i + 4 <= end) {
    const h = view.getUint32(i)
    const version = (h >>> 19) & 3
    const kbps = (version === 3 ? mpeg1 : mpeg2)[(h >>> 12) & 15]
    const sampleRate = [44100,48000,32000][(h >>> 10) & 3] / [4,0,2,1][version]
    const count = ((h >>> 6) & 3) === 3 ? 1 : 2
    requireValid(h >>> 21 === 2047 && version !== 1 && ((h >>> 17) & 3) === 1 &&
      kbps && sampleRate && (!frames || (sampleRate === hz && count === channels)))
    hz = sampleRate
    channels = count
    const samples = version === 3 ? 1152 : 576
    i += Math.floor(samples * 125 * kbps / hz) + ((h >>> 9) & 1)
    frames += samples
    checkBudget(view.byteLength, frames, hz, channels)
  }
  requireValid(frames && i === end)
}

export async function decode(file) {
  requireValid(file && Number.isFinite(file.size) && file.size > 0 && file.size <= maxBytes)
  const bytes = await file.arrayBuffer()
  requireValid(bytes.byteLength === file.size && bytes.byteLength >= 4)
  const view = new DataView(bytes)
  if (view.getUint32(0) === 0x52494646) checkWave(view)
  else checkMp3(view)

  const context = new OfflineAudioContext(1, 1, rate)
  const buffer = await context.decodeAudioData(bytes)
  requireValid(buffer.sampleRate === rate)
  checkBudget(file.size, buffer.length, rate, buffer.numberOfChannels)
  const pcm = new Float32Array(buffer.length)
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const channel = buffer.getChannelData(c)
    for (let i = 0; i < pcm.length; i++) pcm[i] += channel[i] / buffer.numberOfChannels
  }
  return pcm
}
