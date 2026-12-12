import { AnimatePresence, motion } from 'framer-motion'
import { useEffect } from 'react'

export interface IntroState {
  id: number
  mode: 'boot' | 'login'
  shopName?: string
}

interface Props {
  intro: IntroState | null
  onDismiss: () => void
}

const INTRO_DURATION_MS = 1000

/** Lightweight ~1s BhashaOps emblem & wordmark splash on app reload and post-login. */
export function LogoIntro({ intro, onDismiss }: Props) {
  useEffect(() => {
    if (!intro) return
    const timer = setTimeout(onDismiss, INTRO_DURATION_MS)
    return () => clearTimeout(timer)
  }, [intro, onDismiss])

  return (
    <AnimatePresence>
      {intro && (
        <motion.div
          key={intro.id}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          onClick={onDismiss}
          role="status"
          aria-label="BhashaOps loading"
          className="fixed inset-0 z-[100] flex cursor-pointer items-center justify-center bg-[#09090B]/95 backdrop-blur-sm select-none"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -6 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            className="flex flex-col items-center text-center"
          >
            {/* Emblem with subtle accent ring & waveform pulse */}
            <div className="relative flex h-16 w-16 items-center justify-center">
              <motion.span
                aria-hidden
                initial={{ scale: 0.85, opacity: 0.6 }}
                animate={{ scale: [0.95, 1.38], opacity: [0.55, 0] }}
                transition={{ duration: 0.9, repeat: Infinity, ease: 'easeOut' }}
                className="absolute inset-0 rounded-2xl border border-[var(--accent)]"
              />
              <div
                style={{
                  boxShadow: '0 0 36px -8px rgba(var(--accent-rgb), 0.35)',
                }}
                className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-[#27272A] bg-[#111113]"
              >
                <div className="flex items-baseline">
                  <span className="font-mono text-2xl font-semibold tracking-tight text-[#FAFAFA]">
                    B
                  </span>
                  <span className="ml-0.5 h-2 w-2 rounded-full bg-[var(--accent)]" />
                </div>
              </div>
            </div>

            {/* Wordmark + subtle 5-bar waveform */}
            <div className="mt-4 flex items-center gap-2">
              <span className="text-lg font-semibold tracking-tight text-[#FAFAFA]">
                BhashaOps
              </span>
              <span className="flex h-3.5 items-end gap-[2px]" aria-hidden>
                {[0.45, 0.9, 0.6, 1, 0.5].map((h, i) => (
                  <motion.span
                    key={i}
                    animate={{ scaleY: [0.4, h, 0.4] }}
                    transition={{
                      duration: 0.65,
                      repeat: Infinity,
                      delay: i * 0.08,
                      ease: 'easeInOut',
                    }}
                    style={{ originY: 1 }}
                    className="h-3 w-[2px] rounded-full bg-[var(--accent)]"
                  />
                ))}
              </span>
            </div>

            <motion.p
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.12, duration: 0.22 }}
              className="mt-1.5 text-[12.5px] text-[#A1A1AA]"
            >
              {intro.mode === 'login' && intro.shopName ? (
                <>
                  Welcome to <span className="font-medium text-[#FAFAFA]">{intro.shopName}</span>
                </>
              ) : (
                'Vernacular Voice & Order OS'
              )}
            </motion.p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
