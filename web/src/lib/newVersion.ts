/**
 * Pages that are loaded when opened have a new file name after a release, and
 * the old file is gone: an open tab then loads the new version (#410). At most
 * once a minute, so that a file that can't be loaded at all doesn't cause a loop.
 */
const KEY = 'pitwall_reloaded_at'

export function reloadOnMissingPage() {
  window.addEventListener('vite:preloadError', (event) => {
    if (!navigator.onLine) return // The page says that it couldn't be loaded.
    try {
      const last = Number(sessionStorage.getItem(KEY) ?? 0)
      if (Date.now() - last < 60_000) return
      sessionStorage.setItem(KEY, String(Date.now()))
    } catch {
      return // Without storage a loop can't be ruled out.
    }
    event.preventDefault()
    window.location.reload()
  })
}
