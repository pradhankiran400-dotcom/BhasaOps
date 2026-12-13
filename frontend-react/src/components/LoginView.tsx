import { GoogleLogin, type CredentialResponse } from '@react-oauth/google'
import { AnimatePresence, motion } from 'framer-motion'
import { jwtDecode } from 'jwt-decode'
import { ArrowLeft, ArrowRight, KeyRound, Mail, Store } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import {
  registerDukan,
  sendEmailOtp,
  verifyEmailOtp,
  verifyGoogleAuth,
  type UserProfile,
} from '../lib/api'
import { TypewriterText } from './TypewriterText'

interface GoogleJwtPayload {
  name?: string
  email?: string
  picture?: string
}

const SHOP_TYPES = [
  'Kirana & General Store',
  'Grocery & Supermarket',
  'Medical & Pharmacy',
  'Sweet, Dairy & Bakery',
  'Hardware & Electricals',
  'Wholesale / Mandi Trader',
]

const HAS_GOOGLE_CLIENT_ID = Boolean((import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim())

interface Props {
  initialPendingUser?: UserProfile | null
  onComplete: (user: UserProfile) => void
  onCancelOnboarding?: () => void
}

export function LoginView({ initialPendingUser = null, onComplete, onCancelOnboarding }: Props) {
  const [pendingUser, setPendingUser] = useState<UserProfile | null>(initialPendingUser)

  // Email OTP state
  const [email, setEmail] = useState('')
  const [otpSent, setOtpSent] = useState(false)
  const [otpCode, setOtpCode] = useState('')
  const [devOtp, setDevOtp] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Dukan registration form state
  const [ownerName, setOwnerName] = useState(initialPendingUser?.owner_name || initialPendingUser?.name || '')
  const [shopName, setShopName] = useState(initialPendingUser?.shop_name || '')
  const [shopType, setShopType] = useState(initialPendingUser?.shop_type || SHOP_TYPES[0])
  const [location, setLocation] = useState(initialPendingUser?.location || '')
  const [phone, setPhone] = useState(initialPendingUser?.phone || '')

  const routeAfterAuth = (profile: UserProfile) => {
    const hasShop = Boolean(profile.shop_registered || (profile.shop_name && profile.shop_name.trim()))
    if (hasShop) {
      onComplete({ ...profile, shop_registered: true })
      return
    }
    setPendingUser(profile)
    setOwnerName(profile.owner_name || profile.name || profile.email.split('@')[0])
    setShopName(profile.shop_name || '')
    setShopType(profile.shop_type || SHOP_TYPES[0])
    setLocation(profile.location || '')
    setPhone(profile.phone || '')
    setError(null)
  }

  const handleSendOtp = async (e?: FormEvent) => {
    e?.preventDefault()
    const target = email.trim().toLowerCase()
    if (!target) {
      setError('Enter your email address to receive a 6-digit OTP.')
      return
    }
    setError(null)
    setStatusMsg(null)
    setBusy(true)
    try {
      const res = await sendEmailOtp(target)
      setEmail(res.email)
      setOtpSent(true)
      setOtpCode('')
      setDevOtp(res.dev_mode && res.dev_otp ? res.dev_otp : null)
      setStatusMsg(res.message)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault()
    const cleanOtp = otpCode.trim()
    if (cleanOtp.length !== 6) {
      setError('Enter the 6-digit verification code.')
      return
    }
    setError(null)
    setBusy(true)
    try {
      const res = await verifyEmailOtp(email, cleanOtp)
      routeAfterAuth(res.user)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const handleGoogleSuccess = async (res: CredentialResponse) => {
    setError(null)
    if (!res.credential) {
      setError('Google sign-in did not return a credential.')
      return
    }
    setBusy(true)
    try {
      const decoded = jwtDecode<GoogleJwtPayload>(res.credential)
      const fallbackProfile: UserProfile = {
        name: decoded.name || decoded.email?.split('@')[0] || 'Store Operator',
        owner_name: decoded.name || decoded.email?.split('@')[0] || 'Store Operator',
        email: decoded.email || 'operator@bhashaops.in',
        picture: decoded.picture ?? null,
        auth_mode: 'google',
        shop_registered: false,
      }
      try {
        const verified = await verifyGoogleAuth({ credential: res.credential })
        routeAfterAuth({
          ...fallbackProfile,
          ...verified,
          picture: verified.picture ?? fallbackProfile.picture,
        })
      } catch {
        routeAfterAuth(fallbackProfile)
      }
    } catch {
      setError('Could not verify Google credential.')
    } finally {
      setBusy(false)
    }
  }

  const handleGuestDemo = async () => {
    setError(null)
    setBusy(true)
    const guestFallback: UserProfile = {
      name: 'Kiran Sahu',
      owner_name: 'Kiran Sahu',
      email: 'guest@bhashaops.in',
      picture: null,
      auth_mode: 'guest',
      shop_registered: false,
    }
    try {
      const profile = await verifyGoogleAuth({
        name: guestFallback.name,
        email: guestFallback.email,
      })
      routeAfterAuth(profile)
    } catch {
      routeAfterAuth(guestFallback)
    } finally {
      setBusy(false)
    }
  }

  const handleRegisterDukan = async (e: FormEvent) => {
    e.preventDefault()
    if (!pendingUser) return
    if (!ownerName.trim() || !shopName.trim()) {
      setError('Owner name and Dukan name are required.')
      return
    }
    setError(null)
    setBusy(true)
    const payload = {
      owner_name: ownerName.trim(),
      shop_name: shopName.trim(),
      shop_type: shopType,
      location: location.trim() || 'Bhubaneswar, Odisha',
      phone: phone.trim(),
      email: pendingUser.email,
      theme_accent: pendingUser.theme_accent || 'emerald',
    }
    try {
      const saved = await registerDukan(payload)
      onComplete({
        ...pendingUser,
        ...saved.user,
        picture: saved.user.picture ?? pendingUser.picture,
        shop_registered: true,
      })
    } catch {
      // Offline / demo fallback so user can still enter the app cleanly
      onComplete({
        ...pendingUser,
        ...payload,
        name: payload.owner_name,
        is_verified: true,
        shop_registered: true,
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#09090B] px-4 py-8">
      <AnimatePresence mode="wait" initial={false}>
        {pendingUser ? (
          <motion.div
            key="register-dukan"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="w-full max-w-md rounded-xl border border-[#27272A] bg-[#111113] p-6"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-7 w-7 items-center justify-center rounded-md border border-[#27272A] bg-[#18181B] text-[var(--accent)]">
                  <Store size={14} />
                </div>
                <div>
                  <h1 className="text-[15px] font-semibold tracking-tight text-[#FAFAFA]">
                    Register Your Dukan
                  </h1>
                  <p className="text-[12px] text-[#A1A1AA]">Set up your store details to open your workspace</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingUser(null)
                  onCancelOnboarding?.()
                }}
                className="inline-flex cursor-pointer items-center gap-1 text-[12px] text-[#A1A1AA] hover:text-[#FAFAFA]"
              >
                <ArrowLeft size={13} /> Back
              </button>
            </div>

            <form onSubmit={(e) => void handleRegisterDukan(e)} className="mt-5 space-y-3.5">
              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11.5px] font-medium text-[#A1A1AA]">Owner Name *</label>
                  <input
                    type="text"
                    required
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="e.g. Ramesh Sahu"
                    className="w-full rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-2 text-[13px] text-[#FAFAFA] placeholder:text-[#A1A1AA]/60 outline-none focus:border-[#3F3F46]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11.5px] font-medium text-[#A1A1AA]">Phone Number</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98610 00000"
                    className="w-full rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-2 text-[13px] text-[#FAFAFA] placeholder:text-[#A1A1AA]/60 outline-none focus:border-[#3F3F46]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11.5px] font-medium text-[#A1A1AA]">Dukan / Shop Name *</label>
                <input
                  type="text"
                  required
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  placeholder="e.g. Maa Tarini Kirana & General Store"
                  className="w-full rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-2 text-[13px] text-[#FAFAFA] placeholder:text-[#A1A1AA]/60 outline-none focus:border-[#3F3F46]"
                />
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11.5px] font-medium text-[#A1A1AA]">Shop Category</label>
                  <select
                    value={shopType}
                    onChange={(e) => setShopType(e.target.value)}
                    className="w-full rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-2 text-[13px] text-[#FAFAFA] outline-none focus:border-[#3F3F46]"
                  >
                    {SHOP_TYPES.map((t) => (
                      <option key={t} value={t} className="bg-[#111113]">
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[11.5px] font-medium text-[#A1A1AA]">City / Market Location</label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g. Saheed Nagar, Bhubaneswar"
                    className="w-full rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-2 text-[13px] text-[#FAFAFA] placeholder:text-[#A1A1AA]/60 outline-none focus:border-[#3F3F46]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11.5px] font-medium text-[#A1A1AA]">Verified Email</label>
                <input
                  type="email"
                  value={pendingUser.email}
                  disabled
                  className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 font-mono text-[12.5px] text-[#A1A1AA] outline-none"
                />
              </div>

              {error && (
                <p className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-[13px] font-semibold text-[var(--accent-fg)] transition-opacity duration-150 hover:opacity-90 disabled:opacity-60"
              >
                <span>{busy ? 'Saving Dukan…' : 'Complete Setup & Open Dashboard'}</span>
                <ArrowRight size={14} />
              </button>
            </form>
          </motion.div>
        ) : (
          <motion.div
            key="login-card"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="relative w-full max-w-sm overflow-hidden rounded-xl border border-[#27272A] bg-[#111113] p-6"
          >
            {/* Subtle geometric storefront mark */}
            <svg
              aria-hidden
              viewBox="0 0 120 80"
              className="pointer-events-none absolute -right-3 -top-2 h-20 w-28 text-[#27272A]/65"
              fill="none"
            >
              <path d="M18 26h84l-7-14H25l-7 14Z" stroke="currentColor" strokeWidth="1.2" />
              <path d="M26 26v40h68V26" stroke="currentColor" strokeWidth="1.2" />
              <path d="M44 42h32v24H44z" stroke="currentColor" strokeWidth="1.1" />
            </svg>
            {/* Wordmark */}
            <div className="flex items-center gap-2.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-md border border-[#27272A] bg-[#18181B]">
                <span className="font-mono text-xs font-semibold text-[#FAFAFA]">B</span>
                <span className="ml-0.5 h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
              </div>
              <span className="text-[15px] font-semibold tracking-tight text-[#FAFAFA]">BhashaOps</span>
            </div>

            <p className="mt-2 text-[13px] leading-relaxed text-[#A1A1AA]">
              <TypewriterText
                text="Vernacular Voice & Order Operations for Indian MSMEs"
                speedMs={20}
                startDelayMs={120}
                showCursor
              />
            </p>

            {/* Email OTP Flow */}
            <div className="mt-5">
              {!otpSent ? (
                <form onSubmit={(e) => void handleSendOtp(e)} className="space-y-2.5">
                  <label className="block text-[11.5px] font-medium text-[#A1A1AA]">Sign in with Email OTP</label>
                  <div className="relative">
                    <Mail
                      size={14}
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#A1A1AA]"
                    />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="owner@dukan.in"
                      className="w-full rounded-lg border border-[#27272A] bg-[#18181B] py-2 pl-9 pr-3 text-[13px] text-[#FAFAFA] placeholder:text-[#A1A1AA]/60 outline-none transition-colors duration-150 focus:border-[#3F3F46]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy || !email.trim()}
                    className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-[13px] font-semibold text-[var(--accent-fg)] transition-opacity duration-150 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span>{busy ? 'Sending OTP…' : 'Send OTP'}</span>
                    <ArrowRight size={14} />
                  </button>
                </form>
              ) : (
                <form onSubmit={(e) => void handleVerifyOtp(e)} className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="truncate text-[11.5px] text-[#A1A1AA]">
                      Code sent to <span className="font-mono text-[#FAFAFA]">{email}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setOtpSent(false)
                        setOtpCode('')
                        setDevOtp(null)
                        setError(null)
                      }}
                      className="cursor-pointer text-[11.5px] text-[var(--accent)] hover:underline"
                    >
                      Change
                    </button>
                  </div>

                  {devOtp && (
                    <div className="flex items-center justify-between rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-2 text-[11.5px]">
                      <span className="text-[#A1A1AA]">
                        Dev Mode OTP:{' '}
                        <code className="font-mono font-semibold text-[var(--accent)]">{devOtp}</code>
                      </span>
                      <button
                        type="button"
                        onClick={() => setOtpCode(devOtp)}
                        className="cursor-pointer rounded border border-[#27272A] bg-[#111113] px-2 py-0.5 text-[11px] text-[#FAFAFA] hover:bg-[#222226]"
                      >
                        Fill
                      </button>
                    </div>
                  )}

                  {!devOtp && statusMsg && (
                    <p className="text-[11.5px] text-[#A1A1AA]">{statusMsg}</p>
                  )}

                  <div className="relative">
                    <KeyRound
                      size={14}
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#A1A1AA]"
                    />
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="6-digit OTP"
                      className="w-full rounded-lg border border-[#27272A] bg-[#18181B] py-2 pl-9 pr-3 font-mono text-[14px] tracking-[0.25em] text-[#FAFAFA] placeholder:tracking-normal placeholder:text-[#A1A1AA]/60 outline-none focus:border-[#3F3F46]"
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={busy || otpCode.length !== 6}
                      className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-[13px] font-semibold text-[var(--accent-fg)] transition-opacity duration-150 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <span>{busy ? 'Verifying…' : 'Verify OTP'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSendOtp()}
                      className="cursor-pointer rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-2 text-[12px] text-[#A1A1AA] hover:text-[#FAFAFA]"
                    >
                      Resend
                    </button>
                  </div>
                </form>
              )}
            </div>

            <div className="my-4 flex items-center gap-3">
              <div className="h-px flex-1 bg-[#27272A]" />
              <span className="text-[11px] uppercase tracking-wider text-[#A1A1AA]">or</span>
              <div className="h-px flex-1 bg-[#27272A]" />
            </div>

            {/* Google Sign-In & Guest Demo Mode */}
            <div className="space-y-2.5">
              <div className="flex justify-center overflow-hidden rounded-lg border border-[#27272A] bg-[#18181B] py-0.5">
                <GoogleLogin
                  onSuccess={(res) => void handleGoogleSuccess(res)}
                  onError={() =>
                    setError(
                      HAS_GOOGLE_CLIENT_ID
                        ? 'Google authentication failed. Use Email OTP or Guest Demo Mode.'
                        : 'VITE_GOOGLE_CLIENT_ID is not set. Use Email OTP or Guest Demo Mode.',
                    )
                  }
                  theme="filled_black"
                  size="large"
                  width="320"
                  text="continue_with"
                  shape="rectangular"
                />
              </div>

              <button
                type="button"
                onClick={() => void handleGuestDemo()}
                disabled={busy}
                className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-[#27272A] bg-[#18181B] px-3.5 py-2 text-[12.5px] font-medium text-[#FAFAFA] transition-colors duration-150 hover:border-[#3F3F46] hover:bg-[#222226] disabled:opacity-60"
              >
                <span>Continue in Guest Demo Mode</span>
                <ArrowRight size={13} className="text-[#A1A1AA]" />
              </button>
            </div>

            {error && (
              <p className="mt-3 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">
                {error}
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
