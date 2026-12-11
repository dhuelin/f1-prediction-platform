import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useTheme } from '@/hooks/useTheme'
import { colors, radius, typography } from '@/theme/tokens'

type BadgeVariant = 'default' | 'primary' | 'success' | 'warning' | 'error' | 'live'

/** Tint fill with coloured text, as on the web. `live` is the one solid red badge. */
export default function Badge({ label, variant = 'default' }: { label: string; variant?: BadgeVariant }) {
  const { colors: c } = useTheme()

  const bg: Record<BadgeVariant, string> = {
    default:  c.surface3,
    primary:  c.brandTint,
    success:  c.successTint,
    warning:  c.warningTint,
    error:    c.brandTint,
    live:     colors.primary,
  }
  const fg: Record<BadgeVariant, string> = {
    default:  c.textSecondary,
    primary:  c.brandText,
    success:  c.success,
    warning:  c.warning,
    error:    c.error,
    live:     '#fff',
  }

  return (
    <View style={[styles.badge, { backgroundColor: bg[variant] }]}>
      <Text style={[styles.text, { color: fg[variant] }]}>{label}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  badge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.full, alignSelf: 'flex-start' },
  text: { fontSize: typography.sizes.xs + 1, fontWeight: '600' },
})
