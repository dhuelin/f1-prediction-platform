import { useEffect, useMemo, useState } from 'react'
import { formatDateTime } from '@/lib/dates'
import * as f1Api from '@/api/f1data'
import * as leaguesApi from '@/api/leagues'
import { lockTime } from '@/lib/weekend'
import type { BetType, LeaguePicks, Race, SessionType } from '@/api/types'
import { Loader } from '@/components/ui/Loader'
import { EmptyState, ErrorState } from '@/components/ui/StateMessage'
import { errorMessage, httpStatus } from '@/lib/errors'
import { isAxiosError } from 'axios'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/Icon'
import { Segmented } from '@/components/ui/Segmented'
import { useT, type MessageId } from '@/i18n'

type Translate = ReturnType<typeof useT>

const BET_LABELS: Record<BetType, MessageId> = {
  FASTEST_LAP: 'picks.bet.fastestLap',
  DNF_DSQ_DNS: 'picks.bet.dnf',
  SC_DEPLOYED: 'picks.bet.scDeployed',
  SC_COUNT: 'picks.bet.scCount',
}

function betText(t: Translate, b: { betType: BetType; betValue: string; stake: number }): string {
  const value = b.betType === 'SC_DEPLOYED' ? t(['true', 'yes'].includes(b.betValue.toLowerCase()) ? 'picks.yes' : 'picks.no') : b.betValue
  return t('picks.bet', { bet: t(BET_LABELS[b.betType]), value, stake: b.stake })
}

/** When a session's predictions lock; the race start while that isn't known. */
function lockOf(race: Race, session: SessionType): number {
  return new Date(lockTime(race, session) ?? race.raceDateTime).getTime()
}

/** The session to show first: the Grand Prix once it has locked, else the sprint. */
function defaultSession(race: Race): SessionType {
  return race.sprintWeekend && lockOf(race, 'RACE') > Date.now() ? 'SPRINT' : 'RACE'
}

type Failure = { kind: 'members' | 'notLocked' | 'failed'; when?: string; reason?: string }

/** What a refused picks request means for the user. */
function refusal(e: unknown): Failure {
  if (httpStatus(e) !== 403) return { kind: 'failed', reason: errorMessage(e) }
  const body = isAxiosError(e) ? (e.response?.data as { code?: string; locksAt?: string } | undefined) : undefined
  if (body?.code !== 'NOT_LOCKED') return { kind: 'members' }
  return { kind: 'notLocked', when: body.locksAt ? formatDateTime(body.locksAt) : undefined }
}

