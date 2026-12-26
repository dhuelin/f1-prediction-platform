import type * as Notifications from 'expo-notifications'

/**
 * What the backend sent along with a push: type, raceId, sessionType, leagueId.
 * Android has it in `content.data`. On iPhone expo-notifications fills that only
 * from a `body` key that our pushes don't have, so there it is read from the
 * whole APNs payload (#383).
 */
export function notificationData(response: Notifications.NotificationResponse): Record<string, unknown> | null {
  const { content, trigger } = response.notification.request
  if (content.data && Object.keys(content.data).length > 0) return content.data
  if (trigger && 'payload' in trigger && trigger.payload) return trigger.payload as Record<string, unknown>
  return null
}
