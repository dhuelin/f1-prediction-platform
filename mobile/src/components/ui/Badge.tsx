import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useTheme } from '@/hooks/useTheme'
import { colors, radius, typography } from '@/theme/tokens'

type BadgeVariant = 'default' | 'primary' | 'success' | 'warning' | 'error' | 'live'

export default function Badge({ label, variant = 'default' }: { label: string; variant?: BadgeVariant }) {
  const { colors: c, isDark } = useTheme()

  // Semantic variants use fixed brand/status colors that work in both themes.
  // 'default' uses a theme-aware neutral so it reads correctly in light mode.
  const bg: Record<BadgeVariant, string> = {
    default:  c.textMuted,
    primary:  colors.primary,
    success:  colors.success,
    warning:  colors.warning,
    error:    colors.errorLight,  // #B91C1C: white text 6.5:1
    live:     colors.accent,
  }
  // Dark text on the light fills: white on green, amber or orange is under 3:1 (#182).
  const dark = '#0A0A0A'
  const fg: Record<BadgeVariant, string> = {
    default:  isDark ? dark : '#fff',
    primary:  '#fff',
    success:  dark,
    warning:  dark,
    error:    '#fff',
    live:     dark,
  }

  return (
    <View style={[styles.badge, { backgroundColor: bg[variant] }]}>
      <Text style={[styles.text, { color: fg[variant] }]}>{label}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.full, alignSelf: 'flex-start' },
  text: { fontSize: typography.sizes.xs, fontWeight: '600' },
})
