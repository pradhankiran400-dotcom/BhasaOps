import { animate, motion } from 'framer-motion'
import {
  ArrowRight,
  MapPin,
  Menu,
  MessageSquare,
  RefreshCw,
  Store,
  TableProperties,
  Users,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  estimateOrderInr,
  formatOrderAmount,
  formatUpdatedTime,
  type DashboardSummary,
  type Order,
  type UserProfile,
} from '../lib/api'
import type { ShopLocation } from '../lib/location'

function AnimatedCounter({ value, prefix = '' }: { value: number; prefix?: string }) {
  const [display, setDisplay] = useState(value)
  const prevRef = useRef(value)

  useEffect(() => {
    const from = prevRef.current
    prevRef.current = value
    if (from === value) {
      setDisplay(value)
      return
    }
    const controls = animate(from, value, {
      duration: 0.35,
      ease: 'easeOut',
      onUpdate: (latest) => setDisplay(Math.round(latest)),
    })
    return () => controls.stop()
  }, [value])

  return (
    <span>
      {prefix}
      {display.toLocaleString('en-IN')}
    </span>
  )
}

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
  user: UserProfile
  shopLocation: ShopLocation
  summary: DashboardSummary | null
  orders: Order[]
  customersCount: number
  syncing: boolean
  onRefresh: () => void
  onOpenChat: () => void
  onOpenOrders: () => void
  onOpenCustomers: () => void
  onOpenLocationSettings: () => void
  onViewOrder: (orderId: string) => void
  onOpenMobileMenu: () => void
}

