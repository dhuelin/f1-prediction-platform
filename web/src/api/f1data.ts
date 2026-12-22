import apiClient from './client'
import type { Calendar, Driver, DriverStandings, RaceResult } from './types'

export async function getCalendar(): Promise<Calendar> {
  const { data } = await apiClient.get<Calendar>('/f1/calendar/current')
  return data
}

/** A season's calendar; no races until that season's calendar is loaded. */
export async function getSeasonCalendar(season: number): Promise<Calendar> {
  const { data } = await apiClient.get<Calendar>(`/f1/calendar/${season}`)
  return data
}

export async function getDrivers(): Promise<Driver[]> {
  const { data } = await apiClient.get<Driver[]>('/f1/drivers')
  return data
}

export async function getRaceResults(raceId: string, sessionType: 'RACE' | 'SPRINT' = 'RACE'): Promise<RaceResult[]> {
  const { data } = await apiClient.get<RaceResult[]>(`/f1/races/${raceId}/results`, { params: { sessionType } })
  return data
}

export interface LiveDriverPosition {
  driverNumber: number
  driverCode: string
  position: number
}

/** Latest positions of the running session; empty when nothing is live. */
export async function getLivePositions(): Promise<LiveDriverPosition[]> {
  const { data } = await apiClient.get<{ positions: LiveDriverPosition[] }>('/f1/live/positions')
  return data.positions ?? []
}

export interface RaceState {
  scCount: number
  vscCount: number
  fastestLapDriverCode: string | null
  fastestLapDuration: number | null
  dnfDriverCodes: string[]
}

export async function getLiveRaceState(): Promise<RaceState> {
  const { data } = await apiClient.get<RaceState>('/f1/live/race-state')
  return data
}

export async function getNextRace() {
  const { data } = await apiClient.get('/f1/races/next')
  return data
}

/** Without a season: this year, or last year before the first result is in. */
export async function getDriverStandings(): Promise<DriverStandings> {
  const { data } = await apiClient.get<DriverStandings>('/f1/standings/drivers')
  return data
}

/**
 * Drivers in championship order, so the likely picks come first (#354). Drivers
 * without a position keep the given order, after the others.
 */
export function byChampionship<T extends { code: string }>(drivers: T[], standings: DriverStandings | null): T[] {
  const place = new Map((standings?.drivers ?? []).map((d) => [d.driverCode, d.position]))
  const of = (d: T) => place.get(d.code) ?? Number.MAX_SAFE_INTEGER
  return [...drivers].sort((a, b) => of(a) - of(b))
}
