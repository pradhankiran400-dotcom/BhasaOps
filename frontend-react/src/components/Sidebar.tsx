import { motion } from 'framer-motion'
import {
  GitCommitHorizontal,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  TableProperties,
  Users,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState, type ComponentType } from 'react'
import type { UserProfile } from '../lib/api'

export type NavTab = 'dashboard' | 'chat' | 'orders' | 'customers' | 'pipeline' | 'settings'

interface NavItem {
  id: NavTab
  label: string
  icon: ComponentType<{ size?: number; strokeWidth?: number; className?: string }>
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'chat', label: 'Voice & Chat', icon: MessageSquare },
  { id: 'orders', label: 'Orders Ledger', icon: TableProperties },
  { id: 'customers', label: 'Regular Customers', icon: Users },
  { id: 'pipeline', label: 'Pipeline & Model Proof', icon: GitCommitHorizontal },
  { id: 'settings', label: 'Settings', icon: Settings },
]

interface Props {
  activeTab: NavTab
  onSelectTab: (tab: NavTab) => void
  collapsed: boolean
  onToggleCollapse: () => void
  mobileOpen: boolean
  onCloseMobile: () => void
  user: UserProfile
  onLogout: () => void
  ordersCount: number
  customersCount: number
  hasTrace: boolean
  handsFreeActive?: boolean
}

