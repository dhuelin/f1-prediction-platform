import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Card } from '@/components/ui/Card'
import { Icon } from '@/components/ui/Icon'
import { useT } from '@/i18n'
import { ownLeagues, type FirstStep, type StepId } from '@/lib/firstSteps'
import { nextToLock } from '@/lib/weekend'
import { cn } from '@/lib/utils'
import type { League, Race } from '@/api/types'

const row = 'flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left text-[15px] lg:px-5'
const action = 'transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-fill'

/** What a new player can do before the first race (#381); `steps` come from firstSteps(). */
export function FirstStepsCard({ steps, race, leagues, onSeasonPicks }: {
  steps: FirstStep[]
  race: Race | null
  leagues: League[]
  onSeasonPicks: () => void
}) {
  const t = useT()
  const league = ownLeagues(leagues)[0]

  const label = (id: StepId): string => {
    if (id === 'predict') return t('firstSteps.predict', { country: race?.country ?? '' })
    if (id === 'invite') return t(league ? 'firstSteps.invite' : 'firstSteps.inviteLater')
    return t(id === 'season' ? 'firstSteps.season' : 'firstSteps.league')
  }
  const linkOf = (id: StepId): string | null => {
    if (id === 'predict') return race && `/predict/${race.id}${nextToLock(race)?.type === 'SPRINT' ? '?session=sprint' : ''}`
    if (id === 'league') return '/leagues'
    return id === 'invite' && league ? `/leagues/${league.id}` : null
  }
  const content = (id: StepId, done: boolean): ReactNode => (
    <>
      <span
        aria-hidden="true"
        className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full border', done ? 'border-transparent text-success' : 'border-border-strong')}
      >
        {done && <Icon name="check" size={18} />}
      </span>
      <span className={cn('min-w-0 flex-1', done || (id === 'invite' && !league) ? 'text-text-muted' : 'font-medium text-text-primary')}>{label(id)}</span>
      {done && <span className="sr-only">{t('firstSteps.done')}</span>}
    </>
  )

  return (
    <Card noPadding className="overflow-hidden">
      <section aria-labelledby="first-steps">
        <div className="flex items-baseline justify-between gap-3 border-b border-border px-4 py-3 lg:px-5">
          <h2 id="first-steps" className="font-semibold text-text-primary">{t('firstSteps.title')}</h2>
          <p className="text-[13px] text-text-muted">
            {t('firstSteps.progress', { done: steps.filter((s) => s.done).length, total: steps.length })}
          </p>
        </div>
        <ul className="divide-y divide-border">
          {steps.map(({ id, done }) => {
            const to = done ? null : linkOf(id)
            const chevron = <Icon name="chevronRight" size={18} className="shrink-0 text-text-muted" />
            return (
              <li key={id}>
                {to ? (
                  <Link to={to} className={cn(row, action)}>{content(id, done)}{chevron}</Link>
                ) : !done && id === 'season' ? (
                  <button type="button" onClick={onSeasonPicks} className={cn(row, action)}>{content(id, done)}{chevron}</button>
                ) : (
                  <div className={row}>{content(id, done)}</div>
                )}
              </li>
            )
          })}
        </ul>
      </section>
    </Card>
  )
}
