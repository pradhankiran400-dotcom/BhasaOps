import type { ThemeAccent } from './theme'

export const API_BASE: string =
  (
    (import.meta.env.VITE_API_BASE_URL as string | undefined) ??
    (import.meta.env.VITE_API_URL as string | undefined)
  )
    ?.trim()
    .replace(/\/+$/, '') || 'http://127.0.0.1:8000'

export const USER_STORAGE_KEY = 'bhashaops_user'

export type OrderStatus = 'Confirmed' | 'Cancelled' | 'Refund Initiated' | 'Delivered' | 'Out for Delivery' | string

export interface Order {
  order_id: string
  owner_user_id?: string
  customer: string
  items: string
  status: OrderStatus
  amount?: number | string | null
  updated_at?: string | null
}

export interface StageLatencies {
  stt_ms: number | null
  parse_ms: number | null
  tool_ms: number | null
  reply_ms: number | null
  tts_ms: number | null
}

export interface ParsedAction {
  intent?: string
  order_id?: string | null
  items?: { name: string; qty: string }[]
  language?: string
  catalog_matches?: Record<string, unknown>[]
  [key: string]: unknown
}

export interface ChatResult {
  transcript: string
  detected_language: string | null
  parsed_json: ParsedAction
  db_action_status: string
  reply: string
  audio_base64: string | null
  tts_error: string | null
  stages: StageLatencies
  latency_ms: number
}

export interface UserProfile {
  id?: number | null
  user_id?: string
  owner_user_id?: string
  name: string
  owner_name?: string
  email: string
  phone?: string
  shop_name?: string
  shop_type?: string
  location?: string
  picture?: string | null
  auth_mode?: 'google' | 'guest' | 'otp'
  auth_provider?: string
  is_verified?: boolean
  shop_registered?: boolean
  theme_accent?: ThemeAccent | string
  auth_token?: string | null
}

export interface SendOtpResult {
  sent: boolean
  dev_mode: boolean
  dev_otp?: string | null
  email: string
  expires_in_seconds: number
  message: string
}

export interface VerifyOtpResult {
  verified: boolean
  shop_registered: boolean
  user: UserProfile
}

export interface RegisterShopPayload {
  owner_name: string
  shop_name: string
  shop_type: string
  location: string
  phone: string
  email: string
  theme_accent?: string
}

export interface Customer {
  id: number
  owner_user_id?: string
  name: string
  phone: string
  default_address: string
  pending_udhaar: number
  notes: string
  updated_at: string
}

export interface CustomerCreatePayload {
  name: string
  phone: string
  default_address: string
  pending_udhaar: number
  notes: string
}

export interface Product {
  id: number
  owner_user_id: string
  name: string
  aliases: string
  unit: string
  price_inr: number
  stock_qty: number
  is_available: boolean
  image_url?: string | null
  updated_at: string
}

export interface ProductCreatePayload {
  name: string
  aliases: string
  unit: string
  price_inr: number
  stock_qty: number
  is_available: boolean
}

export interface ProductUpdatePayload {
  name?: string
  aliases?: string
  unit?: string
  price_inr?: number
  stock_qty?: number
  is_available?: boolean
}

export interface DashboardSummary {
  today_orders_count: number
  today_revenue: number
  confirmed_count: number
  cancelled_count: number
  refund_count: number
  recent_activity: Order[]
}

export function resolveOwnerUserId(user: UserProfile | null): string {
  if (!user) return 'guest_demo'
  if (user.owner_user_id && user.owner_user_id.trim()) return user.owner_user_id.trim().toLowerCase()
  if (user.user_id && user.user_id.trim()) return user.user_id.trim().toLowerCase()
  if (user.auth_mode === 'guest' || user.email.trim().toLowerCase() === 'guest@bhashaops.in') {
    return 'guest_demo'
  }
  return user.email.trim().toLowerCase()
}

function getAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra || {}) }
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as UserProfile
      headers['X-User-Id'] = resolveOwnerUserId(parsed)
      if (parsed.auth_token) {
        headers['Authorization'] = `Bearer ${parsed.auth_token}`
      }
    }
  } catch {
    /* ignore localStorage parse error */
  }
  return headers
}

const sessionExpiredListeners = new Set<() => void>()

export function subscribeSessionExpired(listener: () => void): () => void {
  sessionExpiredListeners.add(listener)
  return () => sessionExpiredListeners.delete(listener)
}

export function clearStoredAuthToken(): void {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as UserProfile
    if (parsed && parsed.auth_token) {
      delete parsed.auth_token
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(parsed))
    }
  } catch {
    /* ignore storage errors */
  }
}

async function parseOrThrow<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`
    try {
      const body = (await res.json()) as { detail?: unknown }
      if (body?.detail) detail = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail)
    } catch {
      /* non-JSON error body */
    }
    if (res.status === 401) {
      clearStoredAuthToken()
      sessionExpiredListeners.forEach((cb) => cb())
      throw new Error(detail || 'Session expired. Please sign in again.')
    }
    throw new Error(detail)
  }
  return (await res.json()) as T
}

export async function fetchOrders(signal?: AbortSignal): Promise<Order[]> {
  const res = await fetch(`${API_BASE}/orders`, { headers: getAuthHeaders(), signal })
  const data = await parseOrThrow<{ orders: Order[] }>(res)
  return data.orders
}

export async function fetchDashboardSummary(signal?: AbortSignal): Promise<DashboardSummary> {
  const res = await fetch(`${API_BASE}/dashboard/summary`, { headers: getAuthHeaders(), signal })
  return parseOrThrow<DashboardSummary>(res)
}

export async function checkHealth(): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/health`)
    return res.ok
  } catch {
    return false
  }
}

export async function sendTextChat(message: string, speak: boolean): Promise<ChatResult> {
  const res = await fetch(`${API_BASE}/chat`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ message, speak }),
  })
  return parseOrThrow<ChatResult>(res)
}

export async function sendVoiceChat(audio: Blob, filename: string, speak = true): Promise<ChatResult> {
  const form = new FormData()
  form.append('audio', audio, filename)
  const res = await fetch(`${API_BASE}/voice-chat?speak=${speak}`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: form,
  })
  return parseOrThrow<ChatResult>(res)
}

export async function verifyGoogleAuth(payload: {
  credential?: string
  email?: string
  name?: string
  picture?: string | null
}): Promise<UserProfile> {
  const res = await fetch(`${API_BASE}/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return parseOrThrow<UserProfile>(res)
}

export async function sendEmailOtp(email: string): Promise<SendOtpResult> {
  const res = await fetch(`${API_BASE}/auth/send-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  })
  return parseOrThrow<SendOtpResult>(res)
}

export async function verifyEmailOtp(email: string, otp: string): Promise<VerifyOtpResult> {
  const res = await fetch(`${API_BASE}/auth/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, otp }),
  })
  return parseOrThrow<VerifyOtpResult>(res)
}

export async function registerDukan(
  payload: RegisterShopPayload,
): Promise<{ shop_registered: boolean; user: UserProfile }> {
  const res = await fetch(`${API_BASE}/auth/register-shop`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  })
  return parseOrThrow<{ shop_registered: boolean; user: UserProfile }>(res)
}

export async function updateSettingsProfileApi(
  payload: RegisterShopPayload,
): Promise<{ shop_registered: boolean; user: UserProfile }> {
  const res = await fetch(`${API_BASE}/settings/profile`, {
    method: 'PUT',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  })
  return parseOrThrow<{ shop_registered: boolean; user: UserProfile }>(res)
}

export async function persistUserTheme(email: string, theme_accent: ThemeAccent): Promise<void> {
  await fetch(`${API_BASE}/auth/theme`, {
    method: 'PUT',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ email, theme_accent }),
  })
}

export async function fetchCustomers(signal?: AbortSignal): Promise<Customer[]> {
  const res = await fetch(`${API_BASE}/customers`, { headers: getAuthHeaders(), signal })
  const data = await parseOrThrow<{ customers: Customer[] }>(res)
  return data.customers
}

export async function createCustomerApi(payload: CustomerCreatePayload): Promise<Customer> {
  const res = await fetch(`${API_BASE}/customers`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  })
  return parseOrThrow<Customer>(res)
}

export async function deleteCustomerApi(id: number): Promise<void> {
  const res = await fetch(`${API_BASE}/customers/${id}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  })
  await parseOrThrow<{ deleted: boolean }>(res)
}

