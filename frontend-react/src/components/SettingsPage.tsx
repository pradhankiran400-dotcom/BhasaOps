import { AnimatePresence, motion } from 'framer-motion'
import {
  Check,
  Ear,
  ImagePlus,
  LocateFixed,
  LogOut,
  MapPin,
  Menu,
  Package,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Store,
  Trash2,
  X,
} from 'lucide-react'
import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import {
  updateSettingsProfileApi,
  type Product,
  type ProductCreatePayload,
  type ProductUpdatePayload,
  type UserProfile,
} from '../lib/api'
import { DELIVERY_RADII_KM, LOCATION_PRESETS, type ShopLocation } from '../lib/location'
import { ACCENT_THEMES, type ThemeAccent } from '../lib/theme'
import {
  CONFIRM_WORD_PRESETS,
  DEFAULT_WAKE_CONFIG,
  STOP_WORD_PRESETS,
  WAKE_PHRASE_PRESETS,
  type WakeConfig,
} from '../lib/wakeConfig'
import {
  PRESET_VISUAL_LIST,
  compressImageFileToDataUrl,
  getProductInitial,
  type ProductVisualOverride,
  type VisualCategoryKey,
} from '../utils/productVisuals'
import { ProductThumb } from './ProductThumb'
import { ShopMapCard } from './ShopMapCard'

const SHOP_TYPES = [
  'Kirana & General Store',
  'Grocery & Supermarket',
  'Medical & Pharmacy',
  'Sweet, Dairy & Bakery',
  'Hardware & Electricals',
  'Wholesale / Mandi Trader',
]

const PRODUCT_UNITS = ['kg', 'litre', 'packet', 'piece', 'bag', 'gram']

interface Props {
  user: UserProfile
  accent: ThemeAccent
  products: Product[]
  visualOverrides: Record<number, ProductVisualOverride>
  shopLocation: ShopLocation
  wakeConfig: WakeConfig
  onChangeWakeConfig: (next: WakeConfig) => void
  onChangeShopLocation: (next: ShopLocation) => void
  onChangeAccent: (accent: ThemeAccent) => void
  onUpdateUser: (updated: UserProfile) => void
  onAddProduct: (payload: ProductCreatePayload, visual?: ProductVisualOverride) => Promise<void>
  onUpdateProduct: (id: number, payload: ProductUpdatePayload, visual?: ProductVisualOverride) => Promise<void>
  onDeleteProduct: (id: number) => Promise<void>
  onLogout: () => void
  onOpenMobileMenu: () => void
}

