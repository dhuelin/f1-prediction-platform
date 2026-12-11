import { useCallback, useEffect, useState } from 'react'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { EmptyState, ErrorState, Skeleton, SkeletonGroup } from '@/components/ui/StateMessage'
import { errorMessage } from '@/lib/errors'
import * as predictionsApi from '@/api/predictions'
import type { SeasonPicks } from '@/api/types'

const PLACES = ['Champion', '2nd', '3rd'] as const
const EMPTY = ['', '', ''] as const

type Load =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; data: SeasonPicks }

function formatLock(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  })
}

/** Puts value in place i; if it was in another place, that place is cleared (it moved). */
function putAt(values: string[], i: number, value: string): string[] {
  return values.map((x, j) => (j === i ? value : value && x === value ? '' : x))
}

/**
 * Season picks (#216): the top 3 of both championships, open until the
 * opener's qualifying and scored in every league after the last race.
 */
export function SeasonPicksCard() {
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
        setDrivers(data.drivers.length === 3 ? data.drivers : [...EMPTY])
        setTeams(data.constructors.length === 3 ? data.constructors : [...EMPTY])
      })
      .catch((e) => { if (!cancelled) setLoad({ state: 'error', message: errorMessage(e) }) })
    return () => { cancelled = true }
  }, [reload])

  const save = useCallback(async (season: number) => {
    setSaving(true)
    setStatus(null)
    try {
      const data = await predictionsApi.saveSeasonPicks(season, drivers, teams)
      setLoad({ state: 'ready', data })
      setStatus({ kind: 'saved', text: 'Season picks saved' })
    } catch (e) {
      const locked = (e as { response?: { status?: number } }).response?.status === 409
      setStatus({
        kind: 'error',
        text: errorMessage(e, { 409: 'Season picks are locked: the opener’s qualifying has started.' }),
      })
      if (locked) setReload((n) => n + 1)
    } finally {
      setSaving(false)
    }
  }, [drivers, teams])

  const header = (
    <div className="flex items-center justify-between">
      <span className="font-semibold text-text-primary">
        Season picks{load.state === 'ready' ? ` ${load.data.season}` : ''}
      </span>
      {load.state === 'ready' && load.data.locked && <Badge variant="locked">Locked</Badge>}
    </div>
  )

  if (load.state === 'loading') {
    return (
      <Card header={header}>
        <SkeletonGroup label="Loading season picks…" className="space-y-2">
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
        <ErrorState message={`Couldn’t load your season picks. ${load.message}`} onRetry={() => setReload((n) => n + 1)} />
      </Card>
    )
  }

  const data = load.data
  const nameOf = new Map(data.driverOptions.map((d) => [d.code, d.name]))

  if (data.locked) {
    return (
      <Card header={header}>
        {data.drivers.length === 0 ? (
          <EmptyState title="No season picks" description={`Season picks for ${data.season} closed at the opener’s qualifying.`} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <PickList title="Drivers’ championship" picks={data.drivers.map((c) => nameOf.get(c) ?? c)} />
            <PickList title="Constructors’ championship" picks={data.constructors} />
            <p className="text-xs text-text-muted sm:col-span-2">Scored in your leagues after the last race of the season.</p>
          </div>
        )}
      </Card>
    )
  }

  if (data.driverOptions.length === 0) {
    return (
      <Card header={header}>
        <EmptyState title="Line-up not known yet" description="Season picks open once the drivers for the season are known." />
      </Card>
    )
  }

  const complete = drivers.every(Boolean) && teams.every(Boolean)
  const unchanged = data.drivers.join() === drivers.join() && data.constructors.join() === teams.join()

  return (
    <Card header={header}>
      <p className="text-sm text-text-secondary">
        Pick the top 3 of both championships. After the last race, each pick in its exact place scores
        points in your leagues (20 by default, each league sets its own), half if they finish in the top 3
        in another place.
      </p>
      {data.lineupSeason < data.season && (
        <p className="mt-1 text-xs text-text-muted">
          The choices are the {data.lineupSeason} line-up until the {data.season} one is published.
        </p>
      )}
      <p className="mt-1 text-xs text-text-muted">
        {data.lockedAt ? `Locks at the opener’s qualifying, ${formatLock(data.lockedAt)}.` : 'Locks at the opener’s qualifying.'}
      </p>

      <form
        className="mt-4 grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => { e.preventDefault(); void save(data.season) }}
      >
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-medium text-text-primary">Drivers’ championship</legend>
          {PLACES.map((place, i) => (
            <PickSelect
              key={place}
              label={place}
              value={drivers[i]}
              onChange={(v) => { setStatus(null); setDrivers((d) => putAt(d, i, v)) }}
              options={data.driverOptions.map((d) => ({ value: d.code, label: `${d.name} (${d.team})` }))}
            />
          ))}
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-medium text-text-primary">Constructors’ championship</legend>
          {PLACES.map((place, i) => (
            <PickSelect
              key={place}
              label={place}
              value={teams[i]}
              onChange={(v) => { setStatus(null); setTeams((t) => putAt(t, i, v)) }}
              options={data.constructorOptions.map((t) => ({ value: t, label: t }))}
            />
          ))}
        </fieldset>

        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <Button type="submit" size="sm" loading={saving} disabled={!complete || unchanged || saving}>
            {data.drivers.length === 0 ? 'Save season picks' : 'Update season picks'}
          </Button>
          <p aria-live="polite" className="text-sm">
            {status && (
              <span className={status.kind === 'saved' ? 'text-green-400' : 'text-f1-red'}>{status.text}</span>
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
  return (
    <label className="flex items-center gap-2 text-sm text-text-secondary">
      <span className="w-20 shrink-0">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-w-0 flex-1 rounded-md border border-border bg-surface px-2 py-1.5 text-text-primary"
      >
        <option value="">Choose…</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  )
}

function PickList({ title, picks }: { title: string; picks: string[] }) {
  return (
    <div>
      <p className="mb-1 text-sm font-medium text-text-primary">{title}</p>
      <ol className="space-y-1 text-sm text-text-secondary">
        {picks.map((p, i) => (
          <li key={i}><span className="inline-block w-20 text-text-muted">{PLACES[i]}</span>{p}</li>
        ))}
      </ol>
    </div>
  )
}

export default SeasonPicksCard
