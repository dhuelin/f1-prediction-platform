import { describe, expect, it } from 'vitest'
import type { LiveRaceState } from '@/api/f1data'
import { afterPoll, OFFLINE_AFTER_MS, type LiveRaceData } from './liveRace'

const ok = <T,>(value: T): PromiseSettledResult<T> => ({ status: 'fulfilled', value })
const failed: PromiseRejectedResult = { status: 'rejected', reason: new Error('offline') }

const state = (scCount: number): LiveRaceState => ({
  scCount, vscCount: 0, fastestLapDriverCode: null, fastestLapDuration: null, dnfDriverCodes: [],
})
const order = [{ driverNumber: 1, driverCode: 'VER', position: 1 }]
const feed = (positions: typeof order, updatedAt?: string) => ({ positions, updatedAt })
const standing = (points: number) => [{ userId: 'u', username: 'Ana', projectedRacePoints: points, currentLeaguePoints: 50 }]
const T1 = new Date('2027-03-14T15:10:00Z')
const T2 = new Date('2027-03-14T15:10:05Z')
const before: LiveRaceData = {
  positions: order, raceState: state(0), projected: standing(10), lastUpdatedAt: T1, answeredAt: T1, offline: false, isLoading: false,
}

describe('afterPoll', () => {
  it('updates the tiles while the order stays the same', () => {
    const after = afterPoll(before, ok(feed(order)), ok(state(1)), ok(standing(12)), T2)
    expect(after.raceState.scCount).toBe(1)
    expect(after.projected).toEqual(standing(12))
    expect(after.lastUpdatedAt).toBe(T2)
  })

  it('keeps everything, and the time of it, when the requests fail', () => {
    expect(afterPoll(before, failed, failed, failed, T2)).toEqual(before)
  })

  it('keeps only the part that failed', () => {
    const after = afterPoll(before, ok(feed(order)), failed, ok(standing(12)), T2)
    expect(after.raceState).toEqual(before.raceState)
    expect(after.projected).toEqual(standing(12))
  })

  it('empties the order when the session is over', () => {
    const after = afterPoll(before, ok(feed([])), ok(state(0)), ok([]), T2)
    expect(after.positions).toEqual([])
    expect(after.lastUpdatedAt).toBe(T1)
  })

  it('stops loading even when the first poll fails', () => {
    const start = { ...before, positions: [], lastUpdatedAt: null, answeredAt: null, isLoading: true }
    expect(afterPoll(start, failed, failed, failed, T1).isLoading).toBe(false)
  })

  it('shows the time of the feed, not of the request', () => {
    const after = afterPoll(before, ok(feed(order, '2027-03-14T15:09:00Z')), ok(state(0)), ok([]), T2)
    expect(after.lastUpdatedAt).toEqual(new Date('2027-03-14T15:09:00Z'))
  })

  it('is offline after two minutes without an answer, and back with the next one', () => {
    const later = new Date(T1.getTime() + OFFLINE_AFTER_MS)
    const cut = afterPoll(before, failed, failed, failed, later)
    expect(cut.offline).toBe(true)
    expect(cut.positions).toEqual(order)
    expect(afterPoll(cut, ok(feed(order)), failed, failed, later).offline).toBe(false)
  })
})
