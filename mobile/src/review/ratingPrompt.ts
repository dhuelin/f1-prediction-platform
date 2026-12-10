import * as SecureStore from 'expo-secure-store'
import * as StoreReview from 'expo-store-review'

const ASKED_KEY = 'pitwallguru.ratingPromptShown'
// A race (with its build-up and slowdown) is treated as live for this long after the start.
const LIVE_WINDOW_MS = 3 * 60 * 60 * 1000

/**
 * Shows the native rating prompt once, after the player's first scored race
 * (#210). No custom pre-prompt (App Store guideline 5.6.1), never while a race
 * is running, and never again once asked; the OS also rate-limits the prompt.
 */
export async function maybeAskForRating(opts: {
  hasScoredRace: boolean
  nextRaceStart?: string | null
  now?: number
}): Promise<boolean> {
  if (!opts.hasScoredRace) return false
  const now = opts.now ?? Date.now()
  if (opts.nextRaceStart) {
    const start = new Date(opts.nextRaceStart).getTime()
    if (now >= start && now < start + LIVE_WINDOW_MS) return false
  }
  try {
    if (await SecureStore.getItemAsync(ASKED_KEY)) return false
    if (!(await StoreReview.isAvailableAsync()) || !(await StoreReview.hasAction())) return false
    await SecureStore.setItemAsync(ASKED_KEY, new Date(now).toISOString())
    await StoreReview.requestReview()
    return true
  } catch (e) {
    console.warn('Rating prompt skipped:', e)
    return false
  }
}
