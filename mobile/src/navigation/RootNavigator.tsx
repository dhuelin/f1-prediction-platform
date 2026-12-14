import React, { useEffect, useRef } from 'react'
import { NavigationContainer, NavigationContainerRef, type NavigationState } from '@react-navigation/native'
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context'
import { ActivityIndicator, View } from 'react-native'
import * as Notifications from 'expo-notifications'
import { useAuthStore } from '@/store/authStore'
import AuthNavigator from './AuthNavigator'
import AppNavigator from './AppNavigator'
import { colors } from '@/theme/tokens'
import { useTheme } from '@/hooks/useTheme'
import { useThemeStore } from '@/store/themeStore'
import { useNavigationTheme } from './theme'
import { linking, handleNotificationResponse } from '@/notifications/push'
import { useIsTestSeason, useServerStore } from '@/lib/server'
import SimBar from '@/sim/SimBar'
import { useSimStore } from '@/sim/simStore'

export default function RootNavigator() {
  const { accessToken, isLoading, loadFromStorage } = useAuthStore()
  const navRef = useRef<NavigationContainerRef<any>>(null)
  const insets = useSafeAreaInsets()
  const testSeason = useIsTestSeason()
  const { ready: simReady, version: simVersion } = useSimStore()
  const { colors: c } = useTheme()
  const navTheme = useNavigationTheme()
  // Test season: a clock jump remounts the screens so they reload; keep the
  // place the user was at.
  const savedState = useRef<NavigationState | undefined>(undefined)
  const lastVersion = useRef(simVersion)
  if (lastVersion.current !== simVersion) {
    savedState.current = navRef.current?.getRootState()
    lastVersion.current = simVersion
  }

  // The server choice (lib/server.ts) first: the stored tokens belong to it.
  // The saved theme loads with them, so the first screen already has it.
  useEffect(() => {
    void Promise.all([useServerStore.getState().load(), useThemeStore.getState().load()]).then(loadFromStorage)
  }, [])

  useEffect(() => {
    // Handle notification tap while app is running or backgrounded
    const sub = Notifications.addNotificationResponseReceivedListener(response => {
      handleNotificationResponse(response, (screen: string, params?: Record<string, unknown>) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ;(navRef.current as any)?.navigate(screen, params)
      })
    })

    // Handle notification tap that cold-launched the app (killed state)
    Notifications.getLastNotificationResponseAsync().then(response => {
      if (response) {
        handleNotificationResponse(response, (screen: string, params?: Record<string, unknown>) => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ;(navRef.current as any)?.navigate(screen, params)
        })
      }
    })

    return () => sub.remove()
  }, [])

  if (isLoading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: c.background }}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    )
  }

  const navigator = (
    <NavigationContainer
      key={simVersion}
      ref={navRef}
      theme={navTheme}
      linking={simVersion === 0 ? linking : undefined}
      initialState={simVersion === 0 ? undefined : savedState.current}
      // Used once: a later remount (sign-out, sign-in) starts fresh.
      onReady={() => { savedState.current = undefined }}
    >
      {accessToken ? <AppNavigator /> : <AuthNavigator />}
    </NavigationContainer>
  )

  if (!(testSeason && accessToken)) return navigator

  // The bar takes the top inset, so the screens below must not add it again.
  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <SimBar />
      <SafeAreaInsetsContext.Provider value={{ ...insets, top: 0 }}>
        <View style={{ flex: 1 }}>{simReady ? navigator : null}</View>
      </SafeAreaInsetsContext.Provider>
    </View>
  )
}
