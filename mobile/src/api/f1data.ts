import apiClient from './client'
import type { Race, Driver, Calendar, RaceResult } from './types'

// F1 data lives under /f1. These calls previously used /f1data/** and /live/**,
// which nothing serves, so they fell through to the catch-all that serves the
// launch page and came back as HTTP 200 full of marketing HTML, not an error.

export async function getNextRace(): Promise<Race | null> {
  try {
    const { data } = await apiClient.get<Race | null>('/f1/races/next')
    return data
  } catch {
    return null
  }
}

export async function getCurrentSeasonCalendar(): Promise<Calendar> {
  const { data } = await apiClient.get<Calendar>('/f1/calendar/current')
  return data
}

/** A season's calendar; no races until that season's calendar is loaded. */
export async function getSeasonCalendar(season: number): Promise<Calendar> {
  const { data } = await apiClient.get<Calendar>(`/f1/calendar/${season}`)
  return data
}

/** True once something of the weekend has locked. */
const hasLocked = (r: Race) => new Date(r.sprintLockDateTime ?? r.qualifyingDateTime ?? r.raceDateTime).getTime() <= Date.now()

/** The season to look back on: the current one, or the last one until the current one's first lock. */
export async function getPlayedCalendar(): Promise<Calendar> {
  const calendar = await getCurrentSeasonCalendar()
  if (calendar.races.some(hasLocked)) return calendar
  const last = await getSeasonCalendar(calendar.season - 1)
  return last.races.length > 0 ? last : calendar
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

export interface LiveRaceState {
  scCount: number
  vscCount: number
  fastestLapDriverCode: string | null
  fastestLapDuration: number | null
  dnfDriverCodes: string[]
}

export interface LivePositions {
  positions: LiveDriverPosition[]
  /** When the server got them from the timing feed. Missing from older servers. */
  updatedAt?: string | null
}

/** Latest positions of the running session; empty when nothing is live. Throws when the request fails. */
export async function getLivePositions(): Promise<LivePositions> {
  const { data } = await apiClient.get<LivePositions>('/f1/live/positions')
  return { positions: data.positions ?? [], updatedAt: data.updatedAt }
}

/** Throws when the request fails, so the caller can keep what it shows. */
export async function getLiveRaceState(): Promise<LiveRaceState> {
  const { data } = await apiClient.get<LiveRaceState>('/f1/live/race-state')
  return data
}

export interface DriverStandings {
  season: number
  drivers: Array<{ position: number; driverCode: string; points: number; wins: number }>
}

/** Drivers' order from stored results: this year, or last year before the first result. */
export async function getDriverStandings(): Promise<DriverStandings> {
  const { data } = await apiClient.get<DriverStandings>('/f1/standings/drivers')
  return data
}

/**
 * Drivers in championship order, so the likely picks come first (#354). Drivers
 * without a position keep the given order, after the others.
 */
export function byChampionship<T extends { code: string }>(drivers: T[], standings: DriverStandings | null): T[] {
  const place = new Map((standings?.drivers ?? []).map(d => [d.driverCode, d.position]))
  const of = (d: T) => place.get(d.code) ?? Number.MAX_SAFE_INTEGER
  return [...drivers].sort((a, b) => of(a) - of(b))
}
