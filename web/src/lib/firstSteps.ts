import type { League, Race, SeasonPicks } from '@/api/types'
import { nextToLock } from '@/lib/weekend'

export type StepId = 'predict' | 'season' | 'league' | 'invite'

export interface FirstStep {
  id: StepId
  done: boolean
}

/** The leagues a player started or joined; everyone is in the global one anyway. */
export const ownLeagues = (leagues: League[]): League[] => leagues.filter((l) => !l.global)

/**
 * What a new player can do before the first race, until all of it is done (#381).
 * Null when there is nothing to show: all done, or the player has a scored race.
 */
export function firstSteps({ race, predicted, season, leagues, played }: {
  /** The next race weekend, if any. */
  race: Race | null
  /** The player has a prediction for it, sprint or Grand Prix. */
  predicted: boolean
  /** Null when they couldn't be loaded. */
  season: SeasonPicks | null
  leagues: League[]
  /** The player has a scored race. */
  played: boolean
}): FirstStep[] | null {
  if (played) return null
  const seasonOpen = season !== null && !season.locked && season.driverOptions.length > 0
  const own = ownLeagues(leagues)
  const steps: FirstStep[] = []
  if (race && (predicted || nextToLock(race))) steps.push({ id: 'predict', done: predicted })
  if (seasonOpen) steps.push({ id: 'season', done: season.drivers.length > 0 })
  steps.push({ id: 'league', done: own.length > 0 })
  steps.push({ id: 'invite', done: own.some((l) => l.memberCount > 1) })
  // Once the season runs, the next race alone is no first step: a player who had
  // finished them would see the card again until the opener is scored.
  const open = steps.filter((s) => !s.done && (seasonOpen || s.id !== 'predict'))
  return open.length === 0 ? null : steps
}
