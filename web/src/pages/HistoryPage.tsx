import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { formatDate } from '@/lib/dates'
import { usePageTitle } from '@/lib/usePageTitle'
import { Card } from '@/components/ui/Card'
import { Icon } from '@/components/ui/Icon'
import { EmptyState, ErrorState, Skeleton, SkeletonGroup } from '@/components/ui/StateMessage'
import { useT } from '@/i18n'
import { errorMessage } from '@/lib/errors'
import * as f1dataApi from '@/api/f1data'
import * as predictionsApi from '@/api/predictions'
import * as scoringApi from '@/api/scoring'
import * as leaguesApi from '@/api/leagues'
import type { Race, RaceResult, MyPrediction, MyRaceScore, SessionType } from '@/api/types'
import { cn } from '@/lib/utils'

// ---------------------------------------------------------------------------
// Types and helpers
// ---------------------------------------------------------------------------
interface SessionResults {
  type: SessionType
  /** Null when it couldn't be loaded. */
  results: RaceResult[] | null
}

interface RaceDetail {
  race: Race
  /** The user's picks, by session. */
  picks: Partial<Record<SessionType, MyPrediction>>
  /** This race's scores, every league and session. */
  scores: MyRaceScore[]
}

/** A league with the user's points in its standings; null when they couldn't be loaded. */
interface LeagueTotal {
  id: string
  name: string
  points: number | null
}

/** Per league, this race's points summed over its sessions (race + sprint). */
function pointsByLeague(scores: MyRaceScore[]): number[] {
  const map = new Map<string, number>()
  for (const s of scores) map.set(s.leagueId, (map.get(s.leagueId) ?? 0) + (s.cancelled ? 0 : s.totalPoints))
  return [...map.values()]
}

/** "+23", "−5" (lost bets can make a race negative) or "0". */
function signed(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0'
}

/**
 * The classified results. Retired, disqualified and absent drivers have a
 * position in the feed too, but scoring gives them nothing.
 */
const classified = (results: RaceResult[]) => results.filter((r) => r.timeOrStatus === 'CLASSIFIED' && r.position > 0)

/** The Grand Prix, then the sprint on a sprint weekend. */
const sessionsOf = (race: Race): SessionType[] => (race.sprintWeekend ? ['RACE', 'SPRINT'] : ['RACE'])

const loadResults = (race: Race): Promise<SessionResults[]> =>
  Promise.all(sessionsOf(race).map(async (type) => ({ type, results: await f1dataApi.getRaceResults(race.id, type).catch(() => null) })))

const overline = 'font-display text-sm font-semibold uppercase tracking-[0.08em] text-text-muted'

// ---------------------------------------------------------------------------
// Pick and result, one row per predicted position
// ---------------------------------------------------------------------------
function DriverLabel({ code, name }: { code: string; name: string | undefined }) {
  return (
    <span className="flex min-w-0 items-baseline gap-2">
      <span className="w-9 shrink-0 font-display text-[15px] font-semibold tracking-wider text-text-primary">{code}</span>
      {name && <span className="truncate text-text-secondary">{name}</span>}
    </span>
  )
}

