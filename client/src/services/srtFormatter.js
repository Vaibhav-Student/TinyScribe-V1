function timestamp(ms) {
  const safeMs = Math.max(0, Math.floor(ms))
  const pad = (value, size = 2) => String(Math.floor(value)).padStart(size, '0')
  return [pad(safeMs / 3600000), pad(safeMs / 60000 % 60), pad(safeMs / 1000 % 60)].join(':')
    + ',' + pad(safeMs % 1000, 3)
}

function sanitizeCueText(value) {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[\r\n]+/g, ' ')
}

export function toSrt(words) {
  if (!Array.isArray(words)) return ''
  const cues = []
  let line = '', start = 0, end = 0
  function flush() {
    const text = line.trim()
    line = ''
    if (!text) return
    const from = Math.max(0, Math.round(start * 1000))
    const until = Math.max(from + 1, Math.round(end * 1000))
    cues.push([cues.length + 1, timestamp(from) + ' --> ' + timestamp(until), text].join('\n'))
  }
  for (const token of words) {
    if (!token || typeof token !== 'object' || typeof token.word !== 'string') continue
    if (!Number.isFinite(token.start) || !Number.isFinite(token.end)) continue
    const tokenStart = Math.max(0, token.start)
    const tokenEnd = Math.max(tokenStart, token.end)
    const word = sanitizeCueText(token.word)
    if (!word.trim()) { if (line) flush(); continue }
    if (line && (tokenStart - end > 0.8 || tokenEnd - start > 5 ||
      line.length + word.length >= 42)) flush()
    if (!line) start = tokenStart
    line += (line && !token.join ? ' ' : '') + word
    end = tokenEnd
    if (/[.!?।؟۔]$/u.test(word.trim())) flush()
  }
  if (line) flush()
  return cues.join('\n\n') + (cues.length ? '\n' : '')
}


