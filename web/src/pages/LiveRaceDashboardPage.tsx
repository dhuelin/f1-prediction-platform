import React, { useEffect, useState } from 'react'
import { formatTime } from '@/lib/dates'
import { usePageTitle } from '@/lib/usePageTitle'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Card } from '@/components/ui/Card'
import { LinkButton } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Loader } from '@/components/ui/Loader'
import { ErrorState } from '@/components/ui/StateMessage'
import { Icon } from '@/components/ui/Icon'
import { Stripes } from '@/components/brand/Brand'
import { useT } from '@/i18n'
import { cn } from '@/lib/utils'
import { useWebSocket } from '@/hooks/useWebSocket'
import { useAuthStore } from '@/store/authStore'
import { getPrediction } from '@/api/predictions'
import { getProjectedScores } from '@/api/scoring'
import { getMyLeagues } from '@/api/leagues'
import type { League, ProjectedStanding, Race } from '@/api/types'
import {
  getCalendar,
  getDrivers,
  getLivePositions,
  getLiveRaceState,
  type LiveDriverPosition,
  type RaceState,
} from '@/api/f1data'
import type { Prediction } from '@/api/types'

/** Without a WebSocket message for this long, fall back to polling. */
const SOCKET_GRACE_MS = 10_000
const POLL_MS = 10_000

// ----------------------------------------------------------------
// Types for WebSocket payload
// ----------------------------------------------------------------
interface DriverPosition {
  driverNumber: number
  driverCode: string
  position: number
}

interface LivePositionEvent {
  sessionKey: number
  raceId: string | null
  timestamp: string
  positions: DriverPosition[]
}

// ----------------------------------------------------------------
// Your picks against the live order (#116 + #118)
// ----------------------------------------------------------------
type ProjectedStatus = 'loading' | 'ready' | 'error'
type Closeness = 'exact' | 'near' | 'off' | 'unknown'

function closeness(predictedPos: number, actualPos: number | null): Closeness {
  if (actualPos === null) return 'unknown'
  const diff = Math.abs(predictedPos - actualPos)
  return diff === 0 ? 'exact' : diff <= 2 ? 'near' : 'off'
}

// A left bar plus a text chip: never colour alone.
const ROW_TONE: Record<Closeness, string> = {
  exact: 'bg-success-tint',
  near: 'bg-warning-tint',
  off: '',
  unknown: '',
}

const ROW_BAR: Record<Closeness, string | null> = {
  exact: 'bg-success',
  near: 'bg-warning',
  off: null,
  unknown: null,
}

function PositionRow({
  predictedPos,
  driverCode,
  driverName,
  actualPos,
}: {
  predictedPos: number
  driverCode: string
  driverName: string | undefined
  actualPos: number | null
}) {
  const t = useT()
  const state = closeness(predictedPos, actualPos)
  const delta = actualPos !== null ? actualPos - predictedPos : null

  return (
    <li className={cn('relative flex min-h-12 items-center gap-3 py-1.5 pl-[15px] pr-3 transition-colors', ROW_TONE[state])}>
      {ROW_BAR[state] && <span aria-hidden="true" className={cn('absolute inset-y-0 left-0 w-[3px]', ROW_BAR[state])} />}
      <span className="w-7 text-center font-display text-xl font-bold tabular-nums text-text-primary">{predictedPos}</span>
      <span className="min-w-0 flex-1 truncate">
        <span className="font-display text-[15px] font-semibold tracking-wider text-text-secondary">{driverCode}</span>
        {driverName && <span className="ml-2.5 text-[15px] font-medium text-text-primary">{driverName}</span>}
      </span>
      <span className="w-10 text-right font-display text-lg font-semibold tabular-nums text-text-primary">
        {actualPos !== null ? t('predict.position', { position: actualPos }) : (
          <>
            <span aria-hidden="true">{t('common.none')}</span>
            <span className="sr-only">{t('live.noPosition')}</span>
          </>
        )}
      </span>
      <span
        className={cn(
          'inline-flex w-12 items-center justify-end gap-0.5 text-[13px] font-semibold tabular-nums',
          state === 'exact' ? 'text-success' : state === 'near' ? 'text-warning' : 'text-text-muted',
        )}
      >
        {delta === null ? null : delta === 0 ? (
          <>
            <Icon name="check" size={16} />
            <span className="sr-only">{t('live.exact')}</span>
          </>
        ) : (
          <>
            <Icon name={delta > 0 ? 'arrowDown' : 'arrowUp'} size={14} />
            <span aria-hidden="true">{Math.abs(delta)}</span>
            <span className="sr-only">{t(delta > 0 ? 'live.placesBehind' : 'live.placesAhead', { count: Math.abs(delta) })}</span>
          </>
        )}
      </span>
    </li>
  )
}

