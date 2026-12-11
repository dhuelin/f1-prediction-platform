import { useEffect, useState } from 'react'
import { formatTime } from '@/lib/dates'
import { usePageTitle } from '@/lib/usePageTitle'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Loader } from '@/components/ui/Loader'
import { ErrorState } from '@/components/ui/StateMessage'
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
import { now as clockNow } from '@/lib/clock'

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
// Highlight: colour row by proximity to predicted position
// ----------------------------------------------------------------
function rowHighlight(predictedPos: number, actualPos: number): string {
  const diff = Math.abs(predictedPos - actualPos)
  if (diff === 0) return 'bg-green-500/15 border-l-2 border-green-500'
  if (diff <= 2) return 'bg-orange-500/15 border-l-2 border-orange-500'
  return 'border-l-2 border-transparent'
}

// ----------------------------------------------------------------
// Position row in the side-by-side grid (#116 + #118)
// ----------------------------------------------------------------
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
  const highlight = actualPos !== null ? rowHighlight(predictedPos, actualPos) : 'border-l-2 border-transparent'
  const delta = actualPos !== null ? actualPos - predictedPos : null

  return (
    <div className={`flex items-center gap-3 px-3 py-2 rounded-r-lg transition-colors ${highlight}`}>
      <span className="w-6 text-right tabular-nums text-sm text-text-secondary">{predictedPos}</span>
      <span className="flex-1 min-w-0 truncate text-sm">
        <span className="font-display font-semibold tracking-widest">{driverCode}</span>
        {driverName && <span className="ml-2 text-text-secondary">{driverName}</span>}
      </span>
      <span className="w-8 text-right tabular-nums text-sm font-medium">
        {actualPos !== null ? `P${actualPos}` : '—'}
      </span>
      <span className={`w-8 text-right tabular-nums text-xs ${delta === 0 ? 'text-success' : delta !== null && Math.abs(delta) <= 2 ? 'text-warning' : 'text-text-secondary'}`}>
        {delta === null ? '' : delta === 0 ? '✓' : delta > 0 ? `+${delta}` : delta}
      </span>
    </div>
  )
}

