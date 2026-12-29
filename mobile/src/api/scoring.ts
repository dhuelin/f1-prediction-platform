import apiClient from './client'
import type { MyLeagueTotal, MyRaceScore, ProjectedStanding, RoundReport, Standing } from './types'

// Scoring is served under /scores, not /scoring — the old paths matched no
// gateway route and returned the launch page with a 200.

export async function getLeagueStandings(leagueId: string): Promise<Standing[]> {
  const { data } = await apiClient.get<Standing[]>(`/scores/leagues/${leagueId}/standings`)
  return data
}

/**
 * A user's points balance in a league. The endpoint is keyed on both ids and
 * returns a bare integer, not an object.
 */
export async function getUserBalance(userId: string, leagueId: string): Promise<number> {
  const { data } = await apiClient.get<number>(`/scores/balance/${userId}/leagues/${leagueId}`)
  return data
}

/** The signed-in user's points per race, league and session, newest first (#181). */
export async function getMyRaceScores(): Promise<MyRaceScore[]> {
  const { data } = await apiClient.get<MyRaceScore[]>('/scores/me/races')
  return data
}

/** Throws when the request fails, so the caller can keep what it shows. */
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
