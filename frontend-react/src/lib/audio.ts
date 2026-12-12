let shared: AudioContext | null = null

/** Lazily create (and resume) one AudioContext for the whole app. Call from a user gesture. */
export function getAudioContext(): AudioContext {
  if (!shared) {
    const Ctor: typeof AudioContext =
      window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    shared = new Ctor()
  }
  if (shared.state === 'suspended') void shared.resume()
  return shared
}

export const BAR_COUNT = 5

/** Read an AnalyserNode into BAR_COUNT normalized (0..1) equalizer bars plus an overall RMS level. */
export function readAnalyser(analyser: AnalyserNode, freq: Uint8Array<ArrayBuffer>): { bars: number[]; level: number } {
  analyser.getByteFrequencyData(freq)
  const usable = Math.max(BAR_COUNT, Math.floor(freq.length * 0.5))
  const step = Math.max(1, Math.floor(usable / BAR_COUNT))
  const bars: number[] = []
  let sum = 0
  for (let i = 0; i < BAR_COUNT; i++) {
    let acc = 0
    for (let j = 0; j < step; j++) acc += freq[i * step + j] ?? 0
    const v = Math.min(1, (acc / step / 255) * 1.45)
    bars.push(v)
    sum += v * v
  }
  return { bars, level: Math.min(1, Math.sqrt(sum / BAR_COUNT) * 1.6) }
}
