import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import * as scoringApi from '@/api/scoring'
import type { League, LeagueRound, Race, RoundReport } from '@/api/types'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Icon } from '@/components/ui/Icon'
import { ErrorState, Skeleton, SkeletonGroup } from '@/components/ui/StateMessage'
import { useT, type MessageId } from '@/i18n'
import { prepareShareFile, shareFile, shareFileName } from '@/lib/shareImage'

/** As many as the league list on Home; History has the rest. */
const MAX_LEAGUES = 5

type Load = { state: 'loading' } | { state: 'error' } | { state: 'ready'; report: RoundReport | null }

function number(n: number): string {
  return n < 0 ? `−${Math.abs(n)}` : String(n)
}

/** Which sentence describes the best pick. */
function bestPickMessage(pick: NonNullable<RoundReport['bestPick']>): MessageId {
  const exact = pick.predictedPosition === pick.finishPosition
  if (pick.sessionType === 'SPRINT') return exact ? 'report.bestPickSprintExact' : 'report.bestPickSprint'
  return exact ? 'report.bestPickExact' : 'report.bestPick'
}

function placeIn(t: ReturnType<typeof useT>, round: LeagueRound): string {
  if (round.rank === null) return t('report.notScored')
  return t(round.tied ? 'report.jointRankOf' : 'report.rankOf', { rank: round.rank, players: round.players })
}

/**
 * The race report (#355): the last weekend that is fully scored, with the player's
 * points next to the average and best of each league. Nothing before the first one.
 * Races and leagues are null while Home still loads them.
 */
export function RaceReportCard({ races, leagues }: { races: Race[] | null; leagues: League[] | null }) {
  const t = useT()
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [reload, setReload] = useState(0)
  const [sharing, setSharing] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  // Drawn ahead of the click: Safari only shares straight from the gesture.
  const file = useRef<Promise<File> | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoad({ state: 'loading' })
    scoringApi.getLastRound()
      .then((report) => { if (!cancelled) setLoad({ state: 'ready', report }) })
      .catch(() => { if (!cancelled) setLoad({ state: 'error' }) })
    return () => { cancelled = true }
  }, [reload])

  const report = load.state === 'ready' ? load.report : null
  // Last season's final round is not in this season's calendar: no report then.
  const race = report ? races?.find((r) => r.id === report.raceId) ?? null : null

  const rows = useMemo(() => (leagues ?? []).flatMap((league) => {
    const round = report?.leagues.find((l) => l.leagueId === league.id)
    return round ? [{ league, round }] : []
  }).slice(0, MAX_LEAGUES), [leagues, report])

  useEffect(() => {
    file.current = null
    if (!race) return
    const shareRows = rows.flatMap(({ league, round }) => (round.points === null || round.rank === null ? [] : [{
      rank: round.rank,
      label: league.name,
      value: t('report.shareValue', { points: number(round.points), rank: placeIn(t, round) }),
    }]))
    if (shareRows.length === 0) return
    file.current = prepareShareFile(
      { eyebrow: t('report.shareEyebrow', { round: race.round }), title: race.country, rows: shareRows },
      shareFileName(`round-${race.round}`),
    )
    file.current.catch(() => {
      // Reported when the user clicks Share.
    })
  }, [race, rows, t])

  if (load.state === 'loading' || races === null || leagues === null) {
    return (
      <Card>
        <SkeletonGroup label={t('report.loading')} className="space-y-3">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-10 w-full" />
        </SkeletonGroup>
      </Card>
    )
  }
  if (leagues.length === 0) return null
  if (load.state === 'error') {
    return <Card><ErrorState message={t('report.error')} onRetry={() => setReload((n) => n + 1)} /></Card>
  }
  if (!report || !race || rows.length === 0) return null

  const own = report.leagues.flatMap((l) => l.points ?? [])
  const predicted = own.length > 0
  const canShare = rows.some((r) => r.round.points !== null)
  const pick = report.bestPick

  async function handleShare() {
    if (!file.current || !race) return
    setSharing(true)
    setNote(null)
    try {
      const text = t('report.shareText', { country: race.country })
      const result = await shareFile(await file.current, text, text)
      if (result === 'downloaded') setNote(t('predict.imageSaved'))
    } catch {
      setNote(t('predict.imageError'))
    } finally {
      setSharing(false)
    }
  }

  const head = 'pb-1.5 font-display text-xs font-semibold uppercase tracking-[0.08em] text-text-muted'
  const cell = 'w-12 py-2 text-right font-display tabular-nums'

  return (
    <section aria-labelledby="race-report">
      <Card noPadding className="overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-4 pt-4 lg:px-5">
          <div className="min-w-0">
            <p className="font-display text-sm font-semibold uppercase tracking-[0.08em] text-text-muted">
              {t('home.lastRound')} · {t('home.round', { round: race.round })}
            </p>
            <h2 id="race-report" className="mt-0.5 font-semibold text-text-primary">{t('report.title', { country: race.country })}</h2>
          </div>
          {canShare && (
            <Button size="sm" variant="outline" loading={sharing} onClick={() => void handleShare()} aria-label={t('report.share')}>
              <Icon name="share" size={16} />
              {t('report.shareShort')}
            </Button>
          )}
        </div>
        <p className="px-4 pt-1 text-[13px] text-text-secondary lg:px-5">
          {!predicted ? t('report.noPrediction')
            : pick ? t(bestPickMessage(pick), { driver: pick.driverCode, predicted: pick.predictedPosition, finished: pick.finishPosition })
              // Points without a best pick: bets, or the result couldn't be read.
              : own.every((p) => p <= 0) ? t('report.noBestPick') : null}
        </p>
        <p role="status" aria-live="polite" className="px-4 text-[13px] text-text-secondary lg:px-5">{note}</p>

        <div className="px-4 pt-3 lg:px-5">
          <table className="w-full table-fixed">
            <caption className="sr-only">{t('report.caption')}</caption>
            <thead>
              <tr>
                <th scope="col" className={`${head} text-left`}>{t('report.league')}</th>
                <th scope="col" className={`${head} w-14 text-right`}>{t('report.you')}</th>
                <th scope="col" className={`${head} w-12 text-right`}><abbr title={t('report.averageA11y')} className="no-underline">{t('report.average')}</abbr></th>
                <th scope="col" className={`${head} w-12 text-right`}>{t('report.best')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ league, round }) => (
                <tr key={league.id} className="border-t border-border">
                  <th scope="row" className="py-2 text-left font-normal">
                    <span className="block truncate text-[15px] font-medium text-text-primary">{league.name}</span>
                    <span className="block text-[13px] text-text-muted">
                      {placeIn(t, round)}
                    </span>
                  </th>
                  <td className={`${cell} text-2xl font-bold text-text-primary`}>{round.points === null ? t('common.none') : number(round.points)}</td>
                  <td className={`${cell} text-lg font-semibold text-text-secondary`}>{number(round.average)}</td>
                  <td className={`${cell} text-lg font-semibold text-text-secondary`}>{number(round.best)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Link
          to={`/history?race=${encodeURIComponent(race.id)}`}
          className="mt-1 flex min-h-12 items-center gap-3 border-t border-border px-4 text-[15px] font-medium text-text-primary transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-fill lg:px-5"
        >
          <span className="flex-1">{t('report.seePicks')}</span>
          <Icon name="chevronRight" size={18} className="text-text-muted" />
        </Link>
      </Card>
    </section>
  )
}

export default RaceReportCard
