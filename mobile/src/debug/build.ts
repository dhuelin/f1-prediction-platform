import * as Application from 'expo-application'
import Constants from 'expo-constants'

/** What the store build carries; app.json's build number is not the real one. */
export const APP_VERSION = Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? ''
export const APP_BUILD = Application.nativeBuildVersion ?? ''
/** Set by the release workflows; empty in a local build. */
export const APP_COMMIT = process.env.EXPO_PUBLIC_COMMIT ?? ''
