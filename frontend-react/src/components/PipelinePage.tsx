import { motion } from 'framer-motion'
import { ArrowRight, Check, Copy, Menu } from 'lucide-react'
import { useState } from 'react'
import type { ChatResult } from '../lib/api'

export interface PipelineTrace {
  id: string
  source: 'voice' | 'text'
  timestamp: number
  result: ChatResult
}

interface Props {
  traces: PipelineTrace[]
  onGoToChat: () => void
  onOpenMobileMenu: () => void
}

function formatMs(ms: number | null | undefined): string {
  if (ms == null) return '—'
  return `${Math.round(ms)} ms`
}

export function PipelinePage({ traces, onGoToChat, onOpenMobileMenu }: Props) {
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [copied, setCopied] = useState(false)

  const activeTrace = traces[selectedIndex] ?? traces[0] ?? null
  const res = activeTrace?.result ?? null

  const steps = res
    ? [
        {
          step: '01',
          name: 'Gnani STT',
          detail: 'Prisma v3.0 · indic-auto · transliterate',
          latency: activeTrace?.source === 'text' ? 'Skipped (text)' : formatMs(res.stages.stt_ms),
          active: activeTrace?.source === 'voice',
        },
        {
          step: '02',
          name: 'Adaption JSON Parser',
          detail: 'Fine-tuned MSME structured intent extractor',
          latency: formatMs(res.stages.parse_ms),
          active: true,
        },
        {
          step: '03',
          name: 'LangGraph SQLite Tool',
          detail: 'Deterministic order state machine & SQLite write',
          latency: formatMs(res.stages.tool_ms),
          active: true,
        },
        {
          step: '04',
          name: 'Featherless Qwen2.5 + Gnani TTS',
          detail: 'Qwen2.5-72B reply + Timbre v3.0 (Shivani WAV)',
          latency: formatMs(
            res.stages.reply_ms != null || res.stages.tts_ms != null
              ? (res.stages.reply_ms ?? 0) + (res.stages.tts_ms ?? 0)
              : null,
          ),
          active: true,
        },
      ]
    : []

  const formattedJson = res ? JSON.stringify(res.parsed_json, null, 2) : ''

  const handleCopyJson = () => {
    if (!formattedJson) return
    void navigator.clipboard?.writeText(formattedJson)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="flex h-screen flex-1 flex-col bg-[#09090B]">
      {/* Header */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-[#27272A] px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open menu"
            className="flex h-8 w-8 items-center justify-center rounded-md border border-[#27272A] bg-[#111113] text-[#A1A1AA] hover:text-[#FAFAFA] md:hidden"
          >
            <Menu size={16} />
          </button>
          <h1 className="text-[14px] font-semibold text-[#FAFAFA]">Pipeline &amp; Model Proof</h1>
        </div>

        {res && (
          <div className="flex items-center gap-2 font-mono text-[12px] text-[#A1A1AA]">
            <span>End-to-end:</span>
            <span className="rounded border border-[#27272A] bg-[#111113] px-2 py-0.5 text-[var(--accent)]">
              {Math.round(res.latency_ms)} ms
            </span>
          </div>
        )}
      </header>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="mx-auto max-w-5xl space-y-6">
          {/* Fine-Tuned Model Summary Card */}
          <section className="rounded-xl border border-[#27272A] bg-[#111113] p-5">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <div className="text-[11.5px] font-medium uppercase tracking-wider text-[#A1A1AA]">
                  Adaption Fine-Tuned Evaluation
                </div>
                <h2 className="mt-1 text-[15px] font-semibold text-[#FAFAFA]">
                  Odia-Hinglish Vernacular Intent &amp; Slot Extraction
                </h2>
                <p className="mt-1 text-[13px] text-[#A1A1AA]">
                  Strict JSON schema adherence across noisy code-switched MSME voice transcripts.
                </p>
              </div>

              <div className="grid shrink-0 grid-cols-2 gap-3 sm:flex">
                <div className="rounded-lg border border-[#27272A] bg-[#09090B] px-3.5 py-2.5">
                  <div className="text-[11px] text-[#A1A1AA]">Dataset Size</div>
                  <div className="mt-0.5 font-mono text-[15px] font-semibold text-[#FAFAFA]">
                    20,001 rows
                  </div>
                  <div className="text-[11px] text-[#A1A1AA]">augmented vernacular</div>
                </div>

                <div className="rounded-lg border border-[#27272A] bg-[#09090B] px-3.5 py-2.5">
                  <div className="text-[11px] text-[#A1A1AA]">Schema Win Rate</div>
                  <div className="mt-0.5 flex items-baseline gap-1.5 font-mono text-[15px] font-semibold">
                    <span className="text-[#A1A1AA] line-through">12%</span>
                    <span className="text-[#A1A1AA]">→</span>
                    <span className="text-[var(--accent)]">89%</span>
                  </div>
                  <div className="text-[11px] text-[var(--accent)]">+77 pts vs base</div>
                </div>
              </div>
            </div>
          </section>

          {/* Latest Execution Trace */}
          {!res ? (
            <motion.section
              initial={{ x: 0 }}
              animate={{ x: [0, -3, 3, -2, 0] }}
              transition={{ duration: 0.45, ease: 'easeInOut' }}
              className="rounded-xl border border-[#27272A] bg-[#111113] p-8 text-center"
            >
              <p className="text-[13.5px] font-medium text-[#FAFAFA]">No execution trace recorded yet</p>
              <p className="mt-1 text-[12.5px] text-[#A1A1AA]">
                Send a voice or text prompt in Voice &amp; Chat to inspect the 4-stage execution trace and extracted JSON.
              </p>
              <button
                type="button"
                onClick={onGoToChat}
                className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#27272A] bg-[#18181B] px-3.5 py-2 text-[12.5px] font-medium text-[#FAFAFA] transition-colors duration-150 hover:border-[#3F3F46]"
              >
                <span>Open Voice &amp; Chat</span>
                <ArrowRight size={13} />
              </button>
            </motion.section>
          ) : (
            <>
              {traces.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-[11.5px] text-[#A1A1AA]">Recent requests:</span>
                  {traces.map((t, idx) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedIndex(idx)}
                      className={`cursor-pointer rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors duration-150 ${
                        idx === selectedIndex
                          ? 'border-[rgba(var(--accent-rgb),0.5)] bg-[#18181B] text-[#FAFAFA]'
                          : 'border-[#27272A] bg-[#111113] text-[#A1A1AA] hover:text-[#FAFAFA]'
                      }`}
                    >
                      {t.source === 'voice' ? 'Voice' : 'Text'} · {t.result.transcript.slice(0, 26)}
                      {t.result.transcript.length > 26 ? '…' : ''}
                    </button>
                  ))}
                </div>
              )}

              {/* 4-Step Execution Trace */}
              <section className="space-y-3">
                <h3 className="text-[12px] font-medium uppercase tracking-wider text-[#A1A1AA]">
                  4-Stage Execution Trace
                </h3>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {steps.map((s) => (
                    <div
                      key={s.step}
                      className="flex flex-col justify-between rounded-xl border border-[#27272A] bg-[#111113] p-4"
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[11px] text-[#A1A1AA]">STEP {s.step}</span>
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              s.active ? 'bg-[var(--accent)]' : 'bg-[#27272A]'
                            }`}
                          />
                        </div>
                        <div className="mt-2 text-[13.5px] font-semibold text-[#FAFAFA]">{s.name}</div>
                        <div className="mt-1 text-[12px] leading-snug text-[#A1A1AA]">{s.detail}</div>
                      </div>
                      <div className="mt-4 border-t border-[#27272A] pt-2.5 font-mono text-[12px] text-[#FAFAFA]">
                        {s.latency}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Transcript + Extracted JSON Payload */}
              <section className="grid gap-4 lg:grid-cols-2">
                <div className="space-y-4 rounded-xl border border-[#27272A] bg-[#111113] p-5">
                  <div>
                    <div className="text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]">
                      {activeTrace?.source === 'voice' ? 'Gnani Transliterated Transcript' : 'Input Prompt'}
                    </div>
                    <div className="mt-2 rounded-lg border border-[#27272A] bg-[#09090B] p-3 font-mono text-[12.5px] text-[#FAFAFA]">
                      {res.transcript}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <span className="rounded-md border border-[#27272A] bg-[#18181B] px-2.5 py-1 font-mono text-[11px] text-[#FAFAFA]">
                      language: {res.detected_language ?? 'auto'}
                    </span>
                    <span className="rounded-md border border-[#27272A] bg-[#18181B] px-2.5 py-1 font-mono text-[11px] text-[#FAFAFA]">
                      source: {activeTrace?.source}
                    </span>
                    <span className="rounded-md border border-[#27272A] bg-[#18181B] px-2.5 py-1 font-mono text-[11px] text-[var(--accent)]">
                      tts: {res.audio_base64 ? '48kHz WAV' : res.tts_error ? 'fallback' : 'disabled'}
                    </span>
                  </div>

                  <div>
                    <div className="text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]">
                      SQLite Tool Output
                    </div>
                    <div className="mt-2 rounded-lg border border-[#27272A] bg-[#09090B] p-3 font-mono text-[12px] text-[#A1A1AA]">
                      {res.db_action_status}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col rounded-xl border border-[#27272A] bg-[#111113] p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]">
                      Extracted JSON Payload
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyJson}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#27272A] bg-[#18181B] px-2 py-1 text-[11px] text-[#A1A1AA] transition-colors duration-150 hover:text-[#FAFAFA]"
                    >
                      {copied ? <Check size={12} className="text-[var(--accent)]" /> : <Copy size={12} />}
                      <span>{copied ? 'Copied' : 'Copy JSON'}</span>
                    </button>
                  </div>

                  <pre className="mt-2 flex-1 overflow-auto rounded-lg border border-[#27272A] bg-[#09090B] p-3.5 font-mono text-[12px] leading-relaxed text-[#FAFAFA]">
                    {formattedJson}
                  </pre>
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
