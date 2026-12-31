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
import { PickStrip } from '@/components/PickStrip'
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

  if (racesError) return <div className="p-3"><ErrorState message={t('picks.calendarError', { reason: racesError })} onRetry={() => { setRacesError(null); setReload((n) => n + 1) }} /></div>
  if (races === null) return <div className="flex justify-center py-10"><Loader label={t('picks.loadingRaces')} /></div>
  if (races.length === 0) {
    return <div className="p-3"><EmptyState title={t('picks.emptyTitle')} description={t('picks.emptyBody')} /></div>
  }

  const positionOf = new Map(result.map((code, i) => [code, i + 1]))

  return (
    <div className="space-y-4 pt-4">
      <div className="flex flex-wrap items-center gap-3 px-3">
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
      {!loading && error && <div className="px-3 pb-3">{error.kind === 'failed'
        ? <ErrorState message={t('picks.loadError', { reason: error.reason ?? '' })} onRetry={() => setReload((n) => n + 1)} />
        : <EmptyState title={error.kind === 'members' ? t('picks.membersOnly')
          : error.when ? t('picks.notLockedAt', { when: error.when }) : t('picks.notLocked')} />}</div>}
      {!loading && !error && picks && (
        <>
          {result.length > 0 && (
            <div className="space-y-2.5 px-3">
              <p className="sr-only">
                {t('picks.result', { result: result.slice(0, 10).map((c, i) => `${i + 1} ${c}`).join(' · ') })}
              </p>
              <div aria-hidden="true">
                <p className="mb-1.5 font-display text-sm font-semibold uppercase tracking-[0.08em] text-text-muted">{t('picks.resultTitle')}</p>
                <PickStrip codes={result.slice(0, 10)} numbered />
                <p className="mt-2.5 flex items-center gap-1.5 text-[13px] text-text-secondary">
                  <span className="h-3.5 w-3.5 rounded-[4px] border border-success bg-success-tint" />
                  {t('picks.legendExact')}
                  <span className="ml-2 h-3.5 w-3.5 rounded-[4px] border border-warning bg-warning-tint" />
                  {t('picks.legendClose')}
                </p>
              </div>
            </div>
          )}
          {!picks.scored && <p className="px-3 text-[13px] text-text-muted">{t('picks.notScored')}</p>}
          <ul className="divide-y divide-border overflow-hidden rounded-b-xl border-t border-border">
            {picks.members.map((m) => {
              const me = m.userId === currentUserId
              return (
                <li key={m.userId} className={cn('relative px-3 py-3', me && 'bg-surface-3')}>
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
                    <div className="mt-2">
                      <ol className="sr-only">
                        {m.picks.map((code, i) => {
                          const actual = positionOf.get(code)
                          return (
                            <li key={code}>
                              {[`${i + 1} ${code}`, actual === i + 1 ? t('history.exactA11y') : actual ? t('picks.finished', { position: actual }) : null].filter(Boolean).join(', ')}
                            </li>
                          )
                        })}
                      </ol>
                      <PickStrip codes={m.picks} tinted={me} numbered={m.picks.length > 10} positionOf={result.length > 0 ? positionOf : undefined} />
                    </div>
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
