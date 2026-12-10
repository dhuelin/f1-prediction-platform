import type { League } from '@/api/types'

/**
 * The link a member shares. Private leagues use their invite code (the secret),
 * public ones their id. Null when the caller can't share (not a member of a
 * private league).
 */
export function inviteUrl(league: Pick<League, 'id' | 'visibility' | 'inviteCode'>): string | null {
  const key = league.visibility === 'PRIVATE' ? league.inviteCode : league.id
  return key ? `${window.location.origin}/join/${key}` : null
}

/**
 * Opens the native share sheet where there is one, otherwise copies the link.
 * Resolves to what happened so the caller can confirm it.
 */
export async function shareInvite(url: string, leagueName: string): Promise<'shared' | 'copied' | 'cancelled'> {
  const text = `Join my league “${leagueName}” on Pitwall Guru and predict every race.`
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: leagueName, text, url })
      return 'shared'
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled'
      // Share failed for another reason: fall back to copying.
    }
  }
  await navigator.clipboard.writeText(url)
  return 'copied'
}
