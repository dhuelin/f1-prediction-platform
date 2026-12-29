import apiClient from './client'
import type { MyLeagueTotal, MyRaceScore, ProjectedStanding, RoundReport } from './types'

/**
 * A user's total points balance in a league.
 *
 * The endpoint returns a bare integer, not an object — this was previously typed
 * as a six-field `UserBalance`, so every property read on the result was
 * undefined at runtime.
 */
export async function getBalance(userId: string, leagueId: string): Promise<number> {
  const { data } = await apiClient.get<number>(
    `/scores/balance/${userId}/leagues/${leagueId}`,
  )
  return data
}

/** Average total points across a league's members. Also a bare integer. */
export async function getAveragePoints(leagueId: string): Promise<number> {
  const { data } = await apiClient.get<number>(
    `/scores/leagues/${leagueId}/average-points`,
  )
  return data
}

export async function getProjectedScores(
  raceId: string,
  leagueId: string,
  raceNumber: number,
): Promise<ProjectedStanding[]> {
  const { data } = await apiClient.get<ProjectedStanding[]>(
    `/scores/races/${raceId}/projected`,
    { params: { leagueId, raceNumber } },
  )
  return data
}

/** Every race score of the signed-in user, one per race, league and session. */
export async function getMyRaceScores(): Promise<MyRaceScore[]> {
  const { data } = await apiClient.get<MyRaceScore[]>('/scores/me/races')
  return data
}

/** The signed-in user's points and rank in each of their leagues. */
export async function getMyLeagueTotals(): Promise<MyLeagueTotal[]> {
  const { data } = await apiClient.get<MyLeagueTotal[]>('/scores/me/leagues')
  return data
}

/**
 * The last scored round in the signed-in user's leagues; null before the first
 * one (204), and from a server that doesn't have this endpoint yet (404).
 */
export async function getLastRound(): Promise<RoundReport | null> {
  const { data, status } = await apiClient.get<RoundReport | ''>('/scores/me/last-round', {
    validateStatus: (s) => (s >= 200 && s < 300) || s === 404,
  })
  return status === 200 && typeof data === 'object' ? data : null
}