export async function fetchProducts(signal?: AbortSignal): Promise<Product[]> {
  const res = await fetch(`${API_BASE}/products`, { headers: getAuthHeaders(), signal })
  const data = await parseOrThrow<{ products: Product[] }>(res)
  return data.products
}

export async function createProductApi(payload: ProductCreatePayload): Promise<Product> {
  const res = await fetch(`${API_BASE}/products`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  })
  return parseOrThrow<Product>(res)
}

export async function updateProductApi(id: number, payload: ProductUpdatePayload): Promise<Product> {
  const res = await fetch(`${API_BASE}/products/${id}`, {
    method: 'PATCH',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  })
  return parseOrThrow<Product>(res)
}

export async function deleteProductApi(id: number): Promise<void> {
  const res = await fetch(`${API_BASE}/products/${id}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  })
  await parseOrThrow<{ deleted: boolean }>(res)
}

const UNIT_PRICES_INR: [RegExp, number][] = [
  [/basmati|rice|chawal|chaula/i, 120],
  [/mustard oil|sorisa|sarson/i, 185],
  [/sunflower oil|oil|tela/i, 155],
  [/atta|flour|maida/i, 48],
  [/dal|toor|moong|arhar|dali/i, 165],
  [/sugar|chini/i, 46],
  [/tea|chai|cha/i, 440],
  [/milk|doodh|khira/i, 58],
  [/ghee/i, 620],
]

export function estimateOrderInr(order: Order): number {
  if (typeof order.amount === 'number' && Number.isFinite(order.amount)) {
    return order.amount
  }
  if (typeof order.amount === 'string' && order.amount.trim()) {
    const parsed = Number(order.amount.replace(/[^\d.]/g, ''))
    if (Number.isFinite(parsed) && parsed > 0) return parsed
  }

  let total = 0
  const segments = order.items.split(',').map((s) => s.trim()).filter(Boolean)
  for (const seg of segments) {
    let unitRate = 95
    for (const [pattern, rate] of UNIT_PRICES_INR) {
      if (pattern.test(seg)) {
        unitRate = rate
        break
      }
    }
    const qtyMatch = seg.match(/(\d+(?:\.\d+)?)\s*(kg|g|gm|l|ltr|ml|bag|bags|pkt|pack)?/i)
    let multiplier = 1
    if (qtyMatch) {
      const n = parseFloat(qtyMatch[1])
      const unit = (qtyMatch[2] || '').toLowerCase()
      if (unit === 'g' || unit === 'gm' || unit === 'ml') multiplier = n / 1000
      else if (unit === 'bag' || unit === 'bags') multiplier = n * 5
      else multiplier = n
    }
    total += Math.max(25, Math.round(unitRate * multiplier))
  }

  if (total <= 0) {
    const idNum = parseInt(order.order_id, 10) || 1040
    total = 180 + ((idNum * 73) % 450)
  }
  return total
}

export function formatOrderAmount(order: Order): string {
  return `₹${estimateOrderInr(order).toLocaleString('en-IN')}`
}

export function formatUpdatedTime(iso?: string | null): string {
  if (!iso || iso.startsWith('1970-01-01')) return 'Today · Shift'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return 'Just now'
  const diffSec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000))
  if (diffSec < 15) return 'Just now'
  if (diffSec < 60) return `${diffSec}s ago`
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}
