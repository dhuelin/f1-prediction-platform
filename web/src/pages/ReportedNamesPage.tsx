import { useEffect, useState } from 'react'
import { useT, LOCALE } from '@/i18n'
import { getReportedNames, keepName, resetName, type ReportedName } from '@/api/names'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState, ErrorState, Skeleton, SkeletonGroup } from '@/components/ui/StateMessage'
import { errorMessage, httpStatus } from '@/lib/errors'
import { usePageTitle } from '@/lib/usePageTitle'
import { useAuthStore } from '@/store/authStore'

/** Reported player and league names, for the owner to reset or keep (#387). */
export function ReportedNamesPage() {
  const t = useT()
  usePageTitle(t('names.pageTitle'))
  const userId = useAuthStore((s) => s.user?.id)
  const [attempt, setAttempt] = useState(0)
  const [names, setNames] = useState<ReportedName[] | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getReportedNames()
      .then((list) => { if (!cancelled) { setNames(list); setError(null) } })
      .catch((err: unknown) => { if (!cancelled) setError(err) })
    return () => { cancelled = true }
  }, [attempt])

  async function act(item: ReportedName, action: 'reset' | 'keep') {
    setBusyId(item.id)
    setNote(null)
    setActionError(null)
    try {
      if (action === 'reset') {
        const name = await resetName(item.kind, item.id)
        setNote(t('names.wasReset', { old: item.name ?? item.reportedAs, name }))
      } else {
        await keepName(item.kind, item.id)
      }
      setNames((list) => list?.filter((n) => n.id !== item.id) ?? null)
    } catch (err: unknown) {
      setActionError(errorMessage(err))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="mb-1 text-2xl font-bold text-text-primary">{t('names.pageTitle')}</h1>
      <p className="mb-6 text-sm text-text-secondary">{t('names.intro')}</p>
      <p role="status" className="mb-3 text-sm text-text-secondary empty:hidden">{note}</p>
      {actionError && <p role="alert" className="mb-3 text-sm text-danger">{actionError}</p>}

      {error ? (
        <Card>
          {httpStatus(error) === 403 ? (
            <EmptyState title={t('usage.ownerOnly')} description={t('usage.ownerOnlyBody', { id: userId ?? '' })} />
          ) : (
            <ErrorState message={errorMessage(error)} onRetry={() => { setError(null); setNames(null); setAttempt((n) => n + 1) }} />
          )}
        </Card>
      ) : !names ? (
        <SkeletonGroup label={t('names.loading')}><Skeleton className="h-40" /></SkeletonGroup>
      ) : names.length === 0 ? (
        <Card><EmptyState title={t('names.emptyTitle')} description={t('names.emptyBody')} /></Card>
      ) : (
        <Card noPadding>
          <ul className="divide-y divide-border">
            {names.map((n) => (
              <li key={n.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="break-words font-medium text-text-primary">{n.name ?? t('names.gone', { name: n.reportedAs })}</p>
                  <p className="text-[13px] text-text-muted">
                    {t(n.kind === 'PLAYER' ? 'names.playerMeta' : 'names.leagueMeta', {
                      count: n.reports,
                      date: new Date(n.firstReportedAt).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' }),
                    })}
                    {n.name !== null && n.name !== n.reportedAs && t('names.reportedAs', { name: n.reportedAs })}
                  </p>
                </div>
                <Button variant="secondary" size="sm" disabled={busyId !== null} onClick={() => void act(n, 'keep')}>{t('names.keep')}</Button>
                {n.name !== null && (
                  <Button variant="danger" size="sm" loading={busyId === n.id} disabled={busyId !== null} onClick={() => void act(n, 'reset')}>
                    {t('names.reset')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}
