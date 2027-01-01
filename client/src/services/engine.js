// TinyASR single-threaded WebAssembly C API. One worker owns one language pack.
export async function loadEngine(binary, pack, vad) {
  const { instance } = await WebAssembly.instantiate(binary, {
    env: { now: () => performance.now() / 1000 }
  })
  const api = instance.exports
  const bytes = () => new Uint8Array(api.memory.buffer)
  const decoder = new TextDecoder()
  function read(ptr) {
    if (!ptr) return ''
    const view = bytes()
    return decoder.decode(view.subarray(ptr, view.indexOf(0, ptr)))
  }
  function allocate(data) {
    const ptr = api.tinyasr_alloc(data.byteLength)
    if (!ptr) throw Error('Insufficient memory for TinyASR.')
    bytes().set(data, ptr)
    return ptr
  }
  const err = allocate(new Uint8Array(512))
  const weights = allocate(pack)
  const detector = allocate(vad)
  const model = api.tinyasr_load(weights, pack.length, detector, vad.length, err, 512)
  api.tinyasr_dealloc(weights, pack.length)
  api.tinyasr_dealloc(detector, vad.length)
  if (!model) throw Error(read(err) || 'Invalid TinyASR model.')

  return (pcm, language, progress) => {
    const name = new TextEncoder().encode(language + '\0')
    const code = allocate(name)
    bytes()[err] = 0
    const file = api.tinyasr_file_new(model, code, 1, err, 512)
    api.tinyasr_dealloc(code, name.length)
    if (!file) throw Error(read(err) || 'Language unavailable.')
    const words = []
    const chunk = 80000
    const ptr = api.tinyasr_alloc(chunk * 4)
    function drain() {
      let result
      while ((result = api.tinyasr_file_next(file))) {
        for (const token of JSON.parse(read(result))) {
          if (token.text) words.push({ word: token.text, start: token.start, end: token.end, join: !!token.join })
        }
      }
    }
    try {
      for (let offset = 0; offset < pcm.length; offset += chunk) {
        const block = pcm.subarray(offset, offset + chunk)
        new Float32Array(api.memory.buffer, ptr, block.length).set(block)
        api.tinyasr_file_push(file, ptr, block.length)
        drain()
        progress(Math.min(.98, (offset + block.length) / pcm.length))
      }
      api.tinyasr_file_finish(file)
      drain()
      return { words, fullText: words.map(({ word, join }, i) =>
        (i && !join && !word.startsWith('\n') ? ' ' : '') + word).join('').trim() }
    } finally {
      api.tinyasr_dealloc(ptr, chunk * 4)
      api.tinyasr_file_free(file)
    }
  }
}
