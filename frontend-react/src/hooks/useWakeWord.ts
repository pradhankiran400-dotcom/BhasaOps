import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getAudioContext } from '../lib/audio'
import { buildConfirmRegex, buildStopRegex, buildWakeRegex } from '../lib/wakeConfig'

export type WakePhase = 'off' | 'listening_wake' | 'awaiting_hmm' | 'paused'

interface SpeechRecognitionAlternativeLike {
  transcript: string
}

interface SpeechRecognitionResultLike {
  isFinal: boolean
  0: SpeechRecognitionAlternativeLike
  length: number
}

interface SpeechRecognitionEventLike {
  resultIndex: number
  results: ArrayLike<SpeechRecognitionResultLike>
}

interface SpeechRecognitionErrorEventLike {
  error: string
}

interface SpeechRecognitionLike {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

function playSoftChime(kind: 'wake' | 'confirm' | 'sleep'): void {
  try {
    const ctx = getAudioContext()
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    if (kind === 'wake') {
      osc.frequency.setValueAtTime(587.33, now)
      osc.frequency.setValueAtTime(880, now + 0.08)
      gain.gain.setValueAtTime(0.001, now)
      gain.gain.exponentialRampToValueAtTime(0.055, now + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.21)
    } else if (kind === 'sleep') {
      osc.frequency.setValueAtTime(659.25, now)
      osc.frequency.setValueAtTime(440, now + 0.09)
      gain.gain.setValueAtTime(0.001, now)
      gain.gain.exponentialRampToValueAtTime(0.045, now + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.23)
    } else {
      osc.frequency.setValueAtTime(1046.5, now)
      gain.gain.setValueAtTime(0.001, now)
      gain.gain.exponentialRampToValueAtTime(0.05, now + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.13)
    }
  } catch {
    /* ignore audio chime errors */
  }
}

interface Options {
  enabled: boolean
  activePage: boolean
  wakePhrase: string
  confirmWord: string
  stopWord: string
  isRecording: boolean
  isSpeaking: boolean
  busy: boolean
  onTriggerRecording: () => void
  onStopConversation: () => void
}

const CONFIRM_WINDOW_MS = 8500

export function useWakeWord({
  enabled,
  activePage,
  wakePhrase,
  confirmWord,
  stopWord,
  isRecording,
  isSpeaking,
  busy,
  onTriggerRecording,
  onStopConversation,
}: Options) {
  const Ctor = getSpeechRecognitionCtor()
  const isSupported = Boolean(Ctor)

  const wakeRegex = useMemo(() => buildWakeRegex(wakePhrase), [wakePhrase])
  const confirmRegex = useMemo(() => buildConfirmRegex(confirmWord), [confirmWord])
  const stopRegex = useMemo(() => buildStopRegex(stopWord), [stopWord])
  const wakeRegexRef = useRef(wakeRegex)
  const confirmRegexRef = useRef(confirmRegex)
  const stopRegexRef = useRef(stopRegex)
  const wakePhraseRef = useRef(wakePhrase)
  const confirmWordRef = useRef(confirmWord)
  const stopWordRef = useRef(stopWord)
  wakeRegexRef.current = wakeRegex
  confirmRegexRef.current = confirmRegex
  stopRegexRef.current = stopRegex
  wakePhraseRef.current = wakePhrase
  confirmWordRef.current = confirmWord
  stopWordRef.current = stopWord

  const [phase, setPhase] = useState<WakePhase>('off')
  const [error, setError] = useState<string | null>(null)
  const [lastHeard, setLastHeard] = useState<string>('')
  const [eventNote, setEventNote] = useState<string | null>(null)
  const [hmmLockedAt, setHmmLockedAt] = useState<number>(0)

  const phaseRef = useRef<WakePhase>('off')
  const recRef = useRef<SpeechRecognitionLike | null>(null)
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const triggerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const wakeMatchEndIndexRef = useRef<number>(0)
  const onTriggerRef = useRef(onTriggerRecording)
  const onStopRef = useRef(onStopConversation)
  onTriggerRef.current = onTriggerRecording
  onStopRef.current = onStopConversation

  const setPhaseSync = useCallback((next: WakePhase) => {
    phaseRef.current = next
    setPhase(next)
  }, [])

  const clearTimers = useCallback(() => {
    if (confirmTimerRef.current) {
      clearTimeout(confirmTimerRef.current)
      confirmTimerRef.current = null
    }
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current)
      restartTimerRef.current = null
    }
    if (triggerTimerRef.current) {
      clearTimeout(triggerTimerRef.current)
      triggerTimerRef.current = null
    }
  }, [])

  const destroyRecognizer = useCallback(() => {
    clearTimers()
    const rec = recRef.current
    recRef.current = null
    if (rec) {
      rec.onresult = null
      rec.onerror = null
      rec.onend = null
      try {
        rec.abort()
      } catch {
        /* ignore */
      }
    }
  }, [clearTimers])

  const shouldListen = enabled && activePage && !isRecording && !isSpeaking && !busy && isSupported

  useEffect(() => {
    if (!enabled || !isSupported) {
      destroyRecognizer()
      if (phaseRef.current !== 'awaiting_hmm') {
        setPhaseSync('off')
      }
      return
    }

    if (!shouldListen) {
      destroyRecognizer()
      setPhaseSync('paused')
      return
    }

    const RecognitionCtor = getSpeechRecognitionCtor()
    if (!RecognitionCtor) return

    let disposed = false

    const startInstance = (isRestart = false) => {
      if (disposed) return
      destroyRecognizer()

      const rec = new RecognitionCtor()
      rec.continuous = true
      rec.interimResults = true
      rec.lang = 'en-IN'
      recRef.current = rec
      wakeMatchEndIndexRef.current = 0
      setPhaseSync('listening_wake')
      if (isRestart) {
        setEventNote('restarted')
      }

      const triggerMicHandoff = () => {
        if (disposed) return
        setLastHeard(confirmWordRef.current)
        setEventNote(`"${confirmWordRef.current}" locked in`)
        setHmmLockedAt(Date.now())
        playSoftChime('confirm')
        destroyRecognizer()
        setPhaseSync('paused')
        triggerTimerRef.current = setTimeout(() => {
          if (!disposed) onTriggerRef.current()
        }, 140)
      }

      const triggerSleepStop = (matchedText: string) => {
        if (disposed) return
        setLastHeard(matchedText)
        setEventNote(`paused ("${stopWordRef.current}")`)
        playSoftChime('sleep')
        destroyRecognizer()
        setPhaseSync('off')
        onStopRef.current()
      }

      rec.onresult = (event: SpeechRecognitionEventLike) => {
        if (disposed) return
        let fullTranscript = ''
        for (let i = 0; i < event.results.length; i++) {
          fullTranscript += ' ' + (event.results[i]?.[0]?.transcript || '')
        }
        const cleaned = fullTranscript.trim()
        if (!cleaned) return

        // Show latest interim/final snippet in the debug pill
        const latestChunk = (event.results[event.results.length - 1]?.[0]?.transcript || cleaned).trim()
        setLastHeard(latestChunk.slice(-48))

        // Check Stop / Sleep word in latest chunk or post-wake segment
        const stopMatch = stopRegexRef.current.exec(latestChunk)
        if (stopMatch) {
          triggerSleepStop(stopMatch[0])
          return
        }

        if (phaseRef.current === 'listening_wake') {
          const match = wakeRegexRef.current.exec(cleaned)
          if (match) {
            wakeMatchEndIndexRef.current = match.index + match[0].length
            setLastHeard(match[0])
            setEventNote('wake detected')
            setPhaseSync('awaiting_hmm')
            playSoftChime('wake')

            if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current)
            confirmTimerRef.current = setTimeout(() => {
              if (!disposed && phaseRef.current === 'awaiting_hmm') {
                setLastHeard('')
                setEventNote('timeout → restarted')
                startInstance(true)
              }
            }, CONFIRM_WINDOW_MS)

            const trailing = cleaned.slice(wakeMatchEndIndexRef.current).trim()
            if (trailing && confirmRegexRef.current.test(trailing)) {
              triggerMicHandoff()
            }
          }
        } else if (phaseRef.current === 'awaiting_hmm') {
          const afterWake = cleaned.slice(wakeMatchEndIndexRef.current).trim()
          if (afterWake && confirmRegexRef.current.test(afterWake)) {
            triggerMicHandoff()
          }
        }
      }

      rec.onerror = (ev: SpeechRecognitionErrorEventLike) => {
        if (disposed) return
        setEventNote(`error: ${ev.error}`)
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          setError('Microphone permission blocked for wake-word listener.')
          destroyRecognizer()
          setPhaseSync('off')
        }
      }

      rec.onend = () => {
        if (disposed || recRef.current !== rec) return
        restartTimerRef.current = setTimeout(() => {
          if (!disposed) startInstance(true)
        }, 280)
      }

      try {
        rec.start()
        setError(null)
      } catch {
        setEventNote('restarted')
        restartTimerRef.current = setTimeout(() => {
          if (!disposed) startInstance(true)
        }, 500)
      }
    }

    startInstance(false)

    return () => {
      disposed = true
      destroyRecognizer()
    }
  }, [enabled, isSupported, shouldListen, destroyRecognizer, setPhaseSync])

  const simulateWake = useCallback(() => {
    if (isRecording || busy) return
    playSoftChime('wake')
    setLastHeard(`${wakePhraseRef.current} (test)`)
    setEventNote('test wake triggered')
    setPhaseSync('awaiting_hmm')
    if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current)
    confirmTimerRef.current = setTimeout(() => {
      if (phaseRef.current === 'awaiting_hmm') {
        setPhaseSync(enabled && isSupported ? 'listening_wake' : 'off')
        setLastHeard('')
        setEventNote('test window ended')
      }
    }, CONFIRM_WINDOW_MS)
  }, [busy, enabled, isRecording, isSupported, setPhaseSync])

  return {
    isSupported,
    phase,
    lastHeard,
    eventNote,
    hmmLockedAt,
    error,
    simulateWake,
    cancelWakeWindow: () => {
      if (confirmTimerRef.current) {
        clearTimeout(confirmTimerRef.current)
        confirmTimerRef.current = null
      }
      if (phaseRef.current === 'awaiting_hmm') {
        setPhaseSync(enabled && isSupported ? 'listening_wake' : 'off')
        setLastHeard('')
        setEventNote(null)
      }
    },
  }
}
