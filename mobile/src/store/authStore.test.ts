import axios, { AxiosError, type AxiosAdapter, type AxiosResponse } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const storage = new Map<string, string>()
vi.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => storage.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void storage.set(k, v),
  deleteItemAsync: async (k: string) => void storage.delete(k),
}))
vi.mock('@/debug/log', () => ({ recordRequests: () => {} }))
vi.mock('@/lib/server', () => ({ apiBaseUrl: () => 'http://api' }))
vi.mock('@/notifications/push', () => ({ registerForPushNotifications: async () => {} }))

const { apiClient } = await import('@/api/client')
const { useAuthStore } = await import('./authStore')

let refresh: number | 'offline'
let loggedOut: string | undefined
const profile = { id: 'u1', email: 'a@example.com', username: 'anna', emailVerified: true, createdAt: '' }

const server: AxiosAdapter = async (config) => {
  const answer = (status: number, data: unknown): AxiosResponse => {
    const response = { status, data, statusText: '', headers: {}, config }
    if (status >= 400) throw new AxiosError('failed', undefined, config, null, response)
    return response
  }
  if (refresh === 'offline') throw new AxiosError('Network Error', 'ERR_NETWORK', config)
  if (config.url?.endsWith('/auth/logout')) {
    loggedOut = JSON.parse(config.data as string).refreshToken
    return answer(204, null)
  }
  if (config.url?.endsWith('/auth/refresh')) return answer(refresh, { accessToken: 'new', refreshToken: 'new-refresh' })
  return answer(config.headers?.Authorization === 'Bearer new' ? 200 : 401, profile)
}

beforeEach(() => {
  storage.clear()
  storage.set('pitwall_guru_access_token', 'old')
  storage.set('pitwall_guru_refresh_token', 'old-refresh')
  storage.set('pitwall_guru_user', JSON.stringify({ id: 'u1', email: 'a@example.com', username: 'anna' }))
  useAuthStore.setState({ user: null, accessToken: null, isLoading: true })
  axios.defaults.adapter = server
  apiClient.defaults.adapter = server
})

describe('starting the app with an expired access token', () => {
  it('refreshes it and signs in', async () => {
    refresh = 200
    await useAuthStore.getState().loadFromStorage()
    expect(useAuthStore.getState()).toMatchObject({ accessToken: 'new', isLoading: false, user: { id: 'u1' } })
  })

  it.each([502, 'offline'] as const)('stays signed in when the server answers %s', async (failure) => {
    refresh = failure
    await useAuthStore.getState().loadFromStorage()
    expect(useAuthStore.getState()).toMatchObject({ isLoading: false, user: { id: 'u1' } })
    expect(useAuthStore.getState().accessToken).not.toBeNull()
    expect(storage.get('pitwall_guru_refresh_token')).toBe('old-refresh')
  })

  it('signs out when the server refuses the session', async () => {
    refresh = 401
    await useAuthStore.getState().loadFromStorage()
    expect(useAuthStore.getState()).toMatchObject({ accessToken: null, user: null, isLoading: false })
    expect([...storage.keys()]).toEqual([])
  })
})

it.each([200, 'offline'] as const)('keeps a session saved under the old names (server: %s)', async (answer) => {
  const saved = [...storage]
  storage.clear()
  for (const [key, value] of saved) storage.set(key.replace('pitwall_guru_', 'f1_'), value)
  refresh = answer
  await useAuthStore.getState().loadFromStorage()
  expect(useAuthStore.getState()).toMatchObject({ isLoading: false, user: { id: 'u1' } })
  expect(storage.get('pitwall_guru_refresh_token')).toBe(answer === 200 ? 'new-refresh' : 'old-refresh')
  expect([...storage.keys()].filter((k) => k.startsWith('f1_'))).toEqual([])
})

it('signing out ends the session on the server too', async () => {
  refresh = 200
  useAuthStore.setState({ accessToken: null })
  await useAuthStore.getState().clearAuth()
  await vi.waitFor(() => expect(loggedOut).toBe('old-refresh'))
  expect([...storage.keys()]).toEqual([])
})
