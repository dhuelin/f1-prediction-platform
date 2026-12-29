import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios'
import * as SecureStore from 'expo-secure-store'
import type { RefreshTokenResponse } from './types'
import { apiBaseUrl } from '@/lib/server'
import { recordRequests } from '@/debug/log'

export const ACCESS_TOKEN_KEY = 'pitwall_guru_access_token'
export const REFRESH_TOKEN_KEY = 'pitwall_guru_refresh_token'
/** Who is signed in, for a start without a connection. */
export const USER_KEY = 'pitwall_guru_user'

/** Moves a session saved under the names used before #454, so nobody is signed out by the rename.
    The access token goes last: a start looks for it first, so a move that stopped halfway is finished later. */
export async function moveOldSession() {
  for (const [old, key] of [['f1_refresh_token', REFRESH_TOKEN_KEY], ['f1_user', USER_KEY], ['f1_access_token', ACCESS_TOKEN_KEY]]) {
    const saved = await SecureStore.getItemAsync(old)
    if (saved === null) continue
    if ((await SecureStore.getItemAsync(key)) === null) await SecureStore.setItemAsync(key, saved)
    await SecureStore.deleteItemAsync(old)
  }
}

export const apiClient = axios.create({
  baseURL: apiBaseUrl(),
  headers: { 'Content-Type': 'application/json' },
  timeout: 15_000,
})

// Debug mode's activity log. Before the interceptors below, so it sees the 401
// that starts a token refresh; the refresh itself goes through plain axios.
recordRequests(apiClient)
recordRequests(axios)

apiClient.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
  // The server can be switched at run time (lib/server.ts).
  config.baseURL = apiBaseUrl()
  const token = await SecureStore.getItemAsync(ACCESS_TOKEN_KEY)
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

let refreshing: Promise<string> | null = null

/** Signed out, or signed in again, while a refresh was under way: its answer belongs to nobody. */
class SessionChanged extends Error {}

async function refreshAccessToken(): Promise<string> {
  const api = apiBaseUrl()
  const sent = await SecureStore.getItemAsync(REFRESH_TOKEN_KEY)
  const unchanged = async () => (await SecureStore.getItemAsync(REFRESH_TOKEN_KEY)) === sent
  const { data } = await axios.post<RefreshTokenResponse>(
    `${api}/auth/refresh`,
    { refreshToken: sent },
    { timeout: 15_000 },
  ).catch(async (err: unknown) => {
    throw (await unchanged()) ? err : new SessionChanged()
  })
  if (!(await unchanged())) {
    axios.post(`${api}/auth/logout`, { refreshToken: data.refreshToken }).catch(() => {})
    throw new SessionChanged()
  }
  await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, data.accessToken)
  await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, data.refreshToken)
  return data.accessToken
}

/** The server refused the refresh token. Anything else (offline, 502, 429) says nothing about the session. */
function sessionEnded(refreshError: unknown): boolean {
  const status = axios.isAxiosError(refreshError) ? refreshError.response?.status : undefined
  return status === 401 || status === 403
}

async function clearAuth() {
  await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY)
  await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY)
  await SecureStore.deleteItemAsync(USER_KEY)
  // Leave the signed-in screens too (e.g. the account was deleted on another
  // device). Set state directly: the store's clearAuth would call the API
  // again to unregister push and land back here. Lazy import: the store
  // imports this module.
  const { useAuthStore } = await import('@/store/authStore')
  useAuthStore.setState({ user: null, accessToken: null })
}

apiClient.interceptors.response.use(
  r => r,
  async (error: AxiosError) => {
    const req = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined

    // Guard: network-level errors may have no config
    if (!req) return Promise.reject(error)

    const isAuthEndpoint = req.url?.match(/\/auth\/(login|register|refresh)/)

    if (error.response?.status === 401 && !req._retry && !isAuthEndpoint) {
      req._retry = true

      // The request interceptor puts the stored token on every retry.
      const stored = await SecureStore.getItemAsync(ACCESS_TOKEN_KEY)
      const alreadyRefreshed = stored && req.headers.Authorization !== `Bearer ${stored}`
      if (!alreadyRefreshed) {
        if (!(await SecureStore.getItemAsync(REFRESH_TOKEN_KEY))) {
          await clearAuth()
          return Promise.reject(error)
        }
        try {
          refreshing ??= refreshAccessToken().finally(() => { refreshing = null })
          await refreshing
        } catch (refreshError) {
          if (sessionEnded(refreshError)) await clearAuth()
          return Promise.reject(refreshError)
        }
      }
      return apiClient(req)
    }

    return Promise.reject(error)
  },
)

export default apiClient
