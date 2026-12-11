import { useEffect, useMemo, useState } from 'react'
import * as f1Api from '@/api/f1data'
import * as leaguesApi from '@/api/leagues'
import type { BetType, LeaguePicks, Race, SessionType } from '@/api/types'
import { Loader } from '@/components/ui/Loader'
import { EmptyState, ErrorState } from '@/components/ui/StateMessage'
import { errorMessage, httpStatus } from '@/lib/errors'
import { isAxiosError } from 'axios'
import { cn } from '@/lib/utils'

const BET_LABELS: Record<BetType, string> = {
  FASTEST_LAP: 'Fastest lap',
  DNF_DSQ_DNS: 'DNF',
  SC_DEPLOYED: 'Safety car',
  SC_COUNT: 'Safety cars',
}

function betText(b: { betType: BetType; betValue: string; stake: number }): string {
  const v = b.betType === 'SC_DEPLOYED' ? (['true', 'yes'].includes(b.betValue.toLowerCase()) ? 'yes' : 'no') : b.betValue
  return `${BET_LABELS[b.betType]}: ${v} (${b.stake})`
}

/** When a session's predictions lock. */
function lockOf(race: Race, session: SessionType): number {
  const iso = session === 'SPRINT' ? race.sprintLockDateTime ?? race.qualifyingDateTime : race.qualifyingDateTime
  return new Date(iso).getTime()
}

/** The session to show first: the Grand Prix once it has locked, else the sprint. */
function defaultSession(race: Race): SessionType {
  return race.sprintWeekend && lockOf(race, 'RACE') > Date.now() ? 'SPRINT' : 'RACE'
}

/** What a refused picks request means for the user. */
function refusal(e: unknown): { message: string; retry: boolean } {
  if (httpStatus(e) === 403) {
    const body = isAxiosError(e) ? (e.response?.data as { code?: string; locksAt?: string } | undefined) : undefined
    if (body?.code === 'NOT_LOCKED') {
      const when = body.locksAt
        ? new Date(body.locksAt).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })
        : null
      return { message: when ? `Picks are revealed when predictions lock (${when}).` : 'Picks are revealed when predictions lock.', retry: false }
    }
    return { message: 'Only league members can see the league’s picks.', retry: false }
  }
  return { message: `Couldn’t load the picks. ${errorMessage(e)}`, retry: true }
}

