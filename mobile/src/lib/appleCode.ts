import { Platform } from 'react-native'
import * as AppleAuthentication from 'expo-apple-authentication'

/** The person closed Apple's sheet. */
export const isAppleCancel = (e: unknown): boolean =>
  (e as { code?: string } | null)?.code === 'ERR_REQUEST_CANCELED'

/**
 * A fresh code from Apple, which lets the server end Sign in with Apple when the
 * account is deleted (#386). It is valid for five minutes, so ask right before.
 *
 * Null when there is none: the sheet was closed, Apple can't answer, or this is not
 * an iPhone. The person then has to remove the app from their Apple Account themselves.
 */
export async function appleCodeForDeletion(): Promise<string | null> {
  if (Platform.OS !== 'ios') return null
  try {
    return (await AppleAuthentication.signInAsync()).authorizationCode
  } catch {
    return null
  }
}
