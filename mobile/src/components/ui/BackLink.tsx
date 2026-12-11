import React from 'react'
import { Pressable, StyleSheet, Text } from 'react-native'
import Icon from './Icon'
import { useTheme } from '@/hooks/useTheme'

/** The way back at the top of a pushed screen (the stacks hide the native header). */
export default function BackLink({ label, accessibilityLabel, onPress }: { label: string; accessibilityLabel?: string; onPress: () => void }) {
  const { colors: c } = useTheme()
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      hitSlop={8}
      style={({ pressed }) => [styles.box, pressed && { opacity: 0.6 }]}
    >
      <Icon name="chevronLeft" color={c.textSecondary} size={20} />
      <Text maxFontSizeMultiplier={1.4} style={[styles.text, { color: c.textSecondary }]}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 44, alignSelf: 'flex-start', marginLeft: -4 },
  text: { fontSize: 15, fontWeight: '500' },
})
