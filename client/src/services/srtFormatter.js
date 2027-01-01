function timestamp(ms) {
  const pad = (value, size = 2) => String(Math.floor(value)).padStart(size, '0')
  return [pad(ms / 3600000), pad(ms / 60000 % 60), pad(ms / 1000 % 60)].join(':')
    + ',' + pad(ms % 1000, 3)
}

export function toSrt(words) {
  const cues = []
  let line = '', start, end
  function flush() {
    const from = Math.round(start * 1000)
    const until = Math.max(from + 1, Math.round(end * 1000))
    cues.push([cues.length + 1, timestamp(from) + ' --> ' + timestamp(until), line].join('\n'))
    line = ''
  }
  for (const token of words) {
    if (!token.word.trim()) { if (line) flush(); continue }
    if (line && (token.start - end > 0.8 || token.end - start > 5 ||
      line.length + token.word.length >= 42)) flush()
    if (!line) start = token.start
    line += (line && !token.join ? ' ' : '') + token.word
    end = token.end
    if (/[.!?।؟۔]$/u.test(token.word)) flush()
  }
  if (line) flush()
  return cues.join('\n\n') + (cues.length ? '\n' : '')
}


