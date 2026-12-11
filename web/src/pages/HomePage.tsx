import { useCallback, useEffect, useState } from 'react'
import { usePageTitle } from '@/lib/usePageTitle'
import { Link } from 'react-router-dom'
import { useAuthStore } from '@/store/authStore'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { EmptyState, ErrorState, Skeleton, SkeletonGroup } from '@/components/ui/StateMessage'
import { errorMessage } from '@/lib/errors'
import * as f1Api from '@/api/f1data'
import * as predictionsApi from '@/api/predictions'
import * as leaguesApi from '@/api/leagues'
import { rankSummary } from '@/lib/standing'
import { SeasonPicksCard } from '@/components/SeasonPicksCard'
import type { Race, Prediction, League } from '@/api/types'

const COUNTRY_FLAGS: Record<string, string> = {
  Bahrain: '🇧🇭',
  'Saudi Arabia': '🇸🇦',
  Australia: '🇦🇺',
  Japan: '🇯🇵',
  China: '🇨🇳',
  USA: '🇺🇸',
  'United States': '🇺🇸',
  Italy: '🇮🇹',
  Monaco: '🇲🇨',
  Canada: '🇨🇦',
  Spain: '🇪🇸',
  Austria: '🇦🇹',
  'United Kingdom': '🇬🇧',
  Hungary: '🇭🇺',
  Belgium: '🇧🇪',
  Netherlands: '🇳🇱',
  Singapore: '🇸🇬',
  Mexico: '🇲🇽',
  Brazil: '🇧🇷',
  'United Arab Emirates': '🇦🇪',
  Azerbaijan: '🇦🇿',
  France: '🇫🇷',
  Portugal: '🇵🇹',
  Qatar: '🇶🇦',
}

function flagFor(country: string): string {
  return COUNTRY_FLAGS[country] ?? '🏁'
}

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
function CountdownBlock({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col items-center">
      <span className="text-2xl font-bold text-text-primary tabular-nums">
        {String(value).padStart(2, '0')}
      </span>
      <span className="text-xs text-text-muted uppercase tracking-wide">{label}</span>
    </div>
  )
}

/** The user's place in one league; null fields while loading or on failure. */
interface LeagueSnapshot {
  points: number
  /** "2nd of 6 · 14 pts behind Sophie"; null before the first scored race. */
  summary: string | null
}

interface LeagueRowProps {
  league: League
  snapshot: LeagueSnapshot | null
}

function LeagueRow({ league, snapshot }: LeagueRowProps) {
  return (
    <Link
      to={`/leagues/${league.id}`}
      className="flex items-center justify-between gap-3 rounded-md px-3 py-2 hover:bg-surface-raised transition-colors"
    >
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium text-text-primary">{league.name}</span>
        {snapshot?.summary && (
          <span className="block truncate text-xs text-text-muted">{snapshot.summary}</span>
        )}
      </span>
      <span className="shrink-0 text-sm text-text-secondary">
        {snapshot !== null ? (
          <span className="font-semibold text-f1-red tabular-nums">{snapshot.points} pts</span>
        ) : (
          <span className="text-text-muted">—</span>
        )}
      </span>
    </Link>
  )
}

/** Shown on Home while a race is running (#181). */
function LiveRaceBanner({ race }: { race: Race }) {
  return (
    <Link
      to={`/races/${race.id}/live`}
      className="flex items-center justify-between gap-4 rounded-lg border border-f1-red/40 bg-f1-red/10 px-5 py-4 transition-colors hover:bg-f1-red/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-f1-red"
    >
      <span className="min-w-0">
        <span className="flex items-center gap-2">
          <Badge variant="live" dot>Live</Badge>
          <span className="truncate font-semibold text-text-primary">{race.name}</span>
        </span>
        <span className="mt-1 block text-sm text-text-secondary">
          The race is live. Follow your picks and the projected leaderboard.
        </span>
      </span>
      <span className="shrink-0 text-sm font-semibold text-f1-red" aria-hidden="true">Follow →</span>
    </Link>
  )
}

