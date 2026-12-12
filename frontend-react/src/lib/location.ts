export interface ShopLocation {
  address: string
  cityArea: string
  lat: number
  lng: number
  deliveryRadiusKm: number
  updatedAt?: string
}

export interface LocationPreset {
  label: string
  cityArea: string
  address: string
  lat: number
  lng: number
}

export const DELIVERY_RADII_KM = [2, 5, 10, 15] as const

export const LOCATION_PRESETS: LocationPreset[] = [
  {
    label: 'Bhubaneswar',
    cityArea: 'Saheed Nagar, Bhubaneswar',
    address: 'Plot 14, Janpath Road, Saheed Nagar',
    lat: 20.2961,
    lng: 85.8245,
  },
  {
    label: 'Cuttack',
    cityArea: 'Badambadi, Cuttack',
    address: 'Link Road, Near Badambadi Bus Stand',
    lat: 20.4539,
    lng: 85.8829,
  },
  {
    label: 'Puri',
    cityArea: 'Grand Road, Puri',
    address: 'Bada Danda, Near Gundicha Temple',
    lat: 19.8135,
    lng: 85.8312,
  },
  {
    label: 'Bengaluru',
    cityArea: 'Indiranagar, Bengaluru',
    address: '100 Feet Road, HAL 2nd Stage',
    lat: 12.9784,
    lng: 77.6408,
  },
  {
    label: 'New Delhi',
    cityArea: 'Lajpat Nagar, New Delhi',
    address: 'Central Market, Block J',
    lat: 28.5677,
    lng: 77.2433,
  },
]

const STORAGE_PREFIX = 'bhashaops_shop_location_'

export function defaultShopLocation(fallbackCityArea?: string): ShopLocation {
  const cleanArea = (fallbackCityArea || '').trim()
  const matched = cleanArea
    ? LOCATION_PRESETS.find((p) => p.cityArea.toLowerCase().includes(cleanArea.toLowerCase().split(',')[0]))
    : undefined

  return {
    address: matched?.address || 'Main Market Road, Near Bus Stand',
    cityArea: cleanArea || matched?.cityArea || 'Saheed Nagar, Bhubaneswar',
    lat: matched?.lat ?? 20.2961,
    lng: matched?.lng ?? 85.8245,
    deliveryRadiusKm: 5,
  }
}

export function loadShopLocation(ownerUserId: string, fallbackCityArea?: string): ShopLocation {
  const key = `${STORAGE_PREFIX}${ownerUserId || 'guest_demo'}`
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return defaultShopLocation(fallbackCityArea)
    const parsed = JSON.parse(raw) as Partial<ShopLocation>
    const lat = typeof parsed.lat === 'number' && Number.isFinite(parsed.lat) ? parsed.lat : 20.2961
    const lng = typeof parsed.lng === 'number' && Number.isFinite(parsed.lng) ? parsed.lng : 85.8245
    const radius =
      typeof parsed.deliveryRadiusKm === 'number' && Number.isFinite(parsed.deliveryRadiusKm)
        ? parsed.deliveryRadiusKm
        : 5
    return {
      address: typeof parsed.address === 'string' ? parsed.address : '',
      cityArea: typeof parsed.cityArea === 'string' && parsed.cityArea.trim()
        ? parsed.cityArea
        : fallbackCityArea || 'Saheed Nagar, Bhubaneswar',
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      deliveryRadiusKm: radius,
      updatedAt: parsed.updatedAt,
    }
  } catch {
    return defaultShopLocation(fallbackCityArea)
  }
}

export function saveShopLocation(ownerUserId: string, loc: ShopLocation): ShopLocation {
  const key = `${STORAGE_PREFIX}${ownerUserId || 'guest_demo'}`
  const normalized: ShopLocation = {
    address: loc.address,
    cityArea: loc.cityArea,
    lat: Number(loc.lat.toFixed(6)),
    lng: Number(loc.lng.toFixed(6)),
    deliveryRadiusKm: loc.deliveryRadiusKm,
    updatedAt: new Date().toISOString(),
  }
  try {
    localStorage.setItem(key, JSON.stringify(normalized))
  } catch {
    /* ignore storage quota errors */
  }
  return normalized
}
