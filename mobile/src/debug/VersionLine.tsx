import React, { useRef } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useTheme } from '@/hooks/useTheme'
import { useT } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { APP_BUILD, APP_VERSION } from './build'
import { useDebugStore } from './debugStore'

const TAPS = 7

/**
 * The version, at the end of Profile and the sign-in screen. Seven taps turn on
 * debug mode (like Android's developer options) and open it; while it is on, a
 * link below the version opens it.
 */
export default function VersionLine({ onOpen }: { onOpen: () => void }) {
  const { colors: c } = useTheme()
  const t = useT()
  const { enabled, setEnabled } = useDebugStore()
  const taps = useRef(0)

  const onTap = () => {
    if (enabled) return
    taps.current += 1
    if (taps.current < TAPS) return
    taps.current = 0
    haptics.select()
    setEnabled(true)
    onOpen()
  }

  return (
    <View style={styles.wrap}>
      <Text onPress={onTap} suppressHighlighting style={[styles.version, { color: c.textMuted }]}>
        {APP_BUILD ? t('debug.versionBuild', { version: APP_VERSION, build: APP_BUILD }) : t('login.version', { version: APP_VERSION })}
      </Text>
      {enabled && (
        <Pressable
          onPress={onOpen}
          accessibilityRole="button"
          android_ripple={{ color: c.surface3 }}
          style={({ pressed }) => [styles.link, pressed && { backgroundColor: c.surface3 }]}
        >
          <Text style={[styles.linkText, { color: c.textSecondary }]}>{t('debug.title')}</Text>
        </Pressable>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', marginTop: 12 },
  version: { fontSize: 12, textAlign: 'center', paddingVertical: 4, paddingHorizontal: 16 },
  link: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 8 },
  linkText: { fontSize: 14, fontWeight: '600' },
})