/** League members' picks for a race once it has locked (#215). */
export function LeaguePicksPanel({ leagueId, currentUserId }: { leagueId: string; currentUserId?: string }) {
  const t = useT()
  const [races, setRaces] = useState<Race[] | null>(null)
  const [racesError, setRacesError] = useState<string | null>(null)
  const [raceId, setRaceId] = useState<string | null>(null)
  const [session, setSession] = useState<SessionType>('RACE')
  const [picks, setPicks] = useState<LeaguePicks | null>(null)
  const [result, setResult] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<Failure | null>(null)
  const [reload, setReload] = useState(0)

  // Races whose Grand Prix or sprint has locked, latest first.
  useEffect(() => {
    let cancelled = false
    f1Api.getPlayedCalendar()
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

  if (racesError) return <ErrorState message={t('picks.calendarError', { reason: racesError })} onRetry={() => { setRacesError(null); setReload((n) => n + 1) }} />
  if (races === null) return <div className="flex justify-center py-10"><Loader label={t('picks.loadingRaces')} /></div>
  if (races.length === 0) {
    return <EmptyState title={t('picks.emptyTitle')} description={t('picks.emptyBody')} />
  }

  const positionOf = new Map(result.map((code, i) => [code, i + 1]))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex min-w-0 max-w-full items-center gap-2 text-sm text-text-secondary">
          {t('picks.race')}
          <select
            value={raceId ?? ''}
            onChange={(e) => {
              const next = races.find((r) => r.id === e.target.value)
              setRaceId(e.target.value)
              if (next) setSession(defaultSession(next))
            }}
            className="min-h-11 min-w-0 flex-1 rounded-lg border border-border-strong bg-surface px-3 text-[15px] text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-fill"
          >
            {races.map((r) => <option key={r.id} value={r.id}>{t('picks.raceOption', { round: r.round, race: r.name })}</option>)}
          </select>
        </label>
        {race?.sprintWeekend && (
          <Segmented
            label={t('picks.session')}
            options={[{ value: 'RACE', label: t('picks.sessionRace') }, { value: 'SPRINT', label: t('picks.sessionSprint') }]}
            value={session}
            onChange={setSession}
          />
        )}
      </div>

      {loading && <div className="flex justify-center py-8"><Loader label={t('picks.loading')} /></div>}
      {!loading && error && (error.kind === 'failed'
        ? <ErrorState message={t('picks.loadError', { reason: error.reason ?? '' })} onRetry={() => setReload((n) => n + 1)} />
        : <EmptyState title={error.kind === 'members' ? t('picks.membersOnly')
          : error.when ? t('picks.notLockedAt', { when: error.when }) : t('picks.notLocked')} />)}
      {!loading && !error && picks && (
        <>
          {result.length > 0 && (
            <p className="text-[13px] text-text-muted">
              {t('picks.result', { result: result.slice(0, 10).map((c, i) => `${i + 1} ${c}`).join(' · ') })}
            </p>
          )}
          {!picks.scored && <p className="text-[13px] text-text-muted">{t('picks.notScored')}</p>}
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            {picks.members.map((m) => {
              const me = m.userId === currentUserId
              return (
                <li key={m.userId} className={cn('relative px-4 py-3', me && 'bg-surface-3')}>
                  {/* Own row, as in the standings: a neutral bar and a tint. */}
                  {me && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px] bg-text-primary" />}
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="flex min-w-0 items-baseline gap-1.5">
                      <span className="truncate text-[15px] font-medium text-text-primary">{m.username}</span>
                      {me && <span className="shrink-0 text-[13px] text-text-muted">{t('league.you')}</span>}
                    </span>
                    {m.points && (
                      <span className="shrink-0 font-display text-xl font-bold tabular-nums text-text-primary">
                        <span aria-hidden="true">{m.points.totalPoints}</span>
                        <span className="sr-only">{t('common.points', { count: m.points.totalPoints })}</span>
                      </span>
                    )}
                  </div>
                  {m.picks.length === 0 ? (
                    <p className="mt-1 text-[13px] text-text-muted">{t('picks.noPrediction')}</p>
                  ) : (
                    <ol className="mt-2 flex flex-wrap gap-1.5 text-[13px]">
                      {m.picks.map((code, i) => {
                        const actual = positionOf.get(code)
                        const exact = actual === i + 1
                        return (
                          <li
                            key={code}
                            className={cn(
                              'inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 tabular-nums',
                              exact ? 'border-success font-semibold text-success' : 'border-border-strong text-text-secondary',
                            )}
                          >
                            {exact && <Icon name="check" size={12} />}
                            {i + 1} {code}
                            {exact && <span className="sr-only">{t('history.exactA11y')}</span>}
                            {actual && !exact && (
                              <span className="inline-flex items-center gap-0.5 text-text-muted">
                                <Icon name="chevronRight" size={10} />
                                <span aria-hidden="true">{t('predict.position', { position: actual })}</span>
                                <span className="sr-only">{t('picks.finished', { position: actual })}</span>
                              </span>
                            )}
                          </li>
                        )
                      })}
                    </ol>
                  )}
                  {m.bets.length > 0 && (
                    <p className="mt-2 text-[13px] text-text-muted">{m.bets.map((b) => betText(t, b)).join(' · ')}</p>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}
    </div>
  )
}
