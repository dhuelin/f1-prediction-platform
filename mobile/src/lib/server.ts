import * as SecureStore from 'expo-secure-store'
import { create } from 'zustand'
import { resetClock } from '@/sim/clock'
import { useSimStore } from '@/sim/simStore'

/**
 * Which backend the app talks to. Normally the one the build was made for
 * (EXPO_PUBLIC_API_BASE_URL, production in TestFlight and the stores). The
 * owner can switch a build to the season-simulation test site
 * (test.pitwall.guru, docs/SIMULATION.md) in debug mode (seven taps on
 * the version line); a local `expo start` with EXPO_PUBLIC_API_BASE_URL set to
 * the test site gets the same behaviour.
 */
export const TEST_SERVER = 'https://test.pitwall.guru'
const BUILD_API = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://localhost:8080'
const BUILD_WEB = process.env.EXPO_PUBLIC_WEB_APP_URL ?? 'https://app.pitwall.guru'
/**
 * Store builds have no server switch (#388): App Store guideline 2.3.1 forbids hidden
 * features, and a player could end up on the wrong server. The release workflows set
 * this for every build that isn't made from a version tag.
 */
export const CAN_SWITCH_SERVER = __DEV__ || process.env.EXPO_PUBLIC_INTERNAL_BUILD === '1'
const KEY = 'pitwall_server'

export type ServerChoice = 'build' | 'test'

interface ServerState {
  choice: ServerChoice
  /** Reads the saved choice; call before anything signs in or calls the API. */
  load: () => Promise<void>
  /** Saves the choice. Sign out first: tokens belong to one server. */
  setChoice: (choice: ServerChoice) => Promise<void>
}

export const useServerStore = create<ServerState>((set) => ({
  choice: 'build',
  load: async () => {
    const saved = await SecureStore.getItemAsync(KEY).catch(() => null)
    // A tester who updates to the store build is back on the real server.
    set({ choice: CAN_SWITCH_SERVER && saved === 'test' ? 'test' : 'build' })
  },
  setChoice: async (choice) => {
    if (choice === 'test') await SecureStore.setItemAsync(KEY, 'test')
    else await SecureStore.deleteItemAsync(KEY)
    // Nothing of the simulation may stay behind: real clock, deep links, fresh navigation.
    resetClock()
    useSimStore.getState().reset()
    set({ choice })
  },
}))

/** The saved choice, for code that runs before `load()`. */
export function savedServerIsTest(): boolean {
  try {
    return SecureStore.getItem(KEY) === 'test'
  } catch {
    return false
  }
}

export function apiBaseUrl(): string {
  return useServerStore.getState().choice === 'test' ? TEST_SERVER : BUILD_API
}

/** Where invite links point: the test site serves its own web app. */
export function webAppUrl(): string {
  return apiBaseUrl() === TEST_SERVER ? TEST_SERVER : BUILD_WEB
}

/** True when the app talks to the season simulation: shows the simulation bar. */
export function useIsTestSeason(): boolean {
  const choice = useServerStore((s) => s.choice)
  return choice === 'test' || BUILD_API === TEST_SERVER
}
