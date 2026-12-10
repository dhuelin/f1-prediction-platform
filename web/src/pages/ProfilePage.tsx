import { useEffect, useRef, useState } from 'react'
import { usePageTitle } from '@/lib/usePageTitle'
import { useNavigate } from 'react-router-dom'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Avatar } from '@/components/ui/Avatar'
import { useAuthStore } from '@/store/authStore'
import { useThemeStore, type ThemeMode } from '@/store/themeStore'
import * as leaguesApi from '@/api/leagues'
import * as scoringApi from '@/api/scoring'
import * as predictionsApi from '@/api/predictions'
import * as f1dataApi from '@/api/f1data'
import * as authApi from '@/api/auth'
import * as notificationsApi from '@/api/notifications'
import type { NotificationPreferences } from '@/api/notifications'
import { Modal } from '@/components/ui/Modal'
import { ErrorState } from '@/components/ui/StateMessage'
import { errorMessage } from '@/lib/errors'
import { cn } from '@/lib/utils'

// ---------------------------------------------------------------------------
// Stats
// ---------------------------------------------------------------------------
interface Stats {
  totalPoints: number
  leagueCount: number
  predictionsCount: number
}

async function fetchStats(userId: string): Promise<Stats> {
  const leagues = await leaguesApi.getMyLeagues()
  let totalPoints = 0

  // Sum balance across all leagues
  const balanceResults = await Promise.allSettled(
    leagues.map((l) => scoringApi.getBalance(userId, l.id)),
  )
  for (const r of balanceResults) {
    // getBalance returns the points total directly, not an object
    if (r.status === 'fulfilled') totalPoints += r.value
  }

  // Count predictions submitted across finished races
  let predictionsCount = 0
  try {
    const calendar = await f1dataApi.getCalendar()
    const finishedRaces = calendar.races.filter((r) => r.status === 'finished')
    const predResults = await Promise.allSettled(
      finishedRaces.map((r) => predictionsApi.getPrediction(r.id)),
    )
    for (const r of predResults) {
      // A fulfilled call returning null means the race had no prediction.
      if (r.status === 'fulfilled' && r.value !== null) predictionsCount++
    }
  } catch {
    // ignore — best-effort
  }

  return {
    totalPoints,
    leagueCount: leagues.length,
    predictionsCount,
  }
}

// ---------------------------------------------------------------------------
// Toast
// ---------------------------------------------------------------------------
interface ToastState {
  message: string
  variant: 'success' | 'error'
}

function Toast({ toast, onDismiss }: { toast: ToastState; onDismiss: () => void }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-lg border px-4 py-3 shadow-lg text-sm font-medium transition-all',
        toast.variant === 'success'
          ? 'border-green-500/20 bg-green-500/10 text-green-400'
          : 'border-red-500/20 bg-red-500/10 text-red-400',
      )}
    >
      {toast.message}
      <button
        type="button"
        onClick={onDismiss}
        className="ml-2 opacity-60 hover:opacity-100"
        aria-label="Dismiss"
      >
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Section header
// ---------------------------------------------------------------------------
function SectionHeader({ title }: { title: string }) {
  return (
    <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-text-muted">
      {title}
    </h2>
  )
}

// ---------------------------------------------------------------------------
// Toggle switch
// ---------------------------------------------------------------------------
interface ToggleProps {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  description?: string
  disabled?: boolean
}

function Toggle({ checked, onChange, label, description, disabled }: ToggleProps) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 py-2">
      <div>
        <p className="text-sm font-medium text-text-primary">{label}</p>
        {description && (
          <p className="text-xs text-text-muted mt-0.5">{description}</p>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-f1-red disabled:opacity-50',
          checked ? 'bg-f1-red' : 'bg-surface-raised',
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform duration-200',
            checked ? 'translate-x-4' : 'translate-x-0',
          )}
        />
      </button>
    </label>
  )
}

// ---------------------------------------------------------------------------
// Theme selector
// ---------------------------------------------------------------------------
const THEME_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
]

