import { useEffect, useState } from 'react'
import type { Race } from '@/api/types'
import { AddToCalendar } from '@/components/AddToCalendar'
import { Icon } from '@/components/ui/Icon'
import { useT, type MessageId } from '@/i18n'
import { formatDateTime, formatDay, formatTime } from '@/lib/dates'
import { cn } from '@/lib/utils'
import { weekendSessions, type WeekendSession, type WeekendSessionType } from '@/lib/weekend'

const NAMES: Record<WeekendSessionType, MessageId> = {
  sprintQualifying: 'weekend.sprintQualifying',
  sprint: 'weekend.sprint',
  qualifying: 'weekend.qualifying',
  race: 'weekend.race',
}

function lockMessage(locks: NonNullable<WeekendSession['locks']>, sprintWeekend: boolean): MessageId {
  if (locks === 'both') return 'weekend.bothLock'
  if (locks === 'sprint') return 'weekend.sprintLocks'
  return sprintWeekend ? 'weekend.raceLocks' : 'weekend.predictionLocks'
}

/** The current time, refreshed twice a minute so a session that starts is marked without a reload. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [])
  return now
}

/** The weekend's session times in the reader's time zone, inside the race hero on Home (#356). */
export function WeekendSchedule({ race }: { race: Race }) {
  const t = useT()
  const now = useNow()
  const sessions = weekendSessions(race)
  if (sessions.length === 0) return null
  return (
    <section className="relative mt-5 border-t border-border pt-4" aria-labelledby="weekend-schedule">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 id="weekend-schedule" className="font-display text-sm font-semibold uppercase tracking-[0.08em] text-text-muted">
          {t('weekend.title')}
        </h3>
        <p className="text-[13px] text-text-muted">{t('weekend.yourTime')}</p>
      </div>
      {/* One row of cells; at large text sizes they wrap to a second one. */}
      <ol className="mt-2 flex flex-wrap gap-1.5 lg:mt-3 lg:gap-3">
        {sessions.map((s) => {
          const started = new Date(s.startsAt).getTime() <= now
          const past = started && 'text-text-muted'
          return (
            <li
              key={s.type}
              className={cn('min-w-0 grow basis-14 rounded-xl border bg-surface-raised px-1 py-2 min-[360px]:px-1.5 lg:px-3',
                s.locks && !started ? 'border-warning' : 'border-transparent')}
            >
              <time dateTime={s.startsAt} className="block font-display">
                <span className="sr-only">{formatDateTime(s.startsAt)}</span>
                <span aria-hidden="true" className="flex items-center justify-between text-[13px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                  {formatDay(s.startsAt)}
                  {s.locks && <Icon name="lock" size={13} className={cn('sm:hidden', started ? 'text-text-muted' : 'text-warning')} />}
                </span>
                <span aria-hidden="true" className={cn('block text-xl font-bold leading-6 tabular-nums text-text-primary', past)}>{formatTime(s.startsAt)}</span>
              </time>
              <p className={cn('font-display text-[13px] font-semibold leading-4 min-[360px]:text-sm text-text-secondary', past)}>{t(NAMES[s.type])}</p>
              {s.locks && (
                <p className={cn('sr-only text-[13px] sm:not-sr-only sm:mt-1 sm:flex sm:items-center sm:gap-1', started ? 'text-text-muted' : 'text-warning')}>
                  <Icon name="lock" size={14} className="shrink-0" />
                  {t(lockMessage(s.locks, !!race.sprintWeekend), { state: started ? 'locked' : 'open' })}
                </p>
              )}
            </li>
          )
        })}
      </ol>
      <AddToCalendar />
    </section>
  )
}
