import { create } from 'zustand'
import type * as Notifications from 'expo-notifications'

/**
 * A tapped notification that has not opened its screen yet. A tap that starts the
 * app arrives before the player is signed in and before there is any navigation,
 * so it waits here, as invite links do (#383).
 */
interface PendingTapState {
  tap: Notifications.NotificationResponse | null
  /** The last tap kept: a cold start reports the same one twice. */
  lastId: string | null
  keep: (tap: Notifications.NotificationResponse) => void
  /** Hands the tap over once. */
  take: () => Notifications.NotificationResponse | null
}

export const usePendingTap = create<PendingTapState>((set, get) => ({
  tap: null,
  lastId: null,
  keep: (tap) => {
    const id = `${tap.notification.request.identifier}/${tap.notification.date}`
    if (id !== get().lastId) set({ tap, lastId: id })
  },
  take: () => {
    const { tap } = get()
    if (tap) set({ tap: null })
    return tap
  },
}))
