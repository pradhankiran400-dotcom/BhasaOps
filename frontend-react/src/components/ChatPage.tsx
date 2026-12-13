import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowRight,
  ArrowUp,
  Ear,
  Loader2,
  MapPin,
  Menu,
  Mic,
  Package,
  Square,
  UserCheck,
  Volume2,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { WakePhase } from '../hooks/useWakeWord'
import type { ChatResult, Customer, Product } from '../lib/api'
import type { ShopLocation } from '../lib/location'
import type { ProductVisualOverride } from '../utils/productVisuals'
import { ProductThumb } from './ProductThumb'
import { TypewriterText } from './TypewriterText'

export interface ChatMessage {
  id: string
  source: 'voice' | 'text'
  userText: string
  result: ChatResult | null
  error?: string
  createdAt: number
}

export interface OrderActionBadge {
  orderId: string
  status: string
}

const PROMPT_SUGGESTIONS = [
  'Bhai mora order #1042 cancel karidia',
  'Order #1041 ka delivery status kya hai?',
  'Naya order book karo 2 bag Basmati rice',
]

export function extractOrderBadge(result: ChatResult | null): OrderActionBadge | null {
  if (!result) return null
  const msg = result.db_action_status || ''
  if (/not found/i.test(msg) || /cannot place order/i.test(msg)) return null

  const created = msg.match(/New order #(\d+) created/i)
  if (created) return { orderId: created[1], status: 'Confirmed' }

  const cancelled = msg.match(/Order #(\d+) has been cancelled/i)
  if (cancelled) return { orderId: cancelled[1], status: 'Cancelled' }

  const refund = msg.match(/Refund initiated for Order #(\d+)/i)
  if (refund) return { orderId: refund[1], status: 'Refund Initiated' }

  const checked = msg.match(/Order #(\d+).*currently '([^']+)'/i)
  if (checked) return { orderId: checked[1], status: checked[2] }

  if (result.parsed_json?.order_id && result.parsed_json.intent && result.parsed_json.intent !== 'unknown') {
    return {
      orderId: String(result.parsed_json.order_id),
      status: result.parsed_json.intent.replace('_', ' '),
    }
  }
  return null
}

interface Props {
  messages: ChatMessage[]
  customers: Customer[]
  products: Product[]
  visualOverrides?: Record<number, ProductVisualOverride>
  shopLocation: ShopLocation
  selectedCustomer: Customer | null
  onSelectCustomer: (customer: Customer | null) => void
  busy: boolean
  apiOnline: boolean | null
  autoSpeak: boolean
  onToggleAutoSpeak: () => void
  handsFreeEnabled: boolean
  wakeSupported: boolean
  wakePhase: WakePhase
  wakePhrase: string
  confirmWord: string
  stopWord: string
  sleepPaused: boolean
  wakeLastHeard: string
  wakeEventNote: string | null
  hmmLockedAt: number
  onToggleHandsFree: () => void
  onTestWake: () => void
  onCancelWakeWindow: () => void
  isRecording: boolean
  eqBars: number[]
  onToggleMic: () => void
  onSendText: (text: string) => void
  playingKey: string | null
  onReplayAudio: (b64: string, key: string) => void
  onViewOrder: (orderId: string) => void
  onOpenLocationSettings: () => void
  onOpenMobileMenu: () => void
}

export function ChatPage({
  messages,
  customers,
  products,
  visualOverrides = {},
  shopLocation,
  selectedCustomer,
  onSelectCustomer,
  busy,
  apiOnline,
  autoSpeak,
  onToggleAutoSpeak,
  handsFreeEnabled,
  wakeSupported,
  wakePhase,
  wakePhrase,
  confirmWord,
  stopWord,
  sleepPaused,
  wakeLastHeard,
  wakeEventNote,
  hmmLockedAt,
  onToggleHandsFree,
  onTestWake,
  onCancelWakeWindow,
  isRecording,
  eqBars,
  onToggleMic,
  onSendText,
  playingKey,
  onReplayAudio,
  onViewOrder,
  onOpenLocationSettings,
  onOpenMobileMenu,
}: Props) {
  const [input, setInput] = useState('')
  const [recordSeconds, setRecordSeconds] = useState(0)
  const bottomRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const typedMsgIdsRef = useRef<Set<string>>(new Set())

  const availableProducts = products.filter((p) => p.is_available && p.stock_qty > 0)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, busy])

  useEffect(() => {
    if (!selectedCustomer) return
    setInput((prev) => {
      if (prev.trim() && prev.includes(selectedCustomer.name)) return prev
      return `Naya order book karo ${selectedCustomer.name} ke naam se: `
    })
    inputRef.current?.focus()
  }, [selectedCustomer])

  useEffect(() => {
    if (!isRecording) {
      setRecordSeconds(0)
      return
    }
    const id = setInterval(() => setRecordSeconds((s) => s + 1), 1000)
    return () => clearInterval(id)
  }, [isRecording])

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    const trimmed = input.trim()
    if (!trimmed || busy || isRecording) return
    onSendText(trimmed)
    setInput('')
  }

  const insertProductChip = (prod: Product) => {
    setInput((prev) => {
      const base = prev.trim()
      if (!base) {
        return selectedCustomer
          ? `Naya order book karo ${selectedCustomer.name} ke naam se: 1 ${prod.unit} ${prod.name}`
          : `Naya order book karo 1 ${prod.unit} ${prod.name}`
      }
      const sep = base.endsWith(':') ? ' ' : ', '
      return `${base}${sep}1 ${prod.unit} ${prod.name}`
    })
    inputRef.current?.focus()
  }

  return (
    <div className="flex h-screen flex-1 flex-col bg-[#09090B]">
      {/* Top Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#27272A] bg-[#09090B] px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open menu"
            className="flex h-8 w-8 items-center justify-center rounded-md border border-[#27272A] bg-[#111113] text-[#A1A1AA] hover:text-[#FAFAFA] md:hidden"
          >
            <Menu size={16} />
          </button>
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                apiOnline
                  ? 'bg-[var(--accent)]'
                  : apiOnline === false
                    ? 'bg-red-500'
                    : 'bg-[#A1A1AA]'
              }`}
            />
            <span className="text-[13px] font-medium text-[#FAFAFA]">
              {apiOnline === false ? 'Backend Offline (:8000)' : 'Connected to SQLite'}
            </span>
          </div>
          {shopLocation.cityArea && (
            <button
              type="button"
              onClick={onOpenLocationSettings}
              title="Edit Shop Location & Map in Settings"
              className="hidden cursor-pointer items-center gap-1 rounded-md border border-[#27272A] bg-[#111113] px-2 py-0.5 text-[11px] text-[#A1A1AA] transition-colors duration-150 hover:border-[#3F3F46] hover:text-[#FAFAFA] md:inline-flex"
            >
              <MapPin size={11} className="text-[var(--accent)]" />
              <span className="max-w-[160px] truncate">{shopLocation.cityArea}</span>
              <span className="font-mono text-[10px] text-[#A1A1AA]/80">
                · {shopLocation.deliveryRadiusKm}km
              </span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-3 sm:gap-4">
          {/* Hands-Free Wake Word ("Hello BhashaOps" -> "hmm") Toggle */}
          <button
            type="button"
            onClick={onToggleHandsFree}
            disabled={!wakeSupported}
            title={
              !wakeSupported
                ? 'Browser does not support Web Speech API wake word'
                : handsFreeEnabled
                  ? `Hands-Free active: say "${wakePhrase}" → "${confirmWord}"`
                  : `Enable Hands-Free wake word ("${wakePhrase}" → "${confirmWord}")`
            }
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[12px] font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45 ${
              wakePhase === 'awaiting_hmm'
                ? 'border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.16)] text-[var(--accent)]'
                : handsFreeEnabled
                  ? 'border-[rgba(var(--accent-rgb),0.4)] bg-[rgba(var(--accent-rgb),0.1)] text-[var(--accent)]'
                  : 'border-[#27272A] bg-[#111113] text-[#A1A1AA] hover:text-[#FAFAFA]'
            }`}
          >
            <span className="relative flex h-2 w-2 items-center justify-center">
              {handsFreeEnabled && (
                <motion.span
                  animate={{ scale: [1, 1.8, 1], opacity: [0.75, 0.15, 0.75] }}
                  transition={{
                    duration: wakePhase === 'awaiting_hmm' ? 0.9 : 2.0,
                    repeat: Infinity,
                    ease: 'easeInOut',
                  }}
                  className="absolute inset-0 rounded-full bg-[var(--accent)]"
                />
              )}
              <span
                className={`relative h-1.5 w-1.5 rounded-full ${
                  handsFreeEnabled ? 'bg-[var(--accent)]' : 'bg-[#A1A1AA]'
                }`}
              />
            </span>
            <motion.span
              key={wakePhase === 'awaiting_hmm' ? 'ear-perk' : 'ear-idle'}
              animate={
                wakePhase === 'awaiting_hmm'
                  ? { rotate: [0, -10, 10, -5, 0], y: [0, -2, 0] }
                  : { rotate: 0, y: 0 }
              }
              transition={{ duration: 0.42, ease: 'easeOut' }}
              className="inline-flex"
            >
              <Ear size={13} />
            </motion.span>
            <span className="hidden sm:inline">
              {wakePhase === 'awaiting_hmm'
                ? `Say "${confirmWord}"…`
                : handsFreeEnabled
                  ? 'Hands-Free On'
                  : 'Hands-Free'}
            </span>
          </button>

          {/* Auto-Speak Reply toggle switch */}
          <label className="flex cursor-pointer items-center gap-2 select-none">
            <span className="hidden text-[12.5px] text-[#A1A1AA] sm:inline">Auto-Speak</span>
            <button
              type="button"
              role="switch"
              aria-checked={autoSpeak}
              onClick={onToggleAutoSpeak}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-150 ${
                autoSpeak
                  ? 'border-[var(--accent)] bg-[var(--accent)]'
                  : 'border-[#27272A] bg-[#18181B]'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 rounded-full bg-[#FAFAFA] transition-transform duration-150 ${
                  autoSpeak ? 'translate-x-[17px]' : 'translate-x-[2px]'
                }`}
              />
            </button>
          </label>
        </div>
      </header>

      {/* Compact Wake-Word Live Debug Strip + Test Wake Button */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#27272A] bg-[#111113]/70 px-4 py-1.5 text-[11px] sm:px-6">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 font-mono text-[#FAFAFA]">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isRecording
                  ? 'bg-red-400'
                  : wakePhase === 'awaiting_hmm' || wakePhase === 'listening_wake'
                    ? 'bg-[var(--accent)]'
                    : 'bg-[#A1A1AA]/60'
              }`}
            />
            {isRecording
              ? 'Recording'
              : wakePhase === 'awaiting_hmm'
                ? `Wake Active — say "${confirmWord}"`
                : wakePhase === 'listening_wake'
                  ? `Listening for "${wakePhrase}"…`
                  : wakeSupported
                    ? `Wake Standby ("${wakePhrase}" → "${confirmWord}" · Stop: "${stopWord}")`
                    : 'SpeechRecognition unsupported'}
          </span>

          {sleepPaused && (
            <motion.span
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[10.5px] text-amber-200"
            >
              Conversation paused — say &ldquo;{wakePhrase}&rdquo; anytime
            </motion.span>
          )}

          {wakeLastHeard && (
            <span className="max-w-[240px] truncate rounded border border-[#27272A] bg-[#09090B] px-1.5 py-0.5 font-mono text-[10.5px] text-[#A1A1AA]">
              heard: &ldquo;{wakeLastHeard}&rdquo;
            </span>
          )}

          {wakeEventNote && (
            <span
              className={`rounded border px-1.5 py-0.5 font-mono text-[10.5px] ${
                wakeEventNote.startsWith('error:')
                  ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                  : 'border-[#27272A] bg-[#09090B] text-[#A1A1AA]'
              }`}
            >
              {wakeEventNote}
            </span>
          )}
        </div>

        <motion.button
          type="button"
          whileTap={{ scale: 0.95 }}
          disabled={isRecording || busy}
          onClick={onTestWake}
          className="cursor-pointer rounded border border-[#27272A] bg-[#18181B] px-2 py-0.5 font-mono text-[10.5px] text-[#FAFAFA] transition-colors duration-150 hover:border-[rgba(var(--accent-rgb),0.5)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45"
        >
          Test Wake
        </motion.button>
      </div>

      {/* Scrollable conversation thread */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6">
        <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-between py-6">
          {messages.length === 0 ? (
            <div className="my-auto py-16">
              <div className="inline-flex items-center gap-2 rounded-md border border-[#27272A] bg-[#111113] px-2.5 py-1 font-mono text-[11px] text-[#A1A1AA]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                Odia · Hindi · Hinglish · English
              </div>
              <h1 className="mt-3 text-xl font-semibold tracking-tight text-[#FAFAFA]">
                <TypewriterText text="Store voice & chat operations" speedMs={22} showCursor />
              </h1>
              <p className="mt-1.5 max-w-lg text-[13.5px] leading-relaxed text-[#A1A1AA]">
                Speak or type an order request in any vernacular mix. Spoken items match against your Dukan&apos;s
                Available Saman catalog with live stock and price checks. Enable{' '}
                <span className="text-[#FAFAFA]">Hands-Free</span> to say{' '}
                <code className="font-mono text-[12px] text-[var(--accent)]">&ldquo;{wakePhrase}&rdquo;</code>{' '}
                followed by{' '}
                <code className="font-mono text-[12px] text-[var(--accent)]">&ldquo;{confirmWord}&rdquo;</code> to
                start recording hands-free.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {messages.map((msg, idx) => {
                const badge = extractOrderBadge(msg.result)
                const isPlayingThis = playingKey === msg.id
                const shouldTypeReply =
                  idx === messages.length - 1 &&
                  Boolean(msg.result?.reply) &&
                  !typedMsgIdsRef.current.has(msg.id)
                return (
                  <div key={msg.id} className="space-y-3 transition-opacity duration-150">
                    {/* User message */}
                    <div className="flex justify-end">
                      <div className="max-w-[82%] rounded-xl border border-[#27272A] bg-[#18181B] px-3.5 py-2.5 text-[13.5px] leading-relaxed text-[#FAFAFA]">
                        {msg.source === 'voice' && (
                          <div className="mb-1 flex items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 rounded border border-[#27272A] bg-[#111113] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--accent)]">
                              <Mic size={10} />
                              Voice
                            </span>
                            {msg.result?.detected_language && (
                              <span className="font-mono text-[10px] text-[#A1A1AA]">
                                {msg.result.detected_language}
                              </span>
                            )}
                          </div>
                        )}
                        <div>{msg.userText}</div>
                      </div>
                    </div>

                    {/* Assistant reply */}
                    <div className="flex justify-start">
                      <div className="max-w-[86%] space-y-2 rounded-xl border border-[#27272A] bg-[#111113] px-4 py-3 text-[13.5px] leading-relaxed text-[#FAFAFA]">
                        {msg.error ? (
                          <p className="text-[13px] text-red-400">{msg.error}</p>
                        ) : msg.result ? (
                          <>
                            <p className="text-[#FAFAFA]">
                              {shouldTypeReply ? (
                                <TypewriterText
                                  text={msg.result.reply}
                                  speedMs={14}
                                  showCursor
                                  onComplete={() => {
                                    typedMsgIdsRef.current.add(msg.id)
                                  }}
                                />
                              ) : (
                                msg.result.reply
                              )}
                            </p>

                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              {badge && (
                                <button
                                  type="button"
                                  onClick={() => onViewOrder(badge.orderId)}
                                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#27272A] bg-[#18181B] px-2.5 py-1 text-[11.5px] text-[#FAFAFA] transition-colors duration-150 hover:border-[#3F3F46]"
                                >
                                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                                  <span className="font-mono">Order #{badge.orderId}</span>
                                  <span className="text-[#A1A1AA]">→</span>
                                  <span className="font-medium text-[var(--accent)]">{badge.status}</span>
                                  <span className="text-[#27272A]">·</span>
                                  <span className="inline-flex items-center gap-0.5 text-[#A1A1AA] hover:text-[#FAFAFA]">
                                    View in Orders <ArrowRight size={11} />
                                  </span>
                                </button>
                              )}

                              {msg.result.audio_base64 && (
                                <button
                                  type="button"
                                  onClick={() => onReplayAudio(msg.result!.audio_base64!, msg.id)}
                                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-[11.5px] transition-colors duration-150 ${
                                    isPlayingThis
                                      ? 'border-[rgba(var(--accent-rgb),0.5)] bg-[rgba(var(--accent-rgb),0.1)] text-[var(--accent)]'
                                      : 'border-[#27272A] bg-[#18181B] text-[#A1A1AA] hover:text-[#FAFAFA]'
                                  }`}
                                >
                                  {isPlayingThis ? <Square size={11} /> : <Volume2 size={12} />}
                                  <span>{isPlayingThis ? 'Stop audio' : 'Replay audio'}</span>
                                </button>
                              )}

                              <span className="font-mono text-[11px] text-[#A1A1AA]">
                                {Math.round(msg.result.latency_ms)}ms
                              </span>
                            </div>
                          </>
                        ) : (
                          <div className="flex items-center gap-2 text-[12.5px] text-[#A1A1AA]">
                            <Loader2 size={14} className="animate-spin text-[var(--accent)]" />
                            <span>Processing request…</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
              <div ref={bottomRef} />
            </div>
          )}
        </div>
      </div>

      {/* Bottom Sticky Composer Bar */}
      <div className="shrink-0 border-t border-[#27272A] bg-[#09090B] px-4 py-3.5 sm:px-6">
        <div className="mx-auto w-full max-w-3xl space-y-2.5">
          {/* Wake Word Attention Banner */}
          <AnimatePresence initial={false}>
            {wakePhase === 'awaiting_hmm' && !isRecording && (
              <motion.div
                key="wake-attention-banner"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 6 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                className="flex items-center justify-between rounded-lg border border-[rgba(var(--accent-rgb),0.45)] bg-[rgba(var(--accent-rgb),0.1)] px-3 py-2 text-[12px]"
              >
                <div className="flex items-center gap-2.5">
                  <span className="relative flex h-2.5 w-2.5">
                    <motion.span
                      animate={{ scale: [1, 2.2], opacity: [0.8, 0] }}
                      transition={{ duration: 0.9, repeat: Infinity, ease: 'easeOut' }}
                      className="absolute inset-0 rounded-full bg-[var(--accent)]"
                    />
                    <span className="relative h-2.5 w-2.5 rounded-full bg-[var(--accent)]" />
                  </span>
                  <span className="font-medium text-[#FAFAFA]">
                    Wake word detected —{' '}
                    <span className="text-[var(--accent)]">
                      listening for &ldquo;{confirmWord}&rdquo; to start recording…
                    </span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onCancelWakeWindow}
                  className="cursor-pointer text-[#A1A1AA] hover:text-[#FAFAFA]"
                  aria-label="Dismiss wake state"
                >
                  <X size={13} />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Quick-Select Chips for Saved Regular Customers */}
          {customers.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-[#A1A1AA]">
                <UserCheck size={12} className="text-[var(--accent)]" /> Regulars:
              </span>
              {customers.slice(0, 6).map((c) => {
                const isSelected = selectedCustomer?.id === c.id
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={busy || isRecording}
                    onClick={() => {
                      if (isSelected) {
                        onSelectCustomer(null)
                      } else {
                        onSelectCustomer(c)
                        setInput(`Naya order book karo ${c.name} ke naam se: `)
                        inputRef.current?.focus()
                      }
                    }}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 text-[11.5px] transition-colors duration-150 ${
                      isSelected
                        ? 'border-[rgba(var(--accent-rgb),0.5)] bg-[rgba(var(--accent-rgb),0.12)] text-[var(--accent)]'
                        : 'border-[#27272A] bg-[#111113] text-[#A1A1AA] hover:bg-[#18181B] hover:text-[#FAFAFA]'
                    }`}
                  >
                    <span>{c.name}</span>
                    {isSelected && <X size={11} />}
                  </button>
                )
              })}
            </div>
          )}

          {/* Quick Saman Strip: Compact Horizontal Visual Product Cards */}
          {availableProducts.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#A1A1AA]">
                  <Package size={12} className="text-[var(--accent)]" /> Quick Saman Strip
                </span>
                <span className="font-mono text-[10px] text-[#A1A1AA]/70">Tap to add 1 unit</span>
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {availableProducts.slice(0, 12).map((p) => (
                  <motion.button
                    key={p.id}
                    type="button"
                    disabled={busy || isRecording}
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.96 }}
                    transition={{ type: 'spring', stiffness: 450, damping: 28 }}
                    onClick={() => insertProductChip(p)}
                    className="group flex w-[112px] shrink-0 cursor-pointer flex-col items-start rounded-xl border border-[#27272A] bg-[#111113] p-2 text-left transition-colors duration-150 hover:border-[#3F3F46] hover:bg-[#18181B] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <ProductThumb
                        product={p}
                        visualOverrides={visualOverrides}
                        sizeClass="h-9 w-9"
                      />
                      <span className="rounded border border-[#27272A] bg-[#09090B] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--accent)]">
                        ₹{Math.round(p.price_inr)}
                      </span>
                    </div>
                    <div className="mt-2 w-full truncate text-[11.5px] font-medium text-[#FAFAFA]">
                      {p.name}
                    </div>
                    <div className="font-mono text-[10px] text-[#A1A1AA]">per {p.unit}</div>
                  </motion.button>
                ))}
              </div>
            </div>
          )}

          {/* 3 subtle prompt suggestion pills */}
          <div className="flex flex-wrap gap-1.5">
            {PROMPT_SUGGESTIONS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={busy || isRecording}
                onClick={() => onSendText(prompt)}
                className="cursor-pointer rounded-md border border-[#27272A] bg-[#111113] px-2.5 py-1 text-left text-[11.5px] text-[#A1A1AA] transition-colors duration-150 hover:bg-[#18181B] hover:text-[#FAFAFA] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Input + Sleek Mic Record (Wake Attention + 5-bar live equalizer) + Send */}
          <form
            onSubmit={handleSubmit}
            className={`flex items-center gap-2 rounded-xl border bg-[#111113] px-3 py-1.5 transition-colors duration-150 ${
              wakePhase === 'awaiting_hmm' || isRecording
                ? 'border-[rgba(var(--accent-rgb),0.55)]'
                : 'border-[#27272A] focus-within:border-[#3F3F46]'
            }`}
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={busy || isRecording}
              placeholder={
                isRecording
                  ? 'Recording voice… click stop to transcribe via Gnani STT'
                  : wakePhase === 'awaiting_hmm'
                    ? `Say "${confirmWord}" to begin recording, or type here…`
                    : selectedCustomer
                      ? `Order items for ${selectedCustomer.name}…`
                      : 'Ask in Odia, Hindi, Hinglish, or English…'
              }
              className="min-w-0 flex-1 bg-transparent py-1.5 text-[13.5px] text-[#FAFAFA] placeholder:text-[#A1A1AA]/70 outline-none disabled:opacity-60"
            />

            {/* Mic Record button with Wake Ear-Perk, "Hmm" Lock-In Pop & 5-bar live equalizer */}
            <div className="relative flex items-center">
              {(wakePhase === 'awaiting_hmm' || isRecording) && (
                <motion.span
                  aria-hidden
                  animate={{ scale: [1, 1.18, 1], opacity: [0.55, 0.1, 0.55] }}
                  transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
                  className="pointer-events-none absolute -inset-1 rounded-xl border border-[var(--accent)]"
                />
              )}
              <motion.button
                key={
                  isRecording
                    ? `rec-${hmmLockedAt}`
                    : wakePhase === 'awaiting_hmm'
                      ? 'wake-perk'
                      : 'mic-idle'
                }
                initial={
                  isRecording
                    ? { scale: 0.9 }
                    : wakePhase === 'awaiting_hmm'
                      ? { scale: 0.95, rotate: 0 }
                      : false
                }
                animate={
                  isRecording
                    ? { scale: [0.9, 1.12, 1] }
                    : wakePhase === 'awaiting_hmm'
                      ? { scale: 1, rotate: [0, -10, 10, -5, 0], y: [0, -3, 0] }
                      : { scale: 1, rotate: 0, y: 0 }
                }
                transition={
                  isRecording
                    ? { type: 'spring', stiffness: 500, damping: 22 }
                    : { duration: 0.45, ease: 'easeOut' }
                }
                type="button"
                onClick={onToggleMic}
                disabled={busy}
                title={
                  isRecording
                    ? 'Stop recording and send'
                    : wakePhase === 'awaiting_hmm'
                      ? `Say "${confirmWord}" or click to record`
                      : 'Record voice command'
                }
                aria-label={isRecording ? 'Stop recording' : 'Record voice command'}
                className={`relative flex h-8 cursor-pointer items-center gap-2 rounded-lg border px-2.5 text-[12px] font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 ${
                  isRecording
                    ? 'border-[rgba(var(--accent-rgb),0.6)] bg-[rgba(var(--accent-rgb),0.14)] text-[var(--accent)]'
                    : wakePhase === 'awaiting_hmm'
                      ? 'border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.14)] text-[var(--accent)]'
                      : 'border-[#27272A] bg-[#18181B] text-[#A1A1AA] hover:text-[#FAFAFA]'
                }`}
              >
                {isRecording ? (
                  <>
                    <span className="flex h-3.5 items-end gap-[2px]" aria-hidden>
                      {[0, 1, 2, 3, 4].map((idx) => {
                        const v = eqBars[idx] ?? 0
                        const heightPx = Math.max(3, Math.min(14, Math.round(3 + v * 11)))
                        return (
                          <span
                            key={idx}
                            style={{ height: `${heightPx}px` }}
                            className="w-[2.5px] rounded-full bg-[var(--accent)] transition-[height] duration-75"
                          />
                        )
                      })}
                    </span>
                    <span className="hidden text-[11px] font-medium text-[var(--accent)] sm:inline">
                      {Date.now() - hmmLockedAt < 4000
                        ? `"${confirmWord}" locked in — bolte raho!`
                        : 'Got it, listening…'}
                    </span>
                    <span className="font-mono text-[11px]">
                      0:{String(recordSeconds).padStart(2, '0')}
                    </span>
                    <Square size={10} fill="currentColor" />
                  </>
                ) : wakePhase === 'awaiting_hmm' ? (
                  <>
                    <Mic size={14} />
                    <span className="font-mono text-[11px]">{confirmWord}?</span>
                  </>
                ) : (
                  <Mic size={15} />
                )}
              </motion.button>
            </div>

            {/* Send button */}
            <button
              type="submit"
              disabled={busy || isRecording || !input.trim()}
              aria-label="Send message"
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] transition-opacity duration-150 hover:opacity-90 disabled:cursor-not-allowed disabled:bg-[#18181B] disabled:text-[#A1A1AA]/50"
            >
              <ArrowUp size={15} strokeWidth={2.25} />
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
