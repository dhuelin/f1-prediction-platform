import { useEffect, useState, type ReactNode } from 'react'
import { useT, LOCALE, type MessageId } from '@/i18n'
import { getUsage, type Funnel, type SignUpSource, type UsageFeature, type UsagePlatform, type UsageReport } from '@/api/usage'
import { Card } from '@/components/ui/Card'
import { EmptyState, ErrorState, Skeleton, SkeletonGroup } from '@/components/ui/StateMessage'
import { errorMessage, httpStatus } from '@/lib/errors'
import { usePageTitle } from '@/lib/usePageTitle'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/store/authStore'

const PERIODS = [7, 28, 90] as const

const PLATFORMS: { key: UsagePlatform; label: MessageId }[] = [
  { key: 'WEB', label: 'usage.web' },
  { key: 'IOS', label: 'usage.ios' },
  { key: 'ANDROID', label: 'usage.android' },
]

const FEATURES: Record<UsageFeature, MessageId> = {
  PICKS_SAVED: 'usage.feature.picks',
  BETS_SAVED: 'usage.feature.bets',
  SEASON_PICKS_SAVED: 'usage.feature.seasonPicks',
  LIVE_FOLLOWED: 'usage.feature.live',
  LEAGUE_PICKS_VIEWED: 'usage.feature.leaguePicks',
  LEAGUE_CREATED: 'usage.feature.leagueCreated',
  LEAGUE_JOINED: 'usage.feature.leagueJoined',
}

const SOURCES: Record<SignUpSource, MessageId> = {
  INVITE: 'usage.source.invite',
  SITE: 'usage.source.site',
  REDDIT: 'usage.source.reddit',
  DISCORD: 'usage.source.discord',
  INSTAGRAM: 'usage.source.instagram',
  TIKTOK: 'usage.source.tiktok',
  YOUTUBE: 'usage.source.youtube',
  X: 'usage.source.x',
  OTHER: 'usage.source.other',
}

// The report's days are UTC dates; formatting them in the reader's zone would
// show the day before west of Greenwich.
const dayFormat = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', timeZone: 'UTC' })
// The no-break space keeps "28 Oct" on one line in narrow columns.
const formatDay = (day: string) => dayFormat.format(new Date(`${day}T00:00:00Z`)).replace(' ', '\u00a0')

/** Top of the axis: 2, 4, 6, 8 or 10 × 10ⁿ, so the middle line is a whole number too. */
function niceMax(value: number): number {
  for (let unit = 1; ; unit *= 10) {
    for (const step of [2, 4, 6, 8, 10]) if (step * unit >= value) return step * unit
  }
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-1 text-lg font-semibold text-text-primary">{title}</h2>
      {note && <p className="mb-3 max-w-2xl text-sm text-text-secondary">{note}</p>}
      <Card>{children}</Card>
    </section>
  )
}

function Tile({ label, value }: { label: string; value: number }) {
  return (
    <Card>
      <p className="text-sm text-text-secondary">{label}</p>
      <p className="font-display text-4xl font-semibold text-text-primary">{value.toLocaleString(LOCALE)}</p>
    </Card>
  )
}

