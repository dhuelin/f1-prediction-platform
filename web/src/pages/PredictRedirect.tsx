import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import * as f1Api from '@/api/f1data'
import { LinkButton } from '@/components/ui/Button'
import { EmptyState, ErrorState, Skeleton, SkeletonGroup } from '@/components/ui/StateMessage'
import { errorMessage } from '@/lib/errors'
import { useT } from '@/i18n'
import { nextToLock } from '@/lib/weekend'
import { usePageTitle } from '@/lib/usePageTitle'

type State = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'none' } | { kind: 'race'; path: string }

/** /predict: the Predict tab. Sends the player to the next race weekend, on the session that locks next. */
export function PredictRedirect() {
  const t = useT()
  usePageTitle(t('nav.predict'))
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let cancelled = false
    setState({ kind: 'loading' })
    f1Api.getCalendar()
      .then(f1Api.getRacesAhead)
      .then(([next]) => {
        if (cancelled) return
        setState(next
          ? { kind: 'race', path: `/predict/${next.id}${nextToLock(next)?.type === 'SPRINT' ? '?session=sprint' : ''}` }
          : { kind: 'none' })
      })
      .catch((err: unknown) => {
        if (!cancelled) setState({ kind: 'error', message: errorMessage(err) })
      })
    return () => { cancelled = true }
  }, [reload])

  if (state.kind === 'race') return <Navigate to={state.path} replace />
  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      {state.kind === 'loading' ? (
        <SkeletonGroup label={t('predictTab.loading')} className="space-y-3">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-64 w-full" />
        </SkeletonGroup>
      ) : state.kind === 'error' ? (
        <ErrorState message={t('home.calendarError', { reason: state.message })} onRetry={() => setReload((n) => n + 1)} />
      ) : (
        <EmptyState
          title={t('home.noRaceTitle')}
          description={t('home.noRaceBody')}
          action={<LinkButton to="/#season-picks" variant="outline" size="md">{t('home.seasonPicksLink')}</LinkButton>}
        />
      )}
    </div>
  )
}

export default PredictRedirect
