import { create } from 'zustand'

/** Bumped whenever the simulated clock moves, so the page remounts and reloads its data. */
interface SimStore {
  version: number
  bump: () => void
}

export const useSimStore = create<SimStore>((set) => ({
  version: 0,
  bump: () => set((s) => ({ version: s.version + 1 })),
}))
