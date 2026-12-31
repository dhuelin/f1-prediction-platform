import React, { useEffect, useReducer, useRef, useState } from 'react'
import { formatDate } from '@/lib/dates'
import { usePageTitle } from '@/lib/usePageTitle'
import { Link, useLocation } from 'react-router-dom'
import { Icon } from '@/components/ui/Icon'
import { useT } from '@/i18n'
import { LIVE_SCREEN } from '@/lib/features'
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
import * as leaguesApi from '@/api/leagues'
import { RaceReportCard } from '@/components/RaceReportCard'
import { SeasonPicksCard } from '@/components/SeasonPicksCard'
import { WeekendSchedule } from '@/components/WeekendSchedule'
import { FirstStepsCard } from '@/components/FirstStepsCard'
import { getMyRaceScores } from '@/api/scoring'
import { firstSteps } from '@/lib/firstSteps'
import { hasLocked, predictSessions, type PredictSession } from '@/lib/weekend'
import type { Race, Prediction, League, SeasonPicks, SessionType } from '@/api/types'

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
    <div className="flex flex-1 flex-col items-center gap-1.5 lg:flex-none">
      <span
        className={cn(
          'flex h-16 w-full items-center justify-center rounded-lg bg-surface-raised font-display text-[40px] font-bold leading-none tabular-nums lg:h-[76px] lg:w-[72px] lg:text-5xl',
          tone,
        )}
      >
        {String(value).padStart(2, '0')}
      </span>
      <span className="font-display text-xs font-semibold uppercase tracking-[0.08em] text-text-muted">{label}</span>
    </div>
  )
}

/** Which session a text names; 'only' on a weekend without a sprint, where it just says "prediction". */
type SessionLabel = SessionType | 'only'

