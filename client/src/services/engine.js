// TinyASR single-threaded WebAssembly C API. One worker owns one language pack.
const ERROR_BUFFER_SIZE = 512
const MAX_JSON_BYTES = 4 * 1024 * 1024
const AUDIO_CHUNK_SAMPLES = 80000
const MAX_DRAIN_ITERATIONS = 10000
const LANGUAGE_CODE_PATTERN = /^[a-z]{2,3}$/

function toBytes(value, label) {
  if (value instanceof Uint8Array && value.byteLength > 0) return value
  if (value instanceof ArrayBuffer && value.byteLength > 0) return new Uint8Array(value)
  throw Error('Invalid ' + label + ' buffer.')
}

export async function loadEngine(binary, pack, vad) {
  const wasmBytes = toBytes(binary, 'WASM')
  const packBytes = toBytes(pack, 'model pack')
  const vadBytes = toBytes(vad, 'VAD')
  const { instance } = await WebAssembly.instantiate(wasmBytes, {
    env: { now: () => performance.now() / 1000 }
  })
  const api = instance.exports
  const memoryBytes = () => new Uint8Array(api.memory.buffer)
  const decoder = new TextDecoder()
  const encoder = new TextEncoder()

  function read(ptr, maxBytes) {
    if (!ptr) return ''
    const view = memoryBytes()
    if (ptr < 0 || ptr >= view.length) throw Error('Invalid pointer returned by TinyASR.')
    const end = view.indexOf(0, ptr)
    if (end === -1 || end - ptr > maxBytes) throw Error('Malformed output returned by TinyASR.')
    return decoder.decode(view.subarray(ptr, end))
  }

  function allocate(data) {
    if (!data.byteLength) throw Error('Cannot allocate empty TinyASR buffer.')
    const ptr = api.tinyasr_alloc(data.byteLength)
    if (!ptr) throw Error('Insufficient memory for TinyASR.')
    const view = memoryBytes()
    if (ptr < 0 || ptr + data.byteLength > view.length) {
      api.tinyasr_dealloc(ptr, data.byteLength)
      throw Error('TinyASR allocation out of bounds.')
    }
    view.set(data, ptr)
    return ptr
  }

  let err = 0
  let weights = 0
  let detector = 0
  let model = 0
  try {
    err = allocate(new Uint8Array(ERROR_BUFFER_SIZE))
    weights = allocate(packBytes)
    detector = allocate(vadBytes)
    model = api.tinyasr_load(weights, packBytes.byteLength, detector, vadBytes.byteLength, err, ERROR_BUFFER_SIZE)
  } catch (error) {
    if (err) api.tinyasr_dealloc(err, ERROR_BUFFER_SIZE)
    throw error
  } finally {
    if (weights) api.tinyasr_dealloc(weights, packBytes.byteLength)
    if (detector) api.tinyasr_dealloc(detector, vadBytes.byteLength)
  }
  if (!model) {
    const message = read(err, ERROR_BUFFER_SIZE) || 'Invalid TinyASR model.'
    api.tinyasr_dealloc(err, ERROR_BUFFER_SIZE)
    throw Error(message)
  }

  return (pcm, language, progress) => {
    if (!(pcm instanceof Float32Array) || !pcm.length) throw Error('Invalid audio samples.')
    if (typeof language !== 'string' || !LANGUAGE_CODE_PATTERN.test(language)) {
      throw Error('Unsupported language code.')
    }
    if (typeof progress !== 'function') throw Error('Invalid progress callback.')

    const name = encoder.encode(language + '\0')
    const code = allocate(name)
    let file = 0
    try {
      memoryBytes()[err] = 0
      file = api.tinyasr_file_new(model, code, 1, err, ERROR_BUFFER_SIZE)
    } finally {
      api.tinyasr_dealloc(code, name.byteLength)
    }
    if (!file) throw Error(read(err, ERROR_BUFFER_SIZE) || 'Language unavailable.')

    const words = []
    const chunkBytes = AUDIO_CHUNK_SAMPLES * 4
    const ptr = api.tinyasr_alloc(chunkBytes)
    if (!ptr || ptr % 4 !== 0 || ptr + chunkBytes > memoryBytes().length) {
      if (ptr) api.tinyasr_dealloc(ptr, chunkBytes)
      api.tinyasr_file_free(file)
      throw Error('Insufficient memory for audio processing.')
    }

    function drain() {
      let result
      let iterations = 0
      while ((result = api.tinyasr_file_next(file))) {
        if (++iterations > MAX_DRAIN_ITERATIONS) throw Error('TinyASR returned too many tokens.')
        const parsed = JSON.parse(read(result, MAX_JSON_BYTES))
        if (!Array.isArray(parsed)) throw Error('Malformed token list returned by TinyASR.')
        for (const token of parsed) {
          if (
            !token ||
            typeof token !== 'object' ||
            typeof token.text !== 'string' ||
            !token.text ||
            !Number.isFinite(token.start) ||
            !Number.isFinite(token.end) ||
            token.start < 0 ||
            token.end < token.start
          ) {
            continue
          }
          words.push({ word: token.text, start: token.start, end: token.end, join: Boolean(token.join) })
        }
      }
    }

    try {
      for (let offset = 0; offset < pcm.length; offset += AUDIO_CHUNK_SAMPLES) {
        const block = pcm.subarray(offset, offset + AUDIO_CHUNK_SAMPLES)
        new Float32Array(api.memory.buffer, ptr, block.length).set(block)
        api.tinyasr_file_push(file, ptr, block.length)
        drain()
        progress(Math.min(.98, (offset + block.length) / pcm.length))
      }
      api.tinyasr_file_finish(file)
      drain()
      return {
        words,
        fullText: words.map(({ word, join }, i) =>
          (i && !join && !word.startsWith('\n') ? ' ' : '') + word).join('').trim()
      }
    } finally {
      api.tinyasr_dealloc(ptr, chunkBytes)
      api.tinyasr_file_free(file)
    }
  }
}
