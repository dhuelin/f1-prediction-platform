import { useEffect, useState } from 'react'
import { usePageTitle } from '@/lib/usePageTitle'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { EmptyState, ErrorState } from '@/components/ui/StateMessage'
import { errorMessage } from '@/lib/errors'
import { useAuthStore } from '@/store/authStore'
import * as f1dataApi from '@/api/f1data'
import * as predictionsApi from '@/api/predictions'
import * as scoringApi from '@/api/scoring'
import * as leaguesApi from '@/api/leagues'
import type { Race, RaceResult, Prediction } from '@/api/types'
import { cn } from '@/lib/utils'

// ---------------------------------------------------------------------------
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
// Race accordion item
// ---------------------------------------------------------------------------
interface RaceAccordionProps {
  detail: RaceDetail
  open: boolean
  onToggle: () => void
}

function RaceAccordion({ detail, open, onToggle }: RaceAccordionProps) {
  const { race, prediction, results } = detail

  return (
    <div className="rounded-lg border border-border bg-surface overflow-hidden">
      {/* Header (always visible) */}
      <button
        type="button"
        className="w-full flex items-center justify-between px-5 py-4 text-left hover:bg-surface-raised transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-f1-red"
        onClick={onToggle}
        aria-expanded={open}
      >
        <div className="flex items-center gap-4 min-w-0">
          <span className="shrink-0 w-7 h-7 rounded-full bg-f1-red/10 text-f1-red text-xs font-bold flex items-center justify-center">
            {race.round}
          </span>
          <div className="min-w-0">
            <p className="font-semibold text-text-primary truncate">{race.name}</p>
            <p className="text-sm text-text-muted">{formatRaceDate(race.raceDateTime)}</p>
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0 ml-4">
          <Badge variant="finished" size="sm" dot>Finished</Badge>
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
        <div className="border-t border-border px-5 py-4 grid grid-cols-1 gap-5 sm:grid-cols-2">
          {/* Your prediction */}
          <div>
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-text-muted">
              Your Prediction
            </h3>
            {detail.predictionFailed ? (
              <p className="text-sm text-text-secondary">Couldn’t load your prediction. Reload the page to try again.</p>
            ) : !prediction ? (
              <p className="text-sm text-text-secondary italic">No prediction submitted.</p>
            ) : (
              <ol className="space-y-1.5">
                {prediction.rankedDriverCodes.map((driverId, idx) => (
                  <li key={driverId} className="flex items-center gap-2 text-sm">
                    <span className="w-5 text-right text-xs font-bold text-text-muted tabular-nums">
                      {idx + 1}.
                    </span>
                    <span className="font-mono text-xs bg-surface-raised text-text-secondary px-1.5 py-0.5 rounded">
                      {driverId}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </div>

          {/* Actual result */}
          <div>
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-text-muted">
              Actual Result
            </h3>
            {detail.resultsFailed ? (
              <p className="text-sm text-text-secondary">Couldn’t load the results. Reload the page to try again.</p>
            ) : results.length === 0 ? (
              <p className="text-sm text-text-secondary italic">Results not yet available.</p>
            ) : (
              <ol className="space-y-1.5">
                {results.slice(0, 10).map((r) => (
                  <li key={r.driverId} className="flex items-center gap-2 text-sm">
                    <span className="w-5 text-right text-xs font-bold text-text-muted tabular-nums">
                      {r.position}.
                    </span>
                    <span className="font-mono text-xs bg-surface-raised text-text-secondary px-1.5 py-0.5 rounded">
                      {r.driverCode}
                    </span>
                    <span className="flex-1 text-text-secondary truncate">{r.timeOrStatus}</span>
                    {r.fastestLap && (
                      <span className="text-xs text-purple-400" title="Fastest Lap">FL</span>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </div>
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
  const { user } = useAuthStore()

  const [details, setDetails] = useState<RaceDetail[]>([])
  // One prediction scores in every league, so the season total is per league.
  const [leagueTotals, setLeagueTotals] = useState<Array<{ id: string; name: string; points: number | null }>>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [openRaceId, setOpenRaceId] = useState<string | null>(null)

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

        // 2. Season total in each of the user's leagues (a per user+league
        // balance, the same for every race, so fetch it once).
        let totals: Array<{ id: string; name: string; points: number | null }> = []
        if (user) {
          try {
            const leagues = await leaguesApi.getMyLeagues()
            const balances = await Promise.allSettled(
              leagues.map((l) => scoringApi.getBalance(user.id, l.id)),
            )
            totals = leagues.map((l, i) => {
              const b = balances[i]
              return { id: l.id, name: l.name, points: b.status === 'fulfilled' ? b.value : null }
            })
          } catch {
            // Leagues unavailable: the header simply shows no totals.
          }
        }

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
            }
          }),
        )

        if (cancelled) return

        setDetails(raceDetails)
        setLeagueTotals(totals)
      } catch (err: unknown) {
        if (!cancelled) setError(errorMessage(err))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void load()
    return () => { cancelled = true }
  }, [user, reload])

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
          {details.map((detail) => (
            <RaceAccordion
              key={detail.race.id}
              detail={detail}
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