export function Sidebar({
  activeTab,
  onSelectTab,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  user,
  onLogout,
  ordersCount,
  customersCount,
  hasTrace,
  handsFreeActive = false,
}: Props) {
  const mobileDrawerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!mobileOpen && mobileDrawerRef.current) {
      const activeEl = document.activeElement
      if (activeEl instanceof HTMLElement && mobileDrawerRef.current.contains(activeEl)) {
        activeEl.blur()
      }
    }
  }, [mobileOpen])

  return (
    <>
      {/* Desktop persistent sidebar: 240px expanded, 68px icon rail */}
      <aside
        style={{ width: collapsed ? 68 : 240 }}
        className="hidden h-screen shrink-0 flex-col border-r border-[#27272A] bg-[#111113] transition-[width] duration-150 ease-out md:flex"
      >
        <SidebarContent
          layoutGroup="desktop"
          activeTab={activeTab}
          onSelectTab={onSelectTab}
          collapsed={collapsed}
          onToggleCollapse={onToggleCollapse}
          user={user}
          onLogout={onLogout}
          ordersCount={ordersCount}
          customersCount={customersCount}
          hasTrace={hasTrace}
          handsFreeActive={handsFreeActive}
        />
      </aside>

      {/* Mobile slide-over drawer */}
      <div
        ref={mobileDrawerRef}
        inert={!mobileOpen}
        className={`fixed inset-0 z-40 md:hidden ${mobileOpen ? 'pointer-events-auto' : 'pointer-events-none'}`}
      >
        <div
          onClick={onCloseMobile}
          className={`absolute inset-0 bg-black/60 transition-opacity duration-150 ${
            mobileOpen ? 'opacity-100' : 'opacity-0'
          }`}
        />
        <aside
          className={`relative flex h-full w-[240px] flex-col border-r border-[#27272A] bg-[#111113] transition-transform duration-150 ease-out ${
            mobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <SidebarContent
            layoutGroup="mobile"
            activeTab={activeTab}
            onSelectTab={(t) => {
              onSelectTab(t)
              onCloseMobile()
            }}
            collapsed={false}
            onCloseMobile={onCloseMobile}
            user={user}
            onLogout={onLogout}
            ordersCount={ordersCount}
            customersCount={customersCount}
            hasTrace={hasTrace}
            handsFreeActive={handsFreeActive}
          />
        </aside>
      </div>
    </>
  )
}

function SidebarContent({
  layoutGroup,
  activeTab,
  onSelectTab,
  collapsed,
  onToggleCollapse,
  onCloseMobile,
  user,
  onLogout,
  ordersCount,
  customersCount,
  hasTrace,
  handsFreeActive,
}: {
  layoutGroup: string
  activeTab: NavTab
  onSelectTab: (tab: NavTab) => void
  collapsed: boolean
  onToggleCollapse?: () => void
  onCloseMobile?: () => void
  user: UserProfile
  onLogout: () => void
  ordersCount: number
  customersCount: number
  hasTrace: boolean
  handsFreeActive?: boolean
}) {
  return (
    <div className="flex h-full flex-col justify-between">
      <div>
        {/* Brand header */}
        <div
          className={`flex h-14 items-center border-b border-[#27272A] ${
            collapsed ? 'justify-center px-2' : 'justify-between px-3.5'
          }`}
        >
          {!collapsed && (
            <div className="flex min-w-0 items-center gap-2 overflow-hidden">
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[#27272A] bg-[#18181B]">
                <span className="font-mono text-[11px] font-semibold text-[#FAFAFA]">B</span>
                <span className="ml-0.5 h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-[13.5px] font-semibold leading-tight tracking-tight text-[#FAFAFA]">
                  {user.shop_name || 'BhashaOps'}
                </div>
                {user.shop_name && (
                  <div className="truncate text-[10.5px] text-[#A1A1AA]">BhashaOps Workspace</div>
                )}
              </div>
            </div>
          )}

          {onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-[#A1A1AA] transition-colors duration-150 hover:bg-[#18181B] hover:text-[#FAFAFA]"
            >
              {collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
            </button>
          )}

          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation"
              className="flex h-7 w-7 items-center justify-center rounded-md text-[#A1A1AA] hover:bg-[#18181B] hover:text-[#FAFAFA]"
            >
              <X size={15} />
            </button>
          )}
        </div>

        {/* Navigation items */}
        <nav className="space-y-1 p-2" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const active = activeTab === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                title={collapsed ? item.label : undefined}
                className={`group relative flex w-full cursor-pointer items-center rounded-lg text-[13px] font-medium transition-colors duration-150 ${
                  collapsed ? 'h-10 justify-center px-0' : 'h-9 justify-between px-2.5'
                } ${active ? 'text-[#FAFAFA]' : 'text-[#A1A1AA] hover:bg-[#18181B]/60 hover:text-[#FAFAFA]'}`}
              >
                {active && (
                  <motion.div
                    layoutId={`sidebar-pill-${layoutGroup}`}
                    transition={{ type: 'spring', stiffness: 450, damping: 36 }}
                    className="absolute inset-0 rounded-lg border border-[#27272A] bg-[#18181B]"
                  />
                )}

                <span className="relative z-10 flex min-w-0 items-center gap-2.5">
                  <Icon
                    size={16}
                    strokeWidth={1.85}
                    className={
                      active
                        ? 'shrink-0 text-[var(--accent)]'
                        : 'shrink-0 text-[#A1A1AA] group-hover:text-[#FAFAFA]'
                    }
                  />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </span>

                {!collapsed && item.id === 'chat' && handsFreeActive && (
                  <span className="relative z-10 inline-flex items-center gap-1 rounded border border-[rgba(var(--accent-rgb),0.4)] bg-[rgba(var(--accent-rgb),0.1)] px-1.5 py-0.5 font-mono text-[9.5px] text-[var(--accent)]">
                    WAKE
                  </span>
                )}

                {!collapsed && item.id === 'orders' && ordersCount > 0 && (
                  <span className="relative z-10 rounded border border-[#27272A] bg-[#09090B] px-1.5 py-0.5 font-mono text-[10px] text-[#A1A1AA]">
                    {ordersCount}
                  </span>
                )}

                {!collapsed && item.id === 'customers' && customersCount > 0 && (
                  <span className="relative z-10 rounded border border-[#27272A] bg-[#09090B] px-1.5 py-0.5 font-mono text-[10px] text-[#A1A1AA]">
                    {customersCount}
                  </span>
                )}

                {!collapsed && item.id === 'pipeline' && hasTrace && (
                  <span
                    className="relative z-10 h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
                    title="Latest trace ready"
                  />
                )}
              </button>
            )
          })}
        </nav>
      </div>

      {/* Bottom user profile & logout */}
      <div className="border-t border-[#27272A] p-2.5">
        {collapsed ? (
          <div className="flex flex-col items-center gap-2">
            <UserAvatar user={user} />
            <button
              type="button"
              onClick={onLogout}
              title={`Sign out (${user.email})`}
              aria-label="Log out"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-[#A1A1AA] transition-colors duration-150 hover:bg-[#18181B] hover:text-[#FAFAFA]"
            >
              <LogOut size={15} />
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 rounded-lg px-1 py-0.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <UserAvatar user={user} />
              <div className="min-w-0">
                <div className="truncate text-[12.5px] font-medium text-[#FAFAFA]">
                  {user.owner_name || user.name}
                </div>
                <div className="truncate text-[11px] text-[#A1A1AA]">{user.email}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              title="Log out"
              aria-label="Log out"
              className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-[#A1A1AA] transition-colors duration-150 hover:bg-[#18181B] hover:text-[#FAFAFA]"
            >
              <LogOut size={14} />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function UserAvatar({ user }: { user: UserProfile }) {
  const [imgFailed, setImgFailed] = useState(false)
  const displayName = user.owner_name || user.name || 'U'
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')

  if (user.picture && !imgFailed) {
    return (
      <img
        src={user.picture}
        alt={displayName}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className="h-7 w-7 shrink-0 rounded-full border border-[#27272A] object-cover"
      />
    )
  }

  return (
    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#27272A] bg-[#18181B] font-mono text-[11px] font-medium text-[#FAFAFA]">
      {initials || 'U'}
    </div>
  )
}