/** Rendered only once the race has loaded, so the countdown never starts from epoch 0. */
function LockCountdown({ targetIso, onExpire }: { targetIso: string; onExpire: () => void }) {
  const countdown = useCountdown(targetIso)
  useEffect(() => {
    if (countdown.expired) onExpire()
  }, [countdown.expired, onExpire])
  if (countdown.expired) {
    return <p className="text-sm font-medium text-amber-400">Predictions are locked.</p>
  }
  return (
    <div className="flex items-center gap-4">
      <CountdownBlock label="days" value={countdown.days} />
      <span className="text-text-muted text-xl font-bold">:</span>
      <CountdownBlock label="hrs" value={countdown.hours} />
      <span className="text-text-muted text-xl font-bold">:</span>
      <CountdownBlock label="min" value={countdown.minutes} />
      <span className="text-text-muted text-xl font-bold">:</span>
      <CountdownBlock label="sec" value={countdown.seconds} />
    </div>
  )
}

function isBeforeLock(race: Race): boolean {
  return new Date(race.qualifyingDateTime).getTime() > Date.now()
}

// ---------------------------------------------------------------------------
// HomePage
// ---------------------------------------------------------------------------
type Loadable<T> = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; data: T }

export function HomePage() {
  usePageTitle('Home')
  const { user } = useAuthStore()

  /** data null = no upcoming race (off-season) */
  const [race, setRace] = useState<Loadable<Race | null>>({ state: 'loading' })
  const [raceReload, setRaceReload] = useState(0)
  const [prediction, setPrediction] = useState<Prediction | null>(null)
  const [predictionStatus, setPredictionStatus] = useState<'submitted' | 'not-submitted' | 'locked' | 'loading' | 'error'>('loading')
  const [predictionReload, setPredictionReload] = useState(0)
  const [leagues, setLeagues] = useState<Loadable<League[]>>({ state: 'loading' })
  const [leaguesReload, setLeaguesReload] = useState(0)
  const [snapshots, setSnapshots] = useState<Map<string, LeagueSnapshot>>(new Map())

  const nextRace = race.state === 'ready' ? race.data : null
  // Flipped by the countdown at lock time so the CTA disappears without a reload.
  const [lockPassed, setLockPassed] = useState(false)
  const handleLockExpired = useCallback(() => setLockPassed(true), [])
  const canPredict = nextRace !== null && !lockPassed && isBeforeLock(nextRace)

  // Fetch next race
  useEffect(() => {
    let cancelled = false
    setRace({ state: 'loading' })

    f1Api.getCalendar()
      .then((calendar) => {
        if (cancelled) return
        const upcoming = calendar.races
          .filter((r) => r.status === 'upcoming' || r.status === 'live')
          .sort((a, b) => new Date(a.raceDateTime).getTime() - new Date(b.raceDateTime).getTime())
        setLockPassed(false)
        setRace({ state: 'ready', data: upcoming[0] ?? null })
      })
      .catch((err: unknown) => {
        if (!cancelled) setRace({ state: 'error', message: errorMessage(err) })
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

  // Fetch leagues + balances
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
            const names = new Map(members.map((m) => [m.userId, m.username]))
            const me = standings.find((st) => st.userId === user.id)
            map.set(shown[i].id, {
              points: me?.totalPoints ?? 0,
              summary: rankSummary(
                standings,
                user.id,
                members.length || shown[i].memberCount,
                (id) => names.get(id),
              ),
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

  const retryRace = () => setRaceReload((n) => n + 1)

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      {/* Welcome header */}
      <header className="mb-8">
        <h1 className="text-2xl font-bold text-text-primary">
          Welcome back, {user?.displayName ?? 'Driver'}
        </h1>
        {nextRace && (
          <p className="mt-1 text-text-secondary">{nextRace.season} season</p>
        )}
      </header>

      {nextRace?.status === 'live' && (
        <div className="mb-6">
          <LiveRaceBanner race={nextRace} />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-4">
          {race.state === 'error' ? (
            <Card header={<span className="font-semibold text-text-primary">Next Race</span>}>
              <ErrorState message={`Couldn’t load the race calendar. ${race.message}`} onRetry={retryRace} />
            </Card>
          ) : race.state === 'ready' && race.data === null ? (
            <Card header={<span className="font-semibold text-text-primary">Next Race</span>}>
              <EmptyState
                title="No upcoming races"
                description="No upcoming races on the calendar yet. Predictions open when the next race is scheduled."
              />
            </Card>
          ) : (
            <>
              {/* Race info */}
              <Card
                header={
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-text-primary">Next Race</span>
                    {nextRace && (
                      <Badge variant={nextRace.status === 'live' ? 'live' : 'upcoming'} dot>
                        {nextRace.status === 'live' ? 'Live' : 'Upcoming'}
                      </Badge>
                    )}
                  </div>
                }
              >
                {!nextRace ? (
                  <SkeletonGroup label="Loading next race…" className="space-y-2">
                    <Skeleton className="h-6 w-48" />
                    <Skeleton className="h-4 w-64" />
                  </SkeletonGroup>
                ) : (
                  <>
                    <div className="flex items-center gap-2">
                      <span className="text-2xl" aria-label={nextRace.country}>
                        {flagFor(nextRace.country)}
                      </span>
                      <p className="text-xl font-bold text-text-primary">{nextRace.name}</p>
                    </div>
                    <p className="mt-1 text-sm text-text-secondary">
                      {nextRace.circuitName} · {nextRace.city}
                    </p>
                    <p className="mt-1 text-xs text-text-muted">
                      Round {nextRace.round} · {new Date(nextRace.raceDateTime).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </p>
                  </>
                )}
              </Card>

              {/* Countdown card */}
              <Card
                header={
                  <span className="font-semibold text-text-primary">
                    Qualifying in (predictions lock)
                  </span>
                }
              >
                {!nextRace ? (
                  <div className="flex gap-6">
                    {[...Array(4)].map((_, i) => (
                      <Skeleton key={i} className="h-10 w-12" />
                    ))}
                  </div>
                ) : (
                  <LockCountdown targetIso={nextRace.qualifyingDateTime} onExpire={handleLockExpired} />
                )}
              </Card>

              {/* Prediction status + CTA */}
              <Card
                header={<span className="font-semibold text-text-primary">Your Prediction</span>}
              >
                {!nextRace || predictionStatus === 'loading' ? (
                  <Skeleton className="h-8 w-40" />
                ) : predictionStatus === 'error' ? (
                  <ErrorState
                    message="Couldn’t load your prediction."
                    onRetry={() => setPredictionReload((n) => n + 1)}
                  />
                ) : predictionStatus === 'submitted' ? (
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-medium text-green-400">Submitted ✓</p>
                      {prediction && prediction.rankedDriverCodes.length > 0 && (
                        <p className="text-xs text-text-muted mt-0.5">
                          Top {prediction.rankedDriverCodes.length} ranked
                        </p>
                      )}
                    </div>
                    {canPredict && (
                      <Link to={`/predict/${nextRace.id}`}>
                        <Button variant="secondary" size="sm">Edit</Button>
                      </Link>
                    )}
                  </div>
                ) : predictionStatus === 'locked' || !canPredict ? (
                  <div className="flex items-center gap-3">
                    <Badge variant="locked">Locked</Badge>
                    <span className="text-sm text-text-secondary">Predictions are closed.</span>
                  </div>
                ) : (
                  <div className="flex items-center justify-between">
                    <p className="text-text-secondary">No prediction submitted yet.</p>
                    <Link to={`/predict/${nextRace.id}`}>
                      <Button variant="primary" size="sm">Submit Prediction</Button>
                    </Link>
                  </div>
                )}
              </Card>
            </>
          )}
          <SeasonPicksCard />
        </div>

        {/* League snapshots */}
        <div>
          <Card
            header={
              <div className="flex items-center justify-between">
                <span className="font-semibold text-text-primary">My Leagues</span>
                <Link to="/leagues" className="text-xs text-f1-red hover:underline">
                  View all
                </Link>
              </div>
            }
          >
            {leagues.state === 'loading' ? (
              <SkeletonGroup label="Loading your leagues…" className="space-y-2">
                {[...Array(3)].map((_, i) => (
                  <Skeleton key={i} className="h-8 w-full" />
                ))}
              </SkeletonGroup>
            ) : leagues.state === 'error' ? (
              <ErrorState
                message="Couldn’t load your leagues."
                onRetry={() => setLeaguesReload((n) => n + 1)}
              />
            ) : leagues.data.length === 0 ? (
              <EmptyState
                title="No leagues yet"
                description="Join a league to start scoring."
                action={
                  <Link to="/leagues">
                    <Button variant="secondary" size="sm">Browse Leagues</Button>
                  </Link>
                }
              />
            ) : (
              <div className="flex flex-col gap-1">
                {leagues.data.slice(0, 5).map((league) => (
                  <LeagueRow
                    key={league.id}
                    league={league}
                    snapshot={snapshots.get(league.id) ?? null}
                  />
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}

export default HomePage
