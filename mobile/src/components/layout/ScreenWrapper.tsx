import React from 'react'
import {
  KeyboardAvoidingView, Platform, RefreshControl, ScrollView,
  StyleSheet, View, ViewStyle,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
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
  /**
   * The child is a list (FlatList) with contentInsetAdjustmentBehavior
   * "automatic": on iOS UIKit handles its insets like a scrollable screen.
   */
  list?: boolean
  /** Pull to refresh (scrollable screens). */
  onRefresh?: () => void
  refreshing?: boolean
  /** The scroll view of a scrollable screen, to scroll it from outside. */
  scrollRef?: React.Ref<React.ComponentRef<typeof ScrollView>>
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
 * The frame of a screen. The safe area view keeps content clear of the status
 * bar (screens without a header) and of the system bars (edge-to-edge). It
 * measures where it sits, so above the tab bar the bottom inset is 0. On iOS
 * a scrolling screen leaves the bottom to UIKit (`contentInsetAdjustmentBehavior`),
 * so the scroll view handles its own insets.
 */
export default function ScreenWrapper({
  children, scrollable = false, style, padded = true, backdrop, header = false, list = false, onRefresh, refreshing, scrollRef,
}: Props) {
  const { colors } = useTheme()
  const refreshControl = useRefreshControl(onRefresh, refreshing)
  const native = Platform.OS === 'ios' && (scrollable || list)
  const inner = (
    <View style={[styles.inner, padded && styles.padded, style]}>
      {children}
    </View>
  )
  return (
    <SafeAreaView
      edges={[...(header ? [] : ['top' as const]), ...(native ? [] : ['bottom' as const]), 'left', 'right']}
      style={[styles.safe, { backgroundColor: colors.background }]}
    >
      {backdrop && <View pointerEvents="none" style={StyleSheet.absoluteFill}>{backdrop}</View>}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.safe}>
        {scrollable
          ? (
            <ScrollView
              ref={scrollRef}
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
