import { create } from 'zustand'
import * as SecureStore from 'expo-secure-store'
import { ACCESS_TOKEN_KEY, REFRESH_TOKEN_KEY } from '@/api/client'
import type { User } from '@/api/types'

interface AuthState {
  user: User | null
  accessToken: string | null
  isLoading: boolean
  /**
   * Persist the tokens and load the profile.
   *
   * The API's auth responses carry tokens only — there is no nested `user` — so
   * the profile is fetched with the token we just stored. Callers previously
   * passed `resp.user`, which was always undefined.
   */
  signIn: (accessToken: string, refreshToken: string) => Promise<void>
  clearAuth: () => Promise<void>
  setUser: (user: User) => void
  loadFromStorage: () => Promise<void>
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  isLoading: true,

  signIn: async (accessToken, refreshToken) => {
    await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, accessToken)
    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken)
    const { getMe } = await import('@/api/auth')
    const user = await getMe()
    set({ user, accessToken })
    // Register for push after login — non-blocking; imported lazily to avoid circular dep
    import('@/notifications/push').then(m => m.registerForPushNotifications()).catch(console.warn)
  },

  clearAuth: async () => {
    if (useAuthStore.getState().accessToken) {
      const { unregisterPushNotifications } = await import('@/notifications/push')
      await unregisterPushNotifications()
    }
    await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY)
    await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY)
    set({ user: null, accessToken: null })
  },

  setUser: (user) => set({ user }),

  loadFromStorage: async () => {
    const token = await SecureStore.getItemAsync(ACCESS_TOKEN_KEY)
    if (token) {
      try {
        const { getMe } = await import('@/api/auth')
        const user = await getMe()
        set({ accessToken: token, user, isLoading: false })
        // Re-register on every start: the token may have rotated while the app was closed.
        import('@/notifications/push').then(m => m.registerForPushNotifications()).catch(console.warn)
      } catch {
        await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY)
        await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY)
        set({ accessToken: null, user: null, isLoading: false })
      }
    } else {
      set({ accessToken: null, isLoading: false })
    }
  },
}))
