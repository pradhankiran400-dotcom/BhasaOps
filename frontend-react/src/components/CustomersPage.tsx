import { AnimatePresence, motion } from 'framer-motion'
import { MapPin, Menu, MessageSquarePlus, Phone, Plus, Trash2, UserPlus, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import type { Customer, CustomerCreatePayload } from '../lib/api'

interface Props {
  customers: Customer[]
  onAddCustomer: (payload: CustomerCreatePayload) => Promise<void>
  onDeleteCustomer: (id: number) => Promise<void>
  onStartOrderForCustomer: (customer: Customer) => void
  onOpenMobileMenu: () => void
}

export function CustomersPage({
  customers,
  onAddCustomer,
  onDeleteCustomer,
  onStartOrderForCustomer,
  onOpenMobileMenu,
}: Props) {
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [udhaar, setUdhaar] = useState('')
  const [notes, setNotes] = useState('')

  const totalUdhaar = customers.reduce((sum, c) => sum + (Number(c.pending_udhaar) || 0), 0)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    setSaving(true)
    try {
      await onAddCustomer({
        name: name.trim(),
        phone: phone.trim(),
        default_address: address.trim(),
        pending_udhaar: Math.max(0, parseFloat(udhaar) || 0),
        notes: notes.trim(),
      })
      setName('')
      setPhone('')
      setAddress('')
      setUdhaar('')
      setNotes('')
      setShowForm(false)
    } finally {
      setSaving(false)
    }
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
          <h1 className="text-[14px] font-semibold text-[#FAFAFA]">Regular Customers</h1>
          <span className="rounded border border-[#27272A] bg-[#111113] px-1.5 py-0.5 font-mono text-[11px] text-[#A1A1AA]">
            {customers.length} saved
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden font-mono text-[12px] text-[#A1A1AA] sm:inline">
            Total Udhaar:{' '}
            <span className={totalUdhaar > 0 ? 'text-amber-300' : 'text-[#FAFAFA]'}>
              ₹{totalUdhaar.toLocaleString('en-IN')}
            </span>
          </span>
          <button
            type="button"
            onClick={() => setShowForm((s) => !s)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-[12.5px] font-semibold text-[var(--accent-fg)] transition-opacity duration-150 hover:opacity-90"
          >
            {showForm ? <X size={14} /> : <Plus size={14} />}
            <span>{showForm ? 'Close' : 'Add Customer'}</span>
          </button>
        </div>
      </header>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="mx-auto max-w-6xl space-y-5">
          <AnimatePresence initial={false}>
            {showForm && (
              <motion.form
                key="add-customer-form"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                onSubmit={(e) => void handleSubmit(e)}
                className="rounded-xl border border-[#27272A] bg-[#111113] p-5"
              >
                <div className="mb-3.5 flex items-center gap-2 text-[13.5px] font-semibold text-[#FAFAFA]">
                  <UserPlus size={15} className="text-[var(--accent)]" />
                  <span>Save Repeat Customer</span>
                </div>

                <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-[11.5px] text-[#A1A1AA]">Customer Name *</label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Bijay Mohanty"
                      className="w-full rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-1.5 text-[13px] text-[#FAFAFA] placeholder:text-[#A1A1AA]/60 outline-none focus:border-[#3F3F46]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11.5px] text-[#A1A1AA]">Phone</label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 94370 00000"
                      className="w-full rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-1.5 text-[13px] text-[#FAFAFA] placeholder:text-[#A1A1AA]/60 outline-none focus:border-[#3F3F46]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11.5px] text-[#A1A1AA]">Default Address</label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Locality / Landmark"
                      className="w-full rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-1.5 text-[13px] text-[#FAFAFA] placeholder:text-[#A1A1AA]/60 outline-none focus:border-[#3F3F46]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11.5px] text-[#A1A1AA]">Pending Udhaar (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={udhaar}
                      onChange={(e) => setUdhaar(e.target.value)}
                      placeholder="0"
                      className="w-full rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-1.5 font-mono text-[13px] text-[#FAFAFA] placeholder:text-[#A1A1AA]/60 outline-none focus:border-[#3F3F46]"
                    />
                  </div>
                </div>

                <div className="mt-3.5 flex flex-col gap-3 sm:flex-row sm:items-end">
                  <div className="flex-1">
                    <label className="mb-1 block text-[11.5px] text-[#A1A1AA]">Notes / Preferences</label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="e.g. Monthly grocery buyer, prefers 5kg Atta bags"
                      className="w-full rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-1.5 text-[13px] text-[#FAFAFA] placeholder:text-[#A1A1AA]/60 outline-none focus:border-[#3F3F46]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={saving || !name.trim()}
                    className="cursor-pointer rounded-lg bg-[var(--accent)] px-4 py-2 text-[12.5px] font-semibold text-[var(--accent-fg)] transition-opacity duration-150 hover:opacity-90 disabled:opacity-50"
                  >
                    {saving ? 'Saving…' : 'Save Customer'}
                  </button>
                </div>
              </motion.form>
            )}
          </AnimatePresence>

          {/* Customer Cards Grid */}
          {customers.length === 0 ? (
            <motion.div
              initial={{ x: 0 }}
              animate={{ x: [0, -3, 3, -2, 0] }}
              transition={{ duration: 0.45, ease: 'easeInOut' }}
              className="rounded-xl border border-[#27272A] bg-[#111113] p-10 text-center text-[13px] text-[#A1A1AA]"
            >
              No repeat customers saved yet. Click &ldquo;Add Customer&rdquo; to register regular buyers.
            </motion.div>
          ) : (
            <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
              <AnimatePresence initial={false}>
                {customers.map((c) => (
                  <motion.div
                    key={c.id}
                    layout
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={{ duration: 0.15 }}
                    className="flex flex-col justify-between rounded-xl border border-[#27272A] bg-[#111113] p-4"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-[14px] font-semibold text-[#FAFAFA]">{c.name}</h3>
                          {c.phone && (
                            <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[11.5px] text-[#A1A1AA]">
                              <Phone size={11} />
                              <span>{c.phone}</span>
                            </div>
                          )}
                        </div>

                        <span
                          className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium ${
                            c.pending_udhaar > 0
                              ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                              : 'border-[#27272A] bg-[#18181B] text-[#A1A1AA]'
                          }`}
                        >
                          Udhaar: ₹{Number(c.pending_udhaar || 0).toLocaleString('en-IN')}
                        </span>
                      </div>

                      {c.default_address && (
                        <div className="flex items-start gap-1.5 text-[12px] text-[#A1A1AA]">
                          <MapPin size={12} className="mt-0.5 shrink-0" />
                          <span>{c.default_address}</span>
                        </div>
                      )}

                      {c.notes && (
                        <p className="rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-[12px] text-[#A1A1AA]">
                          {c.notes}
                        </p>
                      )}
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#27272A] pt-3">
                      <button
                        type="button"
                        onClick={() => onStartOrderForCustomer(c)}
                        className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[rgba(var(--accent-rgb),0.4)] bg-[rgba(var(--accent-rgb),0.1)] px-3 py-1.5 text-[12px] font-medium text-[var(--accent)] transition-colors duration-150 hover:bg-[rgba(var(--accent-rgb),0.18)]"
                      >
                        <MessageSquarePlus size={13} />
                        <span>Start Order</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void onDeleteCustomer(c.id)}
                        title={`Remove ${c.name}`}
                        aria-label={`Remove ${c.name}`}
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#27272A] bg-[#18181B] text-[#A1A1AA] transition-colors duration-150 hover:border-red-500/40 hover:text-red-400"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
