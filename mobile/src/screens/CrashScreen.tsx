import React, { type ComponentType } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { ErrorBoundary } from '@sentry/react-native'
import { Button } from '@/components/ui'
import { useTheme } from '@/hooks/useTheme'
import { I18nProvider, useT } from '@/i18n'
import { spacing } from '@/theme/tokens'

function CrashScreen({ onRetry }: { onRetry: () => void }) {
  const { colors: c } = useTheme()
  const t = useT()
  return (
    <View style={[styles.screen, { backgroundColor: c.background }]}>
      <Text accessibilityRole="header" style={[styles.title, { color: c.textPrimary }]}>{t('crash.title')}</Text>
      <Text accessibilityRole="alert" style={[styles.body, { color: c.textSecondary }]}>{t('crash.body')}</Text>
      <Button label={t('common.retry')} onPress={onRetry} />
    </View>
  )
}

/**
 * Around the whole app (#359): a screen that crashes while rendering is
 * reported and replaced by this one. React Native keeps those errors from the
 * global handler, so without it the app would close and nothing be reported.
 */
export function withCrashScreen(App: ComponentType): ComponentType {
  return function AppWithCrashScreen() {
    return (
      <ErrorBoundary fallback={({ resetError }) => <I18nProvider><CrashScreen onRetry={resetError} /></I18nProvider>}>
        <App />
      </ErrorBoundary>
    )
  }
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.lg },
  title: { fontSize: 22, fontWeight: '700', textAlign: 'center' },
  body: { fontSize: 15, lineHeight: 21, textAlign: 'center' },
})
