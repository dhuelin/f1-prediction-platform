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
 * Null when there is nothing to show: all done, or the player already has a
 * scored race and the season picks are closed.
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
  const seasonOpen = season !== null && !season.locked && season.driverOptions.length > 0
  if (played && !seasonOpen) return null
  const own = ownLeagues(leagues)
  const steps: FirstStep[] = []
  if (race && (predicted || nextToLock(race))) steps.push({ id: 'predict', done: predicted })
  if (seasonOpen) steps.push({ id: 'season', done: season.drivers.length > 0 })
  steps.push({ id: 'league', done: own.length > 0 })
  steps.push({ id: 'invite', done: own.some((l) => l.memberCount > 1) })
  return steps.every((s) => s.done) ? null : steps
}
