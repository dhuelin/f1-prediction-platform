import { Platform } from 'react-native'
import * as AppleAuthentication from 'expo-apple-authentication'

/** The person closed Apple's sheet. */
export const isAppleCancel = (e: unknown): boolean =>
  (e as { code?: string } | null)?.code === 'ERR_REQUEST_CANCELED'

/**
 * A fresh code from Apple, which lets the server end Sign in with Apple when the
 * account is deleted (#386). It is valid for five minutes, so ask right before.
 *
 * Undefined when there is nothing to ask or Apple can't answer; that must not stop a
 * deletion. Rejects only when the person closed the sheet (isAppleCancel).
 */
export async function appleCodeForDeletion(appleLinked: boolean | undefined): Promise<string | undefined> {
  if (!appleLinked || Platform.OS !== 'ios') return undefined
  try {
    return (await AppleAuthentication.signInAsync()).authorizationCode ?? undefined
  } catch (e) {
    if (isAppleCancel(e)) throw e
    return undefined
  }
}
