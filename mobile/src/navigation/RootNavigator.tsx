import React, { useEffect, useRef } from 'react'
import { NavigationContainer, NavigationContainerRef, type NavigationState } from '@react-navigation/native'
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context'
import { ActivityIndicator, View } from 'react-native'
import * as Notifications from 'expo-notifications'
import * as Linking from 'expo-linking'
import { inviteKeyOf, usePendingInvite } from '@/lib/pendingInvite'
import { useAuthStore } from '@/store/authStore'
import AuthNavigator from './AuthNavigator'
import AppNavigator from './AppNavigator'
import ChooseNameScreen from '@/screens/auth/ChooseNameScreen'
import { colors } from '@/theme/tokens'
import { useTheme } from '@/hooks/useTheme'
import { useThemeStore } from '@/store/themeStore'
import { useNavigationTheme } from './theme'
import { linking, handleNotificationResponse } from '@/notifications/push'
import { usePendingTap } from '@/notifications/pendingTap'
import { useDebugStore } from '@/debug/debugStore'
import { useIsTestSeason, useServerStore } from '@/lib/server'
import SimBar from '@/sim/SimBar'
import { useSimStore } from '@/sim/simStore'

export default function RootNavigator() {
  const { accessToken, isLoading, loadFromStorage } = useAuthStore()
  // Waiting taps and invites open after it: there is no navigation until then.
  const needsName = useAuthStore(s => s.user?.usernameChosen === false)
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
    void Promise.all([useServerStore.getState().load(), useThemeStore.getState().load(), useDebugStore.getState().load()]).then(loadFromStorage)
  }, [])

  // Invite links while signed out: keep the key for after sign-in.
  useEffect(() => {
    const keep = (url: string | null) => {
      const key = inviteKeyOf(url)
      if (!key) return
      // Decide once the stored sign-in has loaded: signed in, the link opens
      // the sheet by itself (linking config).
      const decide = () => {
        const auth = useAuthStore.getState()
        if (auth.isLoading) { setTimeout(decide, 200); return }
        // Nor is there anywhere to open it while the app still asks for a name.
        if (!auth.accessToken || auth.user?.usernameChosen === false) usePendingInvite.getState().set(key)
      }
      decide()
    }
    void Linking.getInitialURL().then(keep)
    const sub = Linking.addEventListener('url', e => keep(e.url))
    return () => sub.remove()
  }, [])

  // Signed in with an invite waiting: open the Join sheet for it.
  const pendingInvite = usePendingInvite(s => s.code)
  useEffect(() => {
    if (!accessToken || needsName || !pendingInvite) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const open = () => {
      if (!navRef.current?.isReady()) { timer = setTimeout(open, 200); return }
      usePendingInvite.getState().set(null)
      navRef.current.navigate('LeaguesTab', { screen: 'JoinLeague', params: { code: pendingInvite }, initial: false })
    }
    open()
    return () => clearTimeout(timer)
  }, [accessToken, needsName, pendingInvite])

  // Tapped notifications: while the app runs, and the one that started it.
  useEffect(() => {
    const { keep } = usePendingTap.getState()
    const sub = Notifications.addNotificationResponseReceivedListener(keep)
    void Notifications.getLastNotificationResponseAsync().then(response => { if (response) keep(response) })
    return () => sub.remove()
  }, [])

  // Signed in with a tap waiting: open its screen as soon as there is navigation.
  const pendingTap = usePendingTap(s => s.tap)
  useEffect(() => {
    if (!accessToken || needsName || !pendingTap) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const open = () => {
      const nav = navRef.current
      if (!nav?.isReady()) { timer = setTimeout(open, 200); return }
      const response = usePendingTap.getState().take()
      if (!response) return
      handleNotificationResponse(response, (screen, params) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ;(nav as any).navigate(screen, params)
      })
      // Or the next start from the icon would report it again.
      void Notifications.clearLastNotificationResponseAsync().catch(() => {})
    }
    open()
    return () => clearTimeout(timer)
  }, [accessToken, needsName, pendingTap])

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
      {!accessToken ? <AuthNavigator /> : needsName ? <ChooseNameScreen /> : <AppNavigator />}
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
