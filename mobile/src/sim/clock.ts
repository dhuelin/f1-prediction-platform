/**
 * The app's clock against the season simulation (test site only): SimBar calls
 * syncClock with the server's simulated time, and from then on Date.now()
 * reads that time, so countdowns and lock checks follow the simulation without
 * each screen knowing about it. `new Date()` with no argument still reads the
 * real time. Never called against production.
 */
const realNow = Date.now.bind(Date)
let offsetMs = 0
let installed = false

export function syncClock(serverNowIso: string): void {
  const server = new Date(serverNowIso).getTime()
  if (Number.isNaN(server)) return
  offsetMs = server - realNow()
  if (!installed) {
    Date.now = () => realNow() + offsetMs
    installed = true
  }
}

/** Back to the real clock, when the app leaves the test site. */
export function resetClock(): void {
  if (installed) Date.now = realNow
  offsetMs = 0
  installed = false
}