export function DashboardPage({
  user,
  shopLocation,
  summary,
  orders,
  customersCount,
  syncing,
  onRefresh,
  onOpenChat,
  onOpenOrders,
  onOpenCustomers,
  onOpenLocationSettings,
  onViewOrder,
  onOpenMobileMenu,
}: Props) {
  const computed = useMemo<DashboardSummary>(() => {
    if (summary) return summary
    const confirmed_count = orders.filter((o) =>
      ['Confirmed', 'Out for Delivery', 'Delivered'].includes(o.status),
    ).length
    const cancelled_count = orders.filter((o) => o.status === 'Cancelled').length
    const refund_count = orders.filter((o) => o.status === 'Refund Initiated').length
    const today_revenue = orders
      .filter((o) => o.status !== 'Cancelled' && o.status !== 'Refund Initiated')
      .reduce((acc, o) => acc + estimateOrderInr(o), 0)
    return {
      today_orders_count: orders.length,
      today_revenue,
      confirmed_count,
      cancelled_count,
      refund_count,
      recent_activity: orders.slice(0, 6),
    }
  }, [summary, orders])

  const shopName = user.shop_name?.trim() || 'My Dukan'
  const shopType = user.shop_type?.trim() || 'Kirana & General Store'
  const location = shopLocation.cityArea?.trim() || user.location?.trim() || 'India'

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
          <h1 className="text-[14px] font-semibold text-[#FAFAFA]">Dashboard</h1>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#27272A] bg-[#111113] px-3 py-1.5 text-[12.5px] font-medium text-[#FAFAFA] transition-colors duration-150 hover:bg-[#18181B]"
        >
          <RefreshCw size={13} className={syncing ? 'animate-spin text-[var(--accent)]' : 'text-[#A1A1AA]'} />
          <span>Refresh</span>
        </button>
      </header>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="mx-auto max-w-6xl space-y-6">
          {/* Dukan Banner & Quick Actions */}
          <section className="relative flex flex-col justify-between gap-4 overflow-hidden rounded-xl border border-[#27272A] bg-[#111113] p-5 lg:flex-row lg:items-center">
            {/* Subtle geometric vector storefront accent */}
            <svg
              aria-hidden
              viewBox="0 0 180 120"
              className="pointer-events-none absolute -right-4 -top-4 h-32 w-44 text-[#27272A]/60"
              fill="none"
            >
              <path d="M24 38h132l-10-20H34L24 38Z" stroke="currentColor" strokeWidth="1.2" />
              <path d="M36 38v56h108V38" stroke="currentColor" strokeWidth="1.2" />
              <path d="M56 38c0 6-5 10-10 10s-10-4-10-10M78 38c0 6-5 10-10 10s-10-4-10-10M100 38c0 6-5 10-10 10s-10-4-10-10M122 38c0 6-5 10-10 10s-10-4-10-10M144 38c0 6-5 10-10 10s-10-4-10-10" stroke="currentColor" strokeWidth="1.1" />
              <rect x="64" y="60" width="52" height="34" rx="2" stroke="currentColor" strokeWidth="1.1" />
            </svg>
            <div className="relative space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-md border border-[rgba(var(--accent-rgb),0.35)] bg-[rgba(var(--accent-rgb),0.1)] px-2 py-0.5 text-[11.5px] font-medium text-[var(--accent)]">
                  <Store size={12} />
                  {shopType}
                </span>
                <button
                  type="button"
                  onClick={onOpenLocationSettings}
                  title="Edit Shop Location & Delivery Map"
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#27272A] bg-[#09090B] px-2 py-0.5 text-[11.5px] text-[#A1A1AA] transition-colors duration-150 hover:border-[#3F3F46] hover:text-[#FAFAFA]"
                >
                  <MapPin size={11} className="text-[var(--accent)]" />
                  <span>{location}</span>
                  <span className="text-[#27272A]">·</span>
                  <span className="font-mono text-[10.5px]">{shopLocation.deliveryRadiusKm}km</span>
                </button>
              </div>
              <h2 className="text-lg font-semibold tracking-tight text-[#FAFAFA]">{shopName}</h2>
              <p className="text-[12.5px] text-[#A1A1AA]">
                Welcome back, {user.owner_name || user.name}. Manage voice orders, ledger status, and repeat buyers.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onOpenChat}
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-[12.5px] font-semibold text-[var(--accent-fg)] transition-opacity duration-150 hover:opacity-90"
              >
                <MessageSquare size={14} />
                <span>Voice &amp; Chat</span>
              </button>
              <button
                type="button"
                onClick={onOpenOrders}
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#27272A] bg-[#18181B] px-3.5 py-2 text-[12.5px] font-medium text-[#FAFAFA] transition-colors duration-150 hover:border-[#3F3F46]"
              >
                <TableProperties size={14} className="text-[#A1A1AA]" />
                <span>Orders Ledger</span>
              </button>
              <button
                type="button"
                onClick={onOpenCustomers}
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#27272A] bg-[#18181B] px-3.5 py-2 text-[12.5px] font-medium text-[#FAFAFA] transition-colors duration-150 hover:border-[#3F3F46]"
              >
                <Users size={14} className="text-[#A1A1AA]" />
                <span>Customers ({customersCount})</span>
              </button>
            </div>
          </section>

          {/* Key Store Metrics */}
          <section className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[#27272A] bg-[#111113] p-4">
              <div className="text-[12px] font-medium text-[#A1A1AA]">Today&apos;s Orders</div>
              <div className="mt-2 font-mono text-2xl font-semibold text-[#FAFAFA]">
                <AnimatedCounter value={computed.today_orders_count} />
              </div>
              <div className="mt-1 text-[11.5px] text-[#A1A1AA]">Synced with SQLite ledger</div>
            </div>

            <div className="rounded-xl border border-[#27272A] bg-[#111113] p-4">
              <div className="text-[12px] font-medium text-[#A1A1AA]">Today&apos;s Revenue</div>
              <div className="mt-2 font-mono text-2xl font-semibold text-[var(--accent)]">
                <AnimatedCounter value={computed.today_revenue} prefix="₹" />
              </div>
              <div className="mt-1 text-[11.5px] text-[#A1A1AA]">Active &amp; delivered orders</div>
            </div>

            <div className="rounded-xl border border-[#27272A] bg-[#111113] p-4">
              <div className="text-[12px] font-medium text-[#A1A1AA]">Confirmed / Fulfilled</div>
              <div className="mt-2 font-mono text-2xl font-semibold text-[#FAFAFA]">
                <AnimatedCounter value={computed.confirmed_count} />
              </div>
              <div className="mt-1 text-[11.5px] text-[#A1A1AA]">Confirmed, out, or delivered</div>
            </div>

            <div className="rounded-xl border border-[#27272A] bg-[#111113] p-4">
              <div className="text-[12px] font-medium text-[#A1A1AA]">Cancelled Orders</div>
              <div className="mt-2 font-mono text-2xl font-semibold text-[#FAFAFA]">
                <AnimatedCounter value={computed.cancelled_count} />
              </div>
              <div className="mt-1 text-[11.5px] text-[#A1A1AA]">
                {computed.refund_count > 0
                  ? `${computed.refund_count} refund initiated`
                  : 'No pending refunds'}
              </div>
            </div>
          </section>

          {/* Recent Order Activity */}
          <section className="rounded-xl border border-[#27272A] bg-[#111113]">
            <div className="flex items-center justify-between border-b border-[#27272A] px-5 py-3.5">
              <div>
                <h3 className="text-[13.5px] font-semibold text-[#FAFAFA]">Recent Order Activity</h3>
                <p className="text-[11.5px] text-[#A1A1AA]">Latest mutations from voice and chat requests</p>
              </div>
              <button
                type="button"
                onClick={onOpenOrders}
                className="inline-flex cursor-pointer items-center gap-1 text-[12px] font-medium text-[var(--accent)] hover:underline"
              >
                <span>View all</span>
                <ArrowRight size={13} />
              </button>
            </div>

            {computed.recent_activity.length === 0 ? (
              <motion.div
                initial={{ x: 0 }}
                animate={{ x: [0, -3, 3, -2, 0] }}
                transition={{ duration: 0.45, ease: 'easeInOut' }}
                className="px-5 py-10 text-center text-[13px] text-[#A1A1AA]"
              >
                No order activity recorded yet. Start by placing an order in Voice &amp; Chat.
              </motion.div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[#27272A] text-[11.5px] font-medium text-[#A1A1AA]">
                      <th className="px-5 py-2.5">Order ID</th>
                      <th className="px-5 py-2.5">Customer</th>
                      <th className="px-5 py-2.5">Items</th>
                      <th className="px-5 py-2.5">Amount</th>
                      <th className="px-5 py-2.5">Status</th>
                      <th className="px-5 py-2.5 text-right">Updated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#27272A] text-[13px]">
                    {computed.recent_activity.map((order) => (
                      <motion.tr
                        key={order.order_id}
                        layout
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ duration: 0.16 }}
                        onClick={() => onViewOrder(order.order_id)}
                        className="cursor-pointer transition-colors duration-150 hover:bg-[#18181B]/70"
                      >
                        <td className="whitespace-nowrap px-5 py-3 font-mono text-[12.5px] font-medium text-[#FAFAFA]">
                          #{order.order_id}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 font-medium text-[#FAFAFA]">
                          {order.customer}
                        </td>
                        <td className="max-w-sm truncate px-5 py-3 text-[#A1A1AA]" title={order.items}>
                          {order.items}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 font-mono text-[12.5px] text-[#FAFAFA]">
                          {formatOrderAmount(order)}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3">
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11.5px] font-medium ${statusPillClasses(
                              order.status,
                            )}`}
                          >
                            {order.status}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-right font-mono text-[11.5px] text-[#A1A1AA]">
                          {formatUpdatedTime(order.updated_at)}
                        </td>
                      </motion.tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
