import * as Notifications from 'expo-notifications'
import * as Linking from 'expo-linking'
import { Alert, Platform } from 'react-native'
import * as SecureStore from 'expo-secure-store'
import type { LinkingOptions } from '@react-navigation/native'
import apiClient from '@/api/client'
import { notificationData } from '@/notifications/data'
import en from '@/i18n/locales/en.json'
import type { AppTabParamList } from '@/navigation/AppNavigator'

// ---- Foreground notification behaviour ----
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
})

// ---- Deep link config (maps notification payloads to routes) ----
export const linking: LinkingOptions<AppTabParamList> = {
  // Invite links on the web app open the app when it is installed
  // (iOS universal links, Android App Links: app.json and web/public/.well-known).
  prefixes: [Linking.createURL('/'), 'pitwallguru://', 'https://app.pitwall.guru'],
  config: {
    screens: {
      LeaguesTab: {
        // A league opened from a link still has the list behind it.
        initialRouteName: 'Leagues',
        screens: {
          Leagues: 'leagues',
          LeagueDetail: 'league/:leagueId',
          JoinLeague: 'join/:code',
        },
      },
      Predict: {
        screens: {
          PredictHome: 'predict',
        },
      },
      HomeTab: {
        screens: {
          Home: 'home',
        },
      },
    },
  },
}

let registration: { ok: boolean; at: Date } | null = null

/** The outcome of the last registration since the app started, for debug mode. */
export function lastPushRegistration() {
  return registration
}

/**
 * Sends a native device token to the backend. pitwall-api pushes straight to
 * APNs and FCM, which only accept native tokens: an Expo push token
 * (ExponentPushToken[...]) would be rejected by both (#220).
 */
async function registerDeviceToken(token: Notifications.DevicePushToken): Promise<void> {
  if (token.type !== 'ios' && token.type !== 'android') return
  try {
    await apiClient.post('/notifications/devices', {
      token: String(token.data),
      platform: token.type === 'ios' ? 'APNS' : 'FCM',
    })
    registration = { ok: true, at: new Date() }
  } catch (e) {
    registration = { ok: false, at: new Date() }
    console.warn('Failed to register push token:', e)
  }
}

const PUSH_ASKED_KEY = 'push_prompt_asked'

/**
 * Asks once, right after the first saved prediction or season picks, when a reminder makes
 * sense to the user: our own short question first, then the system prompt
 * (which iOS shows only once). "Not now" leaves it for Profile and settings.
 */
export async function askForPushAfterPicks(text: { title: string; body: string; yes: string; no: string }): Promise<void> {
  try {
    const { status, canAskAgain } = await Notifications.getPermissionsAsync()
    // Android reports 'denied' (canAskAgain) before the first prompt; iOS 'undetermined'.
    if (status === 'granted' || !canAskAgain) return
    if (await SecureStore.getItemAsync(PUSH_ASKED_KEY)) return
    await SecureStore.setItemAsync(PUSH_ASKED_KEY, new Date().toISOString())
    Alert.alert(text.title, text.body, [
      { text: text.no, style: 'cancel' },
      { text: text.yes, onPress: () => { void registerForPushNotifications({ ask: true }) } },
    ])
  } catch (e) {
    console.warn('Push prompt failed:', e)
  }
}

/** Whether pushes are allowed, and whether the system prompt can still be shown. */
export async function getPushPermission(): Promise<{ granted: boolean; canAsk: boolean }> {
  const { status, canAskAgain } = await Notifications.getPermissionsAsync()
  return { granted: status === 'granted', canAsk: canAskAgain }
}

let tokenSubscription: Notifications.EventSubscription | null = null

/**
 * Android: one channel per kind of notification, named like the Profile
 * switches, so each can be muted or changed in the system settings. The ids
 * match pitwall-api's FcmPushProvider; `default` stays as the fallback for
 * anything else. The names come straight from the catalogue: this runs
 * outside React, and they are plain texts without placeholders.
 */
