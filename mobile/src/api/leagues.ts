import apiClient from './client'
import type { CreateLeagueRequest, League, LeagueMember, LeagueScoringConfig, Standing, UpdateScoringConfigRequest, LeaguePicks, SessionType } from './types'

export async function getMyLeagues(): Promise<League[]> {
  const { data } = await apiClient.get<League[]>('/leagues/mine')
  return data
}

/** Public leagues available to browse. */
export async function getPublicLeagues(): Promise<League[]> {
  const { data } = await apiClient.get<League[]>('/leagues')
  return data
}

export async function getLeague(leagueId: string): Promise<League> {
  const { data } = await apiClient.get<League>(`/leagues/${leagueId}`)
  return data
}

export async function createLeague(req: CreateLeagueRequest): Promise<League> {
  const { data } = await apiClient.post<League>('/leagues', req)
  return data
}

/** Join using only an invite code — the server resolves which league owns it. */
export async function joinLeague(inviteCode: string): Promise<League> {
  const { data } = await apiClient.post<League>('/leagues/join', { inviteCode })
  return data
}

/** What an invite link (/join/<key>) points at; works for private codes and public league ids. */
export interface InvitePreview {
  leagueId: string
  name: string
  visibility: 'PUBLIC' | 'PRIVATE'
  memberCount: number
}

export async function previewInvite(key: string): Promise<InvitePreview> {
  const { data } = await apiClient.get<InvitePreview>(`/invites/${encodeURIComponent(key)}`)
  return data
}

/** Join a league already known by id. Private leagues still require the code. */
export async function joinLeagueById(leagueId: string, inviteCode: string | null): Promise<League> {
  const { data } = await apiClient.post<League>(`/leagues/${leagueId}/join`, { inviteCode })
  return data
}

export async function getMembers(leagueId: string): Promise<LeagueMember[]> {
  const { data } = await apiClient.get<LeagueMember[]>(`/leagues/${leagueId}/members`)
  return data
}

export async function getConfig(leagueId: string): Promise<LeagueScoringConfig> {
  const { data } = await apiClient.get<LeagueScoringConfig>(`/leagues/${leagueId}/config`)
  return data
}

/** Standings live on the scoring service and come back as a flat array. */
export async function getStandings(leagueId: string): Promise<Standing[]> {
  const { data } = await apiClient.get<Standing[]>(`/scores/leagues/${leagueId}/standings`)
  return data
}

export async function leaveLeague(leagueId: string): Promise<void> {
  await apiClient.post(`/leagues/${leagueId}/leave`)
}

export async function removeMember(leagueId: string, userId: string): Promise<void> {
  await apiClient.delete(`/leagues/${leagueId}/members/${userId}`)
}

/** Hands the league over: the caller becomes a regular member. */
export async function transferAdmin(leagueId: string, newAdminId: string): Promise<void> {
  await apiClient.post(`/leagues/${leagueId}/admin/transfer/${newAdminId}`)
}

/**
 * Change a league's scoring rules (admin only). They apply from race round
 * `nextRace` on, so races already run keep the rules they were scored with.
 * A second change before the same race replaces the first.
 */
export async function updateConfig(
  leagueId: string,
  nextRace: number,
  payload: UpdateScoringConfigRequest,
): Promise<LeagueScoringConfig> {
  const { data } = await apiClient.put<LeagueScoringConfig>(
    `/leagues/${leagueId}/config`,
    payload,
    { params: { nextRace } },
  )
  return data
}

/**
 * Members' picks for a race session once it has locked (#215). Before the lock
 * the API answers 403 with code NOT_LOCKED.
 */
export async function getLeaguePicks(leagueId: string, raceId: string, session: SessionType = 'RACE'): Promise<LeaguePicks> {
  const { data } = await apiClient.get<LeaguePicks>(`/leagues/${leagueId}/races/${raceId}/picks`, { params: { session } })
  return data
}
