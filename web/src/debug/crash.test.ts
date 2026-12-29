import { beforeEach, expect, test, vi } from 'vitest'
import type { ErrorEvent } from '@sentry/react'

const ID = '123e4567-e89b-42d3-a456-426614174000'

beforeEach(() => {
  vi.stubGlobal('window', { location: { pathname: `/leagues/${ID}` } })
  vi.stubGlobal('sessionStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
})

test('a crash report keeps the error and leaves out everything about the player (#359)', async () => {
  const { cleanEvent } = await import('./crash')
  const { record } = await import('./log')
  record('request', `GET /leagues/${ID} · 200`)
  record('warning', 'PRIVATE text of a warning')
  const event = {
    exception: { values: [{ type: 'TypeError', value: `no x for bob@example.com in ${ID}`, stacktrace: { frames: [{ filename: 'app.js', lineno: 7, vars: { a: 'PRIVATE' } }] } }] },
    user: { id: 'PRIVATE', email: 'PRIVATE' },
    request: { url: 'PRIVATE' },
    extra: { a: 'PRIVATE' },
    contexts: { react: { version: '18' }, culture: { locale: 'PRIVATE' } },
    tags: { a: 'PRIVATE' },
  } as unknown as ErrorEvent

  const clean = cleanEvent(event)
  const text = JSON.stringify(clean)

  expect(clean.exception?.values?.[0]).toMatchObject({ type: 'TypeError', value: 'no x for [email] in [id]' })
  expect(clean.exception?.values?.[0]?.stacktrace?.frames?.[0]?.lineno).toBe(7)
  expect(clean.tags).toEqual({ page: '/leagues/[id]' })
  expect(clean.breadcrumbs?.map(b => b.message)).toEqual(['GET /leagues/[id] · 200'])
  expect(text).not.toMatch(/PRIVATE|bob@/)
  expect(text).not.toContain(ID)
})
