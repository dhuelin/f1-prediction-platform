import { useEffect, useState } from 'react'
import { usePageTitle } from '@/lib/usePageTitle'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { EmptyState, ErrorState } from '@/components/ui/StateMessage'
import { errorMessage } from '@/lib/errors'
import * as f1dataApi from '@/api/f1data'
import * as predictionsApi from '@/api/predictions'
import * as scoringApi from '@/api/scoring'
import * as leaguesApi from '@/api/leagues'
import type { Race, RaceResult, Prediction, MyRaceScore } from '@/api/types'
import { cn } from '@/lib/utils'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function formatRaceDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface RaceDetail {
  race: Race
  prediction: Prediction | null
  results: RaceResult[]
  predictionFailed: boolean
  resultsFailed: boolean
  /** This race's scores, every league and session. */
  scores: MyRaceScore[]
}

interface LeagueName {
  id: string
  name: string
}

/** Per league, this race's points summed over its sessions (race + sprint). */
function pointsByLeague(scores: MyRaceScore[]): Map<string, number> {
  const map = new Map<string, number>()
  for (const s of scores) map.set(s.leagueId, (map.get(s.leagueId) ?? 0) + s.totalPoints)
  return map
}

/** "+23", "−5" (lost bets can make a race negative) or "0". */
function signed(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0'
}

/** "+23 pts", or "+12 to +23 pts" when the leagues' rules scored it differently. */
function racePointsLabel(scores: MyRaceScore[]): string | null {
  const values = [...pointsByLeague(scores).values()]
  if (values.length === 0) return null
  const min = Math.min(...values)
  const max = Math.max(...values)
  return min === max ? `${signed(max)} pts` : `${signed(min)} to ${signed(max)} pts`
}

/** Exact picks out of all picks, e.g. "3 of 10 exact". */
function exactCount(prediction: Prediction | null, results: RaceResult[]): number | null {
  if (!prediction || results.length === 0) return null
  const finished = new Map(results.map((r) => [r.driverCode, r.position]))
  return prediction.rankedDriverCodes.filter((code, i) => finished.get(code) === i + 1).length
}

