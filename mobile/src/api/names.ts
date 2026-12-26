import apiClient from './client'

export type NameKind = 'PLAYER' | 'LEAGUE'

/** Tells support about an offensive player or league name (#387). Reporting it twice changes nothing. */
export async function reportName(kind: NameKind, id: string): Promise<void> {
  await apiClient.post('/leagues/names/reports', { kind, id })
}
