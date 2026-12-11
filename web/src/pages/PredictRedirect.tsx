import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import * as f1Api from '@/api/f1data'
import { EmptyState, ErrorState, Skeleton, SkeletonGroup } from '@/components/ui/StateMessage'
import { errorMessage } from '@/lib/errors'
import { useT } from '@/i18n'
import { usePageTitle } from '@/lib/usePageTitle'

type State = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'none' } | { kind: 'race'; id: string }

/** /predict: the Predict tab. Sends the player to the next race weekend's prediction. */
export function PredictRedirect() {
  const t = useT()
  usePageTitle(t('nav.predict'))
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let cancelled = false
    setState({ kind: 'loading' })
    f1Api.getCalendar()
      .then((calendar) => {
        if (cancelled) return
        const next = calendar.races
          .filter((r) => r.status === 'upcoming' || r.status === 'live')
          .sort((a, b) => new Date(a.raceDateTime).getTime() - new Date(b.raceDateTime).getTime())[0]
        setState(next ? { kind: 'race', id: next.id } : { kind: 'none' })
      })
      .catch((err: unknown) => {
        if (!cancelled) setState({ kind: 'error', message: errorMessage(err) })
      })
    return () => { cancelled = true }
  }, [reload])

  if (state.kind === 'race') return <Navigate to={`/predict/${state.id}`} replace />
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
        <EmptyState title={t('home.noRaceTitle')} description={t('home.noRaceBody')} />
      )}
    </div>
  )
}

export default PredictRedirect
