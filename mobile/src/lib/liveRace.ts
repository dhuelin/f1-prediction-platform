import type { LiveDriverPosition, LiveRaceState } from '@/api/f1data'
import type { ProjectedStanding } from '@/api/types'

export interface LiveRaceData {
  positions: LiveDriverPosition[]
  raceState: LiveRaceState
  projected: ProjectedStanding[]
  lastUpdatedAt: Date | null
  isLoading: boolean
}

/**
 * What the live screen shows after a poll. Every part updates by itself: the
 * safety car count can change while the order stays the same, and a part whose
 * request failed keeps its last value (#377).
 */
export function afterPoll(
  prev: LiveRaceData,
  positions: PromiseSettledResult<LiveDriverPosition[]>,
  raceState: PromiseSettledResult<LiveRaceState>,
  projected: PromiseSettledResult<ProjectedStanding[]>,
  now: Date,
): LiveRaceData {
  const live = positions.status === 'fulfilled' && positions.value.length > 0
  return {
    positions: positions.status === 'fulfilled' ? positions.value : prev.positions,
    raceState: raceState.status === 'fulfilled' ? raceState.value : prev.raceState,
    projected: projected.status === 'fulfilled' ? projected.value : prev.projected,
    lastUpdatedAt: live ? now : prev.lastUpdatedAt,
    isLoading: false,
  }
}