/** People active per day. The same numbers are in the table under it, so the bars are hidden from screen readers. */
function DailyChart({ days }: { days: UsageReport['days'] }) {
  const t = useT()
  const [hovered, setHovered] = useState<number | null>(null)
  const max = niceMax(Math.max(...days.map((d) => d.active.ALL ?? 0)))
  const shown = hovered === null ? null : days[hovered]

  return (
    <div>
      <div aria-hidden="true">
        <p className="mb-2 h-5 text-sm tabular-nums text-text-secondary">
          {shown
            ? t('usage.dayDetail', { day: formatDay(shown.day), people: shown.active.ALL ?? 0, signUps: shown.signUps })
            : t('usage.chartHint')}
        </p>
        <div className="flex gap-2">
          <div className="flex h-40 flex-col justify-between text-right text-[13px] tabular-nums text-text-muted">
            {[max, max / 2, 0].map((n) => (
              <span key={n} className="-my-2">{n.toLocaleString(LOCALE)}</span>
            ))}
          </div>
          <div className="relative h-40 min-w-0 flex-1" onPointerLeave={() => setHovered(null)}>
            {['top-0', 'top-1/2', 'bottom-0'].map((at) => (
              <div key={at} className={cn('absolute inset-x-0 h-px bg-border', at)} />
            ))}
            <div className="absolute inset-0 flex">
              {days.map((d, i) => (
                <div
                  key={d.day}
                  className="flex h-full min-w-0 flex-1 items-end justify-center px-px"
                  onPointerEnter={() => setHovered(i)}
                  onPointerDown={() => setHovered(i)}
                >
                  <div
                    className={cn(
                      'w-full max-w-6 rounded-t bg-info transition-opacity',
                      hovered !== null && hovered !== i && 'opacity-50',
                    )}
                    style={{ height: `${((d.active.ALL ?? 0) / max) * 100}%` }}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-2 flex justify-between pl-6 text-[13px] text-text-muted">
          <span>{formatDay(days[0].day)}</span>
          <span>{formatDay(days[days.length - 1].day)}</span>
        </div>
      </div>
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer text-text-secondary hover:text-text-primary">{t('usage.showTable')}</summary>
        <div className="mt-3 max-h-80 overflow-auto">
          <Table
            caption={t('usage.daily')}
            head={[t('usage.day'), t('usage.all'), ...PLATFORMS.map((p) => t(p.label)), t('usage.newAccounts')]}
            rows={[...days].reverse().map((d) => ({
              key: d.day,
              cells: [formatDay(d.day), d.active.ALL ?? 0, ...PLATFORMS.map((p) => d.active[p.key] ?? 0), d.signUps],
            }))}
          />
        </div>
      </details>
    </div>
  )
}

function Table({ caption, head, rows }: {
  caption: string
  head: string[]
  rows: { key: string; cells: (string | number)[] }[]
}) {
  return (
    <div className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-fill" tabIndex={0} role="region" aria-label={caption}>
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="text-text-muted">
            {head.map((h, i) => (
              <th key={h} scope="col" className={cn('pb-2 font-medium', i === 0 ? 'text-left' : 'pl-3 text-right')}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-t border-border">
              {row.cells.map((cell, i) =>
                i === 0 ? (
                  <th key={i} scope="row" className="py-2 text-left font-normal text-text-primary">{cell}</th>
                ) : (
                  <td key={i} className="py-2 pl-3 text-right tabular-nums text-text-primary">
                    {typeof cell === 'number' ? cell.toLocaleString(LOCALE) : cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Report({ report, period }: { report: UsageReport; period: number }) {
  const t = useT()
  const platformHead = PLATFORMS.map((p) => t(p.label))
  const funnelHead = [t('usage.new'), t('usage.predicted'), t('usage.inLeague'), t('usage.predictedMore')]
  const funnelCells = (f: Funnel) => [
    f.signUps,
    ...[f.predicted, f.inLeague, f.predictedMore].map((n) => t('usage.countShare', { n, share: n / f.signUps })),
  ]
  const funnel = report.funnel.filter((w) => w.funnel.signUps > 0).reverse()
  const cohorts = report.cohorts.filter((c) => c.signUps > 0).reverse()

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label={t('usage.active7')} value={report.activeLast7Days.ALL ?? 0} />
        <Tile label={t('usage.active28')} value={report.activeLast28Days.ALL ?? 0} />
        <Tile label={t('usage.newInPeriod', { days: period })} value={report.days.reduce((n, d) => n + d.signUps, 0)} />
        <Tile label={t('usage.accounts')} value={report.accounts} />
      </div>

      <Section
        title={t('usage.daily')}
        note={report.trackedSince ? t('usage.dailyNote', { since: formatDay(report.trackedSince) }) : undefined}
      >
        {report.trackedSince ? (
          <DailyChart days={report.days} />
        ) : (
          <EmptyState title={t('usage.nothingYet')} description={t('usage.nothingYetBody')} />
        )}
      </Section>

      <Section title={t('usage.platforms')} note={t('usage.platformsNote')}>
        <Table
          caption={t('usage.platforms')}
          head={[t('usage.platform'), t('usage.last7'), t('usage.last28')]}
          rows={PLATFORMS.map((p) => ({
            key: p.key,
            cells: [t(p.label), report.activeLast7Days[p.key] ?? 0, report.activeLast28Days[p.key] ?? 0],
          }))}
        />
      </Section>

      <Section title={t('usage.features')} note={t('usage.featuresNote', { days: period })}>
        <Table
          caption={t('usage.features')}
          head={[t('usage.feature'), t('usage.all'), ...platformHead]}
          rows={report.features.map((f) => ({
            key: f.metric,
            cells: [t(FEATURES[f.metric]), f.uses.ALL ?? 0, ...PLATFORMS.map((p) => f.uses[p.key] ?? 0)],
          }))}
        />
      </Section>

      <Section title={t('usage.funnel')} note={t('usage.funnelNote')}>
        {funnel.length === 0 ? (
          <EmptyState title={t('usage.noCohorts')} />
        ) : (
          <Table
            caption={t('usage.funnel')}
            head={[t('usage.joinedWeek'), ...funnelHead]}
            rows={funnel.map((w) => ({ key: w.week, cells: [formatDay(w.week), ...funnelCells(w.funnel)] }))}
          />
        )}
      </Section>

      <Section title={t('usage.sources')} note={t('usage.sourcesNote')}>
        {report.sources.length === 0 ? (
          <EmptyState title={t('usage.noCohorts')} />
        ) : (
          <Table
            caption={t('usage.sources')}
            head={[t('usage.source'), ...funnelHead]}
            rows={report.sources.map((s) => ({
              key: s.source ?? 'unknown',
              cells: [t(s.source ? SOURCES[s.source] : 'usage.source.unknown'), ...funnelCells(s.funnel)],
            }))}
          />
        )}
      </Section>

      <Section title={t('usage.cohorts')} note={t('usage.cohortsNote')}>
        {cohorts.length === 0 ? (
          <EmptyState title={t('usage.noCohorts')} />
        ) : (
          <Table
            caption={t('usage.cohorts')}
            head={[t('usage.joinedWeek'), t('usage.new'), ...[1, 2, 3, 4].map((n) => t('usage.week', { n }))]}
            rows={cohorts.map((c) => ({
              key: c.week,
              cells: [
                formatDay(c.week),
                c.signUps,
                ...c.returned.map((n) => (n === null ? '–' : t('usage.returned', { share: n / c.signUps }))),
              ],
            }))}
          />
        )}
      </Section>
    </div>
  )
}

/** How the apps are used (#351), for the owner. Not linked anywhere: the API refuses everyone else. */
export function UsagePage() {
  const t = useT()
  usePageTitle(t('usage.pageTitle'))
  const userId = useAuthStore((s) => s.user?.id)
  const [period, setPeriod] = useState<number>(28)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ period: number; report?: UsageReport; error?: unknown } | null>(null)

  useEffect(() => {
    let cancelled = false
    getUsage(period)
      .then((report) => { if (!cancelled) setResult({ period, report }) })
      .catch((error: unknown) => { if (!cancelled) setResult({ period, error }) })
    return () => { cancelled = true }
  }, [period, attempt])

  function retry() {
    setResult(null)
    setAttempt((n) => n + 1)
  }

  const current = result?.period === period ? result : null

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-text-primary">{t('usage.pageTitle')}</h1>
        <div role="group" aria-label={t('usage.period')} className="flex gap-1 rounded-lg bg-surface p-1">
          {PERIODS.map((days) => (
            <button
              key={days}
              type="button"
              aria-pressed={days === period}
              onClick={() => setPeriod(days)}
              className={cn(
                'min-h-11 rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-fill',
                days === period ? 'bg-surface-3 text-text-primary' : 'text-text-secondary hover:text-text-primary',
              )}
            >
              {t('usage.days', { days })}
            </button>
          ))}
        </div>
      </div>

      {current?.report ? (
        <Report report={current.report} period={period} />
      ) : current?.error ? (
        <Card>
          {httpStatus(current.error) === 403 ? (
            <EmptyState title={t('usage.ownerOnly')} description={t('usage.ownerOnlyBody', { id: userId ?? '' })} />
          ) : (
            <ErrorState message={errorMessage(current.error)} onRetry={retry} />
          )}
        </Card>
      ) : (
        <SkeletonGroup label={t('usage.loading')} className="space-y-8">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[1, 2, 3, 4].map((n) => <Skeleton key={n} className="h-24" />)}
          </div>
          <Skeleton className="h-64" />
          <Skeleton className="h-48" />
        </SkeletonGroup>
      )}
    </div>
  )
}

export default UsagePage
