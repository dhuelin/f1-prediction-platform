import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useTheme } from '@/hooks/useTheme'
import { useT } from '@/i18n'
import { openPage, PRIVACY_URL, SUPPORT_URL } from '@/lib/links'

/** Privacy policy and support for the screens before sign-in; Profile has them as rows. */
export default function LegalLinks() {
  const { colors: c } = useTheme()
  const t = useT()
  const link = (label: string, url: string) => (
    <Pressable
      onPress={() => openPage(url)}
      accessibilityRole="link"
      android_ripple={{ color: c.surface3 }}
      style={({ pressed }) => [styles.link, pressed && { opacity: 0.6 }]}
    >
      <Text style={[styles.text, { color: c.textSecondary }]}>{label}</Text>
    </Pressable>
  )
  return (
    <View style={styles.row}>
      {link(t('profile.privacy'), PRIVACY_URL)}
      {link(t('profile.support'), SUPPORT_URL)}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 8, marginTop: 16 },
  link: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
  text: { fontSize: 14, fontWeight: '600', textDecorationLine: 'underline' },
})