function Comparison({ prediction, results, driverNames }: {
  prediction: MyPrediction
  results: RaceResult[]
  driverNames: Map<string, string>
}) {
  const t = useT()
  const finished = new Map(classified(results).map((r) => [r.driverCode, r]))
  const byPosition = new Map(classified(results).map((r) => [r.position, r]))
  const head = 'pb-2 font-display text-xs font-semibold uppercase tracking-[0.08em] text-text-muted'

  return (
    <table className="w-full table-fixed text-sm">
      <caption className="sr-only">{t('history.tableCaption')}</caption>
      <thead>
        <tr className="text-left">
          <th scope="col" className={cn(head, 'w-10')}>{t('history.colPosition')}</th>
          <th scope="col" className={head}>{t('history.colPick')}</th>
          <th scope="col" className={cn(head, 'w-28 text-right')}>{t('history.colFinished')}</th>
          <th scope="col" className={cn(head, 'hidden pl-6 sm:table-cell')}>{t('history.colActual')}</th>
        </tr>
      </thead>
      <tbody>
        {prediction.rankedDriverCodes.map((code, idx) => {
          const pos = idx + 1
          const actual = finished.get(code)
          const diff = actual ? actual.position - pos : null
          const actualAtPos = byPosition.get(pos)
          return (
            <tr key={code} className="border-t border-border">
              <td className="py-2 font-display text-lg font-bold leading-none tabular-nums text-text-secondary">{pos}</td>
              <td className="py-2"><DriverLabel code={code} name={driverNames.get(code)} /></td>
              <td className={cn(
                'py-2 text-right text-[13px] font-semibold tabular-nums',
                diff === 0 ? 'text-success' : diff !== null && Math.abs(diff) <= 2 ? 'text-warning' : 'text-text-muted',
              )}>
                {diff === null ? t('history.notClassified') : diff === 0 ? (
                  <span className="inline-flex items-center gap-1">
                    <Icon name="check" size={14} />
                    {t('predict.position', { position: pos })}
                    <span className="sr-only">{t('history.exactA11y')}</span>
                  </span>
                ) : t('history.finishedDelta', { position: pos + diff, delta: signed(diff) })}
              </td>
              <td className="hidden py-2 pl-6 sm:table-cell">
                {actualAtPos
                  ? <DriverLabel code={actualAtPos.driverCode} name={driverNames.get(actualAtPos.driverCode)} />
                  : <span className="text-text-muted">{t('common.none')}</span>}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function ResultList({ results, driverNames }: { results: RaceResult[]; driverNames: Map<string, string> }) {
  const t = useT()
  return (
    <ol className="divide-y divide-border">
      {classified(results).slice(0, 10).map((r) => (
        <li key={r.driverId} className="flex items-center gap-3 py-2 text-sm">
          <span className="w-7 font-display text-lg font-bold leading-none tabular-nums text-text-secondary">{r.position}</span>
          <span className="min-w-0 flex-1"><DriverLabel code={r.driverCode} name={driverNames.get(r.driverCode)} /></span>
          {r.fastestLap && <span className="shrink-0 text-[13px] font-semibold text-purple">{t('predict.bet.fastestLap')}</span>}
        </li>
      ))}
    </ol>
  )
}

function PointsBreakdown({ scores, leagues }: { scores: MyRaceScore[]; leagues: LeagueTotal[] | null }) {
  const t = useT()
  const nameOf = (id: string) => leagues === null ? t('history.unknownLeague') : leagues.find((l) => l.id === id)?.name ?? t('history.formerLeague')
  const sorted = [...scores].sort(
    (a, b) => nameOf(a.leagueId).localeCompare(nameOf(b.leagueId)) || a.sessionType.localeCompare(b.sessionType),
  )
  const hasSprint = scores.some((s) => s.sessionType === 'SPRINT')
  return (
    <ul className="divide-y divide-border">
      {sorted.map((s) => {
        const notes = [
          hasSprint ? t(s.sessionType === 'SPRINT' ? 'picks.sessionSprint' : 'picks.sessionRace') : null,
          s.cancelled ? t('history.cancelled') : s.partialDistance ? t('history.halfPoints') : null,
          s.cancelled ? null : t('history.breakdown', { picks: signed(s.topNPoints), bets: signed(s.bonusPoints) }),
        ].filter(Boolean)
        return (
          <li key={`${s.leagueId}-${s.sessionType}`} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-medium text-text-primary">{nameOf(s.leagueId)}</span>
              <span className="block text-[13px] text-text-muted">{notes.join(' · ')}</span>
            </span>
            <span className="shrink-0 font-display text-xl font-bold tabular-nums text-text-primary">{signed(s.cancelled ? 0 : s.totalPoints)}</span>
          </li>
        )
      })}
    </ul>
  )
}

// ---------------------------------------------------------------------------
// One round
// ---------------------------------------------------------------------------
/** An open round's picks against the result, which is loaded when the round is first opened. */
function RoundSessions({ detail, driverNames, results, onLoaded }: {
  detail: RaceDetail
  driverNames: Map<string, string>
  results: SessionResults[] | null
  /** Null asks for them again. */
  onLoaded: (results: SessionResults[] | null) => void
}) {
  const t = useT()
  const { race, picks } = detail

  useEffect(() => {
    if (results) return
    let cancelled = false
    void loadResults(race).then((loaded) => { if (!cancelled) onLoaded(loaded) })
    return () => { cancelled = true }
  }, [race, results, onLoaded])

  if (!results) {
    return (
      <SkeletonGroup label={t('history.loadingResults')} className="space-y-2">
        {[1, 2, 3, 4, 5].map((n) => <Skeleton key={n} className="h-8 w-full" />)}
      </SkeletonGroup>
    )
  }
  return (
    <>
      {results
        // A sprint without picks or a result (none was run, or it isn't in yet) has nothing to show.
        .filter((s) => s.type === 'RACE' || picks[s.type] || s.results === null || s.results.length > 0)
        .map(({ type, results: sessionResults }) => {
          const prediction = picks[type]
          return (
            <section key={type}>
              <h3 className={cn(overline, 'mb-2')}>
                {t(prediction ? 'history.pickVsResult' : 'history.result', { session: race.sprintWeekend ? type : 'only' })}
              </h3>
              {sessionResults === null ? (
                <ErrorState message={t('history.resultsError')} onRetry={() => onLoaded(null)} />
              ) : sessionResults.length === 0 ? (
                <p className="text-sm text-text-secondary">{t('history.noResults')}</p>
              ) : prediction ? (
                <Comparison prediction={prediction} results={sessionResults} driverNames={driverNames} />
              ) : (
                <ResultList results={sessionResults} driverNames={driverNames} />
              )}
            </section>
          )
        })}
    </>
  )
}

/** Why a round may have no points to show. */
type ScoresState = 'ok' | 'failed' | 'no-leagues'

function RoundRow({ detail, picksFailed, scoresState, leagues, driverNames, open, onToggle }: {
  detail: RaceDetail
  picksFailed: boolean
  scoresState: ScoresState
  leagues: LeagueTotal[] | null
  driverNames: Map<string, string>
  open: boolean
  onToggle: () => void
}) {
  const t = useT()
  const { race, picks, scores } = detail
  const predicted = Object.keys(picks).length > 0
  // Kept here, so that opening the round again doesn't load them again.
  const [results, setResults] = useState<SessionResults[] | null>(null)
  const bodyId = `race-${race.id}`

  // One prediction, scored by each league's rules: a range when they differ.
  const values = pointsByLeague(scores)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const points = values.length === 0 ? null
    : min === max ? t('history.points', { points: signed(max) })
      : t('history.pointsRange', { from: signed(min), to: signed(max) })
  const noPoints = scoresState === 'failed' || picksFailed ? t('history.pointsUnavailable')
    : scoresState === 'no-leagues' ? t('history.noLeague')
      : predicted ? t('history.notScored') : t('history.noPoints')

  return (
    <li>
      <h2>
        <button
          type="button"
          className="flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-fill lg:px-5"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={bodyId}
        >
          <span className="w-8 shrink-0 text-center font-display text-[26px] font-bold leading-none tabular-nums text-text-secondary">
            <span className="sr-only">{t('home.round', { round: race.round })}</span>
            <span aria-hidden="true">{race.round}</span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold text-text-primary">{race.country}</span>
            <span className="block text-[13px] text-text-muted">
              {[
                formatDate(race.raceDateTime),
                !predicted && !picksFailed ? t('history.noPrediction') : null,
                ...sessionsOf(race).map((type) => {
                  const pick = picks[type]
                  return pick && pick.exact !== null
                    ? t(type === 'SPRINT' ? 'history.sprintExact' : 'history.exact', { count: pick.exact, total: pick.rankedDriverCodes.length })
                    : null
                }),
              ].filter(Boolean).join(' · ')}
            </span>
          </span>
          {points
            ? <span className="shrink-0 font-display text-xl font-bold tabular-nums text-text-primary">{points}</span>
            : <span className="shrink-0 text-[13px] text-text-muted">{noPoints}</span>}
          <Icon name="chevronRight" size={18} className={cn('text-text-muted transition-transform duration-200', open && 'rotate-90')} />
        </button>
      </h2>

      {open && (
        <div id={bodyId} className="space-y-5 border-t border-border px-4 py-4 lg:px-5">
          <p className="text-[13px] text-text-secondary">
            {t('home.raceLine', { name: race.name, circuit: race.circuitName, city: race.city })}
          </p>
          {scores.length > 0 && (
            <section>
              <h3 className={cn(overline, 'mb-1')}>{t('history.pointsThisRound')}</h3>
              <PointsBreakdown scores={scores} leagues={leagues} />
            </section>
          )}
          <RoundSessions detail={detail} driverNames={driverNames} results={results} onLoaded={setResults} />
        </div>
      )}
    </li>
  )
}

// ---------------------------------------------------------------------------
// HistoryPage
// ---------------------------------------------------------------------------
export function HistoryPage() {
  const t = useT()
  usePageTitle(t('history.title'))
  // ?race=2026-05 opens that round: the race report links here.
  const [searchParams] = useSearchParams()

  const [details, setDetails] = useState<RaceDetail[]>([])
  /** Null when they couldn't be loaded. */
  const [leagues, setLeagues] = useState<LeagueTotal[] | null>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [openRaceId, setOpenRaceId] = useState<string | null>(searchParams.get('race'))
  const [driverNames, setDriverNames] = useState<Map<string, string>>(new Map())
  const [picksFailed, setPicksFailed] = useState(false)
  const [scoresState, setScoresState] = useState<ScoresState>('ok')

  useEffect(() => {
    let cancelled = false

    /** The league table is the one source for totals: it includes catch-up points and season picks. */
    async function loadTotals(): Promise<LeagueTotal[]> {
      const [mine, totals] = await Promise.all([
        leaguesApi.getMyLeagues(),
        scoringApi.getMyLeagueTotals().catch(() => []),
      ])
      return mine.map(({ id, name }) => ({ id, name, points: totals.find((l) => l.leagueId === id)?.totalPoints ?? null }))
    }

    async function load() {
      setLoading(true)
      setError(null)
      try {
        const [calendar, scoresResult] = await Promise.all([
          f1dataApi.getPlayedCalendar(),
          scoringApi.getMyRaceScores().catch(() => null),
        ])
        // Points arrive before the calendar calls a race finished (a sprint: a day before),
        // and the totals above already include them.
        const scored = new Set((scoresResult ?? []).map((s) => s.raceId))
        const finished = calendar.races.filter((r) => r.status === 'finished' || scored.has(r.id))
        if (finished.length === 0) {
          if (!cancelled) setDetails([])
          return
        }

        const [leaguesResult, predictions] = await Promise.all([
          loadTotals().catch(() => null),
          predictionsApi.getMyPredictions(calendar.season).catch(() => null),
        ])
        if (cancelled) return

        // Newest first: the last race is the one people come to check.
        setDetails(finished
          .map((race) => ({
            race,
            picks: Object.fromEntries((predictions ?? []).filter((p) => p.raceId === race.id).map((p) => [p.sessionType, p])),
            scores: (scoresResult ?? []).filter((s) => s.raceId === race.id),
          }))
          .sort((a, b) => b.race.round - a.race.round))
        setPicksFailed(predictions === null)
        setLeagues(leaguesResult)
        setScoresState(scoresResult === null ? 'failed' : leaguesResult?.length === 0 ? 'no-leagues' : 'ok')
      } catch (err: unknown) {
        if (!cancelled) setError(errorMessage(err))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void load()
    return () => { cancelled = true }
  }, [reload])

  // Names are only shown in an open round.
  const anyOpen = openRaceId !== null
  useEffect(() => {
    if (!anyOpen) return
    let cancelled = false
    f1dataApi.getDrivers()
      .then((drivers) => { if (!cancelled) setDriverNames(new Map(drivers.map((d) => [d.code, d.name]))) })
      .catch(() => { /* The codes are enough. */ })
    return () => { cancelled = true }
  }, [anyOpen])

  return (
    <div className="mx-auto max-w-3xl px-4 py-4 lg:py-8">
      <h1 className="mb-4 font-display text-[28px] font-semibold leading-tight text-text-primary lg:text-[32px]">{t('history.title')}</h1>

      {loading ? (
        <Card>
          <SkeletonGroup label={t('history.loading')} className="space-y-3">
            {[1, 2, 3].map((n) => <Skeleton key={n} className="h-12 w-full" />)}
          </SkeletonGroup>
        </Card>
      ) : error ? (
        <Card>
          <ErrorState message={t('history.loadError', { reason: error })} onRetry={() => setReload((n) => n + 1)} />
        </Card>
      ) : details.length === 0 ? (
        <Card>
          <EmptyState title={t('history.emptyTitle')} description={t('history.emptyBody')} />
        </Card>
      ) : (
        <div className="space-y-4">
          {leagues === null && (
            <Card>
              <ErrorState message={t('history.totalsError')} onRetry={() => setReload((n) => n + 1)} />
            </Card>
          )}
          {leagues !== null && leagues.length > 0 && (
            <section aria-labelledby="history-totals">
              <h2 id="history-totals" className={cn(overline, 'mb-2 px-1')}>{t('history.seasonTotals')}</h2>
              <Card noPadding>
                <ul className="divide-y divide-border">
                  {leagues.map((l) => (
                    <li key={l.id} className="flex min-h-12 items-center justify-between gap-3 px-4 py-2 lg:px-5">
                      <span className="min-w-0 truncate text-[15px] font-medium text-text-primary">{l.name}</span>
                      <span className="shrink-0 font-display text-xl font-bold tabular-nums text-text-primary">
                        {l.points ?? <span className="font-sans text-[13px] font-normal text-text-muted">{t('history.pointsUnavailable')}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          )}
          {scoresState === 'failed' && (
            <Card>
              <ErrorState message={t('history.pointsError')} onRetry={() => setReload((n) => n + 1)} />
            </Card>
          )}
          {picksFailed && (
            <Card>
              <ErrorState message={t('history.predictionError')} onRetry={() => setReload((n) => n + 1)} />
            </Card>
          )}
          <Card noPadding className="overflow-hidden">
            <ol className="divide-y divide-border">
              {details.map((detail) => (
                <RoundRow
                  key={detail.race.id}
                  detail={detail}
                  picksFailed={picksFailed}
                  scoresState={scoresState}
                  leagues={leagues}
                  driverNames={driverNames}
                  open={openRaceId === detail.race.id}
                  onToggle={() => setOpenRaceId((prev) => (prev === detail.race.id ? null : detail.race.id))}
                />
              ))}
            </ol>
          </Card>
        </div>
      )}
    </div>
  )
}

export default HistoryPage
