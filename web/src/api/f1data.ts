import apiClient from './client'
import type { Calendar, Driver, DriverStandings, Race, RaceResult } from './types'

export async function getCalendar(): Promise<Calendar> {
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
  const calendar = await getCalendar()
  if (calendar.races.some(hasLocked)) return calendar
  const last = await getSeasonCalendar(calendar.season - 1)
  return last.races.length > 0 ? last : calendar
}

/** Races still to finish, soonest first: the calendar's, or next season's once it has none left. */
export async function getRacesAhead(calendar: Calendar): Promise<Race[]> {
  const ahead = (c: Calendar) => c.races
    .filter((r) => r.status === 'upcoming' || r.status === 'live')
    .sort((a, b) => new Date(a.raceDateTime).getTime() - new Date(b.raceDateTime).getTime())
  const races = ahead(calendar)
  return races.length > 0 ? races : ahead(await getSeasonCalendar(calendar.season + 1))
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
export async function getLivePositions(): Promise<{ positions: LiveDriverPosition[]; updatedAt: string | null }> {
  const { data } = await apiClient.get<{ positions: LiveDriverPosition[]; updatedAt?: string | null }>('/f1/live/positions')
  return { positions: data.positions ?? [], updatedAt: data.updatedAt ?? null }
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

/** A grid is 22 cars; a list longer than this also holds reserve and test drivers. */
const MOST_RACE_DRIVERS = 24

/**
 * Codes of the drivers to show first: those with a race in the championship, and those of a
 * newer season, who may be its rookies. Null when the list needs no split: it is a plain
 * grid, or too few of it raced to tell.
 */
export function mainDrivers(drivers: { code: string; season: number }[], standings: DriverStandings | null): Set<string> | null {
  if (drivers.length <= MOST_RACE_DRIVERS) return null
  const raced = new Set((standings?.drivers ?? []).map((d) => d.driverCode))
  const main = drivers.filter((d) => raced.has(d.code) || d.season > (standings?.season ?? 0)).map((d) => d.code)
  return main.length >= 20 && main.length < drivers.length ? new Set(main) : null
}
