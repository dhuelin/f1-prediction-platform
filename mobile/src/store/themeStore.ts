import { create } from 'zustand'
import { Appearance } from 'react-native'
import * as SecureStore from 'expo-secure-store'

/** What the user picked in Profile: follow the phone, or always light or dark. */
export type ThemePreference = 'system' | 'light' | 'dark'

const KEY = 'theme_preference'

/**
 * The choice also goes to the system, so native parts (tab bar, headers,
 * sheets, alerts, keyboard, share sheet) match the app. useColorScheme()
 * then reports the override, which useTheme reads.
 */
function applyToSystem(p: ThemePreference) {
  Appearance.setColorScheme(p === 'system' ? 'unspecified' : p)
}

interface ThemeState {
  preference: ThemePreference
  setPreference: (p: ThemePreference) => void
  /** Reads the saved choice; until then the app follows the system. */
  load: () => Promise<void>
}

export const useThemeStore = create<ThemeState>((set) => ({
  preference: 'system',
  setPreference: (preference) => {
    set({ preference })
    applyToSystem(preference)
    SecureStore.setItemAsync(KEY, preference).catch(() => { /* the choice still applies this session */ })
  },
  load: async () => {
    try {
      const saved = await SecureStore.getItemAsync(KEY)
      if (saved === 'light' || saved === 'dark' || saved === 'system') {
        set({ preference: saved })
        applyToSystem(saved)
      }
    } catch { /* keep following the system */ }
  },
}))
