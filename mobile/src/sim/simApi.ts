import apiClient from '@/api/client'

export interface SimState {
  now: string
  season: number
  next: {
    at: string
    raceId: string
    raceName: string
    session: 'QUALIFYING' | 'RACE' | 'SPRINT' | 'SPRINT_SHOOTOUT'
    what: string
  } | null
  autoAdvanceSeconds: number
  remainingMilestones: number
}

/** Season simulation controls; only the test site's backend has them. */
export const simApi = {
  state: () => apiClient.get<SimState>('/sim/state').then((r) => r.data),
  advance: () => apiClient.post<SimState>('/sim/advance').then((r) => r.data),
  auto: (seconds: number) =>
    apiClient.post<SimState>('/sim/auto', null, { params: { seconds } }).then((r) => r.data),
}
