import React, { useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useAuthStore } from '@/store/authStore'
import { Avatar } from '@/components/ui/Avatar'
import { Icon, type IconName } from '@/components/ui/Icon'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import { cn } from '@/lib/utils'
import { Emblem, Wordmark } from '@/components/brand/Brand'
import { Disclaimer } from '@/components/layout/Disclaimer'
import { VersionLine } from '@/debug/VersionLine'
import { useT, type MessageId } from '@/i18n'
import { SIM_ENABLED } from '@/api/sim'
import { SimBar } from '@/components/sim/SimBar'
import { useSimStore } from '@/store/simStore'

interface NavItem {
  label: MessageId
  to: string
  icon: IconName
  /** Not in the phone tab bar (four tabs); reachable from the user menu and Home. */
  desktopOnly?: boolean
}

const NAV_ITEMS: NavItem[] = [
  { label: 'nav.home', to: '/', icon: 'home' },
  { label: 'nav.predict', to: '/predict', icon: 'flag' },
  { label: 'nav.leagues', to: '/leagues', icon: 'trophy' },
  { label: 'nav.history', to: '/history', icon: 'clock', desktopOnly: true },
  { label: 'nav.profile', to: '/profile', icon: 'user' },
]

interface AppLayoutProps {
  children: React.ReactNode
}

/**
 * The signed-in shell. Desktop: a top bar with the destinations as underlined
 * tabs. Phone: a slim top bar and a bottom tab bar, like the mobile app.
 */
export function AppLayout({ children }: AppLayoutProps) {
  const t = useT()
  const { user, logout } = useAuthStore()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  // History has no tab of its own on phones: it opens from Profile, so that tab stays lit.
  const activeTab = pathname === '/' ? '/' : pathname.startsWith('/history') ? '/profile'
    : NAV_ITEMS.find((item) => item.to !== '/' && (pathname === item.to || pathname.startsWith(`${item.to}/`)))?.to
  const [menuOpen, setMenuOpen] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)
  const simVersion = useSimStore((s) => s.version)
  const simReady = useSimStore((s) => s.ready)

  async function handleLogout() {
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    // Safe areas (viewport-fit=cover): clear of the notch and rounded corners in landscape.
    <div className="flex min-h-screen flex-col bg-bg pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:text-text-primary"
      >
        {t('nav.skipToContent')}
      </a>

      <header className="sticky top-0 z-40 border-b border-border bg-bg/90 pt-[env(safe-area-inset-top)] backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-[1120px] items-center justify-between gap-4 px-4 md:h-16">
          <Link
            to="/"
            className="inline-flex items-center gap-2 transition-opacity hover:opacity-80"
          >
            <Emblem size={36} />
            <Wordmark height={20} />
          </Link>

          <nav className="hidden items-stretch gap-8 self-stretch md:flex" aria-label={t('nav.main')}>
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  cn(
                    'inline-flex items-center border-b-[3px] pt-[3px] text-[15px] font-semibold transition-colors duration-150',
                    isActive
                      ? 'border-brand-fill text-text-primary'
                      : 'border-transparent text-text-muted hover:text-text-primary',
                  )
                }
              >
                {t(item.label)}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-1">
            <ThemeToggle />

            <div
              className="relative"
              onKeyDown={(e) => {
                if (e.key !== 'Escape' || !menuOpen) return
                setMenuOpen(false)
                menuButton.current?.focus()
              }}
            >
              <button
                ref={menuButton}
                type="button"
                className={cn(
                  'flex min-h-11 items-center gap-2 rounded-lg px-2 transition-colors',
                  'hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-fill',
                )}
                onClick={() => setMenuOpen((v) => !v)}
                aria-haspopup="true"
                aria-expanded={menuOpen}
                aria-label={t('nav.userMenu')}
              >
                <Avatar name={user?.displayName} size="sm" me />
                <span className="hidden text-sm font-semibold text-text-primary sm:block">
                  {user?.displayName}
                </span>
              </button>

              {menuOpen && (
                <>
                  <div className="fixed inset-0 z-10" aria-hidden="true" onClick={() => setMenuOpen(false)} />
                  <div className="absolute right-0 z-20 mt-2 w-48 rounded-xl border border-border bg-surface py-1 shadow-overlay">
                    {(['/profile', '/history'] as const).map((to) => (
                      <Link
                        key={to}
                        to={to}
                        className="block px-4 py-2.5 text-sm text-text-secondary transition-colors hover:bg-surface-raised hover:text-text-primary"
                        onClick={() => setMenuOpen(false)}
                      >
                        {t(to === '/profile' ? 'nav.profile' : 'nav.history')}
                      </Link>
                    ))}
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm text-danger transition-colors hover:bg-surface-raised"
                      onClick={() => {
                        setMenuOpen(false)
                        void handleLogout()
                      }}
                    >
                      <Icon name="logOut" size={16} />
                      {t('nav.signOut')}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
        {SIM_ENABLED && <SimBar />}
      </header>

      {/* Test site: the page waits for the simulated clock, and a clock jump remounts it so it loads the new state. */}
      <main key={simVersion} id="main" tabIndex={-1} className="flex-1 focus:outline-none">
        {!SIM_ENABLED || simReady ? children : null}
      </main>

      {/* pb leaves room for the phone tab bar. */}
      <footer className="border-t border-border px-4 pb-24 pt-4 text-center md:pb-4">
        <Disclaimer className="mx-auto max-w-3xl" />
        <VersionLine />
      </footer>

      <nav
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] md:hidden"
        aria-label={t('nav.main')}
      >
        {NAV_ITEMS.filter((item) => !item.desktopOnly).map((item) => {
          const active = item.to === activeTab
          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'relative flex min-h-[60px] flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors',
                active ? 'text-text-primary' : 'text-text-muted',
              )}
            >
              {active && <span className="absolute top-0 h-[3px] w-8 rounded-b bg-brand-fill" aria-hidden="true" />}
              <Icon name={item.icon} size={22} />
              {t(item.label)}
            </Link>
          )
        })}
      </nav>
    </div>
  )
}

export default AppLayout
