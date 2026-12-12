import { googleLogout } from '@react-oauth/google'
import { AnimatePresence, motion } from 'framer-motion'
import { X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { ChatPage, type ChatMessage } from './components/ChatPage'
import { CustomersPage } from './components/CustomersPage'
import { DashboardPage } from './components/DashboardPage'
import { LoginView } from './components/LoginView'
import { LogoIntro, type IntroState } from './components/LogoIntro'
import { OrdersPage } from './components/OrdersPage'
import { PipelinePage, type PipelineTrace } from './components/PipelinePage'
import { SettingsPage } from './components/SettingsPage'
import { Sidebar, type NavTab } from './components/Sidebar'
import { useAudioPlayer } from './hooks/useAudioPlayer'
import { useVoiceRecorder } from './hooks/useVoiceRecorder'
import { useWakeWord } from './hooks/useWakeWord'
import {
  USER_STORAGE_KEY,
  checkHealth,
  createCustomerApi,
  createProductApi,
  deleteCustomerApi,
  deleteProductApi,
  fetchCustomers,
  fetchDashboardSummary,
  fetchOrders,
  fetchProducts,
  persistUserTheme,
  resolveOwnerUserId,
  sendTextChat,
  sendVoiceChat,
  subscribeSessionExpired,
  updateProductApi,
  verifyGoogleAuth,
  type ChatResult,
  type Customer,
  type CustomerCreatePayload,
  type DashboardSummary,
  type Order,
  type Product,
  type ProductCreatePayload,
  type ProductUpdatePayload,
  type UserProfile,
} from './lib/api'
import { getAudioContext } from './lib/audio'
import { loadShopLocation, saveShopLocation, type ShopLocation } from './lib/location'
import {
  applyThemeAccent,
  loadStoredAccent,
  normalizeAccent,
  type ThemeAccent,
} from './lib/theme'
import { loadWakeConfig, saveWakeConfig, type WakeConfig } from './lib/wakeConfig'
import {
  loadProductVisualMap,
  saveProductVisualOverride,
  type ProductVisualOverride,
} from './utils/productVisuals'

const SIDEBAR_STORAGE_KEY = 'bhashaops_sidebar_collapsed'
const POLL_INTERVAL_MS = 4500

function loadStoredUser(): UserProfile | null {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as UserProfile
    if (parsed && typeof parsed.email === 'string' && typeof parsed.name === 'string') {
      return parsed
    }
    return null
  } catch {
    return null
  }
}

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(() => loadStoredUser())
  const [accent, setAccent] = useState<ThemeAccent>(() => {
    const storedUser = loadStoredUser()
    return storedUser?.theme_accent ? normalizeAccent(storedUser.theme_accent) : loadStoredAccent()
  })
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard')
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1'
    } catch {
      return false
    }
  })
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [intro, setIntro] = useState<IntroState | null>(() => {
    const stored = loadStoredUser()
    return {
      id: Date.now(),
      mode: 'boot',
      shopName: stored?.shop_name || undefined,
    }
  })

  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [traces, setTraces] = useState<PipelineTrace[]>([])
  const [busy, setBusy] = useState(false)
  const [autoSpeak, setAutoSpeak] = useState(true)
  const [handsFreeEnabled, setHandsFreeEnabled] = useState(false)
  const [sleepPaused, setSleepPaused] = useState(false)
  const [focusedOrderId, setFocusedOrderId] = useState<string | null>(null)
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [orders, setOrders] = useState<Order[]>([])
  const [summary, setSummary] = useState<DashboardSummary | null>(null)
  const [customers, setCustomers] = useState<Customer[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [visualOverrides, setVisualOverrides] = useState<Record<number, ProductVisualOverride>>(() => {
    const stored = loadStoredUser()
    return loadProductVisualMap(resolveOwnerUserId(stored))
  })
  const [shopLocation, setShopLocation] = useState<ShopLocation>(() => {
    const stored = loadStoredUser()
    return loadShopLocation(resolveOwnerUserId(stored), stored?.location)
  })
  const [wakeConfig, setWakeConfig] = useState<WakeConfig>(() => {
    const stored = loadStoredUser()
    return loadWakeConfig(resolveOwnerUserId(stored))
  })
  const [ordersError, setOrdersError] = useState<string | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [apiOnline, setApiOnline] = useState<boolean | null>(null)
  const [sessionExpired, setSessionExpired] = useState(false)

  const recorder = useVoiceRecorder()
  const player = useAudioPlayer()

  const isShopReady = Boolean(user && (user.shop_registered || (user.shop_name && user.shop_name.trim())))

  const handleStopConversation = useCallback(() => {
    player.stop()
    recorder.cancel()
    setHandsFreeEnabled(false)
    setSleepPaused(true)
    setNotice(`Conversation paused — say "${wakeConfig.wakePhrase}" anytime`)
  }, [player, recorder, wakeConfig.wakePhrase])

  const wake = useWakeWord({
    enabled: handsFreeEnabled && isShopReady,
    activePage: activeTab === 'chat',
    wakePhrase: wakeConfig.wakePhrase,
    confirmWord: wakeConfig.confirmWord,
    stopWord: wakeConfig.stopWord,
    isRecording: recorder.isRecording,
    isSpeaking: player.isSpeaking,
    busy,
    onTriggerRecording: () => {
      setSleepPaused(false)
      if (!recorder.isRecording && !busy) {
        player.stop()
        recorder.clearError()
        void recorder.start()
      }
    },
    onStopConversation: handleStopConversation,
  })

  useEffect(() => {
    applyThemeAccent(accent)
  }, [accent])

  const clearWorkspaceState = () => {
    setMessages([])
    setTraces([])
    setOrders([])
    setSummary(null)
    setCustomers([])
    setProducts([])
    setSelectedCustomer(null)
    setFocusedOrderId(null)
    setHandsFreeEnabled(false)
  }

  const saveUserToStorage = (profile: UserProfile) => {
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(profile))
    setUser(profile)
    if (profile.theme_accent) {
      const nextAccent = normalizeAccent(profile.theme_accent)
      setAccent(nextAccent)
      applyThemeAccent(nextAccent)
    }
  }

  const handleAuthComplete = (profile: UserProfile) => {
    clearWorkspaceState()
    setSessionExpired(false)
    saveUserToStorage(profile)
    const ownerId = resolveOwnerUserId(profile)
    setShopLocation(loadShopLocation(ownerId, profile.location))
    setVisualOverrides(loadProductVisualMap(ownerId))
    setWakeConfig(loadWakeConfig(ownerId))
    setActiveTab('dashboard')
    setIntro({
      id: Date.now(),
      mode: 'login',
      shopName: profile.shop_name?.trim() || 'Your Dukan',
    })
  }

  const handleChangeWakeConfig = (next: WakeConfig) => {
    const saved = saveWakeConfig(resolveOwnerUserId(user), next)
    setWakeConfig(saved)
  }

  const handleChangeShopLocation = (next: ShopLocation) => {
    const ownerId = resolveOwnerUserId(user)
    const saved = saveShopLocation(ownerId, next)
    setShopLocation(saved)
    if (user && saved.cityArea.trim() && saved.cityArea !== user.location) {
      const updatedUser = { ...user, location: saved.cityArea.trim() }
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(updatedUser))
      setUser(updatedUser)
    }
  }

  const handleChangeAccent = (nextAccent: ThemeAccent) => {
    setAccent(nextAccent)
    applyThemeAccent(nextAccent)
    if (user) {
      const updated = { ...user, theme_accent: nextAccent }
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(updated))
      setUser(updated)
      void persistUserTheme(user.email, nextAccent).catch(() => {})
    }
  }

  const handleLogout = () => {
    player.stop()
    if (recorder.isRecording) {
      void recorder.stop()
    }
    try {
      googleLogout()
    } catch {
      /* ignore if GSI not initialized */
    }
    localStorage.removeItem(USER_STORAGE_KEY)
    clearWorkspaceState()
    setSessionExpired(false)
    setUser(null)
    setActiveTab('dashboard')
  }

  const handleSwitchToGuestDemo = async () => {
    try {
      const guest = await verifyGoogleAuth({ name: 'Kiran Sahu', email: 'guest@bhashaops.in' })
      handleAuthComplete({
        ...guest,
        shop_registered: Boolean(guest.shop_registered || guest.shop_name),
        shop_name: guest.shop_name || 'BhashaOps Demo Store',
      })
    } catch {
      handleAuthComplete({
        name: 'Kiran Sahu',
        owner_name: 'Kiran Sahu',
        email: 'guest@bhashaops.in',
        auth_mode: 'guest',
        shop_name: 'BhashaOps Demo Store',
        shop_registered: true,
      })
    }
  }

  const toggleSidebarCollapse = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? '1' : '0')
      } catch {
        /* ignore */
      }
      return next
    })
  }

  const refreshStoreData = useCallback(async () => {
    setSyncing(true)
    try {
      const [ordersData, summaryData] = await Promise.all([
        fetchOrders(),
        fetchDashboardSummary().catch(() => null),
      ])
      setOrders(ordersData)
      if (summaryData) setSummary(summaryData)
      setOrdersError(null)
      setApiOnline(true)
    } catch (e) {
      setOrdersError(e instanceof Error ? e.message : String(e))
      setApiOnline(false)
    } finally {
      setSyncing(false)
    }
  }, [])

  const refreshCustomers = useCallback(async () => {
    try {
      const list = await fetchCustomers()
      setCustomers(list)
    } catch {
      /* keep current list if backend offline */
    }
  }, [])

  const refreshProducts = useCallback(async () => {
    try {
      const list = await fetchProducts()
      setProducts(list)
    } catch {
      /* keep current list if backend offline */
    }
  }, [])

  useEffect(() => {
    return subscribeSessionExpired(() => {
      setSessionExpired(true)
      setUser((prev) => (prev ? { ...prev, auth_token: null } : prev))
    })
  }, [])

  useEffect(() => {
    if (!isShopReady || sessionExpired) return
    void checkHealth().then(setApiOnline)
    void refreshStoreData()
    void refreshCustomers()
    void refreshProducts()
    const id = setInterval(() => void refreshStoreData(), POLL_INTERVAL_MS)
    return () => clearInterval(id)
  }, [isShopReady, sessionExpired, refreshStoreData, refreshCustomers, refreshProducts])

  useEffect(() => {
    if (recorder.error) setNotice(recorder.error)
  }, [recorder.error])

  useEffect(() => {
    if (player.error) setNotice(player.error)
  }, [player.error])

  useEffect(() => {
    if (wake.error) setNotice(wake.error)
  }, [wake.error])

  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => setNotice(null), 4500)
    return () => clearTimeout(id)
  }, [notice])

  const applyResult = (msgId: string, source: 'voice' | 'text', res: ChatResult) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId
          ? {
              ...m,
              userText: source === 'voice' ? res.transcript : m.userText,
              result: res,
            }
          : m,
      ),
    )
    setTraces((prev) => [{ id: msgId, source, timestamp: Date.now(), result: res }, ...prev.slice(0, 9)])
    void refreshStoreData()
    void refreshProducts()
    if (autoSpeak && res.audio_base64) {
      void player.play(res.audio_base64, msgId)
    } else if (autoSpeak && res.tts_error) {
      setNotice(res.tts_error)
    }
  }

  const applyError = (msgId: string, err: unknown) => {
    const raw = err instanceof Error ? err.message : String(err)
    const readable = raw.includes('Failed to fetch')
      ? 'Cannot reach FastAPI backend at http://127.0.0.1:8000.'
      : raw
    setMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, error: readable } : m)))
    setNotice(readable)
  }

  const handleSendText = async (text: string) => {
    if (busy) return
    getAudioContext()
    player.stop()
    const msgId = `msg-${Date.now()}`
    setMessages((prev) => [
      ...prev,
      { id: msgId, source: 'text', userText: text, result: null, createdAt: Date.now() },
    ])
    setBusy(true)
    try {
      const res = await sendTextChat(text, autoSpeak)
      applyResult(msgId, 'text', res)
    } catch (e) {
      applyError(msgId, e)
    } finally {
      setBusy(false)
    }
  }

  const handleToggleMic = async () => {
    if (busy) return
    if (!recorder.isRecording) {
      player.stop()
      recorder.clearError()
      await recorder.start()
      return
    }

    const clip = await recorder.stop()
    if (!clip) return
    const msgId = `msg-${Date.now()}`
    setMessages((prev) => [
      ...prev,
      {
        id: msgId,
        source: 'voice',
        userText: 'Transcribing audio…',
        result: null,
        createdAt: Date.now(),
      },
    ])
    setBusy(true)
    try {
      const res = await sendVoiceChat(clip.blob, clip.filename, autoSpeak)
      applyResult(msgId, 'voice', res)
    } catch (e) {
      applyError(msgId, e)
    } finally {
      setBusy(false)
    }
  }

  const handleToggleHandsFree = () => {
    getAudioContext()
    setSleepPaused(false)
    setHandsFreeEnabled((prev) => {
      const next = !prev
      if (next) {
        setNotice(
          `Hands-Free enabled: say "${wakeConfig.wakePhrase}", then "${wakeConfig.confirmWord}" to record (say "${wakeConfig.stopWord}" to pause).`,
        )
      }
      return next
    })
  }

  const handleAddCustomer = async (payload: CustomerCreatePayload) => {
    try {
      const created = await createCustomerApi(payload)
      setCustomers((prev) => [created, ...prev])
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Could not save customer')
    }
  }

  const handleDeleteCustomer = async (id: number) => {
    try {
      await deleteCustomerApi(id)
      setCustomers((prev) => prev.filter((c) => c.id !== id))
      if (selectedCustomer?.id === id) setSelectedCustomer(null)
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Could not remove customer')
    }
  }

  const handleAddProduct = async (payload: ProductCreatePayload, visual?: ProductVisualOverride) => {
    try {
      const created = await createProductApi(payload)
      setProducts((prev) => [created, ...prev])
      if (visual) {
        const nextMap = saveProductVisualOverride(resolveOwnerUserId(user), created.id, visual)
        setVisualOverrides(nextMap)
      }
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Could not add product')
    }
  }

  const handleUpdateProduct = async (
    id: number,
    payload: ProductUpdatePayload,
    visual?: ProductVisualOverride,
  ) => {
    try {
      const updated = await updateProductApi(id, payload)
      setProducts((prev) => prev.map((p) => (p.id === id ? updated : p)))
      if (visual) {
        const nextMap = saveProductVisualOverride(resolveOwnerUserId(user), id, visual)
        setVisualOverrides(nextMap)
      }
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Could not update product')
    }
  }

  const handleDeleteProduct = async (id: number) => {
    try {
      await deleteProductApi(id)
      setProducts((prev) => prev.filter((p) => p.id !== id))
      const nextMap = saveProductVisualOverride(resolveOwnerUserId(user), id, {})
      setVisualOverrides(nextMap)
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Could not delete product')
    }
  }

  const handleStartOrderForCustomer = (customer: Customer) => {
    setSelectedCustomer(customer)
    setActiveTab('chat')
  }

  const handleViewOrder = (orderId: string) => {
    setFocusedOrderId(orderId)
    setActiveTab('orders')
  }

  if (!user || !isShopReady) {
    return (
      <>
        <LogoIntro intro={intro} onDismiss={() => setIntro(null)} />
        <LoginView
          initialPendingUser={user && !isShopReady ? user : null}
          onComplete={handleAuthComplete}
          onCancelOnboarding={user ? handleLogout : undefined}
        />
      </>
    )
  }

  return (
    <div className="flex h-screen overflow-hidden bg-[#09090B] text-[#FAFAFA]">
      <LogoIntro intro={intro} onDismiss={() => setIntro(null)} />
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapse}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        user={user}
        onLogout={handleLogout}
        ordersCount={orders.length}
        customersCount={customers.length}
        hasTrace={traces.length > 0}
        handsFreeActive={handsFreeEnabled}
      />

      <main className="flex min-w-0 flex-1 flex-col">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeTab}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14, ease: 'easeOut' }}
            className="flex h-full flex-1 flex-col"
          >
            {activeTab === 'dashboard' && (
              <DashboardPage
                user={user}
                shopLocation={shopLocation}
                summary={summary}
                orders={orders}
                customersCount={customers.length}
                syncing={syncing}
                onRefresh={() => void refreshStoreData()}
                onOpenChat={() => setActiveTab('chat')}
                onOpenOrders={() => setActiveTab('orders')}
                onOpenCustomers={() => setActiveTab('customers')}
                onOpenLocationSettings={() => setActiveTab('settings')}
                onViewOrder={handleViewOrder}
                onOpenMobileMenu={() => setMobileMenuOpen(true)}
              />
            )}

            {activeTab === 'chat' && (
              <ChatPage
                messages={messages}
                customers={customers}
                products={products}
                visualOverrides={visualOverrides}
                shopLocation={shopLocation}
                selectedCustomer={selectedCustomer}
                onSelectCustomer={setSelectedCustomer}
                busy={busy}
                apiOnline={apiOnline}
                autoSpeak={autoSpeak}
                onToggleAutoSpeak={() => setAutoSpeak((s) => !s)}
                handsFreeEnabled={handsFreeEnabled}
                wakeSupported={wake.isSupported}
                wakePhase={wake.phase}
                wakePhrase={wakeConfig.wakePhrase}
                confirmWord={wakeConfig.confirmWord}
                stopWord={wakeConfig.stopWord}
                sleepPaused={sleepPaused}
                wakeLastHeard={wake.lastHeard}
                wakeEventNote={wake.eventNote}
                hmmLockedAt={wake.hmmLockedAt}
                onToggleHandsFree={handleToggleHandsFree}
                onTestWake={wake.simulateWake}
                onCancelWakeWindow={wake.cancelWakeWindow}
                isRecording={recorder.isRecording}
                eqBars={recorder.bars}
                onToggleMic={() => void handleToggleMic()}
                onSendText={(t) => void handleSendText(t)}
                playingKey={player.playingKey}
                onReplayAudio={(b64, key) => void player.play(b64, key)}
                onViewOrder={handleViewOrder}
                onOpenLocationSettings={() => setActiveTab('settings')}
                onOpenMobileMenu={() => setMobileMenuOpen(true)}
              />
            )}

            {activeTab === 'orders' && (
              <OrdersPage
                orders={orders}
                error={ordersError}
                syncing={syncing}
                onRefresh={() => void refreshStoreData()}
                focusedOrderId={focusedOrderId}
                onClearFocusedOrder={() => setFocusedOrderId(null)}
                onOpenMobileMenu={() => setMobileMenuOpen(true)}
              />
            )}

            {activeTab === 'customers' && (
              <CustomersPage
                customers={customers}
                onAddCustomer={handleAddCustomer}
                onDeleteCustomer={handleDeleteCustomer}
                onStartOrderForCustomer={handleStartOrderForCustomer}
                onOpenMobileMenu={() => setMobileMenuOpen(true)}
              />
            )}

            {activeTab === 'pipeline' && (
              <PipelinePage
                traces={traces}
                onGoToChat={() => setActiveTab('chat')}
                onOpenMobileMenu={() => setMobileMenuOpen(true)}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsPage
                user={user}
                accent={accent}
                products={products}
                visualOverrides={visualOverrides}
                shopLocation={shopLocation}
                wakeConfig={wakeConfig}
                onChangeWakeConfig={handleChangeWakeConfig}
                onChangeShopLocation={handleChangeShopLocation}
                onChangeAccent={handleChangeAccent}
                onUpdateUser={saveUserToStorage}
                onAddProduct={handleAddProduct}
                onUpdateProduct={handleUpdateProduct}
                onDeleteProduct={handleDeleteProduct}
                onLogout={handleLogout}
                onOpenMobileMenu={() => setMobileMenuOpen(true)}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {sessionExpired && (
        <div
          role="alertdialog"
          aria-label="Session expired"
          className="fixed bottom-4 left-4 right-4 z-50 mx-auto flex max-w-lg flex-col justify-between gap-3 rounded-xl border border-amber-500/40 bg-[#111113] p-4 shadow-2xl sm:flex-row sm:items-center"
        >
          <div className="space-y-0.5">
            <div className="text-[13px] font-semibold text-[#FAFAFA]">
              Session expired
            </div>
            <p className="text-[12px] text-[#A1A1AA]">
              Your session token is no longer valid. Sign in again or switch to Guest Demo.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => void handleSwitchToGuestDemo()}
              className="cursor-pointer rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-1.5 text-[12px] font-medium text-[#FAFAFA] hover:border-[#3F3F46]"
            >
              Guest Demo
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="cursor-pointer rounded-lg bg-[var(--accent)] px-3 py-1.5 text-[12px] font-semibold text-[var(--accent-fg)] hover:opacity-90"
            >
              Sign In Again
            </button>
          </div>
        </div>
      )}

      {notice && !sessionExpired && (
        <div className="fixed bottom-4 right-4 z-50 flex max-w-sm items-center gap-2.5 rounded-lg border border-[#27272A] bg-[#111113] px-3.5 py-2.5 text-[12.5px] text-[#FAFAFA]">
          <span className="min-w-0 flex-1 text-[#A1A1AA]">{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notification"
            className="text-[#A1A1AA] hover:text-[#FAFAFA]"
          >
            <X size={13} />
          </button>
        </div>
      )}
    </div>
  )
}
