import 'react-native-gesture-handler'
import React from 'react'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { StatusBar } from 'expo-status-bar'
import RootNavigator from '@/navigation/RootNavigator'
import { useTheme } from '@/hooks/useTheme'

export default function App() {
  const { isDark } = useTheme()
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <RootNavigator />
    </GestureHandlerRootView>
  )
}
