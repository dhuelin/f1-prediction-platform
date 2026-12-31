import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { colors, typography } from '@/theme/tokens'

/** Helmet colours: white initials read on all of them (5:1 or better), and none is the brand red. */
const HELMETS = ['#3B5BA9', '#7A4FB5', '#1F7A6D', '#9A5B13', '#A23B72', '#4B6478']

/** The same player has the same colour everywhere, on every phone. */
function helmet(name: string): string {
  let sum = 0
  for (const ch of name) sum = (sum * 31 + ch.charCodeAt(0)) % 9973
  return HELMETS[sum % HELMETS.length]
}

interface Props {
  name: string
  size?: number
  /** The signed-in user: a brand ring. */
  me?: boolean
}

export default function Avatar({ name, size = 40, me = false }: Props) {
  const initials = name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()
  return (
    <View
      style={[
        styles.circle,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: helmet(name) },
        me && { borderWidth: 2, borderColor: colors.primary },
      ]}
      accessibilityLabel={name}
      accessibilityRole="image"
    >
      <Text style={[styles.text, { fontSize: size * 0.45, color: '#fff' }]}>{initials}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  circle: { justifyContent: 'center', alignItems: 'center' },
  text: { fontFamily: typography.display },
})