// ----------------------------------------------------------------
// Live leaderboard widget (#117)
// ----------------------------------------------------------------
function LiveLeaderboardWidget({
  entries,
  currentUserId,
}: {
  entries: ProjectedStanding[]
  currentUserId: string | undefined
}) {
  const sorted = [...entries].sort(
    (a, b) => b.currentLeaguePoints + b.projectedRacePoints - (a.currentLeaguePoints + a.projectedRacePoints),
  )

  return (
    <Card>
      <div className="p-4">
        <h2 className="text-sm font-semibold text-text-secondary uppercase tracking-wide mb-3">
          Projected standings
        </h2>
        {sorted.length === 0 ? (
          <p className="text-sm text-text-secondary text-center py-3">No data yet</p>
        ) : (
          <div className="space-y-1">
            {sorted.map((entry, idx) => {
              const isMe = entry.userId === currentUserId
              return (
                <div
                  key={entry.userId}
                  className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm ${isMe ? 'bg-brand-fill/10 font-semibold' : ''}`}
                >
                  <span className="w-5 text-right text-text-secondary tabular-nums">{idx + 1}</span>
                  <span className="flex-1 truncate">
                    {isMe ? 'You' : entry.username}
                  </span>
                  <span className="tabular-nums">
                    {entry.currentLeaguePoints + entry.projectedRacePoints}
                    <span className="text-xs text-text-secondary ml-1">
                      (+{entry.projectedRacePoints})
                    </span>
                  </span>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </Card>
  )
}

// ----------------------------------------------------------------
// Bonus bet trackers widget (#119)
// ----------------------------------------------------------------
function BonusBetTrackersWidget({ state }: { state: RaceState | null }) {
  if (!state) return null
  return (
    <Card>
      <div className="p-4">
        <h2 className="text-sm font-semibold text-text-secondary uppercase tracking-wide mb-3">
          Bonus Bet Trackers
        </h2>
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-surface/50 rounded-lg p-3 text-center">
            <p className="text-xs text-text-secondary mb-1">Safety Cars</p>
            <p className="text-2xl font-bold tabular-nums">{state.scCount}</p>
          </div>
          <div className="bg-surface/50 rounded-lg p-3 text-center">
            <p className="text-xs text-text-secondary mb-1">Virtual SC</p>
            <p className="text-2xl font-bold tabular-nums">{state.vscCount}</p>
          </div>
          <div className="col-span-2 bg-surface/50 rounded-lg p-3">
            <p className="text-xs text-text-secondary mb-1">Fastest Lap</p>
            <p className="text-lg font-bold font-display tracking-widest">
              {state.fastestLapDriverCode ?? '—'}
              {state.fastestLapDuration !== null && (
                <span className="text-sm text-text-secondary ml-2 font-normal">
                  {state.fastestLapDuration.toFixed(3)}s
                </span>
              )}
            </p>
          </div>
          {state.dnfDriverCodes.length > 0 && (
            <div className="col-span-2 bg-surface/50 rounded-lg p-3">
              <p className="text-xs text-text-secondary mb-1">DNF / DSQ / DNS</p>
              <p className="text-sm font-display font-semibold tracking-wider">
                {state.dnfDriverCodes.join(' · ')}
              </p>
            </div>
          )}
        </div>
      </div>
    </Card>
  )
}

// ----------------------------------------------------------------
// Main page
// ----------------------------------------------------------------
type FeedStatus = 'connecting' | 'live' | 'polling' | 'offline'

function FeedBadge({ status }: { status: FeedStatus }) {
  switch (status) {
    case 'live':
      return <Badge variant="live" dot>Live</Badge>
    case 'polling':
      return <Badge variant="warning">Updating every 10 s</Badge>
    case 'offline':
      return <Badge variant="danger">Offline</Badge>
    default:
      return <Badge variant="default">Connecting…</Badge>
  }
}

export function LiveRaceDashboardPage() {
  usePageTitle('Live race')
  const { raceId } = useParams<{ raceId: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const { user } = useAuthStore()

  const [race, setRace] = useState<Race | null>(null)
  const [leagues, setLeagues] = useState<League[]>([])
  const [driverNames, setDriverNames] = useState<Map<string, string>>(new Map())
  const [prediction, setPrediction] = useState<Prediction | null>(null)
  const [projected, setProjected] = useState<ProjectedStanding[]>([])
  const [raceState, setRaceState] = useState<RaceState | null>(null)
  const [polled, setPolled] = useState<{ positions: LiveDriverPosition[]; at: Date } | null>(null)
  const [pollFailed, setPollFailed] = useState(false)
  const [socketGraceOver, setSocketGraceOver] = useState(false)
  const [loading, setLoading] = useState(true)
  const [predictionFailed, setPredictionFailed] = useState(false)
  const [reload, setReload] = useState(0)
  // Ticks while waiting, so a socket that goes quiet is noticed.
  const [now, setNow] = useState(() => clockNow())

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
    const id = setInterval(() => setNow(clockNow()), 5_000)
    return () => clearInterval(id)
  }, [])

  const socketIsFeeding =
    connected &&
    liveEvent !== null &&
    now - new Date(liveEvent.timestamp).getTime() < SOCKET_GRACE_MS * 3
  // Poll only for a race that is running, and only once the socket had its
  // chance: each poll can reach OpenF1, so idle tabs must not hammer it.
  // Calendar unavailable: assume live rather than show nothing.
  const isLiveRace = race === null || race.status === 'live'
  const shouldPoll = isLiveRace && !socketIsFeeding && socketGraceOver
  useEffect(() => {
    if (!shouldPoll) return
    let cancelled = false
    const poll = () => {
      getLivePositions()
        .then((positions) => {
          if (cancelled) return
          setPolled({ positions, at: new Date(clockNow()) })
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
        .then((p) => { if (!cancelled) setProjected(p) })
        .catch(() => { if (!cancelled) setProjected([]) })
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

  if (loading) return <div className="flex justify-center py-20"><Loader /></div>

  // The calendar knows the race and it is not running: nothing live to show.
  if (race && !isLiveRace && !socketIsFeeding) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-6 space-y-4">
        <h1 className="text-2xl font-bold">{race.name}</h1>
        <Card>
          <div className="p-4 text-sm text-text-secondary">
            {race.status === 'finished' ? (
              <>This race has finished. See your points in <Link to="/history" className="text-brand underline underline-offset-2">History</Link>.</>
            ) : race.status === 'cancelled' ? (
              <>This race was cancelled.</>
            ) : (
              <>This race isn’t live yet. The live view opens when the race starts. <Link to="/" className="text-brand underline underline-offset-2">Back to Home</Link></>
            )}
          </div>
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

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold">Live Race</h1>
          {race && <p className="text-sm text-text-secondary truncate">{race.name}</p>}
        </div>
        <FeedBadge status={feedStatus} />
      </div>

      <p className="text-sm text-text-secondary empty:hidden" role="status" aria-live="polite">
        {feedStatus === 'offline'
          ? 'Live timing is unreachable. The page keeps trying every 10 seconds.'
          : feedStatus === 'polling' && polled !== null && positions.length === 0
            ? 'No live timing yet. Positions appear here once the session is running.'
            : ''}
      </p>

      {/* Highlight legend (#118) */}
      <div className="flex items-center gap-4 text-xs text-text-secondary px-1">
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-green-500/40 inline-block" />
          Exact
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-orange-500/40 inline-block" />
          Within 2
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-white/10 inline-block" />
          Out of range
        </span>
      </div>

      {/* Side-by-side grid (#116 + #118) */}
      <Card>
        <div className="p-4 space-y-0.5">
          <div className="flex items-center gap-3 px-3 pb-2 border-b border-white/10 text-xs text-text-secondary uppercase tracking-wide">
            <span className="w-6 text-right">Pick</span>
            <span className="flex-1">Driver</span>
            <span className="w-8 text-right">Live</span>
            <span className="w-8 text-right">Δ</span>
          </div>
          {predictionFailed ? (
            <div className="py-4">
              <ErrorState message="Couldn’t load your prediction." onRetry={() => setReload((n) => n + 1)} />
            </div>
          ) : rankedDrivers.length === 0 ? (
            <p className="text-center py-6 text-text-secondary text-sm">
              No prediction submitted for this race.
            </p>
          ) : (
            rankedDrivers.map((code, idx) => (
              <PositionRow
                key={code}
                predictedPos={idx + 1}
                driverCode={code}
                driverName={driverNames.get(code)}
                actualPos={livePositionMap.get(code) ?? null}
              />
            ))
          )}
        </div>
      </Card>

      {/* League picker: one prediction scores in every league */}
      {leagues.length === 0 ? (
        <Card>
          <p className="p-4 text-sm text-text-secondary">
            Join a league to see projected standings with your friends.{' '}
            <Link to="/leagues" className="text-brand underline underline-offset-2">Browse leagues</Link>
          </p>
        </Card>
      ) : leagues.length > 1 ? (
        <label className="flex items-center gap-3 text-sm text-text-secondary">
          League
          <select
            className="rounded-md border border-border bg-surface px-3 py-1.5 text-text-primary"
            value={leagueId}
            onChange={(e) => chooseLeague(e.target.value)}
          >
            {leagues.map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </select>
        </label>
      ) : null}

      {/* Projected score (current user) */}
      {myProjected !== undefined && (
        <Card>
          <div className="p-4 flex items-center justify-between">
            <span className="text-sm text-text-secondary">Projected race points</span>
            <span className="text-2xl font-bold tabular-nums">{myProjected.projectedRacePoints}</span>
          </div>
          <div className="px-4 pb-4 flex items-center justify-between">
            <span className="text-sm text-text-secondary">
              {selectedLeague ? `${selectedLeague.name} total (projected)` : 'League total (projected)'}
            </span>
            <span className="text-lg font-semibold tabular-nums text-text-secondary">
              {myProjected.currentLeaguePoints + myProjected.projectedRacePoints}
            </span>
          </div>
        </Card>
      )}

      {/* Live leaderboard (#117) */}
      {projected.length > 0 && (
        <LiveLeaderboardWidget entries={projected} currentUserId={user?.id} />
      )}

      {/* Bonus bet trackers (#119) */}
      <BonusBetTrackersWidget state={raceState} />

      {/* Last update timestamp */}
      {lastUpdate && (
        <p className="text-center text-xs text-text-secondary pt-1">
          Last update: {formatTime(lastUpdate)}
        </p>
      )}
    </div>
  )
}
