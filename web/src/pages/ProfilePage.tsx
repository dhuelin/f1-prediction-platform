import { useEffect, useRef, useState } from 'react'
import { usePageTitle } from '@/lib/usePageTitle'
import { Link, useNavigate } from 'react-router-dom'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Avatar } from '@/components/ui/Avatar'
import { Icon } from '@/components/ui/Icon'
import { Segmented } from '@/components/ui/Segmented'
import { useAuthStore } from '@/store/authStore'
import { useThemeStore, type ThemeMode } from '@/store/themeStore'
import * as leaguesApi from '@/api/leagues'
import * as predictionsApi from '@/api/predictions'
import * as f1dataApi from '@/api/f1data'
import * as scoringApi from '@/api/scoring'
import * as authApi from '@/api/auth'
import * as notificationsApi from '@/api/notifications'
import type { NotificationPreferences } from '@/api/notifications'
import { Modal } from '@/components/ui/Modal'
import { ErrorState, Skeleton, SkeletonGroup } from '@/components/ui/StateMessage'
import { useT, type MessageId } from '@/i18n'
import { errorMessage } from '@/lib/errors'
import { cn } from '@/lib/utils'
import { Toast } from '@/components/ui/Toast'
import { useToast } from '@/hooks/useToast'

// ---------------------------------------------------------------------------
// Stats
// ---------------------------------------------------------------------------
interface Stats {
  /** Best place over the user's leagues with company; null before the first scored round. */
  bestRank: number | null
  leagueCount: number
  predictionsCount: number
}

async function fetchStats(): Promise<Stats> {
  const [leagues, totals, predictionsCount] = await Promise.all([
    leaguesApi.getMyLeagues(), scoringApi.getMyLeagueTotals(), countPredictions(),
  ])
  const ranks = totals.filter((total) => total.players > 1).map((total) => total.rank)
  return {
    bestRank: ranks.length > 0 ? Math.min(...ranks) : null,
    leagueCount: leagues.length,
    predictionsCount,
  }
}

/** Finished races the user predicted. */
async function countPredictions(): Promise<number> {
  const calendar = await f1dataApi.getPlayedCalendar()
  const finished = new Set(calendar.races.filter((r) => r.status === 'finished').map((r) => r.id))
  const predictions = await predictionsApi.getMyPredictions(calendar.season)
  return predictions.filter((p) => p.sessionType === 'RACE' && finished.has(p.raceId)).length
}

// ---------------------------------------------------------------------------
// Section header
// ---------------------------------------------------------------------------
function SectionHeader({ id, title }: { id: string; title: string }) {
  return (
    <h2 id={id} className="mb-2 px-1 font-display text-sm font-semibold uppercase tracking-[0.08em] text-text-muted">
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
    <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 py-2.5">
      <div>
        <p className="text-[15px] font-medium text-text-primary">{label}</p>
        {description && (
          <p className="mt-0.5 text-[13px] text-text-muted">{description}</p>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked === true}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative h-7 w-12 shrink-0 rounded-full border-2 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-fill disabled:opacity-50',
          // On is neutral, off is an outline: red is for the main action and Live.
          checked ? 'border-text-primary bg-text-primary' : 'border-text-muted bg-transparent',
        )}
      >
        <span
          className={cn(
            'absolute left-0.5 top-0.5 h-5 w-5 rounded-full transition-transform duration-200',
            checked ? 'translate-x-5 bg-bg' : 'translate-x-0 bg-text-muted',
          )}
        />
      </button>
    </label>
  )
}

// ---------------------------------------------------------------------------
// Theme selector
// ---------------------------------------------------------------------------
const THEME_OPTIONS: { value: ThemeMode; label: MessageId }[] = [
  { value: 'light', label: 'profile.themeLight' },
  { value: 'dark', label: 'profile.themeDark' },
  { value: 'system', label: 'profile.themeSystem' },
]

function ThemeSelector() {
  const t = useT()
  const { theme, setTheme } = useThemeStore()
  return (
    <Segmented
      label={t('profile.theme')}
      options={THEME_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))}
      value={theme}
      onChange={setTheme}
    />
  )
}

// ---------------------------------------------------------------------------
// ProfilePage
// ---------------------------------------------------------------------------
const NOTIFICATIONS: { key: keyof NotificationPreferences; label: MessageId; hint: MessageId }[] = [
  { key: 'predictionReminder', label: 'profile.notifyReminder', hint: 'profile.notifyReminderHint' },
  { key: 'raceStart', label: 'profile.notifyRaceStart', hint: 'profile.notifyRaceStartHint' },
  { key: 'resultsPublished', label: 'profile.notifyResults', hint: 'profile.notifyResultsHint' },
  { key: 'scoreAmended', label: 'profile.notifyAmended', hint: 'profile.notifyAmendedHint' },
]

