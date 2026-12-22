import React, { useCallback, useEffect, useState } from 'react'
import { formatDate } from '@/lib/dates'
import { usePageTitle } from '@/lib/usePageTitle'
import { Link } from 'react-router-dom'
import { Icon } from '@/components/ui/Icon'
import { useT } from '@/i18n'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/store/authStore'
import { LinkButton } from '@/components/ui/Button'
import { Stripes } from '@/components/brand/Brand'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { EmptyState, ErrorState, Skeleton, SkeletonGroup } from '@/components/ui/StateMessage'
import { errorMessage } from '@/lib/errors'
import * as f1Api from '@/api/f1data'
import * as predictionsApi from '@/api/predictions'
import * as scoringApi from '@/api/scoring'
import * as leaguesApi from '@/api/leagues'
import { SeasonPicksCard } from '@/components/SeasonPicksCard'
import type { Race, Prediction, League } from '@/api/types'

// ---------------------------------------------------------------------------
// Countdown hook
// ---------------------------------------------------------------------------
interface Countdown {
  days: number
  hours: number
  minutes: number
  seconds: number
  expired: boolean
}

function useCountdown(targetIso: string): Countdown {
  function calc(): Countdown {
    const diff = new Date(targetIso).getTime() - Date.now()
    if (diff <= 0) return { days: 0, hours: 0, minutes: 0, seconds: 0, expired: true }
    const totalSeconds = Math.floor(diff / 1000)
    return {
      days: Math.floor(totalSeconds / 86400),
      hours: Math.floor((totalSeconds % 86400) / 3600),
      minutes: Math.floor((totalSeconds % 3600) / 60),
      seconds: totalSeconds % 60,
      expired: false,
    }
  }

  const [countdown, setCountdown] = useState<Countdown>(calc)

  useEffect(() => {
    setCountdown(calc())
    const id = setInterval(() => setCountdown(calc()), 1000)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetIso])

  return countdown
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

/** Upper-case section label above a card. */
function Overline({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <h2 className={cn('font-display text-sm font-semibold uppercase tracking-[0.08em] text-text-muted', className)}>
      {children}
    </h2>
  )
}

function CountdownTile({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <span
        className={cn(
          'flex h-16 w-[60px] items-center justify-center rounded-lg bg-surface-raised font-display text-[40px] font-bold leading-none tabular-nums lg:h-[76px] lg:w-[72px] lg:text-5xl',
          tone,
        )}
      >
        {String(value).padStart(2, '0')}
      </span>
      <span className="font-display text-xs font-semibold uppercase tracking-[0.08em] text-text-muted">{label}</span>
    </div>
  )
}

/** Rendered only once the race has loaded, so the countdown never starts from epoch 0. */
function LockCountdown({ targetIso, onExpire }: { targetIso: string; onExpire: () => void }) {
  const t = useT()
  const countdown = useCountdown(targetIso)
  useEffect(() => {
    if (countdown.expired) onExpire()
  }, [countdown.expired, onExpire])
  if (countdown.expired) {
    return (
      <div className="flex items-center gap-3">
        <Badge variant="locked">{t('home.locked')}</Badge>
        <span className="text-sm text-text-secondary">{t('home.lockedBody')}</span>
      </div>
    )
  }
  // Under a day the digits turn amber, under an hour red: the lock is close.
  const tone = countdown.days > 0 ? 'text-text-primary' : countdown.hours > 0 ? 'text-warning' : 'text-brand'
  return (
    <div>
      <p className="mb-2 font-display text-sm font-semibold uppercase tracking-[0.08em] text-text-muted">
        {t('home.locksIn')}
      </p>
      <p className="sr-only">{t('home.countdownLabel', { days: countdown.days, hours: countdown.hours, minutes: countdown.minutes })}</p>
      <div className="flex gap-2" aria-hidden="true">
        <CountdownTile label={t('home.days')} value={countdown.days} tone={tone} />
        <CountdownTile label={t('home.hours')} value={countdown.hours} tone={tone} />
        <CountdownTile label={t('home.minutes')} value={countdown.minutes} tone={tone} />
        <CountdownTile label={t('home.seconds')} value={countdown.seconds} tone={tone} />
      </div>
    </div>
  )
}

/** The user's place in one league; null fields while loading or on failure. */
interface LeagueSnapshot {
  points: number
  /** Null before the first scored race. */
  rank: number | null
  members: number
  /** Shares the rank with another member. */
  tied: boolean
  /** Points to first place; 0 for the leader. */
  gapToLeader: number
  /** The leader's margin over second place; 0 otherwise. */
  leadBy: number
  /** Points from the last scored round, as in the league's standings; null without a score in it. */
  lastRound: number | null
}

function LeagueRow({ league, snapshot }: { league: League; snapshot: LeagueSnapshot | null }) {
  const t = useT()
  const lastRound = snapshot?.lastRound ?? null
  return (
    <Link
      to={`/leagues/${league.id}`}
      className="flex min-h-16 items-center gap-3 border-b border-border px-4 py-2 transition-colors last:border-b-0 hover:bg-surface-raised lg:px-5"
    >
      <span className="w-10 shrink-0 text-center">
        <span className={cn('block font-display text-[28px] font-bold leading-none', snapshot?.rank != null && snapshot.members > 1 ? 'text-text-primary' : 'text-text-secondary')}>
          {snapshot?.rank ?? t('common.none')}
        </span>
        {snapshot && <span className="block text-[11px] text-text-muted">{t('home.ofMembers', { count: snapshot.members })}</span>}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold text-text-primary">{league.name}</span>
        {snapshot && (
          <span className="block truncate text-[13px] text-text-muted">
            {snapshot.members <= 1 ? t('home.inviteFriends')
              : snapshot.rank === null ? t('home.noScoreYet')
              : snapshot.tied ? t('home.joint', { rank: snapshot.rank })
              : snapshot.gapToLeader > 0 ? t('home.offFirst', { points: snapshot.gapToLeader })
              : t('home.leadingBy', { points: snapshot.leadBy })}
          </span>
        )}
      </span>
      {lastRound !== null && lastRound > 0 && snapshot && snapshot.members > 1 && (
        <Badge variant="success" size="sm">
          <span className="sr-only">{t('home.lastRoundGain', { points: lastRound })}</span>
          <span aria-hidden="true">{t('home.gain', { points: lastRound })}</span>
        </Badge>
      )}
      <span className="shrink-0 font-display text-2xl font-bold tabular-nums text-text-primary">
        <span aria-hidden="true">{snapshot !== null ? snapshot.points : t('common.none')}</span>
        {snapshot !== null && <span className="sr-only">{t('common.points', { count: snapshot.points })}</span>}
      </span>
      <Icon name="chevronRight" size={18} className="text-text-muted" />
    </Link>
  )
}

function isBeforeLock(race: Race): boolean {
  return new Date(race.qualifyingDateTime).getTime() > Date.now()
}

type PredictionStatus = 'submitted' | 'not-submitted' | 'locked' | 'loading' | 'error'

/**
 * The next race weekend. Stays dark in light mode (`ink`). The big title is the
 * country; the race name stays in plain text (docs/DESIGN.md, visual direction).
 */
function RaceHero({
  race, prediction, status, canPredict, onLockExpired, onRetryPrediction,
}: {
  race: Race
  prediction: Prediction | null
  status: PredictionStatus
  canPredict: boolean
  onLockExpired: () => void
  onRetryPrediction: () => void
}) {
  const t = useT()
  const live = race.status === 'live'
  return (
    <section className="ink relative overflow-hidden rounded-2xl bg-surface p-5 lg:p-7" aria-labelledby="next-race">
      <Stripes className="h-[150px] w-[150px] lg:h-[250px] lg:w-[250px]" />
      <div className="relative flex items-center gap-3">
        {live && <Badge variant="live" dot>{t('home.live')}</Badge>}
        <p className="font-display text-sm font-semibold uppercase tracking-[0.08em] text-brand">
          {t('home.roundDate', { round: race.round, date: formatDate(race.raceDateTime) })}
        </p>
      </div>
      <h2 id="next-race" className="relative mt-1.5 font-display text-[44px] font-bold italic uppercase leading-none text-text-primary lg:text-[56px]">
        {race.country}
      </h2>
      <p className="relative mt-1.5 text-[13px] text-text-secondary">
        {t('home.raceLine', { name: race.name, circuit: race.circuitName, city: race.city })}
      </p>

      <div className={cn('relative mt-6 flex flex-col gap-5 lg:flex-row lg:gap-8', live ? 'lg:items-center' : 'lg:items-end')}>
        {live ? (
          <p className="max-w-sm text-sm text-text-secondary">{t('home.liveBody')}</p>
        ) : (
          <LockCountdown targetIso={race.qualifyingDateTime} onExpire={onLockExpired} />
        )}

        <div className={cn('border-t border-border pt-4 lg:ml-auto lg:w-[360px] lg:border-t-0 lg:pt-0', !live && 'lg:pb-6')}>
          {live ? (
            <LinkButton to={`/races/${race.id}/live`} variant="primary" size="lg" className="w-full">
              {t('home.followLive')}
            </LinkButton>
          ) : status === 'loading' ? (
            <Skeleton className="h-10 w-full" />
          ) : status === 'error' ? (
            <ErrorState message={t('home.predictionError')} onRetry={onRetryPrediction} />
          ) : status === 'submitted' || status === 'locked' ? (
            <div className="flex items-center gap-3">
              <Icon name="check" size={20} className="text-success" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-text-primary">{t('home.predictionSaved')}</p>
                {prediction && prediction.rankedDriverCodes.length > 0 && (
                  <p className="text-[13px] text-text-muted">{t('home.topRanked', { count: prediction.rankedDriverCodes.length })}</p>
                )}
              </div>
              {canPredict && status === 'submitted' ? (
                <LinkButton to={`/predict/${race.id}`} variant="outline" size="md">{t('home.edit')}</LinkButton>
              ) : (
                <Badge variant="locked">{t('home.locked')}</Badge>
              )}
            </div>
          ) : !canPredict ? (
            <p className="text-sm text-text-secondary">{t('home.noPredictionLocked')}</p>
          ) : (
            <LinkButton to={`/predict/${race.id}`} variant="primary" size="lg" className="w-full">
              {t('home.predictNow')}
            </LinkButton>
          )}
        </div>
      </div>
    </section>
  )
}

/** The next rounds as small tiles: desktop only, where Home has the room. */
function CalendarStrip({ races }: { races: Race[] }) {
  const t = useT()
  if (races.length < 2) return null
  return (
    <section className="mt-8 hidden lg:block" aria-labelledby="calendar-strip">
      <Overline className="mb-3 px-1"><span id="calendar-strip">{t('home.calendar')}</span></Overline>
      <ol className="grid grid-cols-5 gap-3">
        {races.slice(0, 5).map((r, i) => (
          <li key={r.id} className={cn('overflow-hidden rounded-xl border border-card-border bg-surface')}>
            <div className={cn('h-[3px]', r.status === 'live' ? 'bg-brand-fill' : i === 0 ? 'bg-text-primary' : 'bg-transparent')} aria-hidden="true" />
            <div className="px-4 pb-3.5 pt-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-sm font-semibold uppercase tracking-[0.08em] text-text-muted">
                  {t('home.round', { round: r.round })}
                </span>
                {r.status === 'live' ? <Badge variant="live" size="sm" dot>{t('home.live')}</Badge>
                  : i === 0 ? <Badge variant="default" size="sm">{t('home.next')}</Badge>
                  : r.sprintWeekend ? <Badge variant="upcoming" size="sm">{t('home.sprint')}</Badge> : null}
              </div>
              <p className="mt-1.5 truncate font-semibold text-text-primary">{r.country}</p>
              <p className="text-[13px] text-text-muted">{formatDate(r.raceDateTime)}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}

// ---------------------------------------------------------------------------
// HomePage
// ---------------------------------------------------------------------------
type Loadable<T> = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; data: T }

export function HomePage() {
  const t = useT()
  usePageTitle(t('nav.home'))
  const { user } = useAuthStore()

  /** Upcoming and live races, soonest first; empty = off-season. */
  const [upcoming, setUpcoming] = useState<Loadable<Race[]>>({ state: 'loading' })
  /** The latest round with points or, without any, the latest finished race: for "Last round". */
  const [lastRace, setLastRace] = useState<Race | null>(null)
  const [raceReload, setRaceReload] = useState(0)
  const [prediction, setPrediction] = useState<Prediction | null>(null)
  const [predictionStatus, setPredictionStatus] = useState<PredictionStatus>('loading')
  const [predictionReload, setPredictionReload] = useState(0)
  const [leagues, setLeagues] = useState<Loadable<League[]>>({ state: 'loading' })
  const [leaguesReload, setLeaguesReload] = useState(0)
  const [snapshots, setSnapshots] = useState<Map<string, LeagueSnapshot>>(new Map())

  const nextRace = upcoming.state === 'ready' ? upcoming.data[0] ?? null : null
  // Flipped by the countdown at lock time so the CTA disappears without a reload.
  const [lockPassed, setLockPassed] = useState(false)
  const handleLockExpired = useCallback(() => setLockPassed(true), [])
  const canPredict = nextRace !== null && !lockPassed && isBeforeLock(nextRace)

  // Calendar: next race, the strip, and the last finished round.
  useEffect(() => {
    let cancelled = false
    setUpcoming({ state: 'loading' })

    Promise.all([
      f1Api.getCalendar(),
      // Points arrive before the calendar calls a race finished (a sprint: a day before).
      scoringApi.getMyRaceScores().catch(() => []),
    ])
      .then(([calendar, scores]) => {
        if (cancelled) return
        const scored = new Set(scores.filter((s) => !s.cancelled).map((s) => s.raceId))
        const byDate = [...calendar.races].sort((a, b) => new Date(a.raceDateTime).getTime() - new Date(b.raceDateTime).getTime())
        setLockPassed(false)
        setUpcoming({ state: 'ready', data: byDate.filter((r) => r.status === 'upcoming' || r.status === 'live') })
        setLastRace(byDate.filter((r) => r.status === 'finished' || scored.has(r.id)).pop() ?? null)
      })
      .catch((err: unknown) => {
        if (!cancelled) setUpcoming({ state: 'error', message: errorMessage(err) })
      })

    return () => { cancelled = true }
  }, [raceReload])

  // Fetch prediction status
  useEffect(() => {
    if (!nextRace) return
    let cancelled = false
    setPredictionStatus('loading')

    predictionsApi.getPrediction(nextRace.id)
      .then((p) => {
        if (cancelled) return
        setPrediction(p)
        // No prediction yet reads as not-submitted rather than an error.
        setPredictionStatus(p === null ? 'not-submitted' : p.locked ? 'locked' : 'submitted')
      })
      .catch(() => {
        if (cancelled) return
        // getPrediction already maps "none yet" (404) to null, so this is a real failure.
        setPrediction(null)
        setPredictionStatus('error')
      })

    return () => { cancelled = true }
  }, [nextRace, predictionReload])

  // Fetch leagues + standings
  useEffect(() => {
    let cancelled = false
    setLeagues({ state: 'loading' })

    async function load() {
      try {
        const leagueList = await leaguesApi.getMyLeagues()
        if (cancelled) return
        setLeagues({ state: 'ready', data: leagueList })

        if (user) {
          // Standings give points and rank; the roster gives the rival's name.
          const shown = leagueList.slice(0, 5)
          const results = await Promise.allSettled(
            shown.map((l) =>
              Promise.all([leaguesApi.getStandings(l.id), leaguesApi.getMembers(l.id).catch(() => [])]),
            ),
          )
          if (cancelled) return
          const map = new Map<string, LeagueSnapshot>()
          results.forEach((result, i) => {
            if (result.status !== 'fulfilled') return
            const [standings, members] = result.value
            const byPoints = standings.map((st) => st.totalPoints).sort((a, b) => b - a)
            const top = byPoints[0] ?? 0
            const second = byPoints[1] ?? 0
            const me = standings.find((st) => st.userId === user.id)
            const memberCount = members.length || shown[i].memberCount
            map.set(shown[i].id, {
              points: me?.totalPoints ?? 0,
              rank: me?.rank ?? null,
              members: Math.max(memberCount, standings.length),
              tied: me !== undefined && standings.some((st) => st.userId !== user.id && st.totalPoints === me.totalPoints),
              gapToLeader: me ? Math.max(0, top - me.totalPoints) : 0,
              leadBy: me && me.totalPoints === top ? top - second : 0,
              lastRound: me?.lastRoundPoints ?? null,
            })
          })
          setSnapshots(map)
        }
      } catch (err: unknown) {
        if (!cancelled) setLeagues({ state: 'error', message: errorMessage(err) })
      }
    }

    void load()
    return () => { cancelled = true }
  }, [user, leaguesReload])

  return (
    <div className="mx-auto max-w-[1120px] px-4 py-4 lg:py-8">
      <h1 className="sr-only">{t('nav.home')}</h1>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-8">
          {upcoming.state === 'loading' ? (
            <div className="ink rounded-2xl bg-surface p-5 lg:p-7">
              <SkeletonGroup label={t('home.loadingRace')} className="space-y-3">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-12 w-56" />
                <Skeleton className="h-16 w-64" />
              </SkeletonGroup>
            </div>
          ) : upcoming.state === 'error' ? (
            <Card>
              <ErrorState message={t('home.calendarError', { reason: upcoming.message })} onRetry={() => setRaceReload((n) => n + 1)} />
            </Card>
          ) : nextRace === null ? (
            <Card>
              <EmptyState title={t('home.noRaceTitle')} description={t('home.noRaceBody')} />
            </Card>
          ) : (
            <RaceHero
              race={nextRace}
              prediction={prediction}
              status={predictionStatus}
              canPredict={canPredict}
              onLockExpired={handleLockExpired}
              onRetryPrediction={() => setPredictionReload((n) => n + 1)}
            />
          )}
          <SeasonPicksCard />
        </div>

        <div className="space-y-3 lg:col-span-4">
          <div className="flex items-center justify-between px-1">
            <Overline>{t('home.myLeagues')}</Overline>
            <Link to="/leagues" className="text-[13px] font-semibold text-text-secondary underline underline-offset-2 hover:text-text-primary">
              {t('home.allLeagues')}
            </Link>
          </div>
          <Card noPadding className="overflow-hidden">
            {leagues.state === 'loading' ? (
              <SkeletonGroup label={t('home.loadingLeagues')} className="space-y-2 p-4">
                {[...Array(3)].map((_, i) => (
                  <Skeleton key={i} className="h-10 w-full" />
                ))}
              </SkeletonGroup>
            ) : leagues.state === 'error' ? (
              <div className="p-4">
                <ErrorState message={t('home.leaguesError')} onRetry={() => setLeaguesReload((n) => n + 1)} />
              </div>
            ) : leagues.data.length === 0 ? (
              <EmptyState
                title={t('home.noLeaguesTitle')}
                description={t('home.noLeaguesBody')}
                action={<LinkButton to="/leagues" variant="outline" size="md">{t('home.browseLeagues')}</LinkButton>}
              />
            ) : (
              leagues.data.slice(0, 5).map((league) => (
                <LeagueRow
                  key={league.id}
                  league={league}
                  snapshot={snapshots.get(league.id) ?? null}
                />
              ))
            )}
          </Card>

          {lastRace && (
            <>
              <Overline className="px-1 pt-3">{t('home.lastRound')}</Overline>
              <Card noPadding className="overflow-hidden">
                <Link to="/history" className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-raised lg:px-5">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-text-primary">
                      {t('home.roundCountry', { round: lastRace.round, country: lastRace.country })}
                    </span>
                    <span className="block truncate text-[13px] text-text-muted">{t('home.lastRoundBody')}</span>
                  </span>
                  <Icon name="chevronRight" size={18} className="text-text-muted" />
                </Link>
              </Card>
            </>
          )}
        </div>
      </div>

      {upcoming.state === 'ready' && <CalendarStrip races={upcoming.data} />}
    </div>
  )
}

export default HomePage
