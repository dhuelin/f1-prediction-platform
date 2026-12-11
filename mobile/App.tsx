import 'react-native-gesture-handler'
import React from 'react'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { StatusBar } from 'expo-status-bar'
import {
  useFonts, BarlowCondensed_600SemiBold, BarlowCondensed_700Bold, BarlowCondensed_700Bold_Italic,
} from '@expo-google-fonts/barlow-condensed'
import RootNavigator from '@/navigation/RootNavigator'
import { useTheme } from '@/hooks/useTheme'
import { I18nProvider } from '@/i18n'

export default function App() {
  const { isDark } = useTheme()
  // Display font (SIL OFL). The native splash stays up until it is loaded or has
  // failed; on failure the text falls back to the system font.
  const [fontsLoaded, fontError] = useFonts({
    BarlowCondensed_600SemiBold, BarlowCondensed_700Bold, BarlowCondensed_700Bold_Italic,
  })
  if (!fontsLoaded && !fontError) return null
  return (
    <I18nProvider>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <RootNavigator />
      </GestureHandlerRootView>
    </I18nProvider>
  )
}
