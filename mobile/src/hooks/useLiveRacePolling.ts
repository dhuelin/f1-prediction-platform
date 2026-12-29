import { useEffect, useRef, useState, useCallback } from 'react'
import { AppState, type AppStateStatus } from 'react-native'
import { getLivePositions, getLiveRaceState, type LiveRaceState } from '@/api/f1data'
import { getProjectedScores } from '@/api/scoring'
import { afterPoll, type LiveRaceData } from '@/lib/liveRace'

const POLL_INTERVAL_MS = 5_000

interface UseLiveRacePollingOptions {
  raceId: string
  leagueId?: string
  raceNumber?: number
  enabled?: boolean
}

const DEFAULT_RACE_STATE: LiveRaceState = {
  scCount: 0,
  vscCount: 0,
  fastestLapDriverCode: null,
  fastestLapDuration: null,
  dnfDriverCodes: [],
}

/**
 * Polls the live positions, race state, and projected scores every 5 seconds.
 * Automatically pauses polling when the app goes to the background (via AppState).
 */
export function useLiveRacePolling({
  raceId,
  leagueId,
  raceNumber,
  enabled = true,
}: UseLiveRacePollingOptions): LiveRaceData & { refresh: () => Promise<void> } {
  const [data, setData] = useState<LiveRaceData>({
    positions: [],
    raceState: DEFAULT_RACE_STATE,
    projected: [],
    lastUpdatedAt: null,
    answeredAt: null,
    offline: false,
    isLoading: true,
  })

  // Polls can overlap on a slow connection; an older answer must not replace a newer one.
  const startedRef = useRef(0)
  const shownRef = useRef(0)
  const appStateRef = useRef<string | null | undefined>(AppState.currentState)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // The league being shown. Switching league must replace the leaderboard at
  // once, and a slow response for the previous league must not land after it.
  const leagueKey = `${leagueId ?? ''}:${raceNumber ?? ''}`
  const leagueKeyRef = useRef(leagueKey)
  useEffect(() => {
    leagueKeyRef.current = leagueKey
    setData((prev) => ({ ...prev, projected: [] }))
  }, [leagueKey])

  const poll = useCallback(async () => {
    if (!enabled || appStateRef.current !== 'active') return
    const requestedKey = `${leagueId ?? ''}:${raceNumber ?? ''}`

    const number = ++startedRef.current

    const [positions, raceState, projected] = await Promise.allSettled([
      getLivePositions(),
      getLiveRaceState(),
      leagueId && raceNumber ? getProjectedScores(raceId, leagueId, raceNumber) : Promise.resolve([]),
    ])

    if (requestedKey !== leagueKeyRef.current || number < shownRef.current) return
    // A poll that got nothing must not shut out a slower one that did.
    if ([positions, raceState, projected].some((r) => r.status === 'fulfilled')) shownRef.current = number
    setData((prev) => afterPoll(prev, positions, raceState, projected, new Date()))
  }, [enabled, raceId, leagueId, raceNumber])

  useEffect(() => {
    if (!enabled) return

    // Initial fetch immediately
    poll()

    timerRef.current = setInterval(poll, POLL_INTERVAL_MS)

    const subscription = AppState.addEventListener('change', (nextState) => {
      const wasBackground = appStateRef.current !== 'active'
      appStateRef.current = nextState
      // Resume polling immediately when coming back to foreground
      if (wasBackground && nextState === 'active') {
        poll()
      }
    })

    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
      subscription.remove()
    }
  }, [enabled, poll])

  return { ...data, refresh: poll }
}
