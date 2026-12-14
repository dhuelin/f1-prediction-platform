import React from 'react'
import {
  ActivityIndicator, Platform, Pressable, StyleSheet, Text, ViewStyle
} from 'react-native'
import { useTheme } from '@/hooks/useTheme'
import { colors, radius, typography } from '@/theme/tokens'

type Variant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger'

interface Props {
  label: string
  onPress: () => void
  variant?: Variant
  loading?: boolean
  disabled?: boolean
  fullWidth?: boolean
  style?: ViewStyle
}

export default function Button({
  label, onPress, variant = 'primary', loading = false,
  disabled = false, fullWidth = false, style
}: Props) {
  const { colors: c } = useTheme()

  // One red fill per screen: `primary` is the screen's main action. `danger`
  // is an outline, so a destructive action never looks like the main one.
  const bg: Record<Variant, string> = {
    primary:   colors.primary,
    secondary: c.surface3,
    outline:   'transparent',
    ghost:     'transparent',
    danger:    'transparent',
  }
  const fg: Record<Variant, string> = {
    primary:   '#fff',
    secondary: c.textPrimary,
    outline:   c.textPrimary,
    ghost:     c.textSecondary,
    danger:    c.brandText,
  }
  const borderColor =
    variant === 'outline' ? c.borderStrong : variant === 'danger' ? c.brandText : 'transparent'
  const isDisabled = disabled || loading

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      // Android: the system ripple. iOS: a short dim while held, like UIButton.
      android_ripple={{ color: variant === 'primary' ? 'rgba(255,255,255,0.24)' : c.surface3 }}
      style={({ pressed }) => [
        styles.base,
        { backgroundColor: bg[variant], borderColor, opacity: isDisabled ? 0.4 : pressed && Platform.OS === 'ios' ? 0.7 : 1 },
        fullWidth && { alignSelf: 'stretch' },
        style,
      ]}
    >
      {loading
        ? <ActivityIndicator color={fg[variant]} size="small" />
        : <Text style={[styles.label, { color: fg[variant] }]}>{label}</Text>}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  base: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    overflow: 'hidden', // keeps the Android ripple inside the corners
  },
  label: {
    fontSize: typography.sizes.base,
    fontWeight: typography.weights.semibold,
  },
})
