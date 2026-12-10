import * as SecureStore from 'expo-secure-store'
import * as StoreReview from 'expo-store-review'
import { getCurrentSeasonCalendar } from '@/api/f1data'

const ASKED_KEY = 'pitwallguru.ratingPromptShown'
// Same window the backend uses for a race's "live" status (RaceController.computeStatus).
const LIVE_WINDOW_MS = 4 * 60 * 60 * 1000

let inFlight = false

/** True while any race of the season is running (from its start to 4 hours after). */
export function isRaceLive(raceStarts: string[], now: number): boolean {
  return raceStarts.some((iso) => {
    const start = new Date(iso).getTime()
    return now >= start && now < start + LIVE_WINDOW_MS
  })
}

/**
 * Shows the native rating prompt once, after the player's first scored race
 * (#210). No custom pre-prompt (App Store guideline 5.6.1), never while a race
 * is running, and never again once asked; the OS also rate-limits the prompt.
 */
export async function maybeAskForRating(hasScoredRace: boolean): Promise<boolean> {
  if (!hasScoredRace || inFlight) return false
  inFlight = true
  try {
    if (await SecureStore.getItemAsync(ASKED_KEY)) return false
    if (!(await StoreReview.isAvailableAsync())) return false
    const calendar = await getCurrentSeasonCalendar()
    const now = Date.now()
    if (isRaceLive(calendar.races.map((r) => r.raceDateTime), now)) return false
    await SecureStore.setItemAsync(ASKED_KEY, new Date(now).toISOString())
    await StoreReview.requestReview()
    return true
  } catch (e) {
    console.warn('Rating prompt skipped:', e)
    return false
  } finally {
    inFlight = false
  }
}
