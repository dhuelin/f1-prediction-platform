import apiClient from './client'
import type { BonusBet, MyPrediction, Prediction, SeasonPicks, SessionType, SubmitBetRequest } from './types'

export async function getPrediction(raceId: string, sessionType: SessionType = 'RACE'): Promise<Prediction | null> {
  try {
    const { data } = await apiClient.get<Prediction>(`/predictions/${raceId}`, { params: { sessionType } })
    return data
  } catch (e: any) {
    if (e.response?.status === 404) return null
    throw e
  }
}

/** All of the user's race and sprint predictions of a season. */
export async function getMyPredictions(season: number): Promise<MyPrediction[]> {
  const { data } = await apiClient.get<MyPrediction[]>('/predictions/mine', { params: { season } })
  return data
}

export async function submitPrediction(raceId: string, rankedDriverCodes: string[], sessionType: SessionType = 'RACE'): Promise<Prediction> {
  const { data } = await apiClient.post<Prediction>(`/predictions/${raceId}`, { rankedDriverCodes, sessionType })
  return data
}

export async function updatePrediction(raceId: string, rankedDriverCodes: string[], sessionType: SessionType = 'RACE'): Promise<Prediction> {
  const { data } = await apiClient.put<Prediction>(`/predictions/${raceId}`, { rankedDriverCodes, sessionType })
  return data
}

export async function submitBet(raceId: string, bet: SubmitBetRequest, leagueId: string, sessionType: SessionType = 'RACE'): Promise<BonusBet> {
  const { data } = await apiClient.post<BonusBet>(`/predictions/${raceId}/bets`, bet, {
    params: { sessionType, leagueId },
  })
  return data
}

/** Existing bonus bets for a race — GET /predictions/{raceId} does not include them. */
export async function getBets(raceId: string, sessionType: SessionType = 'RACE'): Promise<BonusBet[]> {
  const { data } = await apiClient.get<BonusBet[]>(`/predictions/${raceId}/bets`, {
    params: { sessionType },
  })
  return data
}

/**
 * Replaces all of the user's bets for this race in one request: either every
 * bet is saved or none is. An invalid bet returns 422 with a message that
 * starts with the bet's name.
 */
export async function replaceBets(raceId: string, bets: SubmitBetRequest[], sessionType: SessionType = 'RACE'): Promise<BonusBet[]> {
  const { data } = await apiClient.put<BonusBet[]>(`/predictions/${raceId}/bets`, { bets }, { params: { sessionType } })
  return data
}

/** Season picks for the season they are about now (#216). */
export async function getCurrentSeasonPicks(): Promise<SeasonPicks> {
  const { data } = await apiClient.get<SeasonPicks>('/predictions/season/current')
  return data
}

export async function saveSeasonPicks(season: number, drivers: string[], constructors: string[]): Promise<SeasonPicks> {
  const { data } = await apiClient.put<SeasonPicks>(`/predictions/season/${season}`, { drivers, constructors })
  return data
}
