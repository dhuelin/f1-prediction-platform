/**
 * The app's "now". Real time everywhere except the season-simulation test site
 * (test.pitwall.guru), where the backend replays a past season on a movable
 * clock: there SimBar sets the offset so countdowns and locks match the server.
 * Use now() instead of Date.now() for anything compared with race times.
 */
let offsetMs = 0

export function now(): number {
  return Date.now() + offsetMs
}

/** Shifts now() so that it reads serverNow at this moment. */
export function syncClock(serverNowIso: string): void {
  const server = new Date(serverNowIso).getTime()
  if (!Number.isNaN(server)) offsetMs = server - Date.now()
}
