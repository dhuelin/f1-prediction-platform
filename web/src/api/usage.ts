import apiClient from './client'

export type UsagePlatform = 'WEB' | 'IOS' | 'ANDROID'
/** ALL counts a person once, whatever they used. A missing key means nobody. */
export type PeopleByPlatform = Partial<Record<UsagePlatform | 'ALL', number>>

export type UsageFeature =
  | 'PICKS_SAVED'
  | 'BETS_SAVED'
  | 'SEASON_PICKS_SAVED'
  | 'LIVE_FOLLOWED'
  | 'LEAGUE_PICKS_VIEWED'
  | 'LEAGUE_CREATED'
  | 'LEAGUE_JOINED'

export type SignUpSource =
  | 'INVITE' | 'SITE' | 'REDDIT' | 'DISCORD' | 'INSTAGRAM' | 'TIKTOK' | 'YOUTUBE' | 'X' | 'OTHER'

/** How far new accounts got (#393); inLeague leaves out the global league, predictedMore is two races or more. */
export interface Funnel { signUps: number; predicted: number; inLeague: number; predictedMore: number }

/** GET /analytics/usage (#351). Days are UTC dates, "2027-03-14". */
export interface UsageReport {
  accounts: number
  trackedSince: string | null
  activeLast7Days: PeopleByPlatform
  activeLast28Days: PeopleByPlatform
  days: { day: string; signUps: number; active: PeopleByPlatform }[]
  features: { metric: UsageFeature; uses: PeopleByPlatform }[]
  /** `returned`: active again in week 1 to 4 after signing up; null = not known (yet). */
  cohorts: { week: string; signUps: number; returned: (number | null)[] }[]
  funnel: { week: string; funnel: Funnel }[]
  /** The same accounts by where they came from, null where that isn't known. */
  sources: { source: SignUpSource | null; funnel: Funnel }[]
}

/** Owner only: 403 for everyone whose id is not in PITWALL_ADMINS. */
export async function getUsage(days: number): Promise<UsageReport> {
  const { data } = await apiClient.get<UsageReport>('/analytics/usage', { params: { days } })
  return data
}
