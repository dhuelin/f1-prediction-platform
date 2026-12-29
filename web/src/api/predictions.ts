import apiClient from './client'
import type {
  BonusBet,
  MyPrediction,
  Prediction,
  SessionType,
  SubmitBetRequest,
  SeasonPicks,
  SubmitPredictionRequest,
} from './types'

/** Returns null when the user has no prediction for this race yet (404). */
export async function getPrediction(
  raceId: string,
  sessionType: SessionType = 'RACE',
): Promise<Prediction | null> {
  try {
    const { data } = await apiClient.get<Prediction>(`/predictions/${raceId}`, {
      params: { sessionType },
    })
    return data
  } catch (e: unknown) {
    const status = (e as { response?: { status?: number } }).response?.status
    if (status === 404) return null
    throw e
  }
}

/** All of the user's race and sprint predictions of a season. */
export async function getMyPredictions(season: number): Promise<MyPrediction[]> {
  const { data } = await apiClient.get<MyPrediction[]>('/predictions/mine', { params: { season } })
  return data
}

export async function submitPrediction(
  raceId: string,
  payload: SubmitPredictionRequest,
): Promise<Prediction> {
  const { data } = await apiClient.post<Prediction>(`/predictions/${raceId}`, payload)
  return data
}

export async function updatePrediction(
  raceId: string,
  payload: SubmitPredictionRequest,
): Promise<Prediction> {
  const { data } = await apiClient.put<Prediction>(`/predictions/${raceId}`, payload)
  return data
}

/** Bonus bets are a separate resource — GET /predictions/{raceId} omits them. */
export async function getBets(
  raceId: string,
  sessionType: SessionType = 'RACE',
): Promise<BonusBet[]> {
  const { data } = await apiClient.get<BonusBet[]>(`/predictions/${raceId}/bets`, {
    params: { sessionType },
  })
  return data
}

export async function submitBet(
  raceId: string,
  payload: SubmitBetRequest,
  leagueId?: string,
  sessionType: SessionType = 'RACE',
): Promise<BonusBet> {
  const { data } = await apiClient.post<BonusBet>(
    `/predictions/${raceId}/bets`,
    payload,
    { params: { sessionType, ...(leagueId ? { leagueId } : {}) } },
  )
  return data
}

/**
 * Replaces all of the user's bets for this race in one request: either every
 * bet is saved or none is. An invalid bet returns 422 with a message that
 * starts with the bet's name.
 */
export async function replaceBets(
  raceId: string,
  bets: SubmitBetRequest[],
  sessionType: SessionType = 'RACE',
): Promise<BonusBet[]> {
  const { data } = await apiClient.put<BonusBet[]>(
    `/predictions/${raceId}/bets`,
    { bets },
    { params: { sessionType } },
  )
  return data
}

/** Season picks for the season they are about now (#216). */
export async function getCurrentSeasonPicks(): Promise<SeasonPicks> {
  const { data } = await apiClient.get<SeasonPicks>('/predictions/season/current')
  return data
}

export async function saveSeasonPicks(
  season: number,
  drivers: string[],
  constructors: string[],
): Promise<SeasonPicks> {
  const { data } = await apiClient.put<SeasonPicks>(`/predictions/season/${season}`, { drivers, constructors })
  return data
}