function ThemeSelector() {
  const { theme, setTheme } = useThemeStore()

  return (
    <div className="flex gap-2 flex-wrap">
      {THEME_OPTIONS.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => setTheme(opt.value)}
          className={cn(
            'rounded-md border px-4 py-2 text-sm font-medium transition-colors',
            theme === opt.value
              ? 'border-f1-red bg-f1-red/10 text-f1-red'
              : 'border-border bg-surface text-text-secondary hover:text-text-primary hover:bg-surface-raised',
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// ProfilePage
// ---------------------------------------------------------------------------
export function ProfilePage() {
  usePageTitle('Profile')
  const { user, setUser, logout } = useAuthStore()
  const navigate = useNavigate()

  // User info edit state
  const [editing, setEditing] = useState(false)
  const [editName, setEditName] = useState(user?.displayName ?? '')
  const [saving, setSaving] = useState(false)
  const editInputRef = useRef<HTMLInputElement>(null)

  // Stats
  const [stats, setStats] = useState<Stats | null>(null)
  const [statsLoading, setStatsLoading] = useState(true)
  const [statsError, setStatsError] = useState(false)
  const [statsReload, setStatsReload] = useState(0)

  // Notification prefs (server-side, so they apply to push on every device)
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences | null>(null)
  const [notifError, setNotifError] = useState(false)
  const [notifReload, setNotifReload] = useState(0)
  const [notifSaving, setNotifSaving] = useState(false)

  // Delete account
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  // Toast
  const [toast, setToast] = useState<ToastState | null>(null)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  function showToast(message: string, variant: 'success' | 'error') {
    setToast({ message, variant })
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(null), 4000)
  }

  // Load stats
  useEffect(() => {
    if (!user) return
    let cancelled = false

    setStatsLoading(true)
    setStatsError(false)
    fetchStats(user.id)
      .then((s) => { if (!cancelled) setStats(s) })
      .catch(() => { if (!cancelled) setStatsError(true) })
      .finally(() => { if (!cancelled) setStatsLoading(false) })

    return () => { cancelled = true }
    // Only the user id matters; a name change must not refetch stats.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, statsReload])

  // Load notification preferences
  useEffect(() => {
    let cancelled = false
    setNotifError(false)
    notificationsApi.getPreferences()
      .then((p) => { if (!cancelled) setNotifPrefs(p) })
      .catch(() => { if (!cancelled) setNotifError(true) })
    return () => { cancelled = true }
  }, [notifReload])

  // Focus edit input when entering edit mode
  useEffect(() => {
    if (editing) {
      editInputRef.current?.focus()
    }
  }, [editing])

  async function updateNotif(key: keyof NotificationPreferences, value: boolean) {
    if (!notifPrefs) return
    const previous = notifPrefs
    const updated = { ...notifPrefs, [key]: value }
    setNotifPrefs(updated) // optimistic
    setNotifSaving(true)
    try {
      setNotifPrefs(await notificationsApi.updatePreferences(updated))
    } catch (err: unknown) {
      setNotifPrefs(previous)
      showToast(`Couldn’t save notification settings. ${errorMessage(err)}`, 'error')
    } finally {
      setNotifSaving(false)
    }
  }

  async function handleSaveName() {
    const name = editName.trim()
    if (!user) return
    if (name.length < 3 || name.length > 50) {
      showToast('Display name must be 3 to 50 characters.', 'error')
      return
    }
    setSaving(true)
    try {
      const updated = await authApi.updateProfile(name)
      setUser({ ...user, displayName: updated.displayName })
      setEditing(false)
      showToast('Display name updated.', 'success')
    } catch (err: unknown) {
      showToast(errorMessage(err, { 409: 'That name is already taken. Try another one.' }), 'error')
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteAccount() {
    setDeleting(true)
    setDeleteError(null)
    try {
      await authApi.deleteAccount()
      setUser(null)
      navigate('/login', { replace: true, state: { accountDeleted: true } })
    } catch (err: unknown) {
      setDeleteError(errorMessage(err))
      setDeleting(false)
    }
  }

  async function handleLogout() {
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 space-y-6">
      <h1 className="text-2xl font-bold text-text-primary">Profile &amp; Settings</h1>

      {/* ---------------------------------------------------------------- */}
      {/* User info                                                         */}
      {/* ---------------------------------------------------------------- */}
      <section aria-label="User information">
        <SectionHeader title="Account" />
        <Card>
          <div className="flex items-center gap-4">
            <Avatar name={editing ? editName : user?.displayName} size="lg" />
            <div className="flex-1 min-w-0">
              {editing ? (
                <input
                  ref={editInputRef}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleSaveName()
                    if (e.key === 'Escape') { setEditing(false); setEditName(user?.displayName ?? '') }
                  }}
                  aria-label="Display name"
                  className={cn(
                    'w-full rounded-md border border-border bg-surface px-3 py-2 text-base text-text-primary',
                    'placeholder:text-text-muted transition-colors duration-150',
                    'focus:outline-none focus:ring-2 focus:ring-f1-red focus:border-f1-red',
                  )}
                />
              ) : (
                <p className="text-lg font-semibold text-text-primary truncate">
                  {user?.displayName}
                </p>
              )}
              <p className="text-sm text-text-muted mt-0.5 truncate">{user?.email}</p>
            </div>
            <div className="flex gap-2 shrink-0">
              {editing ? (
                <>
                  <Button size="sm" variant="primary" loading={saving} onClick={() => void handleSaveName()}>
                    Save
                  </Button>
                  <Button size="sm" variant="secondary" disabled={saving} onClick={() => { setEditing(false); setEditName(user?.displayName ?? '') }}>
                    Cancel
                  </Button>
                </>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
                  Edit
                </Button>
              )}
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between border-t border-border pt-4">
            <p className="text-sm text-text-secondary">Signed in as {user?.email}</p>
            <Button variant="secondary" size="sm" onClick={() => void handleLogout()}>
              Sign out
            </Button>
          </div>
        </Card>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* Stats                                                             */}
      {/* ---------------------------------------------------------------- */}
      <section aria-label="Statistics">
        <SectionHeader title="Stats" />
        <Card>
          {statsLoading ? (
            <div className="grid grid-cols-3 gap-4 animate-pulse">
              {[1, 2, 3].map((n) => (
                <div key={n} className="space-y-2">
                  <div className="h-8 w-16 rounded bg-surface-raised" />
                  <div className="h-3 w-24 rounded bg-surface-raised" />
                </div>
              ))}
            </div>
          ) : statsError ? (
            <ErrorState message="Couldn’t load your stats." onRetry={() => setStatsReload((n) => n + 1)} />
          ) : (
            <div className="grid grid-cols-3 gap-4">
              {[
                { value: stats?.totalPoints ?? 0, label: 'Total Points' },
                { value: stats?.leagueCount ?? 0, label: 'Leagues' },
                { value: stats?.predictionsCount ?? 0, label: 'Predictions' },
              ].map(({ value, label }) => (
                <div key={label} className="text-center">
                  <p className="text-2xl font-bold text-text-primary tabular-nums">{value}</p>
                  <p className="text-xs text-text-muted mt-0.5">{label}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* Notification preferences                                         */}
      {/* ---------------------------------------------------------------- */}
      <section aria-label="Notification preferences">
        <SectionHeader title="Notifications" />
        <Card>
          {notifError ? (
            <ErrorState message="Couldn’t load your notification settings." onRetry={() => setNotifReload((n) => n + 1)} />
          ) : !notifPrefs ? (
            <div role="status" aria-busy="true" className="space-y-3 py-2">
              <span className="sr-only">Loading notification settings…</span>
              {[1, 2, 3, 4].map((n) => <div key={n} aria-hidden="true" className="h-8 animate-pulse rounded bg-surface-raised" />)}
            </div>
          ) : (
          <div className="divide-y divide-border">
            <Toggle
              checked={notifPrefs.predictionReminder}
              onChange={(v) => void updateNotif('predictionReminder', v)}
              disabled={notifSaving}
              label="Prediction reminders"
              description="Get notified before qualifying so you can submit your prediction."
            />
            <Toggle
              checked={notifPrefs.raceStart}
              onChange={(v) => void updateNotif('raceStart', v)}
              disabled={notifSaving}
              label="Race start"
              description="A heads-up when the race starts and the live dashboard opens."
            />
            <Toggle
              checked={notifPrefs.resultsPublished}
              onChange={(v) => void updateNotif('resultsPublished', v)}
              disabled={notifSaving}
              label="Race results"
              description="Be notified when results are posted and your score is updated."
            />
            <Toggle
              checked={notifPrefs.scoreAmended}
              onChange={(v) => void updateNotif('scoreAmended', v)}
              disabled={notifSaving}
              label="Result amendments"
              description="Alerts when stewards amend results and your points are recalculated."
            />
          </div>
          )}
        </Card>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* Appearance                                                        */}
      {/* ---------------------------------------------------------------- */}
      <section aria-label="Appearance settings">
        <SectionHeader title="Appearance" />
        <Card>
          <p className="mb-3 text-sm text-text-secondary">Choose your preferred colour scheme.</p>
          <ThemeSelector />
        </Card>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* Danger zone                                                       */}
      {/* ---------------------------------------------------------------- */}
      <section aria-label="Danger zone">
        <SectionHeader title="Danger Zone" />
        <Card>
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-text-primary">Delete account</p>
              <p className="text-xs text-text-muted mt-0.5">
                Permanently deletes your account, predictions, scores and league memberships.
                Leagues you run pass to their longest-standing member.
              </p>
            </div>
            <Button variant="danger" size="sm" onClick={() => { setDeleteOpen(true); setDeleteConfirm(''); setDeleteError(null) }}>
              Delete account
            </Button>
          </div>
        </Card>
      </section>

      <Modal
        open={deleteOpen}
        onClose={() => { if (!deleting) setDeleteOpen(false) }}
        title="Delete your account?"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-text-secondary">
            This can’t be undone. Your predictions, scores and league memberships are erased
            immediately. Type <strong className="font-mono text-text-primary">DELETE</strong> to confirm.
          </p>
          <form
            id="delete-account-form"
            onSubmit={(e) => { e.preventDefault(); if (deleteConfirm === 'DELETE' && !deleting) void handleDeleteAccount() }}
          >
          <input
            value={deleteConfirm}
            onChange={(e) => setDeleteConfirm(e.target.value)}
            aria-label="Type DELETE to confirm"
            autoComplete="off"
            className="w-full rounded-md border border-border bg-surface px-3 py-2 font-mono text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-f1-red"
          />
          </form>
          {deleteError && <p role="alert" className="text-sm text-red-400">{deleteError}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" disabled={deleting} onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={deleting}
              disabled={deleteConfirm !== 'DELETE'}
              onClick={() => void handleDeleteAccount()}
            >
              Delete forever
            </Button>
          </div>
        </div>
      </Modal>

      {/* Toast */}
      {toast && (
        <Toast toast={toast} onDismiss={() => setToast(null)} />
      )}
    </main>
  )
}

export default ProfilePage
