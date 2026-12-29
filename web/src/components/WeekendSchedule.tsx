import { useEffect, useState } from 'react'
import type { Race } from '@/api/types'
import { AddToCalendar } from '@/components/AddToCalendar'
import { Icon } from '@/components/ui/Icon'
import { useT, type MessageId } from '@/i18n'
import { formatDateTime } from '@/lib/dates'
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
      <ol className="mt-1 lg:mt-3 lg:grid lg:auto-cols-fr lg:grid-flow-col lg:gap-4">
        {sessions.map((s) => {
          const started = new Date(s.startsAt).getTime() <= now
          return (
            <li key={s.type} className="flex items-start justify-between gap-3 py-2 lg:flex-col lg:justify-start lg:gap-0.5 lg:py-0">
              <div className="lg:contents">
                <p className={cn('text-sm font-semibold', started ? 'text-text-muted' : 'text-text-primary')}>{t(NAMES[s.type])}</p>
                {s.locks && (
                  <p className={cn('mt-0.5 flex items-center gap-1 text-[13px] lg:order-last', started ? 'text-text-muted' : 'text-warning')}>
                    <Icon name="lock" size={14} />
                    {t(lockMessage(s.locks, !!race.sprintWeekend), { state: started ? 'locked' : 'open' })}
                  </p>
                )}
              </div>
              <time dateTime={s.startsAt} className={cn('shrink-0 text-sm tabular-nums', started ? 'text-text-muted' : 'text-text-secondary')}>
                {formatDateTime(s.startsAt)}
              </time>
            </li>
          )
        })}
      </ol>
      <AddToCalendar />
    </section>
  )
}
