import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios'
import type { RefreshTokenResponse } from './types'
import { recordRequests } from '@/debug/log'

const ACCESS_TOKEN_KEY = 'pitwall_guru_access_token'
const REFRESH_TOKEN_KEY = 'pitwall_guru_refresh_token'
/** Where the auth store keeps who is signed in. */
const AUTH_STATE_KEY = 'pitwall_guru_auth'

/** Moves a session saved under the names used before #454, so nobody is signed out by the rename. */
function moveOldSession() {
  for (const [old, key] of [['f1_access_token', ACCESS_TOKEN_KEY], ['f1_refresh_token', REFRESH_TOKEN_KEY], ['f1_auth', AUTH_STATE_KEY]]) {
    const saved = localStorage.getItem(old)
    if (saved === null) continue
    if (localStorage.getItem(key) === null) localStorage.setItem(key, saved)
    localStorage.removeItem(old)
  }
}
// While this module loads: the auth store reads the session as soon as it is created.
try { moveOldSession() } catch { /* storage is blocked or full: the old session stays where it is */ }

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080',
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 15_000,
})

// Debug mode's activity log. Before the interceptors below, so it sees the 401
// that starts a token refresh; the refresh itself goes through plain axios.
recordRequests(apiClient)
recordRequests(axios)

// ---------------------------------------------------------------
// Request interceptor — attach Bearer token
// ---------------------------------------------------------------
apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = localStorage.getItem(ACCESS_TOKEN_KEY)
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// Another tab signed out: this one has no session either.
window.addEventListener('storage', (e) => {
  if (e.key === REFRESH_TOKEN_KEY && e.newValue === null && localStorage.getItem(AUTH_STATE_KEY)?.includes('"isAuthenticated":true')) {
    localStorage.removeItem(AUTH_STATE_KEY)
    window.location.replace('/login')
  }
})

// ---------------------------------------------------------------
// Response interceptor — handle 401 with token refresh
// ---------------------------------------------------------------
let refreshing: Promise<string> | null = null

/** Signed out, or signed in again, while a refresh was under way: its answer belongs to nobody. */
class SessionChanged extends Error {}

async function refreshAccessToken(): Promise<string> {
  const sent = localStorage.getItem(REFRESH_TOKEN_KEY)
  const api = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080'
  const { data } = await axios.post<RefreshTokenResponse>(
    `${api}/auth/refresh`,
    { refreshToken: sent },
    { timeout: 15_000 },
  ).catch((err: unknown) => {
    throw localStorage.getItem(REFRESH_TOKEN_KEY) === sent ? err : new SessionChanged()
  })
  if (localStorage.getItem(REFRESH_TOKEN_KEY) !== sent) {
    axios.post(`${api}/auth/logout`, { refreshToken: data.refreshToken }).catch(() => {})
    throw new SessionChanged()
  }
  localStorage.setItem(ACCESS_TOKEN_KEY, data.accessToken)
  localStorage.setItem(REFRESH_TOKEN_KEY, data.refreshToken)
  return data.accessToken
}

/** The server refused the refresh token. Anything else (offline, 502, 429) says nothing about the session. */
function sessionEnded(refreshError: unknown): boolean {
  const status = axios.isAxiosError(refreshError) ? refreshError.response?.status : undefined
  return status === 401 || status === 403
}

function clearAuth() {
  localStorage.removeItem(ACCESS_TOKEN_KEY)
  localStorage.removeItem(REFRESH_TOKEN_KEY)
  localStorage.removeItem(AUTH_STATE_KEY)
}

function redirectToLogin() {
  // Use location.replace so the current page isn't added to history. Keep the
  // page the session expired on (e.g. an invite link) so sign-in returns there.
  const here = window.location.pathname
  const next = here !== '/' && here !== '/login' ? `&next=${encodeURIComponent(here)}` : ''
  window.location.replace(`/login?expired=1${next}`)
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & {
      _retry?: boolean
    }

    // Only attempt refresh on 401 and not on the refresh endpoint itself
    // Only a request that carried a session can have an expired session. Logged-out
    // calls (login, reset-password with a stale link, verify-email…) must surface their
    // own 401 instead of bouncing the user to the login page.
    const hadSession = Boolean(originalRequest.headers?.Authorization)
    const isAuthEndpoint =
      !hadSession ||
      originalRequest.url?.includes('/auth/login') ||
      originalRequest.url?.includes('/auth/register') ||
      originalRequest.url?.includes('/auth/refresh') ||
      originalRequest.url?.includes('/auth/forgot-password') ||
      originalRequest.url?.includes('/auth/reset-password') ||
      originalRequest.url?.includes('/auth/verify-email')

    if (error.response?.status === 401 && !originalRequest._retry && !isAuthEndpoint) {
      originalRequest._retry = true

      const stored = localStorage.getItem(ACCESS_TOKEN_KEY)
      let token: string
      if (stored && originalRequest.headers.Authorization !== `Bearer ${stored}`) {
        token = stored // refreshed while this request was under way, here or in another tab
      } else if (!localStorage.getItem(REFRESH_TOKEN_KEY)) {
        clearAuth()
        redirectToLogin()
        return Promise.reject(error)
      } else {
        try {
          refreshing ??= refreshAccessToken().finally(() => { refreshing = null })
          token = await refreshing
        } catch (refreshError) {
          if (!sessionEnded(refreshError)) return Promise.reject(refreshError)
          clearAuth()
          redirectToLogin()
          return Promise.reject(error)
        }
      }

      originalRequest.headers.Authorization = `Bearer ${token}`
      return apiClient(originalRequest)
    }

    return Promise.reject(error)
  },
)

export { ACCESS_TOKEN_KEY, REFRESH_TOKEN_KEY, AUTH_STATE_KEY }
export default apiClient
