import { describe, expect, it } from 'vitest'
import type { Race } from '@/api/types'
import { nextToLock, predictSessions } from './weekend'

// The 2027 opener: a sprint weekend.
const opener = {
  id: '2027-01',
  sprintWeekend: true,
  sprintLockDateTime: '2027-03-12T15:30:00Z',
  qualifyingDateTime: '2027-03-13T16:00:00Z',
} as Race
const normal = { ...opener, sprintWeekend: false, sprintLockDateTime: null }
const at = (iso: string) => new Date(iso).getTime()

describe('nextToLock', () => {
  it('asks for the sprint first, then the Grand Prix, then nothing', () => {
    expect(nextToLock(opener, at('2027-03-12T15:29:59Z'))?.type).toBe('SPRINT')
    expect(nextToLock(opener, at('2027-03-12T15:30:00Z'))?.type).toBe('RACE')
    expect(nextToLock(opener, at('2027-03-13T16:00:00Z'))).toBeNull()
  })

  it('knows only the Grand Prix without a sprint', () => {
    expect(predictSessions(normal).map((s) => s.type)).toEqual(['RACE'])
    expect(nextToLock(normal, at('2027-03-12T10:00:00Z'))?.locksAt).toBe(normal.qualifyingDateTime)
  })

  it('locks the sprint with the Grand Prix while sprint qualifying is unknown', () => {
    const unknown = { ...opener, sprintLockDateTime: null }
    expect(predictSessions(unknown).map((s) => s.locksAt)).toEqual([opener.qualifyingDateTime, opener.qualifyingDateTime])
  })
})
