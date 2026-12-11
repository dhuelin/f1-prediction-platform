import { apiClient } from './client'

export type SimMilestoneWhat = 'started' | 'closed' | 'results' | 'amended' | string

export interface SimState {
  now: string
  season: number
  next: {
    at: string
    raceId: string
    raceName: string
    session: 'QUALIFYING' | 'RACE' | 'SPRINT' | 'SPRINT_SHOOTOUT'
    what: SimMilestoneWhat
  } | null
  autoAdvanceSeconds: number
  remainingMilestones: number
}

/** Season simulation controls; the backend only has them in its sim profile (test site). */
export const simApi = {
  state: () => apiClient.get<SimState>('/sim/state').then((r) => r.data),
  advance: () => apiClient.post<SimState>('/sim/advance').then((r) => r.data),
  auto: (seconds: number) =>
    apiClient.post<SimState>('/sim/auto', null, { params: { seconds } }).then((r) => r.data),
}

/** Built for the test site (VITE_SIM=true); the production build never calls /sim. */
export const SIM_ENABLED = import.meta.env.VITE_SIM === 'true'
