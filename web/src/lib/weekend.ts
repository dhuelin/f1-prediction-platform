import type { Race } from '@/api/types'

export type WeekendSessionType = 'sprintQualifying' | 'sprint' | 'qualifying' | 'race'

export interface WeekendSession {
  type: WeekendSessionType
  /** ISO-8601 start. */
  startsAt: string
  /** The prediction that locks when this session starts, if any. */
  locks: 'sprint' | 'race' | 'both' | null
}

/** The weekend's sessions in the order they run; a session the API has no time for is left out (#356). */
export function weekendSessions(race: Race): WeekendSession[] {
  const { sprintLockDateTime: sprintLock, sprintDateTime: sprint, qualifyingDateTime: qualifying } = race
  // Without a known sprint qualifying the API locks the sprint at qualifying, so both lock there.
  const sprintLocksEarlier = !!sprintLock && sprintLock !== qualifying
  const sessions: Array<Omit<WeekendSession, 'startsAt'> & { startsAt: string | null | undefined }> = [
    { type: 'sprintQualifying', startsAt: sprintLocksEarlier ? sprintLock : null, locks: 'sprint' },
    { type: 'sprint', startsAt: sprint, locks: null },
    { type: 'qualifying', startsAt: qualifying, locks: race.sprintWeekend && !sprintLocksEarlier ? 'both' : 'race' },
    { type: 'race', startsAt: race.raceDateTime, locks: null },
  ]
  return sessions
    .filter((s): s is WeekendSession => !!s.startsAt && !Number.isNaN(new Date(s.startsAt).getTime()))
    .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime())
}
