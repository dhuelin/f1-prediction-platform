import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { User } from '@/api/types'
import * as authApi from '@/api/auth'
import { AUTH_STATE_KEY, REFRESH_TOKEN_KEY } from '@/api/client'
import { errorMessage } from '@/lib/errors'

interface AuthState {
  user: User | null
  isAuthenticated: boolean
  isLoading: boolean
  error: string | null
}

interface AuthActions {
  login: (email: string, password: string) => Promise<void>
  register: (email: string, password: string, displayName: string) => Promise<void>
  logout: () => Promise<void>
  setUser: (user: User | null) => void
  clearError: () => void
}

type AuthStore = AuthState & AuthActions

export const useAuthStore = create<AuthStore>()(
  persist(
    (set) => ({
      // State
      user: null,
      isAuthenticated: false,
      isLoading: false,
      error: null,

      // Actions
      login: async (email, password) => {
        set({ isLoading: true, error: null })
        try {
          const response = await authApi.login(email, password)
          set({ user: response.user, isAuthenticated: true, isLoading: false })
        } catch (err: unknown) {
          const message = errorMessage(err, { 401: 'Email or password is incorrect.' })
          set({ isLoading: false, error: message, isAuthenticated: false, user: null })
          throw err
        }
      },

      register: async (email, password, displayName) => {
        set({ isLoading: true, error: null })
        try {
          const response = await authApi.register(email, password, displayName)
          set({ user: response.user, isAuthenticated: true, isLoading: false })
        } catch (err: unknown) {
          const message = errorMessage(err)
          set({ isLoading: false, error: message, isAuthenticated: false, user: null })
          throw err
        }
      },

      logout: async () => {
        set({ isLoading: true })
        try {
          await authApi.logout()
        } finally {
          set({ user: null, isAuthenticated: false, isLoading: false, error: null })
        }
      },

      setUser: (user) => {
        set({ user, isAuthenticated: user !== null })
      },

      clearError: () => set({ error: null }),
    }),
    {
      name: AUTH_STATE_KEY,
      // Only persist user identity — tokens live in localStorage directly
      partialize: (state) => ({
        user: state.user,
        isAuthenticated: state.isAuthenticated,
      }),
      // Someone without a session is signed out, whatever was saved.
      merge: (saved, current) =>
        localStorage.getItem(REFRESH_TOKEN_KEY) ? { ...current, ...(saved as Partial<AuthStore>) } : current,
    },
  ),
)
