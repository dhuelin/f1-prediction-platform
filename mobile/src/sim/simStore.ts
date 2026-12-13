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
  /** Back to the start, when the app leaves the test site. */
  reset: () => void
}

export const useSimStore = create<SimStore>((set) => ({
  ready: false,
  version: 0,
  markReady: () => set((s) => (s.ready ? s : { ready: true })),
  bump: () => set((s) => ({ version: s.version + 1 })),
  reset: () => set({ ready: false, version: 0 }),
}))
