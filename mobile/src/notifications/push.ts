import * as Notifications from 'expo-notifications'
import * as Linking from 'expo-linking'
import { Platform } from 'react-native'
import apiClient from '@/api/client'

// ---- Foreground notification behaviour ----
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
})

// ---- Deep link config (maps notification payloads to routes) ----
export const linking = {
  prefixes: [Linking.createURL('/'), 'pitwallguru://'],
  config: {
    screens: {
      LeaguesTab: {
        screens: {
          LeagueDetail: 'league/:leagueId',
        },
      },
      Predict: 'predict',
      Home: 'home',
    },
  },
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
  } catch (e) {
    console.warn('Failed to register push token:', e)
  }
}

let tokenSubscription: Notifications.EventSubscription | null = null

/**
 * Request push permission and register the device token with the backend.
 * Call this once after the user is authenticated.
 */
export async function registerForPushNotifications(): Promise<void> {
  const { status: existingStatus } = await Notifications.getPermissionsAsync()
  let finalStatus = existingStatus

  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync()
    finalStatus = status
  }

  if (finalStatus !== 'granted') {
    console.log('Push notification permission not granted')
    return
  }

  await registerDeviceToken(await Notifications.getDevicePushTokenAsync())

  // APNs and FCM can rotate the token while the app runs.
  tokenSubscription?.remove()
  tokenSubscription = Notifications.addPushTokenListener(t => {
    registerDeviceToken(t).catch(console.warn)
  })

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Pitwall Guru',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#E10600',
    })
  }
}

/**
 * Handle a notification tap — navigate to the relevant screen.
 */
export function handleNotificationResponse(
  response: Notifications.NotificationResponse,
  navigate: (screen: string, params?: Record<string, unknown>) => void,
): void {
  const data = response.notification.request.content.data as Record<string, string> | undefined
  if (!data) return

  switch (data.type) {
    case 'PREDICTION_REMINDER':
      navigate('Predict')
      break
    case 'RESULTS_PUBLISHED':
    case 'SCORE_AMENDED':
      if (data.leagueId) {
        navigate('LeagueDetail', { leagueId: data.leagueId })
      } else {
        navigate('Home')
      }
      break
    case 'RACE_START':
      navigate('Home')
      break
    default:
      navigate('Home')
  }
}