// ----------------------------------------------------------------
// Projected standings (#117)
// ----------------------------------------------------------------
function LiveLeaderboardWidget({
  entries,
  status,
  currentUserId,
}: {
  entries: ProjectedStanding[]
  status: ProjectedStatus
  currentUserId: string | undefined
}) {
  const t = useT()
  const sorted = [...entries].sort(
    (a, b) => b.currentLeaguePoints + b.projectedRacePoints - (a.currentLeaguePoints + a.projectedRacePoints),
  )

  return (
    <Card header={<h2 className="font-semibold text-text-primary">{t('live.projectedStandings')}</h2>} noPadding className="overflow-hidden">
      {sorted.length === 0 && (
        <p className="px-4 py-6 text-center text-sm text-text-secondary">
          {status === 'loading' ? t('live.projectedLoading') : status === 'error' ? t('live.projectedError') : t('live.projectedEmpty')}
        </p>
      )}
      <ol className="divide-y divide-border empty:hidden">
        {sorted.map((entry, idx) => {
          const isMe = entry.userId === currentUserId
          return (
            <li key={entry.userId} className={cn('relative flex min-h-12 items-center gap-3 px-4 py-1.5', isMe && 'bg-surface-3')}>
              {isMe && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px] bg-text-primary" />}
              <span className="w-7 text-center font-display text-xl font-bold tabular-nums text-text-secondary">{idx + 1}</span>
              <span className="flex min-w-0 flex-1 items-baseline gap-1.5">
                <span className="truncate text-[15px] font-medium text-text-primary">{entry.username}</span>
                {isMe && <span className="shrink-0 text-[13px] text-text-muted">{t('league.you')}</span>}
              </span>
              <span className={cn('rounded-full px-2 py-0.5 text-[13px] font-semibold tabular-nums', entry.projectedRacePoints > 0 ? 'bg-success-tint text-success' : 'bg-surface-3 text-text-muted')}>
                {t('home.gain', { points: entry.projectedRacePoints })}
              </span>
              <span className="w-12 text-right font-display text-xl font-bold tabular-nums text-text-primary">
                {entry.currentLeaguePoints + entry.projectedRacePoints}
              </span>
            </li>
          )
        })}
      </ol>
    </Card>
  )
}

// ----------------------------------------------------------------
// Bonus bet trackers (#119)
// ----------------------------------------------------------------
function Tracker({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={cn('rounded-xl bg-surface-raised px-4 py-3', wide && 'col-span-2')}>
      <p className="mb-1 text-[13px] text-text-muted">{label}</p>
      {children}
    </div>
  )
}

function BonusBetTrackersWidget({ state }: { state: RaceState | null }) {
  const t = useT()
  if (!state) return null
  return (
    <Card header={<h2 className="font-semibold text-text-primary">{t('live.trackers')}</h2>}>
      <div className="grid grid-cols-2 gap-3">
        <Tracker label={t('live.safetyCars')}>
          <p className="font-display text-3xl font-bold tabular-nums text-text-primary">{state.scCount}</p>
        </Tracker>
        <Tracker label={t('live.virtualSafetyCars')}>
          <p className="font-display text-3xl font-bold tabular-nums text-text-primary">{state.vscCount}</p>
        </Tracker>
        <Tracker label={t('predict.bet.fastestLap')} wide>
          <p className={cn('font-display text-2xl font-bold tracking-wider', state.fastestLapDriverCode ? 'text-purple' : 'text-text-muted')}>
            {state.fastestLapDriverCode ?? t('common.none')}
            {state.fastestLapDuration !== null && (
              <span className="ml-2 text-[15px] font-semibold tracking-normal text-text-secondary">
                {t('live.lapSeconds', { seconds: state.fastestLapDuration.toFixed(3) })}
              </span>
            )}
          </p>
        </Tracker>
        {state.dnfDriverCodes.length > 0 && (
          <Tracker label={t('predict.bet.dnf')} wide>
            <ul className="flex flex-wrap gap-1.5">
              {state.dnfDriverCodes.map((code) => (
                <li key={code} className="rounded-full border border-border-strong px-2.5 py-0.5 font-display text-[15px] font-semibold tracking-wider text-text-primary">
                  {code}
                </li>
              ))}
            </ul>
          </Tracker>
        )}
      </div>
    </Card>
  )
}

