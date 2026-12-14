import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useTheme } from '@/hooks/useTheme'
import { colors, typography } from '@/theme/tokens'

interface Props {
  name: string
  size?: number
  /** The signed-in user: a brand ring, the only colour an avatar carries. */
  me?: boolean
}

export default function Avatar({ name, size = 40, me = false }: Props) {
  const { colors: c } = useTheme()
  const initials = name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()
  return (
    <View
      style={[
        styles.circle,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: c.surface3 },
        me && { borderWidth: 2, borderColor: colors.primary },
      ]}
      accessibilityLabel={name}
      accessibilityRole="image"
    >
      <Text style={[styles.text, { fontSize: size * 0.45, color: c.textPrimary }]}>{initials}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  circle: { justifyContent: 'center', alignItems: 'center' },
  text: { fontFamily: typography.display },
})