const { HIGH, DEFAULT } = Notifications.AndroidImportance
// Time-critical ones pop up (HIGH); results and corrections arrive quietly.
// An app cannot raise a channel's importance later, only the user can.
const ANDROID_CHANNELS = [
  { id: 'default', name: 'Pitwall Guru', importance: HIGH },
  { id: 'prediction_reminder', name: en['profile.notifyReminder'], importance: HIGH },
  { id: 'race_start', name: en['profile.notifyRaceStart'], importance: HIGH },
  { id: 'results', name: en['profile.notifyResults'], importance: DEFAULT },
  { id: 'score_amended', name: en['profile.notifyAmended'], importance: DEFAULT },
] as const

async function ensureAndroidChannels(): Promise<void> {
  await Promise.all(ANDROID_CHANNELS.map(ch =>
    Notifications.setNotificationChannelAsync(ch.id, {
      name: ch.name,
      importance: ch.importance,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#E10600',
    }),
  ))
}

/**
 * Registers the device token with the backend when pushes are allowed.
 * Runs after sign-in and on every start without asking: the system prompt
 * comes only with `ask`, after the first saved picks (askForPushAfterPicks).
 */
export async function registerForPushNotifications({ ask = false }: { ask?: boolean } = {}): Promise<void> {
  // Android 13+ shows the permission prompt only once a channel exists.
  if (Platform.OS === 'android') await ensureAndroidChannels()

  const { status: existingStatus } = await Notifications.getPermissionsAsync()
  let finalStatus = existingStatus

  if (existingStatus !== 'granted') {
    if (!ask) return
    const { status } = await Notifications.requestPermissionsAsync()
    finalStatus = status
  }

  if (finalStatus !== 'granted') {
    console.log('Push notification permission not granted')
    return
  }

  tokenSubscription?.remove()
  await registerDeviceToken(await Notifications.getDevicePushTokenAsync())

  // APNs and FCM can rotate the token while the app runs.
  tokenSubscription = Notifications.addPushTokenListener(t => {
    void registerDeviceToken(t)
  })
}

/**
 * Stop pushes to this device for the signed-in user. Call before the auth
 * tokens are cleared, so the request is still authenticated.
 */
export async function unregisterPushNotifications(signal?: AbortSignal): Promise<void> {
  tokenSubscription?.remove()
  tokenSubscription = null
  registration = null
  try {
    const { status } = await Notifications.getPermissionsAsync()
    if (status !== 'granted') return
    const token = await Notifications.getDevicePushTokenAsync()
    if (signal?.aborted) return
    await apiClient.delete(`/notifications/devices/${encodeURIComponent(String(token.data))}`, { signal })
  } catch (e) {
    console.warn('Failed to unregister push token:', e)
  }

}

/**
 * Handle a notification tap — navigate to the relevant screen.
 */
export function handleNotificationResponse(
  response: Notifications.NotificationResponse,
  navigate: (screen: string, params?: Record<string, unknown>) => void,
): void {
  const data = notificationData(response)
  if (!data) return

  switch (data.type) {
    case 'PREDICTION_REMINDER':
      // `at` makes a second reminder a new request, even for the same session.
      navigate('Predict', {
        screen: 'PredictHome',
        params: {
          session: data.sessionType === 'SPRINT' ? 'SPRINT' : 'RACE',
          raceId: data.raceId,
          at: response.notification.date,
        },
      })
      break
    case 'RESULTS_PUBLISHED':
    case 'SCORE_AMENDED':
      if (data.leagueId) {
        // Through the tab, so it works before the Leagues tab was ever opened,
        // with the list behind the league for the back button.
        navigate('LeaguesTab', { screen: 'LeagueDetail', params: { leagueId: data.leagueId }, initial: false })
      } else {
        navigate('HomeTab', { screen: 'Home' })
      }
      break
    case 'RACE_START':
      navigate('HomeTab', { screen: 'Home' })
      break
    default:
      navigate('HomeTab', { screen: 'Home' })
  }
}
