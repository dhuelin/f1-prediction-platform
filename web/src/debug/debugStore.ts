import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface DebugState {
  /** Debug mode is on: the version line links to /debug, and the log survives a reload. */
  enabled: boolean
  setEnabled: (enabled: boolean) => void
}

export const useDebugStore = create<DebugState>()(
  persist(
    (set) => ({
      enabled: false,
      setEnabled: (enabled) => set({ enabled }),
    }),
    { name: 'pitwall_debug' },
  ),
)