/** League members' picks for a race once it has locked (#215). */
export function LeaguePicksPanel({ leagueId, currentUserId }: { leagueId: string; currentUserId?: string }) {
  const [races, setRaces] = useState<Race[] | null>(null)
  const [racesError, setRacesError] = useState<string | null>(null)
  const [raceId, setRaceId] = useState<string | null>(null)
  const [session, setSession] = useState<SessionType>('RACE')
  const [picks, setPicks] = useState<LeaguePicks | null>(null)
  const [result, setResult] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<{ message: string; retry: boolean } | null>(null)
  const [reload, setReload] = useState(0)

  // Races whose Grand Prix or sprint has locked, latest first.
  useEffect(() => {
    let cancelled = false
    f1Api.getCalendar()
      .then((cal) => {
        if (cancelled) return
        const now = Date.now()
        const locked = cal.races
          .filter((r) => Math.min(lockOf(r, 'RACE'), r.sprintWeekend ? lockOf(r, 'SPRINT') : Infinity) <= now)
          .sort((a, b) => b.round - a.round)
        setRaces(locked)
        if (locked.length > 0) {
          setRaceId(locked[0].id)
          setSession(defaultSession(locked[0]))
        }
      })
      .catch((e: unknown) => { if (!cancelled) setRacesError(errorMessage(e)) })
    return () => { cancelled = true }
  }, [reload])

  const race = useMemo(() => races?.find((r) => r.id === raceId) ?? null, [races, raceId])

  useEffect(() => {
    if (!raceId) return
    let cancelled = false
    setLoading(true)
    setError(null)
    setPicks(null)
    setResult([])
    Promise.all([
      leaguesApi.getLeaguePicks(leagueId, raceId, session),
      f1Api.getRaceResults(raceId, session).catch(() => []),
    ])
      .then(([p, res]) => {
        if (cancelled) return
        setPicks(p)
        setResult(res.filter((r) => r.position > 0).sort((a, b) => a.position - b.position).map((r) => r.driverCode))
      })
      .catch((e: unknown) => {
        if (cancelled) return
        setError(refusal(e))
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [leagueId, raceId, session, reload])

  if (racesError) return <ErrorState message={`Couldn’t load the calendar. ${racesError}`} onRetry={() => { setRacesError(null); setReload((n) => n + 1) }} />
  if (races === null) return <div className="flex justify-center py-10"><Loader label="Loading races…" /></div>
  if (races.length === 0) {
    return <EmptyState title="No picks to show yet" description="Everyone’s picks are revealed here when a race’s predictions lock at qualifying." />
  }

  const positionOf = new Map(result.map((code, i) => [code, i + 1]))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="text-sm text-text-secondary">
          Race{' '}
          <select
            value={raceId ?? ''}
            onChange={(e) => {
              const next = races.find((r) => r.id === e.target.value)
              setRaceId(e.target.value)
              if (next) setSession(defaultSession(next))
            }}
            className="ml-1 rounded-md border border-border bg-surface px-2 py-1.5 text-text-primary"
          >
            {races.map((r) => <option key={r.id} value={r.id}>Round {r.round}: {r.name}</option>)}
          </select>
        </label>
        {race?.sprintWeekend && (
          <div role="group" aria-label="Session" className="inline-flex rounded-md border border-border p-0.5">
            {(['RACE', 'SPRINT'] as const).map((st) => (
              <button key={st} type="button" aria-pressed={session === st} onClick={() => setSession(st)}
                className={cn('min-h-9 rounded px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-f1-red',
                  session === st ? 'bg-f1-red text-white' : 'text-text-secondary hover:text-text-primary')}>
                {st === 'RACE' ? 'Grand Prix' : 'Sprint'}
              </button>
            ))}
          </div>
        )}
      </div>

      {loading && <div className="flex justify-center py-8"><Loader label="Loading picks…" /></div>}
      {!loading && error && (error.retry
        ? <ErrorState message={error.message} onRetry={() => setReload((n) => n + 1)} />
        : <EmptyState title={error.message} />)}
      {!loading && !error && picks && (
        <>
          {result.length > 0 && (
            <p className="text-xs text-text-muted">
              Result: {result.slice(0, 10).map((c, i) => `${i + 1} ${c}`).join(' · ')}
            </p>
          )}
          {!picks.scored && <p className="text-xs text-text-muted">No points yet. They appear once the race is scored.</p>}
          <ul className="divide-y divide-border rounded-lg border border-border">
            {picks.members.map((m) => (
              <li key={m.userId} className={cn('px-4 py-3', m.userId === currentUserId && 'bg-surface-raised')}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-medium text-text-primary">
                    {m.username}{m.userId === currentUserId && <span className="ml-1 text-xs text-text-muted">(you)</span>}
                  </span>
                  {m.points && (
                    <span className="tabular-nums font-semibold text-text-primary">
                      {m.points.totalPoints} pts
                    </span>
                  )}
                </div>
                {m.picks.length === 0 ? (
                  <p className="mt-1 text-sm text-text-muted">No prediction</p>
                ) : (
                  <ol className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
                    {m.picks.map((code, i) => {
                      const actual = positionOf.get(code)
                      const exact = actual === i + 1
                      return (
                        <li key={code}
                          className={cn('rounded border px-1.5 py-0.5 tabular-nums',
                            exact ? 'border-green-500/60 font-semibold text-green-600 dark:text-green-400' : 'border-border text-text-secondary')}
                          title={actual ? `Finished P${actual}` : undefined}>
                          {exact && <span aria-hidden="true">✓ </span>}
                          {i + 1} {code}{actual && !exact ? <span className="text-text-muted"> → P{actual}</span> : null}
                          {exact && <span className="sr-only"> (exact)</span>}
                        </li>
                      )
                    })}
                  </ol>
                )}
                {m.bets.length > 0 && (
                  <p className="mt-1 text-xs text-text-muted">{m.bets.map(betText).join(' · ')}</p>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
