import { useCallback, useEffect, useState } from 'react'
import { formatDateTime } from '@/lib/dates'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { EmptyState, ErrorState, Skeleton, SkeletonGroup } from '@/components/ui/StateMessage'
import { errorMessage } from '@/lib/errors'
import { useT, type MessageId } from '@/i18n'
import * as predictionsApi from '@/api/predictions'
import type { SeasonPicks } from '@/api/types'

const PLACES: MessageId[] = ['season.champion', 'season.second', 'season.third']
const EMPTY = ['', '', ''] as const

type Load =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; data: SeasonPicks }

/** Puts value in place i; if it was in another place, that place is cleared (it moved). */
function putAt(values: string[], i: number, value: string): string[] {
  return values.map((x, j) => (j === i ? value : value && x === value ? '' : x))
}

/**
 * Season picks (#216): the top 3 of both championships, open until the
 * opener's first qualifying and scored in every league after the last race.
 */
export function SeasonPicksCard({ onLoaded }: {
  /** The picks after each load and save; null when loading failed. Must be stable. */
  onLoaded?: (data: SeasonPicks | null) => void
}) {
  const t = useT()
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [reload, setReload] = useState(0)
  const [drivers, setDrivers] = useState<string[]>([...EMPTY])
  const [teams, setTeams] = useState<string[]>([...EMPTY])
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState<{ kind: 'saved' | 'error'; text: string } | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoad({ state: 'loading' })
    predictionsApi.getCurrentSeasonPicks()
      .then((data) => {
        if (cancelled) return
        setLoad({ state: 'ready', data })
        onLoaded?.(data)
        setDrivers(data.drivers.length === 3 ? data.drivers : [...EMPTY])
        setTeams(data.constructors.length === 3 ? data.constructors : [...EMPTY])
      })
      .catch((e) => {
        if (cancelled) return
        setLoad({ state: 'error', message: errorMessage(e) })
        onLoaded?.(null)
      })
    return () => { cancelled = true }
  }, [reload, onLoaded])

  const save = useCallback(async (season: number) => {
    setSaving(true)
    setStatus(null)
    try {
      const data = await predictionsApi.saveSeasonPicks(season, drivers, teams)
      setLoad({ state: 'ready', data })
      onLoaded?.(data)
      setStatus({ kind: 'saved', text: t('season.saved') })
    } catch (e) {
      const locked = (e as { response?: { status?: number } }).response?.status === 409
      setStatus({
        kind: 'error',
        text: errorMessage(e, { 409: t('season.lockedError') }),
      })
      if (locked) setReload((n) => n + 1)
    } finally {
      setSaving(false)
    }
  }, [drivers, teams, t, onLoaded])

  const header = (
    <div className="flex items-center justify-between">
      <span className="font-semibold text-text-primary">
        {load.state === 'ready' ? t('season.titleYear', { season: load.data.season }) : t('season.title')}
      </span>
      {load.state === 'ready' && load.data.locked && <Badge variant="locked">{t('home.locked')}</Badge>}
    </div>
  )

  if (load.state === 'loading') {
    return (
      <Card header={header}>
        <SkeletonGroup label={t('season.loading')} className="space-y-2">
          <Skeleton className="h-4 w-64" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
        </SkeletonGroup>
      </Card>
    )
  }
  if (load.state === 'error') {
    return (
      <Card header={header}>
        <ErrorState message={t('season.loadError', { reason: load.message })} onRetry={() => setReload((n) => n + 1)} />
      </Card>
    )
  }

  const data = load.data
  const nameOf = new Map(data.driverOptions.map((d) => [d.code, d.name]))

  if (data.locked) {
    return (
      <Card header={header}>
        {data.drivers.length === 0 ? (
          <p className="text-[13px] text-text-secondary">{t('season.noneLocked')}</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <PickList title={t('season.drivers')} picks={data.drivers.map((c) => nameOf.get(c) ?? c)} />
            <PickList title={t('season.constructors')} picks={data.constructors} />
            <p className="text-[13px] text-text-muted sm:col-span-2">{t('season.scoredLater')}</p>
          </div>
        )}
      </Card>
    )
  }

  if (data.driverOptions.length === 0) {
    return (
      <Card header={header}>
        <EmptyState title={t('season.noLineupTitle')} description={t('season.noLineupBody')} />
      </Card>
    )
  }

  const complete = drivers.every(Boolean) && teams.every(Boolean)
  const unchanged = data.drivers.join() === drivers.join() && data.constructors.join() === teams.join()

  return (
    <Card header={header}>
      <p className="text-sm text-text-secondary">
        {t('season.intro')}
      </p>
      {data.lineupSeason < data.season && (
        <p className="mt-1 text-[13px] text-text-muted">
          {t('season.oldLineup', { from: data.lineupSeason, season: data.season })}
        </p>
      )}
      <p className="mt-1 text-[13px] text-text-muted">
        {data.lockedAt ? t('season.locksAt', { when: formatDateTime(data.lockedAt) }) : t('season.locks')}
      </p>

      <form
        className="mt-4 grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => { e.preventDefault(); void save(data.season) }}
      >
        <fieldset className="min-w-0 space-y-2">
          <legend className="mb-1 text-sm font-medium text-text-primary">{t('season.drivers')}</legend>
          {PLACES.map((place, i) => (
            <PickSelect
              key={place}
              label={t(place)}
              value={drivers[i]}
              onChange={(v) => { setStatus(null); setDrivers((x) => putAt(x, i, v)) }}
              options={data.driverOptions.map((d) => ({ value: d.code, label: t('season.driverOption', { name: d.name, team: d.team }) }))}
            />
          ))}
        </fieldset>
        <fieldset className="min-w-0 space-y-2">
          <legend className="mb-1 text-sm font-medium text-text-primary">{t('season.constructors')}</legend>
          {PLACES.map((place, i) => (
            <PickSelect
              key={place}
              label={t(place)}
              value={teams[i]}
              onChange={(v) => { setStatus(null); setTeams((x) => putAt(x, i, v)) }}
              options={data.constructorOptions.map((team) => ({ value: team, label: team }))}
            />
          ))}
        </fieldset>

        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <Button type="submit" size="md" variant="secondary" loading={saving} disabled={!complete || unchanged || saving}>
            {data.drivers.length === 0 ? t('season.save') : t('season.update')}
          </Button>
          <p aria-live="polite" className="text-sm">
            {status && (
              <span className={status.kind === 'saved' ? 'text-success' : 'text-danger'}>{status.text}</span>
            )}
          </p>
        </div>
      </form>
    </Card>
  )
}

function PickSelect({ label, value, onChange, options }: {
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
}) {
  const t = useT()
  return (
    <label className="flex items-center gap-2 text-sm text-text-secondary">
      <span className="w-20 shrink-0">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-11 min-w-0 flex-1 rounded-lg border border-border-strong bg-surface px-3 text-[15px] text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-fill"
      >
        <option value="">{t('season.choose')}</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  )
}

function PickList({ title, picks }: { title: string; picks: string[] }) {
  const t = useT()
  return (
    <div>
      <p className="mb-1 text-sm font-medium text-text-primary">{title}</p>
      <ol className="space-y-1 text-sm text-text-secondary">
        {picks.map((p, i) => (
          <li key={i}><span className="inline-block w-20 text-text-muted">{t(PLACES[i])}</span>{p}</li>
        ))}
      </ol>
    </div>
  )
}

export default SeasonPicksCard
