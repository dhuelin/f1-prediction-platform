import { create } from 'zustand'
import * as SecureStore from 'expo-secure-store'

const KEY = 'debug_mode'

interface DebugState {
  /** Debug mode is on: Profile and the sign-in screen link to its page. */
  enabled: boolean
  load: () => Promise<void>
  setEnabled: (enabled: boolean) => void
}

export const useDebugStore = create<DebugState>((set) => ({
  enabled: false,
  load: async () => {
    const saved = await SecureStore.getItemAsync(KEY).catch(() => null)
    set({ enabled: saved === 'on' })
  },
  setEnabled: (enabled) => {
    set({ enabled })
    const saved = enabled ? SecureStore.setItemAsync(KEY, 'on') : SecureStore.deleteItemAsync(KEY)
    saved.catch(() => { /* the choice still applies this session */ })
  },
}))