/** Typed to confirm deleting the account. */
const DELETE_WORD = 'DELETE'

export function ProfilePage() {
  const t = useT()
  usePageTitle(t('profile.title'))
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
  const [appleLinked, setAppleLinked] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  // Confirm email: offered only when a mail can go out
  const [confirmEmail, setConfirmEmail] = useState<'hidden' | 'offer' | 'sending' | 'sent'>('hidden')

  const { toast, show: showToast, dismiss: dismissToast } = useToast()

  useEffect(() => {
    let cancelled = false
    authApi.canConfirmEmail()
      .then((can) => { if (!cancelled && can) setConfirmEmail('offer') })
      .catch(() => { /* Only an offer: without an answer there is none. */ })
    return () => { cancelled = true }
  }, [])

  async function handleResend() {
    if (!user) return
    setConfirmEmail('sending')
    try {
      await authApi.resendConfirmation(user.email)
      setConfirmEmail('sent')
    } catch (err: unknown) {
      setConfirmEmail('offer')
      showToast(errorMessage(err), 'error')
    }
  }

  // Load stats
  useEffect(() => {
    if (!user) return
    let cancelled = false

    setStatsLoading(true)
    setStatsError(false)
    fetchStats()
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
      showToast(t('profile.notificationsSaveError', { reason: errorMessage(err) }), 'error')
    } finally {
      setNotifSaving(false)
    }
  }

  async function handleSaveName() {
    const name = editName.trim()
    if (!user) return
    if (name.length < 3 || name.length > 50) {
      showToast(t('profile.nameLength'), 'error')
      return
    }
    setSaving(true)
    try {
      const updated = await authApi.updateProfile(name)
      setUser({ ...user, displayName: updated.displayName })
      setEditing(false)
      showToast(t('profile.nameSaved'), 'success')
    } catch (err: unknown) {
      showToast(errorMessage(err, { 409: t('profile.nameTaken') }), 'error')
    } finally {
      setSaving(false)
    }
  }

  function openDelete() {
    setDeleteOpen(true)
    setDeleteConfirm('')
    setDeleteError(null)
    authApi.isAppleLinked().then(setAppleLinked).catch(() => {})
  }

  async function handleDeleteAccount() {
    setDeleting(true)
    setDeleteError(null)
    try {
      await authApi.deleteAccount()
      setUser(null)
      // A full page load: nothing of the account stays in memory, and the redirect for
      // signed-out visitors can't replace this address and lose the message.
      window.location.replace('/login?deleted=1')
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
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-4 lg:py-8">
      <h1 className="font-display text-[28px] font-semibold leading-tight text-text-primary lg:text-[32px]">{t('profile.title')}</h1>

      <section aria-labelledby="profile-account">
        <SectionHeader id="profile-account" title={t('profile.account')} />
        <Card>
          <div className="flex flex-wrap items-center gap-4">
            <Avatar name={editing ? editName : user?.displayName} size="lg" me />
            <div className="min-w-0 flex-1">
              {editing ? (
                <input
                  ref={editInputRef}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleSaveName()
                    if (e.key === 'Escape') { setEditing(false); setEditName(user?.displayName ?? '') }
                  }}
                  aria-label={t('profile.displayName')}
                  className={cn(
                    'min-h-11 w-full rounded-lg border border-border-strong bg-surface px-3 text-base text-text-primary',
                    'focus:outline-none focus:ring-2 focus:ring-brand-fill',
                  )}
                />
              ) : (
                <p className="truncate text-lg font-semibold text-text-primary">{user?.displayName}</p>
              )}
              <p className="mt-0.5 truncate text-[13px] text-text-muted">{user?.email}</p>
            </div>
            {editing ? (
              <div className="flex w-full justify-end gap-2 sm:w-auto">
                <Button variant="outline" disabled={saving} onClick={() => { setEditing(false); setEditName(user?.displayName ?? '') }}>
                  {t('common.cancel')}
                </Button>
                <Button loading={saving} onClick={() => void handleSaveName()}>{t('profile.save')}</Button>
              </div>
            ) : (
              <Button variant="outline" onClick={() => setEditing(true)}>{t('profile.edit')}</Button>
            )}
          </div>
          {confirmEmail !== 'hidden' && (
            <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-4">
              <p role="status" className="min-w-0 flex-1 basis-56 text-[13px] text-text-secondary">
                {t(confirmEmail === 'sent' ? 'profile.confirmSent' : 'profile.confirmEmail')}
              </p>
              {confirmEmail !== 'sent' && (
                <Button variant="outline" loading={confirmEmail === 'sending'} onClick={() => void handleResend()}>
                  {t('profile.confirmResend')}
                </Button>
              )}
            </div>
          )}
        </Card>
      </section>

      <section aria-labelledby="profile-season">
        <SectionHeader id="profile-season" title={t('profile.season')} />
        <Card noPadding className="overflow-hidden">
          <div className="p-4 lg:p-5">
            {statsLoading ? (
              <SkeletonGroup label={t('profile.statsLoading')} className="grid grid-cols-3 gap-4">
                {[1, 2, 3].map((n) => <Skeleton key={n} className="h-12 w-full" />)}
              </SkeletonGroup>
            ) : statsError || !stats ? (
              <ErrorState message={t('profile.statsError')} onRetry={() => setStatsReload((n) => n + 1)} />
            ) : (
              <dl className="grid grid-cols-3 gap-4 text-center">
                {[
                  { label: t('profile.bestRank'), value: stats.bestRank === null ? t('common.none') : t('profile.rank', { rank: stats.bestRank }) },
                  { label: t('profile.leagues', { count: stats.leagueCount }), value: stats.leagueCount },
                  { label: t('profile.predictions', { count: stats.predictionsCount }), value: stats.predictionsCount },
                ].map(({ value, label }) => (
                  <div key={label} className="flex flex-col-reverse">
                    <dt className="mt-1 text-[13px] text-text-muted">{label}</dt>
                    <dd className="font-display text-[32px] font-bold leading-none tabular-nums text-text-primary">{value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
          <Link
            to="/history"
            className="flex min-h-12 items-center gap-3 border-t border-border px-4 text-[15px] font-medium text-text-primary transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-fill lg:px-5"
          >
            <span className="flex-1">{t('profile.history')}</span>
            <Icon name="chevronRight" size={18} className="text-text-muted" />
          </Link>
        </Card>
      </section>

      <section aria-labelledby="profile-notifications">
        <SectionHeader id="profile-notifications" title={t('profile.notifications')} />
        <Card noPadding>
          <div className="px-4 py-1 lg:px-5">
            {notifError ? (
              <ErrorState message={t('profile.notificationsError')} onRetry={() => setNotifReload((n) => n + 1)} />
            ) : !notifPrefs ? (
              <SkeletonGroup label={t('profile.notificationsLoading')} className="space-y-3 py-3">
                {[1, 2, 3, 4].map((n) => <Skeleton key={n} className="h-10 w-full" />)}
              </SkeletonGroup>
            ) : (
              <div className="divide-y divide-border">
                {NOTIFICATIONS.map((n) => (
                  <Toggle
                    key={n.key}
                    checked={notifPrefs[n.key]}
                    onChange={(v) => void updateNotif(n.key, v)}
                    disabled={notifSaving}
                    label={t(n.label)}
                    description={t(n.hint)}
                  />
                ))}
              </div>
            )}
          </div>
        </Card>
      </section>

      <section aria-labelledby="profile-appearance">
        <SectionHeader id="profile-appearance" title={t('profile.appearance')} />
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[15px] font-medium text-text-primary">{t('profile.theme')}</p>
            <ThemeSelector />
          </div>
        </Card>
      </section>

      <Button variant="outline" size="lg" className="w-full" onClick={() => void handleLogout()}>
        <Icon name="logOut" size={18} />
        {t('profile.signOut')}
      </Button>

      <section className="flex flex-wrap items-center justify-between gap-4 border-t border-border px-1 pt-5">
        <p className="min-w-0 flex-1 basis-64 text-[13px] text-text-muted">{t('profile.deleteHint')}</p>
        <Button variant="danger" onClick={openDelete}>
          {t('profile.delete')}
        </Button>
      </section>

      <Modal
        open={deleteOpen}
        onClose={() => { if (!deleting) setDeleteOpen(false) }}
        title={t('profile.deleteTitle')}
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-text-secondary">{t('profile.deleteBody', { word: DELETE_WORD })}</p>
          {appleLinked && <p className="text-sm text-text-secondary">{t('profile.deleteApple')}</p>}
          <form
            id="delete-account-form"
            onSubmit={(e) => { e.preventDefault(); if (deleteConfirm === DELETE_WORD && !deleting) void handleDeleteAccount() }}
          >
            <input
              value={deleteConfirm}
              onChange={(e) => setDeleteConfirm(e.target.value)}
              aria-label={t('profile.deleteType', { word: DELETE_WORD })}
              autoComplete="off"
              autoCapitalize="characters"
              className="min-h-11 w-full rounded-lg border border-border-strong bg-surface px-3 text-base text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-fill"
            />
          </form>
          {deleteError && <p role="alert" className="text-sm text-danger">{deleteError}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={deleting} onClick={() => setDeleteOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger-solid"
              loading={deleting}
              disabled={deleteConfirm !== DELETE_WORD}
              onClick={() => void handleDeleteAccount()}
            >
              {t('profile.deleteConfirm')}
            </Button>
          </div>
        </div>
      </Modal>

      <Toast toast={toast} onDismiss={dismissToast} />
    </div>
  )
}

export default ProfilePage