/** Rendered only once the race has loaded, so the countdown never starts from epoch 0. */
function LockCountdown({ targetIso, session, onExpire }: { targetIso: string; session: SessionLabel; onExpire: () => void }) {
  const t = useT()
  const countdown = useCountdown(targetIso)
  useEffect(() => {
    if (countdown.expired) onExpire()
  }, [countdown.expired, onExpire])
  // Under a day the digits turn amber, under an hour red: the lock is close.
  const tone = countdown.days > 0 ? 'text-text-primary' : countdown.hours > 0 ? 'text-warning' : 'text-brand'
  return (
    <div>
      <p className="mb-2 font-display text-sm font-semibold uppercase tracking-[0.08em] text-text-muted">
        {t('home.locksIn', { session })}
      </p>
      <p className="sr-only">{t('home.countdownLabel', { days: countdown.days, hours: countdown.hours, minutes: countdown.minutes, session })}</p>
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

/** One session's prediction as the server has it; `failed` when it couldn't be loaded. */
interface SessionPrediction {
  prediction: Prediction | null
  failed: boolean
}
/** Null while loading. */
type WeekendPredictions = Partial<Record<SessionType, SessionPrediction>> | null

const predictLink = (race: Race, type: SessionType) => `/predict/${race.id}${type === 'SPRINT' ? '?session=sprint' : ''}`

/** One session's prediction: saved, still to make, or missed. */
function SessionStatus({ race, type, state, open, next }: {
  race: Race
  type: SessionType
  state: SessionPrediction | undefined
  open: boolean
  /** The first session still to predict: it gets the red button. */
  next: boolean
}) {
  const t = useT()
  const count = state?.prediction?.rankedDriverCodes.length ?? 0
  const session: SessionLabel = race.sprintWeekend ? type : 'only'

  if (!state?.prediction && !race.sprintWeekend) {
    return open ? (
      <LinkButton to={predictLink(race, type)} variant="primary" size="lg" className="w-full">{t('home.predictNow')}</LinkButton>
    ) : (
      <p className="text-sm text-text-secondary">{t('home.noPredictionLocked')}</p>
    )
  }
  return (
    <div className="flex items-center gap-3">
      {state?.prediction && <Icon name="check" size={20} className="shrink-0 text-success" />}
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-text-primary">
          {state?.prediction ? t('home.predictionSaved', { session }) : t(open ? 'home.notPredicted' : 'home.missed', { session })}
        </p>
        {count > 0 && <p className="text-[13px] text-text-muted">{t('home.topRanked', { count })}</p>}
      </div>
      {!open ? (
        <Badge variant="locked">{t('home.locked')}</Badge>
      ) : (
        <LinkButton
          to={predictLink(race, type)}
          variant={next ? 'primary' : 'outline'}
          size="md"
          aria-label={race.sprintWeekend ? t(state?.prediction ? 'home.editA11y' : 'home.predictA11y', { session }) : undefined}
        >
          {t(state?.prediction ? 'home.edit' : 'home.predict')}
        </LinkButton>
      )}
    </div>
  )
}

/**
 * The next race weekend. Stays dark in light mode (`ink`). The big title is the
 * country; the race name stays in plain text (docs/DESIGN.md, visual direction).
 */
function RaceHero({
  race, predictions, isOpen, onLockExpired, onRetryPrediction,
}: {
  race: Race
  predictions: WeekendPredictions
  isOpen: (session: PredictSession) => boolean
  onLockExpired: () => void
  onRetryPrediction: () => void
}) {
  const t = useT()
  const live = race.status === 'live'
  const sessions = predictSessions(race)
  // The countdown runs to the next lock; on a sprint weekend that is the sprint's first.
  const nextLock = sessions.find(isOpen)
  const toPredict = sessions.find((s) => isOpen(s) && !predictions?.[s.type]?.failed && !predictions?.[s.type]?.prediction)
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

      <div className={cn('relative mt-6 flex flex-col gap-5 lg:flex-row lg:gap-8', live ? 'lg:items-center' : 'lg:items-end',
        // Two rows of buttons: keep them clear of the stripes.
        race.sprintWeekend && 'lg:mt-12')}>
        {live ? (
          <p className="max-w-sm text-sm text-text-secondary">{t(LIVE_SCREEN ? 'home.liveBody' : 'home.raceStartedBody')}</p>
        ) : nextLock && !nextLock.locksAt ? (
          <p className="text-sm text-text-secondary">{t('home.lockUnknown')}</p>
        ) : nextLock?.locksAt ? (
          <LockCountdown
            key={nextLock.type}
            targetIso={nextLock.locksAt}
            session={race.sprintWeekend ? nextLock.type : 'only'}
            onExpire={onLockExpired}
          />
        ) : (
          <div className="flex items-center gap-3">
            <Badge variant="locked">{t('home.locked')}</Badge>
            <span className="text-sm text-text-secondary">{t('home.lockedBody')}</span>
          </div>
        )}

        <div className={cn('border-t border-border pt-4 lg:ml-auto lg:w-[360px] lg:border-t-0 lg:pt-0', !live && 'lg:pb-6')}>
          {live && LIVE_SCREEN ? (
            <LinkButton to={`/races/${race.id}/live`} variant="primary" size="lg" className="w-full">
              {t('home.followLive')}
            </LinkButton>
          ) : predictions === null ? (
            <Skeleton className="h-10 w-full" />
          ) : (
            <div className="space-y-4">
              {sessions.map((s) => predictions[s.type]?.failed ? (
                <ErrorState
                  key={s.type}
                  message={t('home.predictionError', { session: race.sprintWeekend ? s.type : 'only' })}
                  onRetry={onRetryPrediction}
                />
              ) : (
                <SessionStatus
                  key={s.type}
                  race={race}
                  type={s.type}
                  state={predictions[s.type]}
                  open={isOpen(s)}
                  next={s === toPredict}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      <WeekendSchedule race={race} />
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
  /** The whole season, for the race report. */
  const [races, setRaces] = useState<Race[]>([])
  const [raceReload, setRaceReload] = useState(0)
  const [predictions, setPredictions] = useState<WeekendPredictions>(null)
  const [predictionReload, setPredictionReload] = useState(0)
  const [leagues, setLeagues] = useState<Loadable<League[]>>({ state: 'loading' })
  const [leaguesReload, setLeaguesReload] = useState(0)
  const [snapshots, setSnapshots] = useState<Map<string, LeagueSnapshot>>(new Map())

  const nextRace = upcoming.state === 'ready' ? upcoming.data[0] ?? null : null
  // Drawn again when a countdown ends, so its button disappears without a reload.
  const [, handleLockExpired] = useReducer((n: number) => n + 1, 0)
  const isOpen = (s: PredictSession) =>
    nextRace !== null && !hasLocked(nextRace, s.type) && !predictions?.[s.type]?.prediction?.locked

  /** Undefined while loading, null when it failed: the first steps then do without. */
  const [season, setSeason] = useState<SeasonPicks | null | undefined>(undefined)
  /** Whether the player has a scored race; null until known. */
  const [played, setPlayed] = useState<boolean | null>(null)
  const [scoresAsked, setScoresAsked] = useState(false)
  useEffect(() => {
    let cancelled = false
    getMyRaceScores()
      .then((s) => { if (!cancelled) setPlayed(s.length > 0) })
      .catch(() => {})
      .finally(() => { if (!cancelled) setScoresAsked(true) })
    return () => { cancelled = true }
  }, [])
  const ready = upcoming.state === 'ready' && leagues.state === 'ready' && season !== undefined && played !== null
    && (nextRace === null || (predictions !== null && !Object.values(predictions).some((p) => p.failed)))
  const steps = ready && leagues.state === 'ready' ? firstSteps({
    race: nextRace,
    predicted: Object.values(predictions ?? {}).some((p) => p.prediction),
    season: season ?? null,
    leagues: leagues.data,
    played: played === true,
  }) : null

  const seasonRef = useRef<HTMLDivElement>(null)
  const showSeasonPicks = () => {
    seasonRef.current?.scrollIntoView({ block: 'start' })
    seasonRef.current?.focus({ preventScroll: true })
  }
  // /#season-picks, from Predict without a race: once what is above the card has its height.
  const { hash, key: visit } = useLocation()
  const scrolledFor = useRef<string | null>(null)
  const settled = season !== undefined && scoresAsked && upcoming.state !== 'loading' && leagues.state !== 'loading'
    && (nextRace === null || predictions !== null)
  useEffect(() => {
    // Once per visit: a retry further up must not jump here again.
    if (hash !== '#season-picks' || !settled || scrolledFor.current === visit) return
    scrolledFor.current = visit
    showSeasonPicks()
  }, [hash, visit, settled])

  // Calendar: next race, the strip, and the race report's round.
  useEffect(() => {
    let cancelled = false
    setUpcoming({ state: 'loading' })

    f1Api.getCalendar()
      .then(async (calendar) => {
        const ahead = await f1Api.getRacesAhead(calendar)
        if (cancelled) return
        const byDate = [...calendar.races].sort((a, b) => new Date(a.raceDateTime).getTime() - new Date(b.raceDateTime).getTime())
        setUpcoming({ state: 'ready', data: ahead })
        setRaces(byDate)
      })
      .catch((err: unknown) => {
        if (!cancelled) setUpcoming({ state: 'error', message: errorMessage(err) })
      })

    return () => { cancelled = true }
  }, [raceReload])

  // Fetch the prediction of each session
  useEffect(() => {
    if (!nextRace) return
    let cancelled = false
    setPredictions(null)

    Promise.all(predictSessions(nextRace).map(async ({ type }) => {
      // "None yet" (404) comes back as null, so a rejection is a real failure.
      const state = await predictionsApi.getPrediction(nextRace.id, type)
        .then((prediction): SessionPrediction => ({ prediction, failed: false }))
        .catch((): SessionPrediction => ({ prediction: null, failed: true }))
      return [type, state] as const
    })).then((entries) => { if (!cancelled) setPredictions(Object.fromEntries(entries)) })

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

      {/* On phones my leagues follow the race; from lg up they have the right column. */}
      <div className="grid grid-cols-1 gap-x-6 gap-y-5 lg:grid-cols-12 lg:grid-rows-[auto_1fr] lg:gap-y-3">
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
              predictions={predictions}
              isOpen={isOpen}
              onLockExpired={handleLockExpired}
              onRetryPrediction={() => setPredictionReload((n) => n + 1)}
            />
          )}
          {steps && leagues.state === 'ready' && (
            <FirstStepsCard steps={steps} race={nextRace} leagues={leagues.data} onSeasonPicks={showSeasonPicks} />
          )}
        </div>

        <div className="space-y-3 lg:col-span-4 lg:row-span-2">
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
        </div>

        <div className="space-y-3 lg:col-span-8">
          {upcoming.state !== 'error' && leagues.state !== 'error' && (
            <RaceReportCard
              races={upcoming.state === 'ready' ? races : null}
              leagues={leagues.state === 'ready' ? leagues.data : null}
            />
          )}
          <div ref={seasonRef} tabIndex={-1} role="group" aria-label={t('season.title')} className="scroll-mt-20 focus:outline-none">
            <SeasonPicksCard onLoaded={setSeason} />
          </div>
        </div>
      </div>

      {upcoming.state === 'ready' && <CalendarStrip races={upcoming.data} />}
    </div>
  )
}

export default HomePage
