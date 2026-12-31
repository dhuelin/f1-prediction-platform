import { DarkTheme, DefaultTheme, type Theme } from '@react-navigation/native'
import type { NativeStackNavigationOptions } from '@react-navigation/native-stack'
import { useTheme } from '@/hooks/useTheme'
import { colors as tokens, typography } from '@/theme/tokens'

/**
 * The navigation theme from the design tokens. Without it React Navigation
 * paints its own white behind screens during transitions in dark mode.
 */
export function useNavigationTheme(): Theme {
  const { isDark, colors: c } = useTheme()
  const base = isDark ? DarkTheme : DefaultTheme
  return {
    ...base,
    dark: isDark,
    colors: {
      ...base.colors,
      primary: c.textPrimary, // red is for the main action and Live, not for navigation
      background: c.background,
      card: c.surface,
      text: c.textPrimary,
      border: c.border,
      notification: tokens.primary,
    },
  }
}

/**
 * Native header for every stack: the system back button (swipe back, long
 * press for history on iOS, predictive back on Android) and the screen title.
 */
export function useStackScreenOptions(): NativeStackNavigationOptions {
  const { colors: c } = useTheme()
  return {
    headerStyle: { backgroundColor: c.background },
    headerTintColor: c.textPrimary,
    headerTitleStyle: { color: c.textPrimary, fontFamily: typography.displayBold, fontSize: 22 },
    headerShadowVisible: false,
    contentStyle: { backgroundColor: c.background },
  }
}

/**
 * Tab roots. No iOS large title: it needs the scroll view as the screen's
 * first view, and ours sit inside safe-area and keyboard wrappers, which left
 * an empty band and a missing title on iOS 27 (#344). Standard inline titles.
 */
export function useRootScreenOptions(): NativeStackNavigationOptions {
  return {}
}

/** A sheet from the bottom: grabber and swipe to dismiss on iOS, a bottom sheet on Android. */
export function useSheetOptions(): NativeStackNavigationOptions {
  const { colors: c } = useTheme()
  return {
    presentation: 'formSheet',
    sheetAllowedDetents: 'fitToContents',
    sheetGrabberVisible: true,
    headerShown: false,
    contentStyle: { backgroundColor: c.surface },
  }
}
