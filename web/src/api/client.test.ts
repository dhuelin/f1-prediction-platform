import axios, { AxiosError, type AxiosAdapter, type AxiosResponse } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The client runs in a browser; these are the parts of it that it touches.
const storage = new Map<string, string>()
const replace = vi.fn()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => storage.get(k) ?? null,
  setItem: (k: string, v: string) => void storage.set(k, v),
  removeItem: (k: string) => void storage.delete(k),
})
vi.stubGlobal('window', { location: { pathname: '/leagues', replace }, addEventListener: () => {} })
vi.mock('@/debug/log', () => ({ recordRequests: () => {} }))

const { apiClient } = await import('./client')

/** What the fake server answers a refresh with. */
let refresh: () => number | 'offline'
let refreshCalls: number

const server: AxiosAdapter = async (config) => {
  const answer = (status: number, data: unknown = {}): AxiosResponse => {
    const response = { status, data, statusText: '', headers: {}, config }
    if (status >= 400) throw new AxiosError('failed', undefined, config, null, response)
    return response
  }
  if (config.url?.endsWith('/auth/refresh')) {
    refreshCalls++
    await Promise.resolve()
    const result = refresh()
    if (result === 'offline') throw new AxiosError('Network Error', 'ERR_NETWORK', config)
    return answer(result, { accessToken: 'new', refreshToken: 'new-refresh' })
  }
  return answer(config.headers?.Authorization === 'Bearer new' ? 200 : 401, 'ok')
}

beforeEach(() => {
  storage.clear()
  storage.set('pitwall_guru_access_token', 'old')
  storage.set('pitwall_guru_refresh_token', 'old-refresh')
  storage.set('pitwall_guru_auth', '{}')
  replace.mockClear()
  refreshCalls = 0
  axios.defaults.adapter = server
  apiClient.defaults.adapter = server
})

describe('an expired access token', () => {
  it('is refreshed once for requests that fail together', async () => {
    refresh = () => 200
    const answers = await Promise.all([apiClient.get('/a'), apiClient.get('/b'), apiClient.get('/c')])
    expect(answers.map((r) => r.status)).toEqual([200, 200, 200])
    expect(refreshCalls).toBe(1)
    expect(storage.get('pitwall_guru_refresh_token')).toBe('new-refresh')
  })

  it.each([502, 429, 'offline'] as const)('keeps the session when the refresh fails with %s', async (failure) => {
    refresh = () => failure
    const answers = await Promise.allSettled([apiClient.get('/a'), apiClient.get('/b')])
    expect(answers.map((r) => r.status)).toEqual(['rejected', 'rejected'])
    expect(storage.get('pitwall_guru_refresh_token')).toBe('old-refresh')
    expect(replace).not.toHaveBeenCalled()

    refresh = () => 200
    expect((await apiClient.get('/a')).status).toBe(200)
  })

  it('ends the session when the server refuses the refresh token', async () => {
    refresh = () => 401
    await expect(apiClient.get('/a')).rejects.toThrow()
    expect([...storage.keys()]).toEqual([])
    expect(replace).toHaveBeenCalledWith('/login?expired=1&next=%2Fleagues')
  })

  it('drops the answer of a refresh that a sign-out overtook', async () => {
    refresh = () => { storage.clear(); return 200 }
    await expect(apiClient.get('/a')).rejects.toThrow()
    expect([...storage.keys()]).toEqual([])
  })

  it('uses the token another tab has already fetched', async () => {
    const request = apiClient.get('/a')
    // The request interceptor has read the old token by the time the answer arrives.
    queueMicrotask(() => queueMicrotask(() => storage.set('pitwall_guru_access_token', 'new')))
    expect((await request).status).toBe(200)
    expect(refreshCalls).toBe(0)
  })
})

describe('a session saved under the old names', () => {
  const load = async () => { vi.resetModules(); await import('./client') }

  it('is moved to the new names', async () => {
    storage.clear()
    storage.set('f1_access_token', 'a')
    storage.set('f1_refresh_token', 'r')
    storage.set('f1_auth', '{"state":{}}')
    await load()
    expect(Object.fromEntries(storage)).toEqual({
      pitwall_guru_access_token: 'a', pitwall_guru_refresh_token: 'r', pitwall_guru_auth: '{"state":{}}',
    })
  })

  it('does not replace a newer one', async () => {
    storage.set('f1_refresh_token', 'stale')
    await load()
    expect(storage.get('pitwall_guru_refresh_token')).toBe('old-refresh')
    expect(storage.has('f1_refresh_token')).toBe(false)
  })
})
