import { useCallback, useEffect, useRef, useState } from 'react'
import { BAR_COUNT, getAudioContext, readAnalyser } from '../lib/audio'
import { blobToWav } from '../lib/wav'

export interface RecordedClip {
  blob: Blob
  filename: string
  durationMs: number
}

const ZERO_BARS = Array.from({ length: BAR_COUNT }, () => 0)

function pickMimeType(): string | undefined {
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4']
  return candidates.find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t))
}

/** Browser mic capture via MediaRecorder with a live AnalyserNode for frequency bars. */
export function useVoiceRecorder() {
  const [isRecording, setIsRecording] = useState(false)
  const [bars, setBars] = useState<number[]>(ZERO_BARS)
  const [level, setLevel] = useState(0)
  const [error, setError] = useState<string | null>(null)

  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const rafRef = useRef<number | null>(null)
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null)
  const startedAtRef = useRef(0)
  const cancelledRef = useRef(false)
  const resolveRef = useRef<((clip: RecordedClip | null) => void) | null>(null)

  const cleanup = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    rafRef.current = null
    sourceRef.current?.disconnect()
    sourceRef.current = null
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    setBars(ZERO_BARS)
    setLevel(0)
  }, [])

  useEffect(() => cleanup, [cleanup])

  const start = useCallback(async () => {
    if (recorderRef.current?.state === 'recording') return
    setError(null)
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone API not available in this browser')
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
      })
      streamRef.current = stream

      const ctx = getAudioContext()
      const source = ctx.createMediaStreamSource(stream)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 256
      analyser.smoothingTimeConstant = 0.75
      source.connect(analyser)
      sourceRef.current = source
      const freq = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount))

      let last = 0
      const tick = (t: number) => {
        if (t - last > 33) {
          const r = readAnalyser(analyser, freq)
          setBars(r.bars)
          setLevel(r.level)
          last = t
        }
        rafRef.current = requestAnimationFrame(tick)
      }
      rafRef.current = requestAnimationFrame(tick)

      const mimeType = pickMimeType()
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      chunksRef.current = []
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data)
      }
      recorder.onstop = async () => {
        const wasCancelled = cancelledRef.current
        cancelledRef.current = false
        const durationMs = performance.now() - startedAtRef.current
        const raw = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' })
        cleanup()
        setIsRecording(false)
        if (wasCancelled) {
          resolveRef.current?.(null)
          resolveRef.current = null
          return
        }
        let clip: RecordedClip | null = null
        if (raw.size > 0 && durationMs > 350) {
          try {
            clip = { blob: await blobToWav(raw, getAudioContext()), filename: 'speech.wav', durationMs }
          } catch {
            const ext = raw.type.includes('ogg') ? 'ogg' : raw.type.includes('mp4') ? 'm4a' : 'webm'
            clip = { blob: raw, filename: `speech.${ext}`, durationMs }
          }
        } else {
          setError('Recording too short — hold or speak a little longer.')
        }
        resolveRef.current?.(clip)
        resolveRef.current = null
      }
      recorderRef.current = recorder
      startedAtRef.current = performance.now()
      recorder.start(250)
      setIsRecording(true)
    } catch (e) {
      cleanup()
      setIsRecording(false)
      const msg = e instanceof Error ? e.message : String(e)
      setError(msg.includes('Permission') || msg.includes('denied') ? 'Microphone permission denied.' : msg)
    }
  }, [cleanup])

  /** Stop recording and resolve with a WAV clip (or null if too short / failed). */
  const stop = useCallback((): Promise<RecordedClip | null> => {
    const rec = recorderRef.current
    if (!rec || rec.state !== 'recording') return Promise.resolve(null)
    return new Promise((resolve) => {
      resolveRef.current = resolve
      rec.stop()
    })
  }, [])

  /** Cancel recording immediately and discard any captured audio without submitting. */
  const cancel = useCallback(() => {
    const rec = recorderRef.current
    if (!rec || rec.state !== 'recording') {
      cleanup()
      setIsRecording(false)
      return
    }
    cancelledRef.current = true
    rec.stop()
  }, [cleanup])

  return { isRecording, bars, level, error, start, stop, cancel, clearError: () => setError(null) }
}
