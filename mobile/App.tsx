import 'react-native-gesture-handler'
import React from 'react'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import {
  useFonts, BarlowCondensed_600SemiBold, BarlowCondensed_700Bold, BarlowCondensed_700Bold_Italic,
} from '@expo-google-fonts/barlow-condensed'
import RootNavigator from '@/navigation/RootNavigator'
import { useTheme } from '@/hooks/useTheme'
import { I18nProvider } from '@/i18n'

export default function App() {
  const { isDark } = useTheme()
  // Display font (SIL OFL). Rendering does not wait for it: text shows in the
  // system font for a moment and switches when the font is ready.
  useFonts({ BarlowCondensed_600SemiBold, BarlowCondensed_700Bold, BarlowCondensed_700Bold_Italic })
  return (
    <I18nProvider>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider>
          <StatusBar style={isDark ? 'light' : 'dark'} />
          <RootNavigator />
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </I18nProvider>
  )
}
