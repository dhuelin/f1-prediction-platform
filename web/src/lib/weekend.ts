import type { Race, SessionType } from '@/api/types'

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

/** When a session's predictions lock; null while that time isn't known yet. */
export function lockTime(race: Race, type: SessionType): string | null {
  // Without a known sprint qualifying the sprint locks with the Grand Prix.
  return (type === 'SPRINT' ? race.sprintLockDateTime : null) ?? race.qualifyingDateTime
}

/** Whether a session has locked. An unknown lock time counts as open until the race starts (#381). */
export function hasLocked(race: Race, type: SessionType, now: number = Date.now()): boolean {
  const at = lockTime(race, type) ?? race.raceDateTime
  return !!at && new Date(at).getTime() <= now
}

export interface PredictSession {
  type: SessionType
  /** ISO-8601 time its predictions lock; null while unknown. */
  locksAt: string | null
}

/** What a player predicts on a race weekend, in the order it locks (#382). */
export function predictSessions(race: Race): PredictSession[] {
  const types: SessionType[] = race.sprintWeekend ? ['SPRINT', 'RACE'] : ['RACE']
  return types.map((type) => ({ type, locksAt: lockTime(race, type) }))
}

/** The session that locks next; null once the whole weekend is locked. */
export function nextToLock(race: Race, now: number = Date.now()): PredictSession | null {
  return predictSessions(race).find((s) => !hasLocked(race, s.type, now)) ?? null
}
