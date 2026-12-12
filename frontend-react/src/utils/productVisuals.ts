export type PresetCategoryKey =
  | 'rice'
  | 'dal'
  | 'oil'
  | 'atta'
  | 'sugar'
  | 'tea'
  | 'milk'
  | 'spices'
  | 'basket'

export type VisualCategoryKey = 'monogram' | PresetCategoryKey

export interface ProductVisualPreset {
  key: PresetCategoryKey
  label: string
  bg: string
  border: string
  accent: string
  svgDataUri: string
}

function toDataUri(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg.replace(/\s+/g, ' ').trim())}`
}

export const PRODUCT_VISUAL_PRESETS: Record<PresetCategoryKey, ProductVisualPreset> = {
  rice: {
    key: 'rice',
    label: 'Basmati Rice',
    bg: '#14191F',
    border: '#27303A',
    accent: '#E2E8F0',
    svgDataUri: toDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
        <rect width="64" height="64" rx="12" fill="#13161B"/>
        <path d="M18 28c0 11 6 18 14 18s14-7 14-18H18Z" fill="#1E293B" stroke="#E2E8F0" stroke-width="2" stroke-linejoin="round"/>
        <path d="M22 28c1.5-5 5-8 10-8s8.5 3 10 8" fill="#F8FAFC"/>
        <ellipse cx="27" cy="24" rx="2" ry="1" transform="rotate(-20 27 24)" fill="#CBD5E1"/>
        <ellipse cx="33" cy="22" rx="2" ry="1" transform="rotate(15 33 22)" fill="#CBD5E1"/>
        <ellipse cx="37" cy="25" rx="2" ry="1" transform="rotate(-10 37 25)" fill="#CBD5E1"/>
        <path d="M24 46h16" stroke="#10B981" stroke-width="2.2" stroke-linecap="round"/>
      </svg>
    `),
  },
  dal: {
    key: 'dal',
    label: 'Toor Dal',
    bg: '#1C1710',
    border: '#362B1A',
    accent: '#FBBF24',
    svgDataUri: toDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
        <rect width="64" height="64" rx="12" fill="#18140E"/>
        <path d="M17 30c0 10 6.5 16 15 16s15-6 15-16H17Z" fill="#292012" stroke="#F59E0B" stroke-width="2" stroke-linejoin="round"/>
        <path d="M20 30c2-5 6.5-7.5 12-7.5s10 2.5 12 7.5" fill="#FBBF24"/>
        <circle cx="26" cy="27" r="1.4" fill="#D97706"/>
        <circle cx="32" cy="25" r="1.4" fill="#D97706"/>
        <circle cx="37" cy="27.5" r="1.4" fill="#D97706"/>
        <path d="M25 46h14" stroke="#F59E0B" stroke-width="2" stroke-linecap="round"/>
      </svg>
    `),
  },
  oil: {
    key: 'oil',
    label: 'Mustard / Cooking Oil',
    bg: '#1B1910',
    border: '#35311B',
    accent: '#FACC15',
    svgDataUri: toDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
        <rect width="64" height="64" rx="12" fill="#17160F"/>
        <rect x="27" y="13" width="10" height="5" rx="1.5" fill="#FACC15"/>
        <path d="M26 18h12l5 8v21a4 4 0 0 1-4 4H25a4 4 0 0 1-4-4V26l5-8Z" fill="#2A2411" stroke="#EAB308" stroke-width="2" stroke-linejoin="round"/>
        <rect x="24" y="30" width="16" height="11" rx="2" fill="#EAB308" fill-opacity="0.22" stroke="#FACC15" stroke-width="1.2"/>
        <path d="M32 32.5c-1.8 2-2.6 3.2-2.6 4.4a2.6 2.6 0 0 0 5.2 0c0-1.2-.8-2.4-2.6-4.4Z" fill="#FACC15"/>
      </svg>
    `),
  },
  atta: {
    key: 'atta',
    label: 'Atta / Flour',
    bg: '#1A1614',
    border: '#332A24',
    accent: '#FDBA74',
    svgDataUri: toDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
        <rect width="64" height="64" rx="12" fill="#161412"/>
        <path d="M22 18h20l-2 5H24l-2-5Z" fill="#9A7B56"/>
        <path d="M24 23h16l4 7v16a4 4 0 0 1-4 4H24a4 4 0 0 1-4-4V30l4-7Z" fill="#29221C" stroke="#D6B084" stroke-width="2" stroke-linejoin="round"/>
        <path d="M32 30v12M32 33l-3-2M32 37l-3-2M32 33l3-2M32 37l3-2" stroke="#FDBA74" stroke-width="1.8" stroke-linecap="round"/>
      </svg>
    `),
  },
  sugar: {
    key: 'sugar',
    label: 'Sugar',
    bg: '#151821',
    border: '#272D3D',
    accent: '#93C5FD',
    svgDataUri: toDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
        <rect width="64" height="64" rx="12" fill="#12151C"/>
        <rect x="19" y="20" width="26" height="28" rx="4" fill="#1E2430" stroke="#93C5FD" stroke-width="2"/>
        <rect x="23" y="15" width="18" height="5" rx="1.5" fill="#60A5FA"/>
        <rect x="25" y="33" width="6" height="6" rx="1" fill="#F8FAFC"/>
        <rect x="33" y="33" width="6" height="6" rx="1" fill="#E2E8F0"/>
        <rect x="29" y="26" width="6" height="6" rx="1" fill="#F1F5F9"/>
      </svg>
    `),
  },
  tea: {
    key: 'tea',
    label: 'Tea / Chai Patti',
    bg: '#111B16',
    border: '#1F352A',
    accent: '#34D399',
    svgDataUri: toDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
        <rect width="64" height="64" rx="12" fill="#101814"/>
        <path d="M19 29h20v10a8 8 0 0 1-8 8h-4a8 8 0 0 1-8-8V29Z" fill="#1A2E24" stroke="#10B981" stroke-width="2" stroke-linejoin="round"/>
        <path d="M39 31h4a4 4 0 0 1 0 8h-4" stroke="#10B981" stroke-width="2" stroke-linecap="round"/>
        <path d="M25 23c0-2 2-3 2-5M32 23c0-2 2-3 2-5" stroke="#6EE7B7" stroke-width="1.8" stroke-linecap="round"/>
        <path d="M17 49h24" stroke="#34D399" stroke-width="1.8" stroke-linecap="round"/>
      </svg>
    `),
  },
  milk: {
    key: 'milk',
    label: 'Milk / Paneer',
    bg: '#121922',
    border: '#243242',
    accent: '#38BDF8',
    svgDataUri: toDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
        <rect width="64" height="64" rx="12" fill="#11171F"/>
        <path d="M24 15h16l3 8v24a3 3 0 0 1-3 3H24a3 3 0 0 1-3-3V23l3-8Z" fill="#1A2533" stroke="#38BDF8" stroke-width="2" stroke-linejoin="round"/>
        <path d="M21 24h22" stroke="#38BDF8" stroke-width="1.6"/>
        <rect x="26" y="30" width="12" height="10" rx="2" fill="#E0F2FE"/>
      </svg>
    `),
  },
  spices: {
    key: 'spices',
    label: 'Spices / Masala',
    bg: '#1F1413',
    border: '#3A211F',
    accent: '#FB7185',
    svgDataUri: toDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
        <rect width="64" height="64" rx="12" fill="#1A1212"/>
        <rect x="22" y="16" width="20" height="5" rx="1.5" fill="#F43F5E"/>
        <rect x="20" y="21" width="24" height="27" rx="5" fill="#2C1719" stroke="#FB7185" stroke-width="2"/>
        <circle cx="32" cy="34" r="5.5" fill="#F59E0B" fill-opacity="0.85"/>
        <circle cx="29" cy="38" r="2.2" fill="#FB7185"/>
        <circle cx="36" cy="37" r="2" fill="#FDE047"/>
      </svg>
    `),
  },
  basket: {
    key: 'basket',
    label: 'Grocery Basket',
    bg: '#141418',
    border: '#27272A',
    accent: '#10B981',
    svgDataUri: toDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
        <rect width="64" height="64" rx="12" fill="#141417"/>
        <path d="M23 27l5-10M41 27l-5-10" stroke="#A1A1AA" stroke-width="2" stroke-linecap="round"/>
        <path d="M15 27h34l-3.5 18a3 3 0 0 1-3 2.5H21.5a3 3 0 0 1-3-2.5L15 27Z" fill="#18181B" stroke="#10B981" stroke-width="2" stroke-linejoin="round"/>
        <path d="M26 33v8M32 33v8M38 33v8" stroke="#52525B" stroke-width="2" stroke-linecap="round"/>
      </svg>
    `),
  },
}

