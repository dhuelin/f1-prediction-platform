import apiClient from './client'

export type NameKind = 'PLAYER' | 'LEAGUE'

/** One reported name, however many players reported it (#387). */
export interface ReportedName {
  kind: NameKind
  id: string
  /** The name now; null when the league is gone. */
  name: string | null
  /** The name when it was reported. */
  reportedAs: string
  reports: number
  firstReportedAt: string
}

/** Tells support about an offensive name. Reporting it twice changes nothing. */
export async function reportName(kind: NameKind, id: string): Promise<void> {
  await apiClient.post('/leagues/names/reports', { kind, id })
}

/** Owner only, like the two below: 403 for everyone whose id is not in PITWALL_ADMINS. */
export async function getReportedNames(): Promise<ReportedName[]> {
  const { data } = await apiClient.get<ReportedName[]>('/leagues/names/reports')
  return data
}

/** Replaces the name with a neutral one and returns it. */
export async function resetName(kind: NameKind, id: string): Promise<string> {
  const { data } = await apiClient.post<{ name: string }>('/leagues/names/reports/reset', { kind, id })
  return data.name
}

export async function keepName(kind: NameKind, id: string): Promise<void> {
  await apiClient.post('/leagues/names/reports/keep', { kind, id })
}
