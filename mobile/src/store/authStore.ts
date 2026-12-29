import axios from 'axios'
import { create } from 'zustand'
import * as SecureStore from 'expo-secure-store'
import { ACCESS_TOKEN_KEY, moveOldSession, REFRESH_TOKEN_KEY, USER_KEY } from '@/api/client'
import { apiBaseUrl } from '@/lib/server'
import { usePendingInvite } from '@/lib/pendingInvite'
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

function rememberUser(user: User) {
  SecureStore.setItemAsync(USER_KEY, JSON.stringify(user)).catch(() => {})
}

async function rememberedUser(): Promise<User | null> {
  try {
    const saved = await SecureStore.getItemAsync(USER_KEY)
    return saved ? (JSON.parse(saved) as User) : null
  } catch {
    return null
  }
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  isLoading: true,
  accountDeleted: false,

  signIn: async (accessToken, refreshToken) => {
    await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, accessToken)
    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken)
    const { getMe, reportInvited } = await import('@/api/auth')
    const user = await getMe()
    if (usePendingInvite.getState().code) reportInvited()
    rememberUser(user)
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
    const refreshToken = await SecureStore.getItemAsync(REFRESH_TOKEN_KEY)
    if (refreshToken && !accountDeleted) {
      // End the session on the server too; signing out doesn't wait for it or need it.
      // Addressed now: the server can be switched right after this.
      axios.post(`${apiBaseUrl()}/auth/logout`, { refreshToken }, { timeout: 10_000 }).catch(() => {})
    }
    await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY)
    await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY)
    await SecureStore.deleteItemAsync(USER_KEY)
    set({ user: null, accessToken: null, accountDeleted })
  },

  dismissAccountDeleted: () => set({ accountDeleted: false }),

  setUser: (user) => {
    rememberUser(user)
    set({ user })
  },

  loadFromStorage: async () => {
    await moveOldSession().catch(console.warn) // tried again at the next start
    const token = await SecureStore.getItemAsync(ACCESS_TOKEN_KEY)
    if (token) {
      try {
        const { getMe } = await import('@/api/auth')
        const user = await getMe()
        rememberUser(user)
        // A start can take a token refresh: keep the one stored now.
        set({ accessToken: (await SecureStore.getItemAsync(ACCESS_TOKEN_KEY)) ?? token, user, isLoading: false })
        // Re-register on every start: the token may have rotated while the app was closed.
        import('@/notifications/push').then(m => m.registerForPushNotifications()).catch(console.warn)
      } catch {
        // The API client has already removed a session the server refused. A session
        // that is still here only couldn't be checked: start with what is known, and
        // the screens show that they can't load.
        const stored = await SecureStore.getItemAsync(REFRESH_TOKEN_KEY)
        const known = stored ? await rememberedUser() : null
        // Asking for a name (#380) needs the server too; it waits for the next start.
        const user = known && { ...known, usernameChosen: undefined }
        set({ accessToken: user ? token : null, user, isLoading: false })
      }
    } else {
      set({ accessToken: null, isLoading: false })
    }
  },
}))
