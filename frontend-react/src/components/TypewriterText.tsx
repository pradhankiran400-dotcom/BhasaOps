import { useEffect, useRef, useState } from 'react'

interface Props {
  text: string
  speedMs?: number
  startDelayMs?: number
  className?: string
  showCursor?: boolean
  onComplete?: () => void
}

/** Smooth typewriter text reveal with zero layout shift and automatic timer cleanup. */
export function TypewriterText({
  text,
  speedMs = 22,
  startDelayMs = 0,
  className = '',
  showCursor = true,
  onComplete,
}: Props) {
  const [visibleCount, setVisibleCount] = useState(0)
  const [done, setDone] = useState(false)
  const onCompleteRef = useRef(onComplete)
  onCompleteRef.current = onComplete

  useEffect(() => {
    const target = text || ''
    if (!target) {
      setVisibleCount(0)
      setDone(true)
      onCompleteRef.current?.()
      return
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    if (reducedMotion || speedMs <= 0) {
      setVisibleCount(target.length)
      setDone(true)
      onCompleteRef.current?.()
      return
    }

    setVisibleCount(0)
    setDone(false)

    let intervalId: ReturnType<typeof setInterval> | null = null
    let cancelled = false

    const startTimeoutId = setTimeout(() => {
      if (cancelled) return
      let idx = 0
      intervalId = setInterval(() => {
        if (cancelled) return
        idx += 1
        setVisibleCount(idx)
        if (idx >= target.length) {
          if (intervalId) clearInterval(intervalId)
          intervalId = null
          setDone(true)
          onCompleteRef.current?.()
        }
      }, speedMs)
    }, Math.max(0, startDelayMs))

    return () => {
      cancelled = true
      clearTimeout(startTimeoutId)
      if (intervalId) clearInterval(intervalId)
    }
  }, [text, speedMs, startDelayMs])

  const shown = text.slice(0, visibleCount)

  return (
    <span className={`relative inline-block align-top ${className}`}>
      {/* Invisible full-text sizer prevents any layout shift during typing */}
      <span aria-hidden className="invisible select-none">
        {text}
      </span>
      <span className="absolute inset-0">
        {shown}
        {showCursor && !done && (
          <span
            aria-hidden
            className="ml-0.5 inline-block h-[0.95em] w-[2px] translate-y-[1px] animate-pulse bg-[var(--accent)] align-middle"
          />
        )}
      </span>
    </span>
  )
}
