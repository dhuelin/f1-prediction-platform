/**
 * The app's clock on the season-simulation test site (test.pitwall.guru, a
 * VITE_SIM build), where the backend replays a past season on a movable clock.
 * SimBar calls syncClock with the server's simulated time; from then on
 * Date.now() reads that time, so every countdown and lock check in the app
 * follows the simulation without each screen knowing about it. `new Date()`
 * with no argument still reads the real time: use `new Date(Date.now())`.
 * Production builds never call syncClock, so Date.now() is left alone there.
 */
const realNow = Date.now.bind(Date)
let offsetMs = 0
let installed = false

/** Makes Date.now() read serverNow at this moment, and follow it from then on. */
export function syncClock(serverNowIso: string): void {
  const server = new Date(serverNowIso).getTime()
  if (Number.isNaN(server)) return
  offsetMs = server - realNow()
  if (!installed) {
    Date.now = () => realNow() + offsetMs
    installed = true
  }
}
