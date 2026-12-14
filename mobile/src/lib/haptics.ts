import * as Haptics from 'expo-haptics'

// Light, system haptics: a tick for a choice, a pattern for a result.
// Each call is fire-and-forget; a device without haptics just does nothing.
const quiet = (p: Promise<void>) => { p.catch(() => { /* no haptics on this device */ }) }

export const haptics = {
  /** Picking a driver, a chip, a segment. */
  select: () => quiet(Haptics.selectionAsync()),
  /** A button that changes something (reorder, stepper). */
  tap: () => quiet(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** Saved, joined, created. */
  success: () => quiet(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  /** A save or join that failed. */
  error: () => quiet(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
  /** Something is about to lock or was refused. */
  warning: () => quiet(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
}