// ---------------------------------------------------------------------------
// Skeleton
// ---------------------------------------------------------------------------
function SkeletonRow() {
  return (
    <div className="animate-pulse rounded-lg border border-border bg-surface p-4">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-4 w-48 rounded bg-surface-raised" />
          <div className="h-3 w-32 rounded bg-surface-raised" />
        </div>
        <div className="h-6 w-20 rounded-full bg-surface-raised" />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Pick vs result, one row per predicted position
// ---------------------------------------------------------------------------
function DriverLabel({ code, name }: { code: string; name: string | undefined }) {
  return (
    <span className="min-w-0 truncate">
      <span className="font-mono text-xs font-semibold tracking-wider">{code}</span>
      {name && <span className="ml-1.5 text-text-secondary">{name}</span>}
    </span>
  )
}

function Comparison({
  prediction,
  results,
  driverNames,
}: {
  prediction: Prediction
  results: RaceResult[]
  driverNames: Map<string, string>
}) {
  const finished = new Map(results.map((r) => [r.driverCode, r]))
  const byPosition = new Map(results.map((r) => [r.position, r]))

  return (
    <table className="w-full text-sm">
      <caption className="sr-only">Your pick against the result, by position</caption>
      <thead>
        <tr className="text-left text-xs uppercase tracking-wider text-text-muted">
          <th scope="col" className="w-8 pb-2 font-semibold">Pos</th>
          <th scope="col" className="pb-2 font-semibold">Your pick</th>
          <th scope="col" className="w-28 pb-2 text-right font-semibold">Pick finished</th>
          <th scope="col" className="hidden pb-2 pl-4 font-semibold sm:table-cell">Actual at this position</th>
        </tr>
      </thead>
      <tbody>
        {prediction.rankedDriverCodes.map((code, idx) => {
          const pos = idx + 1
          const actual = finished.get(code)
          const diff = actual ? actual.position - pos : null
          const actualAtPos = byPosition.get(pos)
          const tone =
            diff === 0
              ? 'text-green-400'
              : diff !== null && Math.abs(diff) <= 2
                ? 'text-orange-400'
                : 'text-text-muted'
          return (
            <tr key={code} className="border-t border-border/60">
              <td className="py-1.5 tabular-nums text-xs font-bold text-text-muted">{pos}</td>
              <td className="py-1.5">
                <DriverLabel code={code} name={driverNames.get(code)} />
              </td>
              <td className={cn('py-1.5 text-right tabular-nums text-xs font-semibold', tone)}>
                {actual === undefined ? (
                  <span className="whitespace-nowrap">Not classified</span>
                ) : diff === 0 ? (
                  <span>
                    P{actual.position} <span aria-hidden="true">✓</span><span className="sr-only">exact</span>
                  </span>
                ) : (
                  `P${actual.position} (${diff! > 0 ? '+' : ''}${diff})`
                )}
              </td>
              <td className="hidden py-1.5 pl-4 sm:table-cell">
                {actualAtPos ? (
                  <DriverLabel code={actualAtPos.driverCode} name={driverNames.get(actualAtPos.driverCode)} />
                ) : (
                  <span className="text-text-muted">—</span>
                )}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function ResultList({ results, driverNames }: { results: RaceResult[]; driverNames: Map<string, string> }) {
  return (
    <ol className="space-y-1.5">
      {results.slice(0, 10).map((r) => (
        <li key={r.driverId} className="flex items-center gap-2 text-sm">
          <span className="w-5 text-right text-xs font-bold text-text-muted tabular-nums">{r.position}.</span>
          <DriverLabel code={r.driverCode} name={driverNames.get(r.driverCode)} />
          <span className="ml-auto shrink-0 text-xs text-text-muted">{r.timeOrStatus}</span>
          {r.fastestLap && <span className="text-xs text-purple-400" title="Fastest Lap">FL</span>}
        </li>
      ))}
    </ol>
  )
}

function PointsBreakdown({ scores, leagues }: { scores: MyRaceScore[]; leagues: LeagueName[] }) {
  const nameOf = (id: string) => leagues.find((l) => l.id === id)?.name ?? 'Former league'
  const sorted = [...scores].sort(
    (a, b) => nameOf(a.leagueId).localeCompare(nameOf(b.leagueId)) || a.sessionType.localeCompare(b.sessionType),
  )
  const hasSprint = scores.some((s) => s.sessionType === 'SPRINT')
  return (
    <ul className="space-y-1.5">
      {sorted.map((s) => (
        <li key={`${s.leagueId}-${s.sessionType}`} className="flex items-baseline justify-between gap-3 text-sm">
          <span className="min-w-0 truncate text-text-secondary">
            {nameOf(s.leagueId)}
            {hasSprint && <span className="ml-1 text-xs text-text-muted">{s.sessionType === 'SPRINT' ? 'Sprint' : 'Race'}</span>}
            {s.cancelled && <span className="ml-1 text-xs text-text-muted">(cancelled)</span>}
            {s.partialDistance && <span className="ml-1 text-xs text-text-muted">(partial distance)</span>}
          </span>
          <span className="shrink-0 tabular-nums">
            <span className="text-xs text-text-muted">
              {s.topNPoints} picks {s.bonusPoints < 0 ? '−' : '+'} {Math.abs(s.bonusPoints)} bets ={' '}
            </span>
            <span className="font-semibold text-f1-red">{signed(s.totalPoints)} pts</span>
          </span>
        </li>
      ))}
    </ul>
  )
}

// ---------------------------------------------------------------------------
// Race accordion item
// ---------------------------------------------------------------------------
/** Why a race row may have no points to show. */
type ScoresState = 'ok' | 'failed' | 'no-leagues'

interface RaceAccordionProps {
  detail: RaceDetail
  scoresState: ScoresState
  leagues: LeagueName[]
  driverNames: Map<string, string>
  open: boolean
  onToggle: () => void
}

function RaceAccordion({ detail, scoresState, leagues, driverNames, open, onToggle }: RaceAccordionProps) {
  const { race, prediction, results, scores } = detail
  const points = racePointsLabel(scores)
  const exact = exactCount(prediction, results)
  const bodyId = `race-${race.id}`

  return (
    <div className="rounded-lg border border-border bg-surface overflow-hidden">
      {/* Header (always visible) */}
      <button
        type="button"
        className="w-full flex items-center justify-between px-5 py-4 text-left hover:bg-surface-raised transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-f1-red"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={bodyId}
      >
        <div className="flex items-center gap-4 min-w-0">
          <span className="shrink-0 w-7 h-7 rounded-full bg-f1-red/10 text-f1-red text-xs font-bold flex items-center justify-center">
            {race.round}
          </span>
          <div className="min-w-0">
            <p className="font-semibold text-text-primary truncate">{race.name}</p>
            <p className="text-sm text-text-muted">
              {formatRaceDate(race.raceDateTime)}
              {!prediction && !detail.predictionFailed
                ? ' · No prediction'
                : exact !== null && prediction
                  ? ` · ${exact} of ${prediction.rankedDriverCodes.length} exact`
                  : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0 ml-4">
          {points ? (
            <span className="text-sm font-bold text-f1-red tabular-nums">{points}</span>
          ) : (
            <Badge variant="finished" size="sm">
              {scoresState === 'failed' || detail.predictionFailed
                ? 'Points unavailable'
                : scoresState === 'no-leagues'
                  ? 'No league'
                  : prediction
                    ? 'Not scored yet'
                    : 'No points'}
            </Badge>
          )}
          <svg
            className={cn('h-4 w-4 text-text-muted transition-transform duration-200', open && 'rotate-180')}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </div>
      </button>

      {/* Expanded body */}
      {open && (
        <div id={bodyId} className="border-t border-border px-5 py-4 space-y-5">
          {scores.length > 0 && (
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-text-muted">
                Points this race
              </h3>
              <PointsBreakdown scores={scores} leagues={leagues} />
            </section>
          )}

          <section>
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-text-muted">
              {prediction ? 'Your pick vs the result' : 'Result'}
            </h3>
            {detail.predictionFailed || detail.resultsFailed ? (
              <p className="text-sm text-text-secondary">
                Couldn’t load {detail.predictionFailed ? 'your prediction' : 'the results'}. Reload the page to try again.
              </p>
            ) : results.length === 0 ? (
              <p className="text-sm text-text-secondary italic">Results not yet available.</p>
            ) : prediction ? (
              <Comparison prediction={prediction} results={results} driverNames={driverNames} />
            ) : (
              <>
                <p className="mb-3 text-sm text-text-secondary italic">No prediction submitted.</p>
                <ResultList results={results} driverNames={driverNames} />
              </>
            )}
          </section>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// HistoryPage
// ---------------------------------------------------------------------------
export function HistoryPage() {
  usePageTitle('History')

  const [details, setDetails] = useState<RaceDetail[]>([])
  // One prediction scores in every league, so the season total is per league.
  const [leagueTotals, setLeagueTotals] = useState<Array<{ id: string; name: string; points: number | null }>>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [openRaceId, setOpenRaceId] = useState<string | null>(null)
  const [leagueNames, setLeagueNames] = useState<LeagueName[]>([])
  const [driverNames, setDriverNames] = useState<Map<string, string>>(new Map())
  const [scoresState, setScoresState] = useState<ScoresState>('ok')

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      setError(null)
      try {
        // 1. Calendar — filter finished races
        const calendarResult = await f1dataApi.getCalendar()

        const finishedRaces = calendarResult.races.filter((r) => r.status === 'finished')

        if (finishedRaces.length === 0) {
          if (!cancelled) {
            setDetails([])
            setLoading(false)
          }
          return
        }

        // 2. Every race score of the user in one call, the user's leagues and
        // driver names. Season totals are the sums of the race scores.
        const [scoresResult, leaguesResult, driversResult] = await Promise.allSettled([
          scoringApi.getMyRaceScores(),
          leaguesApi.getMyLeagues(),
          f1dataApi.getDrivers(),
        ])
        const allScores = scoresResult.status === 'fulfilled' ? scoresResult.value : []
        const leagues = leaguesResult.status === 'fulfilled' ? leaguesResult.value : []
        const seasonRaceIds = new Set(finishedRaces.map((r) => r.id))
        const totals = leagues.map((l) => ({
          id: l.id,
          name: l.name,
          points:
            scoresResult.status === 'fulfilled'
              ? allScores
                  .filter((s) => s.leagueId === l.id && seasonRaceIds.has(s.raceId))
                  .reduce((sum, s) => sum + s.totalPoints, 0)
              : null,
        }))

        // 3. For each finished race: fetch prediction + results in parallel
        const raceDetails: RaceDetail[] = await Promise.all(
          finishedRaces.map(async (race) => {
            const [predResult, resultsResult] = await Promise.allSettled([
              predictionsApi.getPrediction(race.id),
              f1dataApi.getRaceResults(race.id),
            ])

            const prediction = predResult.status === 'fulfilled' ? predResult.value : null
            const results =
              resultsResult.status === 'fulfilled' ? resultsResult.value : []
            return {
              race,
              prediction,
              results,
              predictionFailed: predResult.status === 'rejected',
              resultsFailed: resultsResult.status === 'rejected',
              scores: allScores.filter((s) => s.raceId === race.id),
            }
          }),
        )

        if (cancelled) return

        // Newest race first: the last race is the one people come to check.
        setDetails([...raceDetails].sort((a, b) => b.race.round - a.race.round))
        setLeagueTotals(totals)
        setLeagueNames(leagues.map((l) => ({ id: l.id, name: l.name })))
        setScoresState(
          scoresResult.status === 'rejected'
            ? 'failed'
            : leaguesResult.status === 'fulfilled' && leagues.length === 0
              ? 'no-leagues'
              : 'ok',
        )
        if (driversResult.status === 'fulfilled') {
          setDriverNames(new Map(driversResult.value.map((d) => [d.code, d.name])))
        }
      } catch (err: unknown) {
        if (!cancelled) setError(errorMessage(err))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void load()
    return () => { cancelled = true }
  }, [reload])

  function toggleRace(raceId: string) {
    setOpenRaceId((prev) => (prev === raceId ? null : raceId))
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      {/* Page header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-text-primary">Prediction History</h1>
        {leagueTotals.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label="Season total per league">
            {leagueTotals.map((t) => (
              <li key={t.id} className="rounded-lg border border-f1-red/20 bg-f1-red/5 px-4 py-2">
                <span className="text-sm text-text-muted">
                  {leagueTotals.length === 1 ? 'Season total' : t.name}
                </span>
                <span className="ml-2 text-lg font-bold text-f1-red tabular-nums">
                  {t.points === null ? '—' : `${t.points} pts`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Content */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <SkeletonRow key={n} />
          ))}
        </div>
      ) : error ? (
        <Card>
          <ErrorState message={`Couldn’t load your history. ${error}`} onRetry={() => setReload((n) => n + 1)} />
        </Card>
      ) : details.length === 0 ? (
        <Card>
          <EmptyState
            title="No completed races yet"
            description="Your predictions and points appear here once race results are posted."
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {scoresState === 'failed' && (
            <Card>
              <ErrorState message="Couldn’t load your points." onRetry={() => setReload((n) => n + 1)} />
            </Card>
          )}
          {details.map((detail) => (
            <RaceAccordion
              key={detail.race.id}
              detail={detail}
              scoresState={scoresState}
              leagues={leagueNames}
              driverNames={driverNames}
              open={openRaceId === detail.race.id}
              onToggle={() => toggleRace(detail.race.id)}
            />
          ))}
        </div>
      )}
    </main>
  )
}

export default HistoryPage
