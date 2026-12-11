import 'react-native-gesture-handler'
import React from 'react'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { StatusBar } from 'expo-status-bar'
import RootNavigator from '@/navigation/RootNavigator'
import { useTheme } from '@/hooks/useTheme'
import { I18nProvider } from '@/i18n'

export default function App() {
  const { isDark } = useTheme()
  return (
    <I18nProvider>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <RootNavigator />
      </GestureHandlerRootView>
    </I18nProvider>
  )
}