export const PRESET_VISUAL_LIST: ProductVisualPreset[] = Object.values(PRODUCT_VISUAL_PRESETS)

const KEYWORD_RULES: [RegExp, PresetCategoryKey][] = [
  [/\b(basmati|rice|chawal|chaula|arwa|bhat|poha|chuda)\b/i, 'rice'],
  [/\b(dal|dali|toor|arhar|moong|masoor|chana|harada)\b/i, 'dal'],
  [/\b(oil|tel|tela|mustard|sorisa|sarson|sunflower|refine|ghee)\b/i, 'oil'],
  [/\b(atta|aata|ata|flour|maida|besan|suji|wheat)\b/i, 'atta'],
  [/\b(sugar|chini|cheeni|sakara|jaggery|gud)\b/i, 'sugar'],
  [/\b(tea|chai|cha|coffee|patti)\b/i, 'tea'],
  [/\b(milk|doodh|dudh|khira|paneer|curd|dahi|butter)\b/i, 'milk'],
  [/\b(masala|spice|haldi|turmeric|mirch|jeera|dhania|garam|salt|namak|luna)\b/i, 'spices'],
]

export function matchProductVisualKey(name: string, aliases = ''): VisualCategoryKey {
  const combined = `${name} ${aliases}`.toLowerCase()
  for (const [pattern, key] of KEYWORD_RULES) {
    if (pattern.test(combined)) return key
  }
  return 'basket'
}

