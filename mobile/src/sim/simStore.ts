import { create } from 'zustand'

/**
 * `ready` once the app's clock follows the simulated one; `version` is bumped
 * whenever the simulated clock moves, so the screens remount and reload.
 */
interface SimStore {
  ready: boolean
  version: number
  markReady: () => void
  bump: () => void
}

export const useSimStore = create<SimStore>((set) => ({
  ready: false,
  version: 0,
  markReady: () => set((s) => (s.ready ? s : { ready: true })),
  bump: () => set((s) => ({ version: s.version + 1 })),
}))
