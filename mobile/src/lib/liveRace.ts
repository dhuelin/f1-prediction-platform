import type { LiveDriverPosition, LivePositions, LiveRaceState } from '@/api/f1data'
import type { ProjectedStanding } from '@/api/types'

export interface LiveRaceData {
  positions: LiveDriverPosition[]
  raceState: LiveRaceState
  projected: ProjectedStanding[]
  /** When the shown positions came from the timing feed. */
  lastUpdatedAt: Date | null
  /** When the server last answered with positions, on this phone's clock. */
  answeredAt: Date | null
  /** The server has not answered for a while: what is shown is old. */
  offline: boolean
  isLoading: boolean
}

/** Keep showing an unanswered order as live for this long; the server does the same with its feed. */
export const OFFLINE_AFTER_MS = 2 * 60_000

/**
 * What the live screen shows after a poll. Every part updates by itself: the
 * safety car count can change while the order stays the same, and a part whose
 * request failed keeps its last value (#377).
 */
export function afterPoll(
  prev: LiveRaceData,
  positions: PromiseSettledResult<LivePositions>,
  raceState: PromiseSettledResult<LiveRaceState>,
  projected: PromiseSettledResult<ProjectedStanding[]>,
  now: Date,
): LiveRaceData {
  const order = positions.status === 'fulfilled' ? positions.value : null
  const answeredAt = order ? now : prev.answeredAt
  return {
    positions: order ? order.positions : prev.positions,
    raceState: raceState.status === 'fulfilled' ? raceState.value : prev.raceState,
    projected: projected.status === 'fulfilled' ? projected.value : prev.projected,
    lastUpdatedAt: order && order.positions.length > 0
      ? (order.updatedAt ? new Date(order.updatedAt) : now)
      : prev.lastUpdatedAt,
    answeredAt,
    offline: !order && (answeredAt === null || now.getTime() - answeredAt.getTime() >= OFFLINE_AFTER_MS),
    isLoading: false,
  }
}