export function getProductPreset(key?: VisualCategoryKey | string | null): ProductVisualPreset {
  if (key && key !== 'monogram' && key in PRODUCT_VISUAL_PRESETS) {
    return PRODUCT_VISUAL_PRESETS[key as PresetCategoryKey]
  }
  return PRODUCT_VISUAL_PRESETS.basket
}

const VISUAL_STORAGE_PREFIX = 'bhashaops_product_visuals_'

export interface ProductVisualOverride {
  presetKey?: VisualCategoryKey
  imageUrl?: string
}

export function loadProductVisualMap(ownerUserId: string): Record<number, ProductVisualOverride> {
  try {
    const raw = localStorage.getItem(`${VISUAL_STORAGE_PREFIX}${ownerUserId || 'guest_demo'}`)
    if (!raw) return {}
    return JSON.parse(raw) as Record<number, ProductVisualOverride>
  } catch {
    return {}
  }
}

export function saveProductVisualOverride(
  ownerUserId: string,
  productId: number,
  override: ProductVisualOverride,
): Record<number, ProductVisualOverride> {
  const map = loadProductVisualMap(ownerUserId)
  if (!override.imageUrl && !override.presetKey) {
    delete map[productId]
  } else {
    map[productId] = override
  }
  try {
    localStorage.setItem(`${VISUAL_STORAGE_PREFIX}${ownerUserId || 'guest_demo'}`, JSON.stringify(map))
  } catch {
    /* ignore storage quota errors */
  }
  return map
}

export function getProductInitial(name: string): string {
  const clean = (name || '').trim()
  const match = clean.match(/[A-Za-z0-9\u0900-\u097F\u0B00-\u0B7F]/)
  return (match ? match[0] : clean[0] || '?').toUpperCase()
}

export function compressImageFileToDataUrl(file: File, maxDim = 192): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file.'))
      return
    }
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read the selected image file.'))
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : ''
      if (!dataUrl) {
        reject(new Error('Empty image data.'))
        return
      }
      // Small images (< 60 KB) or SVGs can be used directly without canvas re-encoding
      if (file.size < 60_000 || file.type === 'image/svg+xml') {
        resolve(dataUrl)
        return
      }
      const img = new Image()
      img.onerror = () => resolve(dataUrl)
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1))
        const w = Math.max(1, Math.round(img.width * scale))
        const h = Math.max(1, Math.round(img.height * scale))
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve(dataUrl)
          return
        }
        ctx.drawImage(img, 0, 0, w, h)
        try {
          resolve(canvas.toDataURL('image/webp', 0.84))
        } catch {
          resolve(canvas.toDataURL('image/jpeg', 0.84))
        }
      }
      img.src = dataUrl
    }
    reader.readAsDataURL(file)
  })
}

export function resolveProductVisual(
  product: { id: number; name: string; aliases?: string; image_url?: string | null },
  overrides: Record<number, ProductVisualOverride> = {},
): {
  mode: 'image' | 'preset' | 'monogram'
  src: string
  letter: string
  preset: ProductVisualPreset
  isCustomUrl: boolean
} {
  const ov = overrides[product.id]
  const customUrl = (ov?.imageUrl || product.image_url || '').trim()
  const letter = getProductInitial(product.name)
  const matchedKey =
    ov?.presetKey && ov.presetKey !== 'monogram'
      ? ov.presetKey
      : matchProductVisualKey(product.name, product.aliases || '')
  const preset = getProductPreset(matchedKey)

  if (customUrl) {
    return { mode: 'image', src: customUrl, letter, preset, isCustomUrl: true }
  }
  if (ov?.presetKey && ov.presetKey !== 'monogram') {
    return { mode: 'preset', src: preset.svgDataUri, letter, preset, isCustomUrl: false }
  }
  return { mode: 'monogram', src: '', letter, preset, isCustomUrl: false }
}
