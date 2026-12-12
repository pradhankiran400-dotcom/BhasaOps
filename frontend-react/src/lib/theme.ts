export type ThemeAccent = 'emerald' | 'blue' | 'violet' | 'amber' | 'rose'

export interface AccentDef {
  id: ThemeAccent
  label: string
  hex: string
  rgb: string
  fgHex: string
}

export const ACCENT_THEMES: AccentDef[] = [
  { id: 'emerald', label: 'Emerald', hex: '#10B981', rgb: '16, 185, 129', fgHex: '#09090B' },
  { id: 'blue', label: 'Blue', hex: '#3B82F6', rgb: '59, 130, 246', fgHex: '#FAFAFA' },
  { id: 'violet', label: 'Violet', hex: '#8B5CF6', rgb: '139, 92, 246', fgHex: '#FAFAFA' },
  { id: 'amber', label: 'Amber', hex: '#F59E0B', rgb: '245, 158, 11', fgHex: '#09090B' },
  { id: 'rose', label: 'Rose', hex: '#F43F5E', rgb: '244, 63, 94', fgHex: '#FAFAFA' },
]

export const THEME_STORAGE_KEY = 'bhashaops_theme_accent'

export function normalizeAccent(raw?: string | null): ThemeAccent {
  const clean = (raw || '').toLowerCase().trim()
  const found = ACCENT_THEMES.find((t) => t.id === clean)
  return found ? found.id : 'emerald'
}

export function loadStoredAccent(): ThemeAccent {
  try {
    return normalizeAccent(localStorage.getItem(THEME_STORAGE_KEY))
  } catch {
    return 'emerald'
  }
}

export function applyThemeAccent(accent: ThemeAccent): void {
  const def = ACCENT_THEMES.find((t) => t.id === accent) ?? ACCENT_THEMES[0]
  const root = document.documentElement
  root.setAttribute('data-accent', def.id)
  root.style.setProperty('--accent', def.hex)
  root.style.setProperty('--accent-rgb', def.rgb)
  root.style.setProperty('--accent-fg', def.fgHex)
  try {
    localStorage.setItem(THEME_STORAGE_KEY, def.id)
  } catch {
    /* ignore storage errors */
  }
}
