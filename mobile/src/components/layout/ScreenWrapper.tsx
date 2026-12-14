import React from 'react'
import {
  KeyboardAvoidingView, Platform, RefreshControl, ScrollView,
  StyleSheet, View, ViewStyle,
} from 'react-native'
import { SafeAreaView } from 'react-native-screens/experimental'
import { useTheme } from '@/hooks/useTheme'
import { colors as tokens } from '@/theme/tokens'

interface Props {
  children: React.ReactNode
  scrollable?: boolean
  style?: ViewStyle
  padded?: boolean
  /** Drawn behind the content from the very top of the screen (under the status bar); does not scroll. */
  backdrop?: React.ReactNode
  /** The screen sits under a native header, which already takes the top inset. */
  header?: boolean
  /** Pull to refresh (scrollable screens). */
  onRefresh?: () => void
  refreshing?: boolean
}

/** The system pull-to-refresh, in the theme's colours. */
export function useRefreshControl(onRefresh: (() => void) | undefined, refreshing: boolean | undefined) {
  const { colors: c } = useTheme()
  if (!onRefresh) return undefined
  return (
    <RefreshControl
      refreshing={!!refreshing}
      onRefresh={onRefresh}
      tintColor={c.textSecondary}
      colors={[tokens.primary]}
      progressBackgroundColor={c.surface}
    />
  )
}

/**
 * The frame of a screen. On iOS a scrolling screen lets UIKit place the
 * content (`contentInsetAdjustmentBehavior`): it scrolls under the header and
 * the tab bar, and the large title collapses as it should. Elsewhere the safe
 * area view keeps content clear of the status bar, the tab bar and the
 * system bars (edge-to-edge on Android).
 */
export default function ScreenWrapper({
  children, scrollable = false, style, padded = true, backdrop, header = false, onRefresh, refreshing,
}: Props) {
  const { colors } = useTheme()
  const refreshControl = useRefreshControl(onRefresh, refreshing)
  const native = Platform.OS === 'ios' && scrollable
  const inner = (
    <View style={[styles.inner, padded && styles.padded, style]}>
      {children}
    </View>
  )
  return (
    <SafeAreaView
      edges={{ top: !header && !native, bottom: !native, left: true, right: true }}
      style={[styles.safe, { backgroundColor: colors.background }]}
    >
      {backdrop && <View pointerEvents="none" style={StyleSheet.absoluteFill}>{backdrop}</View>}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.safe}>
        {scrollable
          ? (
            <ScrollView
              contentInsetAdjustmentBehavior="automatic"
              contentContainerStyle={styles.grow}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              refreshControl={refreshControl}
            >
              {inner}
            </ScrollView>
          )
          : inner}
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safe:   { flex: 1 },
  inner:  { flex: 1 },
  grow:   { flexGrow: 1 },
  padded: { padding: 16 },
})
