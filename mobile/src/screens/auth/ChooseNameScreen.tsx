import React, { useState } from 'react'
import { AccessibilityInfo, StyleSheet, Text } from 'react-native'
import { isAxiosError } from 'axios'
import ScreenWrapper from '@/components/layout/ScreenWrapper'
import { Button, TextInput } from '@/components/ui'
import { useTheme } from '@/hooks/useTheme'
import { useAuthStore } from '@/store/authStore'
import { updateProfile } from '@/api/auth'
import { haptics } from '@/lib/haptics'
import { spacing, typography } from '@/theme/tokens'
import { useT } from '@/i18n'

/**
 * The first thing after a Google or Apple sign-up: those accounts start with a
 * made-up name that no friend would recognise (#380). Also after the owner has
 * reset an offensive name.
 */
export default function ChooseNameScreen() {
  const { colors: c } = useTheme()
  const t = useT()
  const setUser = useAuthStore(s => s.setUser)
  const clearAuth = useAuthStore(s => s.clearAuth)
  // An older made-up name can be the player's own by now; "Player 482913" is nobody's.
  const current = useAuthStore(s => s.user?.username ?? '')
  const [name, setName] = useState(/^Player \d+$/.test(current) ? '' : current)
  const [error, setError] = useState<string>()
  const [saving, setSaving] = useState(false)

  const fail = (message: string) => {
    setError(message)
    AccessibilityInfo.announceForAccessibility(message)
    haptics.warning()
  }

  const save = async () => {
    const chosen = name.trim()
    if (chosen.length < 3 || chosen.length > 50) { fail(t('profile.nameLength')); return }
    setSaving(true)
    setError(undefined)
    try {
      setUser(await updateProfile(chosen))
    } catch (e) {
      const res = isAxiosError(e) ? e.response : undefined
      fail(res?.status === 409 ? t('profile.nameTaken') : res?.status === 400 && res.data?.message ? res.data.message : t('profile.nameSaveError'))
      setSaving(false)
    }
  }

  return (
    <ScreenWrapper scrollable padded>
      <Text accessibilityRole="header" style={[styles.title, { color: c.textPrimary }]}>{t('chooseName.title')}</Text>
      <Text style={[styles.body, { color: c.textSecondary }]}>{t('chooseName.body')}</Text>
      <TextInput
        label={t('register.displayNameLabel')}
        value={name}
        onChangeText={v => { setName(v); setError(undefined) }}
        placeholder={t('register.displayNamePlaceholder')}
        autoFocus
        autoComplete="nickname"
        textContentType="nickname"
        maxLength={50}
        returnKeyType="go"
        onSubmitEditing={save}
        error={error}
      />
      <Button label={t('chooseName.submit')} onPress={save} loading={saving} fullWidth />
      <Button label={t('profile.signOut')} onPress={() => { void clearAuth() }} variant="ghost" fullWidth style={{ marginTop: spacing.sm }} />
    </ScreenWrapper>
  )
}

const styles = StyleSheet.create({
  title: { fontFamily: typography.display, fontSize: 36, lineHeight: 38, marginTop: spacing.xl },
  body: { fontSize: 16, lineHeight: 22, marginTop: spacing.sm, marginBottom: spacing.lg },
})
