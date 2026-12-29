import { describe, expect, it } from 'vitest'
import type { LiveRaceState } from '@/api/f1data'
import { afterPoll, type LiveRaceData } from './liveRace'

const ok = <T,>(value: T): PromiseSettledResult<T> => ({ status: 'fulfilled', value })
const failed: PromiseRejectedResult = { status: 'rejected', reason: new Error('offline') }

const state = (scCount: number): LiveRaceState => ({
  scCount, vscCount: 0, fastestLapDriverCode: null, fastestLapDuration: null, dnfDriverCodes: [],
})
const order = [{ driverNumber: 1, driverCode: 'VER', position: 1 }]
const standing = (points: number) => [{ userId: 'u', username: 'Ana', projectedRacePoints: points, currentLeaguePoints: 50 }]
const T1 = new Date('2027-03-14T15:10:00Z')
const T2 = new Date('2027-03-14T15:10:05Z')
const before: LiveRaceData = {
  positions: order, raceState: state(0), projected: standing(10), lastUpdatedAt: T1, isLoading: false,
}

describe('afterPoll', () => {
  it('updates the tiles while the order stays the same', () => {
    const after = afterPoll(before, ok(order), ok(state(1)), ok(standing(12)), T2)
    expect(after.raceState.scCount).toBe(1)
    expect(after.projected).toEqual(standing(12))
    expect(after.lastUpdatedAt).toBe(T2)
  })

  it('keeps everything, and the time of it, when the requests fail', () => {
    expect(afterPoll(before, failed, failed, failed, T2)).toEqual(before)
  })

  it('keeps only the part that failed', () => {
    const after = afterPoll(before, ok(order), failed, ok(standing(12)), T2)
    expect(after.raceState).toEqual(before.raceState)
    expect(after.projected).toEqual(standing(12))
  })

  it('empties the order when the session is over', () => {
    const after = afterPoll(before, ok([]), ok(state(0)), ok([]), T2)
    expect(after.positions).toEqual([])
    expect(after.lastUpdatedAt).toBe(T1)
  })

  it('stops loading even when the first poll fails', () => {
    const start = { ...before, positions: [], lastUpdatedAt: null, isLoading: true }
    expect(afterPoll(start, failed, failed, failed, T1).isLoading).toBe(false)
  })
})
