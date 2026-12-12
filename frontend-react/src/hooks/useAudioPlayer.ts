import { useCallback, useEffect, useRef, useState } from 'react'
import { base64ToBlob } from '../lib/wav'

/** Lightweight audio player for Gnani TTS WAV clips with per-message active tracking. */
export function useAudioPlayer() {
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [playingKey, setPlayingKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const audioRef = useRef<HTMLAudioElement | null>(null)
  const urlRef = useRef<string | null>(null)

  const stop = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.onended = null
      audioRef.current.onerror = null
      audioRef.current.pause()
      audioRef.current = null
    }
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current)
      urlRef.current = null
    }
    setIsSpeaking(false)
    setPlayingKey(null)
  }, [])

  useEffect(() => stop, [stop])

  const play = useCallback(
    async (b64: string, key = 'latest') => {
      if (playingKey === key && isSpeaking) {
        stop()
        return
      }
      stop()
      setError(null)
      try {
        const url = URL.createObjectURL(base64ToBlob(b64))
        urlRef.current = url
        const audio = new Audio(url)
        audioRef.current = audio

        audio.onended = () => stop()
        audio.onerror = () => {
          setError('Could not play audio clip.')
          stop()
        }
        setPlayingKey(key)
        setIsSpeaking(true)
        await audio.play()
      } catch (e) {
        stop()
        setError(e instanceof Error ? `Playback blocked: ${e.message}` : 'Audio playback failed.')
      }
    },
    [isSpeaking, playingKey, stop],
  )

  return { isSpeaking, playingKey, error, play, stop }
}
