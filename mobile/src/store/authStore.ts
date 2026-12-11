import { create } from 'zustand'
import * as SecureStore from 'expo-secure-store'
import { ACCESS_TOKEN_KEY, REFRESH_TOKEN_KEY } from '@/api/client'
import type { User } from '@/api/types'

interface AuthState {
  user: User | null
  accessToken: string | null
  isLoading: boolean
  /** Set when the user just deleted their account; the sign-in screen shows it once. */
  accountDeleted: boolean
  /**
   * Persist the tokens and load the profile.
   *
   * The API's auth responses carry tokens only — there is no nested `user` — so
   * the profile is fetched with the token we just stored. Callers previously
   * passed `resp.user`, which was always undefined.
   */
  signIn: (accessToken: string, refreshToken: string) => Promise<void>
  /**
   * Sign out locally. With accountDeleted the server already removed the
   * account and its push devices, so there is nothing to unregister.
   */
  clearAuth: (options?: { accountDeleted?: boolean }) => Promise<void>
  dismissAccountDeleted: () => void
  setUser: (user: User) => void
  loadFromStorage: () => Promise<void>
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  isLoading: true,
  accountDeleted: false,

  signIn: async (accessToken, refreshToken) => {
    await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, accessToken)
    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken)
    const { getMe } = await import('@/api/auth')
    const user = await getMe()
    set({ user, accessToken, accountDeleted: false })
    // Register for push after login — non-blocking; imported lazily to avoid circular dep
    import('@/notifications/push').then(m => m.registerForPushNotifications()).catch(console.warn)
  },

  clearAuth: async (options) => {
    const accountDeleted = options?.accountDeleted ?? false
    if (!accountDeleted && useAuthStore.getState().accessToken) {
      // Bounded: getDevicePushTokenAsync can stall (simulator, APNs hiccup),
      // and sign-out must never hang on it.
      // The abort stops a late request from going out with the next user's token.
      const { unregisterPushNotifications } = await import('@/notifications/push')
      const abort = new AbortController()
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        await Promise.race([
          unregisterPushNotifications(abort.signal),
          new Promise<void>(resolve => { timer = setTimeout(resolve, 3000) }),
        ])
      } finally {
        clearTimeout(timer)
        abort.abort()
      }
    }
    await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY)
    await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY)
    set({ user: null, accessToken: null, accountDeleted })
  },

  dismissAccountDeleted: () => set({ accountDeleted: false }),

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
