export interface WakeConfig {
  wakePhrase: string
  confirmWord: string
  stopWord: string
}

export const DEFAULT_WAKE_CONFIG: WakeConfig = {
  wakePhrase: 'Hello BhashaOps',
  confirmWord: 'hmm',
  stopWord: 'Bas kar',
}

export const WAKE_PHRASE_PRESETS = [
  'Hello BhashaOps',
  'Jay Jagannath',
  'Jai Jagannath',
  'Namaste',
] as const

export const CONFIRM_WORD_PRESETS = ['hmm', 'haan', 'ok'] as const

export const STOP_WORD_PRESETS = ['Bas kar', 'Stop BhashaOps', 'Ruk jao', 'Bye'] as const

const STORAGE_PREFIX = 'bhashaops_wake_config_'

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function loadWakeConfig(ownerUserId: string): WakeConfig {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${ownerUserId || 'guest_demo'}`)
    if (!raw) return { ...DEFAULT_WAKE_CONFIG }
    const parsed = JSON.parse(raw) as Partial<WakeConfig>
    const wakePhrase =
      typeof parsed.wakePhrase === 'string' && parsed.wakePhrase.trim()
        ? parsed.wakePhrase.trim()
        : DEFAULT_WAKE_CONFIG.wakePhrase
    const confirmWord =
      typeof parsed.confirmWord === 'string' && parsed.confirmWord.trim()
        ? parsed.confirmWord.trim()
        : DEFAULT_WAKE_CONFIG.confirmWord
    const stopWord =
      typeof parsed.stopWord === 'string' && parsed.stopWord.trim()
        ? parsed.stopWord.trim()
        : DEFAULT_WAKE_CONFIG.stopWord
    return { wakePhrase, confirmWord, stopWord }
  } catch {
    return { ...DEFAULT_WAKE_CONFIG }
  }
}

export function saveWakeConfig(ownerUserId: string, config: WakeConfig): WakeConfig {
  const normalized: WakeConfig = {
    wakePhrase: config.wakePhrase,
    confirmWord: config.confirmWord,
    stopWord: config.stopWord,
  }
  try {
    localStorage.setItem(
      `${STORAGE_PREFIX}${ownerUserId || 'guest_demo'}`,
      JSON.stringify(normalized),
    )
  } catch {
    /* ignore storage quota errors */
  }
  return normalized
}

export function buildWakeRegex(wakePhrase: string): RegExp {
  const clean = (wakePhrase || DEFAULT_WAKE_CONFIG.wakePhrase).trim().toLowerCase()
  if (/bhasha\s*ops|bhasa\s*ops/.test(clean)) {
    return /\b(hello|helo|halo|hey)\s+(bhasha\s*ops?|bhasa\s*ops?|basha\s*ops?|vasha\s*ops?|bhasha|bhasa)\b/i
  }
  if (/jagann?ath/.test(clean)) {
    return /\b(jay|jai|joy)\s+jagann?ath\b/i
  }
  if (clean === 'namaste') {
    return /\bnamast[ey]\b/i
  }
  const tokens = clean.split(/\s+/).filter(Boolean).map(escapeRegExp)
  if (tokens.length === 0) {
    return /\bhello\s+bhasha\s*ops?\b/i
  }
  return new RegExp(`\\b${tokens.join('\\s+')}\\b`, 'i')
}

export function buildConfirmRegex(confirmWord: string): RegExp {
  const clean = (confirmWord || DEFAULT_WAKE_CONFIG.confirmWord).trim().toLowerCase()
  if (/^(h+m+|hm)$/.test(clean)) {
    return /\b(h+m+|hu+m+|ha+n+|haa+|mm+h*m*)\b/i
  }
  if (/^(ha+n+|ha+)$/.test(clean)) {
    return /\b(ha+n+|haa+|haan)\b/i
  }
  if (/^(ok|okay)$/.test(clean)) {
    return /\b(ok|okay|o\.?k\.?)\b/i
  }
  const tokens = clean.split(/\s+/).filter(Boolean).map(escapeRegExp)
  if (tokens.length === 0) {
    return /\b(h+m+|hu+m+)\b/i
  }
  return new RegExp(`\\b${tokens.join('\\s+')}\\b`, 'i')
}

const COMMON_STOP_VARIANTS =
  'bas\\s*karo?|band\\s*karo?|ruk\\s*jao?|stop\\s+(?:bhasha\\s*ops?|bhasa\\s*ops?|listening|recording)|bye\\s*(?:bhasha\\s*ops?|bhasa\\s*ops?)?'

export function buildStopRegex(stopWord: string): RegExp {
  const clean = (stopWord || DEFAULT_WAKE_CONFIG.stopWord).trim().toLowerCase()
  const tokens = clean.split(/\s+/).filter(Boolean).map(escapeRegExp)
  if (tokens.length === 0) {
    return new RegExp(`\\b(?:${COMMON_STOP_VARIANTS})\\b`, 'i')
  }
  const custom = tokens.join('\\s+')
  return new RegExp(`\\b(?:${custom}|${COMMON_STOP_VARIANTS})\\b`, 'i')
}