export function SettingsPage({
  user,
  accent,
  products,
  visualOverrides,
  shopLocation,
  wakeConfig,
  onChangeWakeConfig,
  onChangeShopLocation,
  onChangeAccent,
  onUpdateUser,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onLogout,
  onOpenMobileMenu,
}: Props) {
  // Dukan profile state
  const [ownerName, setOwnerName] = useState(user.owner_name || user.name || '')
  const [shopName, setShopName] = useState(user.shop_name || '')
  const [shopType, setShopType] = useState(user.shop_type || SHOP_TYPES[0])
  const [location, setLocation] = useState(user.location || '')
  const [phone, setPhone] = useState(user.phone || '')
  const [email] = useState(user.email || '')
  const [saving, setSaving] = useState(false)
  const [savedNotice, setSavedNotice] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Location & Map GPS state
  const [gpsLoading, setGpsLoading] = useState(false)
  const [gpsError, setGpsError] = useState<string | null>(null)
  const [gpsSuccess, setGpsSuccess] = useState<string | null>(null)

  const handleUseCurrentGps = () => {
    setGpsError(null)
    setGpsSuccess(null)
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError('Geolocation is not supported by this browser. Click the map or enter coordinates manually.')
      return
    }
    setGpsLoading(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(6))
        const nextLng = Number(pos.coords.longitude.toFixed(6))
        onChangeShopLocation({
          ...shopLocation,
          lat: nextLat,
          lng: nextLng,
        })
        setGpsLoading(false)
        setGpsSuccess(`Pinned GPS coordinates (${nextLat.toFixed(4)}, ${nextLng.toFixed(4)})`)
        setTimeout(() => setGpsSuccess(null), 3000)
      },
      (err) => {
        setGpsLoading(false)
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError('Location permission denied. Click on the map or pick an area preset below.')
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setGpsError('GPS position unavailable. Try clicking on the map or entering coordinates.')
        } else {
          setGpsError('Location request timed out. You can still pin your shop on the map.')
        }
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 },
    )
  }

  // Available Saman (Product Catalog) state
  const [showAddProduct, setShowAddProduct] = useState(false)
  const [catalogSearch, setCatalogSearch] = useState('')
  const [prodName, setProdName] = useState('')
  const [prodAliases, setProdAliases] = useState('')
  const [prodUnit, setProdUnit] = useState('kg')
  const [prodPrice, setProdPrice] = useState('')
  const [prodStock, setProdStock] = useState('')
  const [prodPreset, setProdPreset] = useState<VisualCategoryKey>('monogram')
  const [prodImageUrl, setProdImageUrl] = useState('')
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [addingProd, setAddingProd] = useState(false)

  // Inline product row edit state
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editName, setEditName] = useState('')
  const [editAliases, setEditAliases] = useState('')
  const [editUnit, setEditUnit] = useState('kg')
  const [editPrice, setEditPrice] = useState('')
  const [editStock, setEditStock] = useState('')
  const [editPreset, setEditPreset] = useState<VisualCategoryKey>('monogram')
  const [editImageUrl, setEditImageUrl] = useState('')

  const availableCount = useMemo(
    () => products.filter((p) => p.is_available && p.stock_qty > 0).length,
    [products],
  )

  const filteredProducts = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase()
    if (!q) return products
    return products.filter(
      (p) => p.name.toLowerCase().includes(q) || (p.aliases || '').toLowerCase().includes(q),
    )
  }, [products, catalogSearch])

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault()
    if (!shopName.trim() || !ownerName.trim() || !email.trim()) {
      setError('Owner name, shop name, and email are required.')
      return
    }
    setError(null)
    setSaving(true)
    const payload = {
      owner_name: ownerName.trim(),
      shop_name: shopName.trim(),
      shop_type: shopType,
      location: location.trim(),
      phone: phone.trim(),
      email: email.trim().toLowerCase(),
      theme_accent: accent,
    }
    try {
      const res = await updateSettingsProfileApi(payload)
      onUpdateUser({
        ...user,
        ...res.user,
        picture: res.user.picture ?? user.picture,
        shop_registered: true,
        theme_accent: accent,
      })
    } catch {
      onUpdateUser({
        ...user,
        ...payload,
        name: payload.owner_name,
        shop_registered: true,
        theme_accent: accent,
      })
    } finally {
      setSaving(false)
      setSavedNotice(true)
      setTimeout(() => setSavedNotice(false), 2200)
    }
  }

  const handlePhotoUpload = async (
    e: ChangeEvent<HTMLInputElement>,
    target: 'add' | 'edit',
  ) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setUploadError(null)
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 192)
      if (target === 'add') {
        setProdImageUrl(dataUrl)
      } else {
        setEditImageUrl(dataUrl)
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not load image file.')
    }
  }

  const handleCreateProduct = async (e: FormEvent) => {
    e.preventDefault()
    if (!prodName.trim()) return
    setAddingProd(true)
    try {
      const visual: ProductVisualOverride | undefined =
        prodImageUrl.trim() || prodPreset !== 'monogram'
          ? {
              presetKey: prodPreset,
              imageUrl: prodImageUrl.trim() || undefined,
            }
          : { presetKey: 'monogram' }
      await onAddProduct(
        {
          name: prodName.trim(),
          aliases: prodAliases.trim(),
          unit: prodUnit,
          price_inr: Math.max(0, parseFloat(prodPrice) || 0),
          stock_qty: Math.max(0, parseFloat(prodStock) || 0),
          is_available: true,
        },
        visual,
      )
      setProdName('')
      setProdAliases('')
      setProdUnit('kg')
      setProdPrice('')
      setProdStock('')
      setProdPreset('monogram')
      setProdImageUrl('')
      setUploadError(null)
      setShowAddProduct(false)
    } finally {
      setAddingProd(false)
    }
  }

  const beginEdit = (p: Product) => {
    const ov = visualOverrides[p.id]
    setEditingId(p.id)
    setEditName(p.name)
    setEditAliases(p.aliases || '')
    setEditUnit(p.unit || 'kg')
    setEditPrice(String(p.price_inr))
    setEditStock(String(p.stock_qty))
    setEditPreset(ov?.presetKey ?? 'monogram')
    setEditImageUrl(ov?.imageUrl || p.image_url || '')
  }

  const commitEdit = async (id: number) => {
    if (!editName.trim()) return
    await onUpdateProduct(
      id,
      {
        name: editName.trim(),
        aliases: editAliases.trim(),
        unit: editUnit,
        price_inr: Math.max(0, parseFloat(editPrice) || 0),
        stock_qty: Math.max(0, parseFloat(editStock) || 0),
      },
      {
        presetKey: editPreset,
        imageUrl: editImageUrl.trim() || undefined,
      },
    )
    setEditingId(null)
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
          <h1 className="text-[14px] font-semibold text-[#FAFAFA]">Settings</h1>
        </div>
      </header>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="mx-auto max-w-4xl space-y-6">
          {/* Available Saman (Product Catalog) Manager */}
          <section className="rounded-xl border border-[#27272A] bg-[#111113] p-5">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <div className="flex items-center gap-2">
                  <Package size={15} className="text-[var(--accent)]" />
                  <h2 className="text-[14px] font-semibold text-[#FAFAFA]">
                    Available Saman (Product Catalog)
                  </h2>
                  <span className="rounded border border-[#27272A] bg-[#09090B] px-1.5 py-0.5 font-mono text-[11px] text-[#A1A1AA]">
                    {availableCount}/{products.length} available
                  </span>
                </div>
                <p className="mt-1 text-[12.5px] text-[#A1A1AA]">
                  Voice &amp; chat transcripts automatically match spoken Odia/Hindi/Hinglish item names against your
                  available inventory and prices.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowAddProduct((s) => !s)}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-[12.5px] font-semibold text-[var(--accent-fg)] transition-opacity duration-150 hover:opacity-90"
              >
                {showAddProduct ? <X size={14} /> : <Plus size={14} />}
                <span>{showAddProduct ? 'Close' : 'Add Saman'}</span>
              </button>
            </div>

            <AnimatePresence initial={false}>
              {showAddProduct && (
                <motion.form
                  key="add-product-form"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.15 }}
                  onSubmit={(e) => void handleCreateProduct(e)}
                  className="mt-4 rounded-xl border border-[#27272A] bg-[#09090B] p-4"
                >
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    <div className="lg:col-span-2">
                      <label className="mb-1 block text-[11px] text-[#A1A1AA]">Product Name *</label>
                      <input
                        type="text"
                        required
                        value={prodName}
                        onChange={(e) => setProdName(e.target.value)}
                        placeholder="e.g. Besan / Poha"
                        className="w-full rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-1.5 text-[12.5px] text-[#FAFAFA] outline-none focus:border-[#3F3F46]"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] text-[#A1A1AA]">Unit</label>
                      <select
                        value={prodUnit}
                        onChange={(e) => setProdUnit(e.target.value)}
                        className="w-full rounded-lg border border-[#27272A] bg-[#18181B] px-2.5 py-1.5 text-[12.5px] text-[#FAFAFA] outline-none focus:border-[#3F3F46]"
                      >
                        {PRODUCT_UNITS.map((u) => (
                          <option key={u} value={u} className="bg-[#111113]">
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] text-[#A1A1AA]">Price (₹)</label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        required
                        value={prodPrice}
                        onChange={(e) => setProdPrice(e.target.value)}
                        placeholder="90"
                        className="w-full rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-1.5 font-mono text-[12.5px] text-[#FAFAFA] outline-none focus:border-[#3F3F46]"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] text-[#A1A1AA]">Stock Qty</label>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        required
                        value={prodStock}
                        onChange={(e) => setProdStock(e.target.value)}
                        placeholder="25"
                        className="w-full rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-1.5 font-mono text-[12.5px] text-[#FAFAFA] outline-none focus:border-[#3F3F46]"
                      />
                    </div>
                  </div>

                  <div className="mt-3 flex flex-col gap-3 lg:flex-row lg:items-end">
                    <div className="flex-1">
                      <label className="mb-1 block text-[11px] text-[#A1A1AA]">
                        Odia / Hindi / Hinglish Aliases (comma separated)
                      </label>
                      <input
                        type="text"
                        value={prodAliases}
                        onChange={(e) => setProdAliases(e.target.value)}
                        placeholder="e.g. chuda, poha, flattened rice"
                        className="w-full rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-1.5 text-[12.5px] text-[#FAFAFA] outline-none focus:border-[#3F3F46]"
                      />
                    </div>
                    <div className="flex-[1.3]">
                      <label className="mb-1 block text-[11px] text-[#A1A1AA]">
                        Product Photo or Image URL (First-Letter badge if empty)
                      </label>
                      <div className="flex items-center gap-2">
                        <ProductThumb
                          product={{ id: -1, name: prodName || 'Item', aliases: prodAliases }}
                          visualOverrides={{
                            [-1]: {
                              presetKey: prodPreset,
                              imageUrl: prodImageUrl.trim() || undefined,
                            },
                          }}
                          sizeClass="h-8 w-8"
                        />
                        <input
                          type="text"
                          value={prodImageUrl.startsWith('data:') ? '' : prodImageUrl}
                          onChange={(e) => setProdImageUrl(e.target.value)}
                          placeholder={
                            prodImageUrl.startsWith('data:')
                              ? 'Uploaded photo attached'
                              : '/products/rice.jpg or https://...'
                          }
                          className="min-w-0 flex-1 rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-1.5 font-mono text-[11.5px] text-[#FAFAFA] outline-none focus:border-[#3F3F46]"
                        />
                        <motion.label
                          whileTap={{ scale: 0.96 }}
                          className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-[#27272A] bg-[#18181B] px-2.5 py-1.5 text-[11.5px] font-medium text-[#FAFAFA] transition-colors duration-150 hover:border-[#3F3F46] hover:bg-[#222226]"
                        >
                          <ImagePlus size={13} className="text-[var(--accent)]" />
                          <span>Upload Photo</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => void handlePhotoUpload(e, 'add')}
                            className="hidden"
                          />
                        </motion.label>
                        {prodImageUrl && (
                          <button
                            type="button"
                            onClick={() => setProdImageUrl('')}
                            title="Clear image & revert to First Letter"
                            aria-label="Clear image"
                            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#27272A] bg-[#18181B] text-[#A1A1AA] hover:text-[#FAFAFA]"
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={addingProd || !prodName.trim()}
                      className="cursor-pointer rounded-lg bg-[var(--accent)] px-4 py-1.5 text-[12.5px] font-semibold text-[var(--accent-fg)] hover:opacity-90 disabled:opacity-50"
                    >
                      {addingProd ? 'Adding…' : 'Save Item'}
                    </button>
                  </div>

                  {uploadError && (
                    <p className="mt-2 text-[11.5px] text-amber-300">{uploadError}</p>
                  )}

                  {/* Preset Visual Thumbnail Picker + First Letter default */}
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 text-[11px] text-[#A1A1AA]">Visual:</span>
                    <button
                      type="button"
                      onClick={() => setProdPreset('monogram')}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] transition-colors duration-150 ${
                        prodPreset === 'monogram'
                          ? 'border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.12)] text-[#FAFAFA]'
                          : 'border-[#27272A] bg-[#111113] text-[#A1A1AA] hover:text-[#FAFAFA]'
                      }`}
                    >
                      <span className="flex h-4 w-4 items-center justify-center rounded border border-[rgba(var(--accent-rgb),0.4)] bg-[rgba(var(--accent-rgb),0.15)] font-mono text-[9.5px] font-semibold text-[var(--accent)]">
                        {getProductInitial(prodName || 'A')}
                      </span>
                      <span>First Letter</span>
                    </button>
                    {PRESET_VISUAL_LIST.map((preset) => {
                      const selected = prodPreset === preset.key
                      return (
                        <button
                          key={preset.key}
                          type="button"
                          onClick={() => setProdPreset(preset.key)}
                          title={preset.label}
                          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] transition-colors duration-150 ${
                            selected
                              ? 'border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.12)] text-[#FAFAFA]'
                              : 'border-[#27272A] bg-[#111113] text-[#A1A1AA] hover:text-[#FAFAFA]'
                          }`}
                        >
                          <img src={preset.svgDataUri} alt={preset.label} className="h-4 w-4 rounded" />
                          <span>{preset.label.split(' ')[0]}</span>
                        </button>
                      )
                    })}
                  </div>
                </motion.form>
              )}
            </AnimatePresence>

            {/* Search filter */}
            <div className="relative mt-4 max-w-xs">
              <Search
                size={13}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#A1A1AA]"
              />
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="Filter saman or aliases…"
                className="w-full rounded-lg border border-[#27272A] bg-[#18181B] py-1.5 pl-8 pr-7 text-[12.5px] text-[#FAFAFA] placeholder:text-[#A1A1AA]/65 outline-none focus:border-[#3F3F46]"
              />
              {catalogSearch && (
                <button
                  type="button"
                  onClick={() => setCatalogSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#A1A1AA] hover:text-[#FAFAFA]"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            {/* Catalog Table */}
            <div className="mt-3 overflow-x-auto rounded-xl border border-[#27272A] bg-[#09090B]">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#27272A] text-[11px] font-medium text-[#A1A1AA]">
                    <th className="px-3.5 py-2.5">Product &amp; Vernacular Aliases</th>
                    <th className="px-3.5 py-2.5">Unit</th>
                    <th className="px-3.5 py-2.5">Price (₹)</th>
                    <th className="px-3.5 py-2.5">Stock</th>
                    <th className="px-3.5 py-2.5">Available</th>
                    <th className="px-3.5 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#27272A] text-[12.5px]">
                  {filteredProducts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-[#A1A1AA]">
                        No inventory items found. Click &ldquo;Add Saman&rdquo; to build your catalog.
                      </td>
                    </tr>
                  ) : (
                    filteredProducts.map((p) => {
                      const isEditing = editingId === p.id
                      return (
                        <tr key={p.id} className="hover:bg-[#111113]">
                          <td className="px-3.5 py-2.5">
                            {isEditing ? (
                              <div className="space-y-1.5">
                                <input
                                  type="text"
                                  value={editName}
                                  onChange={(e) => setEditName(e.target.value)}
                                  className="w-full rounded border border-[#3F3F46] bg-[#18181B] px-2 py-1 text-[12px] text-[#FAFAFA] outline-none"
                                />
                                <input
                                  type="text"
                                  value={editAliases}
                                  onChange={(e) => setEditAliases(e.target.value)}
                                  placeholder="Aliases (comma separated)"
                                  className="w-full rounded border border-[#27272A] bg-[#18181B] px-2 py-1 text-[11px] text-[#A1A1AA] outline-none"
                                />
                                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                  <ProductThumb
                                    product={{ id: p.id, name: editName || p.name, aliases: editAliases }}
                                    visualOverrides={{
                                      [p.id]: {
                                        presetKey: editPreset,
                                        imageUrl: editImageUrl.trim() || undefined,
                                      },
                                    }}
                                    sizeClass="h-7 w-7"
                                  />
                                  <input
                                    type="text"
                                    value={editImageUrl.startsWith('data:') ? '' : editImageUrl}
                                    onChange={(e) => setEditImageUrl(e.target.value)}
                                    placeholder={editImageUrl.startsWith('data:') ? 'Uploaded photo' : 'Image URL (optional)'}
                                    className="min-w-[120px] flex-1 rounded border border-[#27272A] bg-[#18181B] px-2 py-1 font-mono text-[10.5px] text-[#FAFAFA] outline-none"
                                  />
                                  <motion.label
                                    whileTap={{ scale: 0.96 }}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#27272A] bg-[#18181B] px-2 py-1 text-[10.5px] text-[#FAFAFA] hover:border-[#3F3F46]"
                                  >
                                    <ImagePlus size={11} className="text-[var(--accent)]" />
                                    <span>Upload</span>
                                    <input
                                      type="file"
                                      accept="image/*"
                                      onChange={(e) => void handlePhotoUpload(e, 'edit')}
                                      className="hidden"
                                    />
                                  </motion.label>
                                  {editImageUrl && (
                                    <button
                                      type="button"
                                      onClick={() => setEditImageUrl('')}
                                      title="Clear photo"
                                      className="flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-[#27272A] bg-[#18181B] text-[#A1A1AA] hover:text-[#FAFAFA]"
                                    >
                                      <X size={11} />
                                    </button>
                                  )}
                                  <select
                                    value={editPreset}
                                    onChange={(e) => setEditPreset(e.target.value as VisualCategoryKey)}
                                    className="rounded border border-[#27272A] bg-[#18181B] px-1.5 py-1 text-[11px] text-[#FAFAFA] outline-none"
                                  >
                                    <option value="monogram" className="bg-[#111113]">
                                      First Letter ({getProductInitial(editName || p.name)})
                                    </option>
                                    {PRESET_VISUAL_LIST.map((pr) => (
                                      <option key={pr.key} value={pr.key} className="bg-[#111113]">
                                        {pr.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                            ) : (
                              <div className="flex items-center gap-3">
                                <ProductThumb
                                  product={p}
                                  visualOverrides={visualOverrides}
                                  sizeClass="h-9 w-9"
                                />
                                <div className="min-w-0">
                                  <div className="font-medium text-[#FAFAFA]">{p.name}</div>
                                  {p.aliases && (
                                    <div className="mt-0.5 text-[11px] text-[#A1A1AA]">{p.aliases}</div>
                                  )}
                                </div>
                              </div>
                            )}
                          </td>

                          <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[12px] text-[#A1A1AA]">
                            {isEditing ? (
                              <select
                                value={editUnit}
                                onChange={(e) => setEditUnit(e.target.value)}
                                className="rounded border border-[#3F3F46] bg-[#18181B] px-1.5 py-1 text-[12px] text-[#FAFAFA] outline-none"
                              >
                                {PRODUCT_UNITS.map((u) => (
                                  <option key={u} value={u} className="bg-[#111113]">
                                    {u}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              p.unit
                            )}
                          </td>

                          <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[12px] text-[#FAFAFA]">
                            {isEditing ? (
                              <input
                                type="number"
                                min="0"
                                value={editPrice}
                                onChange={(e) => setEditPrice(e.target.value)}
                                className="w-20 rounded border border-[#3F3F46] bg-[#18181B] px-2 py-1 font-mono text-[12px] text-[#FAFAFA] outline-none"
                              />
                            ) : (
                              `₹${Number(p.price_inr).toLocaleString('en-IN')}`
                            )}
                          </td>

                          <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[12px]">
                            {isEditing ? (
                              <input
                                type="number"
                                min="0"
                                step="0.5"
                                value={editStock}
                                onChange={(e) => setEditStock(e.target.value)}
                                className="w-20 rounded border border-[#3F3F46] bg-[#18181B] px-2 py-1 font-mono text-[12px] text-[#FAFAFA] outline-none"
                              />
                            ) : (
                              <span className={p.stock_qty <= 0 ? 'text-amber-300' : 'text-[#FAFAFA]'}>
                                {p.stock_qty} {p.unit}
                              </span>
                            )}
                          </td>

                          <td className="whitespace-nowrap px-3.5 py-2.5">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={p.is_available}
                              onClick={() => void onUpdateProduct(p.id, { is_available: !p.is_available })}
                              className={`relative inline-flex h-5 w-9 cursor-pointer items-center rounded-full border transition-colors duration-150 ${
                                p.is_available
                                  ? 'border-[var(--accent)] bg-[var(--accent)]'
                                  : 'border-[#27272A] bg-[#18181B]'
                              }`}
                            >
                              <span
                                className={`inline-block h-3.5 w-3.5 rounded-full bg-[#FAFAFA] transition-transform duration-150 ${
                                  p.is_available ? 'translate-x-[17px]' : 'translate-x-[2px]'
                                }`}
                              />
                            </button>
                          </td>

                          <td className="whitespace-nowrap px-3.5 py-2.5 text-right">
                            {isEditing ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void commitEdit(p.id)}
                                  className="cursor-pointer rounded border border-[rgba(var(--accent-rgb),0.5)] bg-[rgba(var(--accent-rgb),0.12)] px-2 py-1 text-[11px] font-medium text-[var(--accent)]"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  className="cursor-pointer rounded border border-[#27272A] bg-[#18181B] px-2 py-1 text-[11px] text-[#A1A1AA]"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => beginEdit(p)}
                                  title="Edit item"
                                  aria-label={`Edit ${p.name}`}
                                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-[#27272A] bg-[#18181B] text-[#A1A1AA] hover:text-[#FAFAFA]"
                                >
                                  <Pencil size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void onDeleteProduct(p.id)}
                                  title="Delete item"
                                  aria-label={`Delete ${p.name}`}
                                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-[#27272A] bg-[#18181B] text-[#A1A1AA] hover:border-red-500/40 hover:text-red-400"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Location & Map */}
          <section className="rounded-xl border border-[#27272A] bg-[#111113] p-5">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <div className="flex items-center gap-2">
                  <MapPin size={15} className="text-[var(--accent)]" />
                  <h2 className="text-[14px] font-semibold text-[#FAFAFA]">Location &amp; Map</h2>
                  <span className="rounded border border-[#27272A] bg-[#09090B] px-1.5 py-0.5 font-mono text-[11px] text-[#A1A1AA]">
                    {shopLocation.deliveryRadiusKm} km radius
                  </span>
                </div>
                <p className="mt-1 text-[12.5px] text-[#A1A1AA]">
                  Pin your Dukan on the OpenStreetMap, set delivery radius, or use current GPS coordinates.
                </p>
              </div>

              <button
                type="button"
                onClick={handleUseCurrentGps}
                disabled={gpsLoading}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-[rgba(var(--accent-rgb),0.4)] bg-[rgba(var(--accent-rgb),0.1)] px-3 py-1.5 text-[12px] font-medium text-[var(--accent)] transition-colors duration-150 hover:bg-[rgba(var(--accent-rgb),0.18)] disabled:opacity-60"
              >
                <LocateFixed size={13} className={gpsLoading ? 'animate-spin' : ''} />
                <span>{gpsLoading ? 'Locating…' : 'Use Current GPS Location'}</span>
              </button>
            </div>

            {/* Quick-pick area chips */}
            <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
              <span className="mr-0.5 text-[11px] text-[#A1A1AA]">Quick-pick:</span>
              {LOCATION_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setGpsError(null)
                    setLocation(preset.cityArea)
                    onChangeShopLocation({
                      ...shopLocation,
                      address: preset.address,
                      cityArea: preset.cityArea,
                      lat: preset.lat,
                      lng: preset.lng,
                    })
                  }}
                  className={`cursor-pointer rounded-md border px-2 py-0.5 text-[11px] transition-colors duration-150 ${
                    shopLocation.cityArea === preset.cityArea
                      ? 'border-[rgba(var(--accent-rgb),0.5)] bg-[rgba(var(--accent-rgb),0.12)] text-[var(--accent)]'
                      : 'border-[#27272A] bg-[#09090B] text-[#A1A1AA] hover:bg-[#18181B] hover:text-[#FAFAFA]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {gpsError && (
              <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-200">
                {gpsError}
              </p>
            )}
            {gpsSuccess && (
              <p className="mt-3 rounded-lg border border-[rgba(var(--accent-rgb),0.35)] bg-[rgba(var(--accent-rgb),0.1)] px-3 py-2 text-[12px] text-[var(--accent)]">
                {gpsSuccess}
              </p>
            )}

            <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11.5px] font-medium text-[#A1A1AA]">Shop Address</label>
                <input
                  type="text"
                  value={shopLocation.address}
                  onChange={(e) => onChangeShopLocation({ ...shopLocation, address: e.target.value })}
                  placeholder="Plot / Street / Landmark"
                  className="w-full rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-2 text-[13px] text-[#FAFAFA] placeholder:text-[#A1A1AA]/60 outline-none focus:border-[#3F3F46]"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11.5px] font-medium text-[#A1A1AA]">City / Area</label>
                <input
                  type="text"
                  value={shopLocation.cityArea}
                  onChange={(e) => {
                    setLocation(e.target.value)
                    onChangeShopLocation({ ...shopLocation, cityArea: e.target.value })
                  }}
                  placeholder="e.g. Saheed Nagar, Bhubaneswar"
                  className="w-full rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-2 text-[13px] text-[#FAFAFA] placeholder:text-[#A1A1AA]/60 outline-none focus:border-[#3F3F46]"
                />
              </div>
            </div>

            <div className="mt-3.5 grid gap-3.5 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11.5px] font-medium text-[#A1A1AA]">Latitude</label>
                <input
                  type="number"
                  step="0.0001"
                  value={shopLocation.lat}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value)
                    if (Number.isFinite(v)) onChangeShopLocation({ ...shopLocation, lat: v })
                  }}
                  className="w-full rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-2 font-mono text-[12.5px] text-[#FAFAFA] outline-none focus:border-[#3F3F46]"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11.5px] font-medium text-[#A1A1AA]">Longitude</label>
                <input
                  type="number"
                  step="0.0001"
                  value={shopLocation.lng}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value)
                    if (Number.isFinite(v)) onChangeShopLocation({ ...shopLocation, lng: v })
                  }}
                  className="w-full rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-2 font-mono text-[12.5px] text-[#FAFAFA] outline-none focus:border-[#3F3F46]"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11.5px] font-medium text-[#A1A1AA]">Delivery Radius</label>
                <div className="grid grid-cols-4 gap-1.5">
                  {DELIVERY_RADII_KM.map((km) => {
                    const active = shopLocation.deliveryRadiusKm === km
                    return (
                      <button
                        key={km}
                        type="button"
                        onClick={() => onChangeShopLocation({ ...shopLocation, deliveryRadiusKm: km })}
                        className={`cursor-pointer rounded-lg border py-2 font-mono text-[11.5px] font-medium transition-colors duration-150 ${
                          active
                            ? 'border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.14)] text-[var(--accent)]'
                            : 'border-[#27272A] bg-[#18181B] text-[#A1A1AA] hover:text-[#FAFAFA]'
                        }`}
                      >
                        {km}km
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>

            <div className="mt-4">
              <ShopMapCard
                lat={shopLocation.lat}
                lng={shopLocation.lng}
                radiusKm={shopLocation.deliveryRadiusKm}
                shopName={shopName || user.shop_name || 'Your Dukan'}
                cityArea={shopLocation.cityArea}
                onSelectCoords={(nextLat, nextLng) =>
                  onChangeShopLocation({ ...shopLocation, lat: nextLat, lng: nextLng })
                }
              />
            </div>
          </section>

          {/* Live Accent Theme Switcher */}
          <section className="rounded-xl border border-[#27272A] bg-[#111113] p-5">
            <div className="flex items-center gap-2">
              <Palette size={15} className="text-[var(--accent)]" />
              <h2 className="text-[14px] font-semibold text-[#FAFAFA]">Interface Accent Theme</h2>
            </div>
            <p className="mt-1 text-[12.5px] text-[#A1A1AA]">
              Choose your workspace accent color. Changes apply live across all tabs and persist to your profile.
            </p>

            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              {ACCENT_THEMES.map((t) => {
                const selected = accent === t.id
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onChangeAccent(t.id)}
                    className={`relative flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left text-[12.5px] font-medium transition-colors duration-150 ${
                      selected
                        ? 'border-[#3F3F46] bg-[#18181B] text-[#FAFAFA]'
                        : 'border-[#27272A] bg-[#09090B] text-[#A1A1AA] hover:bg-[#18181B]/60 hover:text-[#FAFAFA]'
                    }`}
                  >
                    {selected && (
                      <motion.span
                        layoutId="accent-selected-border"
                        transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                        style={{ borderColor: t.hex }}
                        className="pointer-events-none absolute inset-0 rounded-lg border"
                      />
                    )}
                    <span
                      style={{ backgroundColor: t.hex }}
                      className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full"
                    >
                      {selected && <Check size={10} color={t.fgHex} strokeWidth={3} />}
                    </span>
                    <span>{t.label}</span>
                  </button>
                )
              })}
            </div>
          </section>

          {/* Editable Dukan Profile */}
          <section className="rounded-xl border border-[#27272A] bg-[#111113] p-5">
            <div className="flex items-center gap-2">
              <Store size={15} className="text-[var(--accent)]" />
              <h2 className="text-[14px] font-semibold text-[#FAFAFA]">Dukan Profile</h2>
            </div>
            <p className="mt-1 text-[12.5px] text-[#A1A1AA]">
              Update your store details shown on the Dashboard and sidebar workspace header.
            </p>

            <form onSubmit={(e) => void handleSaveProfile(e)} className="mt-4 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11.5px] font-medium text-[#A1A1AA]">Dukan / Shop Name *</label>
                  <input
                    type="text"
                    required
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    className="w-full rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-2 text-[13px] text-[#FAFAFA] outline-none focus:border-[#3F3F46]"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11.5px] font-medium text-[#A1A1AA]">Shop Category</label>
                  <select
                    value={shopType}
                    onChange={(e) => setShopType(e.target.value)}
                    className="w-full rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-2 text-[13px] text-[#FAFAFA] outline-none focus:border-[#3F3F46]"
                  >
                    {SHOP_TYPES.map((st) => (
                      <option key={st} value={st} className="bg-[#111113]">
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11.5px] font-medium text-[#A1A1AA]">Owner Name *</label>
                  <input
                    type="text"
                    required
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    className="w-full rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-2 text-[13px] text-[#FAFAFA] outline-none focus:border-[#3F3F46]"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11.5px] font-medium text-[#A1A1AA]">Location</label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="City / Market"
                    className="w-full rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-2 text-[13px] text-[#FAFAFA] outline-none focus:border-[#3F3F46]"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11.5px] font-medium text-[#A1A1AA]">Phone</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98610 00000"
                    className="w-full rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-2 text-[13px] text-[#FAFAFA] outline-none focus:border-[#3F3F46]"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11.5px] font-medium text-[#A1A1AA]">Account Email</label>
                  <input
                    type="email"
                    value={email}
                    disabled
                    className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 font-mono text-[12.5px] text-[#A1A1AA] outline-none"
                  />
                </div>
              </div>

              {error && (
                <p className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">
                  {error}
                </p>
              )}

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="submit"
                  disabled={saving}
                  className="cursor-pointer rounded-lg bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-[var(--accent-fg)] transition-opacity duration-150 hover:opacity-90 disabled:opacity-60"
                >
                  {saving ? 'Saving…' : 'Save Dukan Profile'}
                </button>
                {savedNotice && (
                  <span className="inline-flex items-center gap-1 text-[12.5px] text-[var(--accent)]">
                    <Check size={14} /> Profile saved
                  </span>
                )}
              </div>
            </form>
          </section>

          {/* Custom Wake & Voice Trigger */}
          <section className="rounded-xl border border-[#27272A] bg-[#111113] p-5">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <div className="flex items-center gap-2">
                  <Ear size={15} className="text-[var(--accent)]" />
                  <h2 className="text-[14px] font-semibold text-[#FAFAFA]">
                    Custom Wake &amp; Voice Trigger
                  </h2>
                </div>
                <p className="mt-1 text-[12.5px] text-[#A1A1AA]">
                  Customize the hands-free wake phrase and confirmation word used in Voice &amp; Chat.
                </p>
              </div>

              <button
                type="button"
                onClick={() => onChangeWakeConfig({ ...DEFAULT_WAKE_CONFIG })}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-1.5 text-[12px] font-medium text-[#A1A1AA] transition-colors duration-150 hover:border-[#3F3F46] hover:text-[#FAFAFA]"
              >
                <RotateCcw size={12} />
                <span>Reset to Default</span>
              </button>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <label className="block text-[11.5px] font-medium text-[#A1A1AA]">Wake Phrase</label>
                <input
                  type="text"
                  value={wakeConfig.wakePhrase}
                  onChange={(e) =>
                    onChangeWakeConfig({ ...wakeConfig, wakePhrase: e.target.value })
                  }
                  onBlur={() => {
                    if (!wakeConfig.wakePhrase.trim()) {
                      onChangeWakeConfig({ ...wakeConfig, wakePhrase: DEFAULT_WAKE_CONFIG.wakePhrase })
                    }
                  }}
                  placeholder="Hello BhashaOps"
                  className="w-full rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-2 text-[13px] text-[#FAFAFA] outline-none focus:border-[#3F3F46]"
                />
                <div className="flex flex-wrap gap-1.5">
                  {WAKE_PHRASE_PRESETS.map((phrase) => {
                    const active = wakeConfig.wakePhrase.trim().toLowerCase() === phrase.toLowerCase()
                    return (
                      <button
                        key={phrase}
                        type="button"
                        onClick={() => onChangeWakeConfig({ ...wakeConfig, wakePhrase: phrase })}
                        className={`cursor-pointer rounded-md border px-2 py-0.5 text-[11px] transition-colors duration-150 ${
                          active
                            ? 'border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.12)] text-[var(--accent)]'
                            : 'border-[#27272A] bg-[#09090B] text-[#A1A1AA] hover:text-[#FAFAFA]'
                        }`}
                      >
                        {phrase}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-[11.5px] font-medium text-[#A1A1AA]">Confirm Word</label>
                <input
                  type="text"
                  value={wakeConfig.confirmWord}
                  onChange={(e) =>
                    onChangeWakeConfig({ ...wakeConfig, confirmWord: e.target.value })
                  }
                  onBlur={() => {
                    if (!wakeConfig.confirmWord.trim()) {
                      onChangeWakeConfig({ ...wakeConfig, confirmWord: DEFAULT_WAKE_CONFIG.confirmWord })
                    }
                  }}
                  placeholder="hmm"
                  className="w-full rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-2 font-mono text-[13px] text-[#FAFAFA] outline-none focus:border-[#3F3F46]"
                />
                <div className="flex flex-wrap gap-1.5">
                  {CONFIRM_WORD_PRESETS.map((word) => {
                    const active = wakeConfig.confirmWord.trim().toLowerCase() === word.toLowerCase()
                    return (
                      <button
                        key={word}
                        type="button"
                        onClick={() => onChangeWakeConfig({ ...wakeConfig, confirmWord: word })}
                        className={`cursor-pointer rounded-md border px-2.5 py-0.5 font-mono text-[11px] transition-colors duration-150 ${
                          active
                            ? 'border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.12)] text-[var(--accent)]'
                            : 'border-[#27272A] bg-[#09090B] text-[#A1A1AA] hover:text-[#FAFAFA]'
                        }`}
                      >
                        {word}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-[11.5px] font-medium text-[#A1A1AA]">
                  Stop Conversation Word
                </label>
                <input
                  type="text"
                  value={wakeConfig.stopWord}
                  onChange={(e) =>
                    onChangeWakeConfig({ ...wakeConfig, stopWord: e.target.value })
                  }
                  onBlur={() => {
                    if (!wakeConfig.stopWord.trim()) {
                      onChangeWakeConfig({ ...wakeConfig, stopWord: DEFAULT_WAKE_CONFIG.stopWord })
                    }
                  }}
                  placeholder="Bas kar"
                  className="w-full rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-2 text-[13px] text-[#FAFAFA] outline-none focus:border-[#3F3F46]"
                />
                <div className="flex flex-wrap gap-1.5">
                  {STOP_WORD_PRESETS.map((word) => {
                    const active = wakeConfig.stopWord.trim().toLowerCase() === word.toLowerCase()
                    return (
                      <button
                        key={word}
                        type="button"
                        onClick={() => onChangeWakeConfig({ ...wakeConfig, stopWord: word })}
                        className={`cursor-pointer rounded-md border px-2 py-0.5 text-[11px] transition-colors duration-150 ${
                          active
                            ? 'border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.12)] text-[var(--accent)]'
                            : 'border-[#27272A] bg-[#09090B] text-[#A1A1AA] hover:text-[#FAFAFA]'
                        }`}
                      >
                        {word}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>

            <div className="mt-3 rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 font-mono text-[11.5px] text-[#A1A1AA]">
              Active trigger: Say{' '}
              <span className="text-[#FAFAFA]">&ldquo;{wakeConfig.wakePhrase || DEFAULT_WAKE_CONFIG.wakePhrase}&rdquo;</span>{' '}
              →{' '}
              <span className="text-[var(--accent)]">&ldquo;{wakeConfig.confirmWord || DEFAULT_WAKE_CONFIG.confirmWord}&rdquo;</span>{' '}
              to start ·{' '}
              <span className="text-amber-300">&ldquo;{wakeConfig.stopWord || DEFAULT_WAKE_CONFIG.stopWord}&rdquo;</span>{' '}
              to pause.
            </div>
          </section>

          {/* Session & Account / Logout */}
          <section className="rounded-xl border border-[#27272A] bg-[#111113] p-5">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-[14px] font-semibold text-[#FAFAFA]">Session &amp; Account</h2>
                <p className="mt-1 text-[12.5px] text-[#A1A1AA]">
                  Signed in as <span className="text-[#FAFAFA]">{user.owner_name || user.name}</span> (
                  <span className="font-mono text-[12px]">{user.email}</span>)
                </p>
              </div>

              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={onLogout}
                className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-red-500/35 bg-red-500/10 px-4 py-2 text-[12.5px] font-medium text-red-300 transition-colors duration-150 hover:bg-red-500/20"
              >
                <LogOut size={14} />
                <span>Logout</span>
              </motion.button>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
