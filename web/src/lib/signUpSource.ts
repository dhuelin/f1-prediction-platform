import apiClient from '@/api/client'

/**
 * What the opened link says about where someone came from (#393): an invite, or
 * the ?ref= of a link we posted. Read once when the page loads, before the
 * router redirects, and only kept in memory: nothing is stored on the device.
 */
export function sourceOf(url: URL): string | null {
  if (url.pathname.startsWith('/join/')) return 'invite'
  return url.searchParams.get('ref')?.trim() || null
}

let source = sourceOf(new URL(window.location.href))

/** Right after sign-up. Statistics must never get in its way, so a failure is ignored. */
export function reportSignUpSource(): void {
  if (!source) return
  apiClient.post('/analytics/source', { source }).catch(() => {})
  source = null
}