// ----------------------------------------------------------------
// Main page
// ----------------------------------------------------------------
type FeedStatus = 'connecting' | 'live' | 'polling' | 'offline'

function FeedBadge({ status }: { status: FeedStatus }) {
  const t = useT()
  switch (status) {
    case 'live':
      return <Badge variant="live" dot>{t('home.live')}</Badge>
    case 'polling':
      return <Badge variant="warning">{t('live.polling')}</Badge>
    case 'offline':
      return <Badge variant="danger">{t('live.offline')}</Badge>
    default:
      return <Badge variant="default">{t('live.connecting')}</Badge>
  }
}

export function LiveRaceDashboardPage() {
  const t = useT()
  usePageTitle(t('live.title'))
  const { raceId } = useParams<{ raceId: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const { user } = useAuthStore()

  const [race, setRace] = useState<Race | null>(null)
  const [leagues, setLeagues] = useState<League[]>([])
  const [driverNames, setDriverNames] = useState<Map<string, string>>(new Map())
  const [prediction, setPrediction] = useState<Prediction | null>(null)
  const [projected, setProjected] = useState<ProjectedStanding[]>([])
  const [projectedStatus, setProjectedStatus] = useState<ProjectedStatus>('loading')
  const [raceState, setRaceState] = useState<RaceState | null>(null)
  const [polled, setPolled] = useState<{ positions: LiveDriverPosition[]; at: Date } | null>(null)
  const [pollFailed, setPollFailed] = useState(false)
  const [socketGraceOver, setSocketGraceOver] = useState(false)
  const [loading, setLoading] = useState(true)
  const [predictionFailed, setPredictionFailed] = useState(false)
  const [reload, setReload] = useState(0)
  // Ticks while waiting, so a socket that goes quiet is noticed.
  const [now, setNow] = useState(() => Date.now())

  // The league in the URL, else the user's first league. Old links still carry
  // ?leagueId=&raceNumber=; the round now comes from the calendar.
  const urlLeagueId = searchParams.get('leagueId')
  const leagueId = leagues.some((l) => l.id === urlLeagueId) ? urlLeagueId! : (leagues[0]?.id ?? '')
  const raceNumber = race?.round ?? Number(searchParams.get('raceNumber') ?? '0')

  // Live positions from WebSocket
  const topic = raceId ? `/topic/live/race/${raceId}` : null
  const { connected, lastMessage: liveEvent } = useWebSocket<LivePositionEvent>(topic)

  // Prediction, race, leagues and driver names on mount
  useEffect(() => {
    if (!raceId) return
    let cancelled = false
    setLoading(true)
    setPredictionFailed(false)
    Promise.all([
      getPrediction(raceId).catch(() => {
        if (!cancelled) setPredictionFailed(true)
        return null
      }),
      getCalendar().then((c) => c.races.find((r) => r.id === raceId) ?? null).catch(() => null),
      getMyLeagues().catch(() => [] as League[]),
      getDrivers().catch(() => []),
    ])
      .then(([p, r, ls, drivers]) => {
        if (cancelled) return
        setPrediction(p)
        setRace(r)
        setLeagues(ls)
        setDriverNames(new Map(drivers.map((d) => [d.code, d.name])))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [raceId, reload])

  // "Connecting…" must not last forever: after a grace period without a
  // socket message (at first, or because the socket went quiet), poll the
  // REST endpoint instead.
  useEffect(() => {
    setSocketGraceOver(false)
    const id = setTimeout(() => setSocketGraceOver(true), SOCKET_GRACE_MS)
    return () => clearTimeout(id)
  }, [topic, liveEvent])

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 5_000)
    return () => clearInterval(id)
  }, [])

  const socketIsFeeding =
    connected &&
    liveEvent !== null &&
    now - new Date(liveEvent.timestamp).getTime() < SOCKET_GRACE_MS * 3
  // Poll only for a race that is running, and only once the socket had its
  // chance: idle tabs must not hammer the server.
  // Calendar unavailable: assume live rather than show nothing.
  const isLiveRace = race === null || race.status === 'live'
  const shouldPoll = isLiveRace && !socketIsFeeding && socketGraceOver
  useEffect(() => {
    if (!shouldPoll) return
    let cancelled = false
    const poll = () => {
      getLivePositions()
        .then(({ positions, updatedAt }) => {
          if (cancelled) return
          // The time of the timing feed, which can be older than this request (#377).
          setPolled({ positions, at: updatedAt ? new Date(updatedAt) : new Date() })
          setPollFailed(false)
        })
        .catch(() => {
          if (!cancelled) setPollFailed(true)
        })
    }
    poll()
    const id = setInterval(poll, POLL_MS)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [shouldPoll])

  const positions = socketIsFeeding ? liveEvent.positions : (polled?.positions ?? [])
  const lastUpdate = socketIsFeeding ? new Date(liveEvent.timestamp) : (polled?.at ?? null)

  // Projected standings + race state on each update
  useEffect(() => {
    if (!raceId || lastUpdate === null) return
    let cancelled = false
    if (leagueId && raceNumber > 0) {
      getProjectedScores(raceId, leagueId, raceNumber)
        .then((p) => { if (!cancelled) { setProjected(p); setProjectedStatus('ready') } })
        .catch(() => { if (!cancelled) { setProjected([]); setProjectedStatus('error') } })
    }
    getLiveRaceState().then((st) => { if (!cancelled) setRaceState(st) }).catch(() => {})
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raceId, leagueId, raceNumber, lastUpdate?.getTime()])

  const feedStatus: FeedStatus = socketIsFeeding
    ? 'live'
    : !socketGraceOver
      ? 'connecting'
      : pollFailed
        ? 'offline'
        : 'polling'

  if (loading) return <div className="flex justify-center py-20"><Loader label={t('live.loading')} /></div>

  // The calendar knows the race and it is not running: nothing live to show.
  if (race && !isLiveRace && !socketIsFeeding) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-4 lg:py-8">
        <h1 className="font-display text-[28px] font-semibold leading-tight text-text-primary">
          {t('predict.titleRound', { country: race.country, round: race.round })}
        </h1>
        <Card>
          <p className="text-sm text-text-secondary">
            {race.status === 'finished' ? t('live.finished') : race.status === 'cancelled' ? t('live.cancelled') : t('live.notYet')}
          </p>
          {race.status === 'finished' ? (
            <LinkButton to="/history" variant="secondary" className="mt-4">{t('live.seeHistory')}</LinkButton>
          ) : (
            <LinkButton to="/" variant="secondary" className="mt-4">{t('live.backHome')}</LinkButton>
          )}
        </Card>
      </div>
    )
  }

  const livePositionMap = new Map<string, number>(positions.map((p) => [p.driverCode, p.position]))
  const rankedDrivers: string[] = prediction?.rankedDriverCodes ?? []
  const myProjected = projected.find((e) => e.userId === user?.id)
  const selectedLeague = leagues.find((l) => l.id === leagueId)

  function chooseLeague(id: string) {
    const next = new URLSearchParams(searchParams)
    next.set('leagueId', id)
    next.delete('raceNumber')
    setSearchParams(next, { replace: true })
  }

  const feedNote = feedStatus === 'offline'
    ? t('live.offlineNote')
    : feedStatus === 'polling' && polled !== null && positions.length === 0
      ? t('live.noTimingYet')
      : ''

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-4 lg:py-8">
      {/* Scoreboard: stays dark in light mode, like the Home hero. */}
      <section className="ink relative overflow-hidden rounded-2xl bg-surface p-5 lg:p-7" aria-labelledby="live-title">
        <Stripes className="h-[150px] w-[150px] lg:h-[220px] lg:w-[220px]" />
        <div className="relative flex items-center gap-3">
          <FeedBadge status={feedStatus} />
          {race && (
            <p className="font-display text-sm font-semibold uppercase tracking-[0.08em] text-brand">
              {t('home.round', { round: race.round })}
            </p>
          )}
        </div>
        {/* The big title is the country; the race's name stays in plain text (docs/DESIGN.md). */}
        <h1 id="live-title" className="relative mt-1.5 font-display text-[44px] font-bold italic uppercase leading-none text-text-primary lg:text-[56px]">
          {race ? race.country : t('live.title')}
        </h1>
        {race && <p className="relative mt-1.5 text-[13px] text-text-secondary">{race.name}</p>}

        {myProjected !== undefined && (
          <dl className="relative mt-6 flex gap-8 border-t border-border pt-4">
            <div>
              <dt className="font-display text-xs font-semibold uppercase tracking-[0.08em] text-text-muted">{t('live.projectedRacePoints')}</dt>
              <dd className="mt-1 font-display text-[44px] font-bold leading-none tabular-nums text-text-primary">{myProjected.projectedRacePoints}</dd>
            </div>
            <div className="min-w-0">
              <dt className="truncate font-display text-xs font-semibold uppercase tracking-[0.08em] text-text-muted">
                {selectedLeague ? t('live.leagueTotal', { league: selectedLeague.name }) : t('live.leagueTotalPlain')}
              </dt>
              <dd className="mt-1 font-display text-[44px] font-bold leading-none tabular-nums text-text-secondary">
                {myProjected.currentLeaguePoints + myProjected.projectedRacePoints}
              </dd>
            </div>
          </dl>
        )}
      </section>

      <p className="text-sm text-text-secondary empty:hidden" role="status" aria-live="polite">{feedNote}</p>

      {/* Your picks against the live order (#116 + #118) */}
      <Card
        header={
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <h2 className="font-semibold text-text-primary">{t('live.yourPicks')}</h2>
            <ul className="flex items-center gap-3 text-[13px] text-text-secondary" aria-label={t('live.legend')}>
              <li className="flex items-center gap-1.5">
                <span aria-hidden="true" className="inline-block h-3 w-3 rounded-sm bg-success" />
                {t('live.exact')}
              </li>
              <li className="flex items-center gap-1.5">
                <span aria-hidden="true" className="inline-block h-3 w-3 rounded-sm bg-warning" />
                {t('live.within2')}
              </li>
            </ul>
          </div>
        }
        noPadding
        className="overflow-hidden"
      >
        {predictionFailed ? (
          <div className="p-3">
            <ErrorState message={t('home.predictionError', { session: 'only' })} onRetry={() => setReload((n) => n + 1)} />
          </div>
        ) : rankedDrivers.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-text-secondary">{t('home.noPredictionLocked')}</p>
        ) : (
          <>
            <div className="flex items-center gap-3 border-b border-border px-3 py-1.5 pl-[15px] font-display text-xs font-semibold uppercase tracking-[0.08em] text-text-muted" aria-hidden="true">
              <span className="w-7 text-center">{t('live.colPick')}</span>
              <span className="flex-1">{t('live.colDriver')}</span>
              <span className="w-10 text-right">{t('live.colLive')}</span>
              <span className="w-12 text-right">{t('live.colDelta')}</span>
            </div>
            <ol className="divide-y divide-border">
              {rankedDrivers.map((code, idx) => (
                <PositionRow
                  key={code}
                  predictedPos={idx + 1}
                  driverCode={code}
                  driverName={driverNames.get(code)}
                  actualPos={livePositionMap.get(code) ?? null}
                />
              ))}
            </ol>
          </>
        )}
      </Card>

      {/* League picker: one prediction scores in every league */}
      {leagues.length === 0 ? (
        <Card>
          <p className="text-sm text-text-secondary">
            {t('live.joinLeague')}
            <Link to="/leagues" className="ml-1 font-semibold text-text-primary underline underline-offset-2">{t('home.browseLeagues')}</Link>
          </p>
        </Card>
      ) : leagues.length > 1 ? (
        <label className="flex items-center gap-3 text-sm text-text-secondary">
          {t('predict.league')}
          <select
            className="h-11 rounded-xl border border-border-strong bg-surface-raised px-3 text-text-primary"
            value={leagueId}
            onChange={(e) => chooseLeague(e.target.value)}
          >
            {leagues.map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </select>
        </label>
      ) : null}

      {/* Projected standings (#117) */}
      {leagueId && (projected.length > 0 || lastUpdate !== null) && (
        <LiveLeaderboardWidget entries={projected} status={projectedStatus} currentUserId={user?.id} />
      )}

      {/* Bonus bet trackers (#119) */}
      <BonusBetTrackersWidget state={raceState} />

      {/* Last update timestamp */}
      {lastUpdate && (
        <p className="pt-1 text-center text-[13px] text-text-muted">
          {t('live.lastUpdate', { time: formatTime(lastUpdate) })}
        </p>
      )}
    </div>
  )
}
