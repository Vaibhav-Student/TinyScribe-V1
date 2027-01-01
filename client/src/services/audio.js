export async function decode(file) {
  // Decode directly at the recognizer's sampling rate, then mix channels.
  const context = new OfflineAudioContext(1, 1, 16000)
  const buffer = await context.decodeAudioData(await file.arrayBuffer())
  if (!buffer.length) throw Error('Empty audio')
  const pcm = new Float32Array(buffer.length)
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const channel = buffer.getChannelData(c)
    for (let i = 0; i < pcm.length; i++) pcm[i] += channel[i] / buffer.numberOfChannels
  }
  return pcm
}
