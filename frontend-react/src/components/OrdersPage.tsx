import { motion } from 'framer-motion'
import { Menu, PackageOpen, RefreshCw, Search, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { formatOrderAmount, formatUpdatedTime, type Order } from '../lib/api'

const FILTER_TABS = ['All', 'Confirmed', 'Cancelled', 'Refund Initiated', 'Delivered'] as const
type FilterTab = (typeof FILTER_TABS)[number]

function statusPillClasses(status: string): string {
  switch (status) {
    case 'Confirmed':
      return 'border-[rgba(var(--accent-rgb),0.35)] bg-[rgba(var(--accent-rgb),0.1)] text-[var(--accent)]'
    case 'Delivered':
      return 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
    case 'Out for Delivery':
      return 'border-sky-500/25 bg-sky-500/10 text-sky-300'
    case 'Refund Initiated':
      return 'border-amber-500/25 bg-amber-500/10 text-amber-300'
    case 'Cancelled':
      return 'border-zinc-700 bg-zinc-800/80 text-[#A1A1AA]'
    default:
      return 'border-[#27272A] bg-[#18181B] text-[#A1A1AA]'
  }
}

interface Props {
  orders: Order[]
  error: string | null
  syncing: boolean
  onRefresh: () => void
  focusedOrderId: string | null
  onClearFocusedOrder: () => void
  onOpenMobileMenu: () => void
}

export function OrdersPage({
  orders,
  error,
  syncing,
  onRefresh,
  focusedOrderId,
  onClearFocusedOrder,
  onOpenMobileMenu,
}: Props) {
  const [query, setQuery] = useState('')
  const [activeFilter, setActiveFilter] = useState<FilterTab>('All')

  useEffect(() => {
    if (!focusedOrderId) return
    setActiveFilter('All')
    setQuery(focusedOrderId)
    const timer = setTimeout(() => onClearFocusedOrder(), 2500)
    return () => clearTimeout(timer)
  }, [focusedOrderId, onClearFocusedOrder])

  const counts = useMemo(() => {
    const map: Record<string, number> = { All: orders.length }
    for (const o of orders) {
      map[o.status] = (map[o.status] ?? 0) + 1
    }
    return map
  }, [orders])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^#/, '')
    return orders.filter((o) => {
      if (activeFilter !== 'All' && o.status !== activeFilter) return false
      if (!q) return true
      return (
        o.order_id.toLowerCase().includes(q) ||
        o.customer.toLowerCase().includes(q) ||
        o.items.toLowerCase().includes(q)
      )
    })
  }, [orders, activeFilter, query])

  return (
    <div className="flex h-screen flex-1 flex-col bg-[#09090B]">
      {/* Page Header */}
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
          <h1 className="text-[14px] font-semibold text-[#FAFAFA]">Orders Ledger</h1>
          <span className="rounded border border-[#27272A] bg-[#111113] px-1.5 py-0.5 font-mono text-[11px] text-[#A1A1AA]">
            {orders.length} total
          </span>
        </div>

        <motion.button
          type="button"
          whileHover={{ x: [0, -2, 2, -1, 0] }}
          whileTap={{ scale: 0.96 }}
          transition={{ duration: 0.3 }}
          onClick={onRefresh}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#27272A] bg-[#111113] px-3 py-1.5 text-[12.5px] font-medium text-[#FAFAFA] transition-colors duration-150 hover:bg-[#18181B]"
        >
          <RefreshCw size={13} className={syncing ? 'animate-spin text-[var(--accent)]' : 'text-[#A1A1AA]'} />
          <span>Refresh</span>
        </motion.button>
      </header>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="mx-auto max-w-6xl space-y-4">
          {/* Controls Row: Search + Status Filter Tabs */}
          <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
            <div className="relative w-full lg:max-w-xs">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#A1A1AA]"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search Order ID or customer…"
                className="w-full rounded-lg border border-[#27272A] bg-[#18181B] py-1.5 pl-8 pr-8 text-[13px] text-[#FAFAFA] placeholder:text-[#A1A1AA]/70 outline-none transition-colors duration-150 focus:border-[#3F3F46]"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#A1A1AA] hover:text-[#FAFAFA]"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            {/* Status Filter Tabs */}
            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#27272A] bg-[#111113] p-1">
              {FILTER_TABS.map((tab) => {
                const active = activeFilter === tab
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setActiveFilter(tab)}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors duration-150 ${
                      active
                        ? 'bg-[#18181B] text-[#FAFAFA]'
                        : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                    }`}
                  >
                    <span>{tab}</span>
                    <span className="font-mono text-[10.5px] text-[#A1A1AA]">{counts[tab] ?? 0}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {error && orders.length === 0 && (
            <div className="rounded-xl border border-[#27272A] bg-[#111113] p-4 text-[13px] text-[#A1A1AA]">
              Unable to reach FastAPI at <code className="font-mono text-[#FAFAFA]">127.0.0.1:8000</code>. Start the
              backend server and click Refresh.
            </div>
          )}

          {/* Data Table */}
          <div className="overflow-x-auto rounded-xl border border-[#27272A] bg-[#111113]">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[#27272A] text-[11.5px] font-medium text-[#A1A1AA]">
                  <th className="px-4 py-3">Order ID</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Items</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Last Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#27272A] text-[13px]">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-[13px] text-[#A1A1AA]">
                      <motion.div
                        initial={{ x: 0 }}
                        animate={{ x: [0, -3, 3, -2, 0] }}
                        transition={{ duration: 0.45, ease: 'easeInOut' }}
                        className="inline-flex flex-col items-center gap-2"
                      >
                        <PackageOpen size={20} className="text-[#A1A1AA]/80" />
                        <span>No orders match the current filter.</span>
                      </motion.div>
                    </td>
                  </tr>
                ) : (
                  filtered.map((order) => {
                    const isFocused = focusedOrderId === order.order_id
                    return (
                      <tr
                        key={order.order_id}
                        className={`transition-colors duration-150 ${
                          isFocused ? 'bg-[rgba(var(--accent-rgb),0.1)]' : 'hover:bg-[#18181B]/70'
                        }`}
                      >
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-[12.5px] font-medium text-[#FAFAFA]">
                          #{order.order_id}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-medium text-[#FAFAFA]">
                          {order.customer}
                        </td>
                        <td className="max-w-md truncate px-4 py-3 text-[#A1A1AA]" title={order.items}>
                          {order.items}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-[12.5px] text-[#FAFAFA]">
                          {formatOrderAmount(order)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <motion.span
                            whileHover={order.status === 'Cancelled' ? { x: [0, -3, 3, -2, 0] } : undefined}
                            transition={{ duration: 0.35 }}
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11.5px] font-medium ${statusPillClasses(
                              order.status,
                            )}`}
                          >
                            {order.status}
                          </motion.span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[11.5px] text-[#A1A1AA]">
                          {formatUpdatedTime(order.updated_at)}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}
