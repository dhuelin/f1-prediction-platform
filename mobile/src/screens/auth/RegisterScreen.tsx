import React, { useRef, useState } from 'react'
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native'
import { NativeStackNavigationProp } from '@react-navigation/native-stack'
import ScreenWrapper from '@/components/layout/ScreenWrapper'
import { Button, TextInput } from '@/components/ui'
import LegalLinks from '@/components/LegalLinks'
import { useTheme } from '@/hooks/useTheme'
import { useAuthStore } from '@/store/authStore'
import { register } from '@/api/auth'
import { spacing, typography } from '@/theme/tokens'
import { haptics } from '@/lib/haptics'
import type { AuthStackParamList } from '@/navigation/AuthNavigator'
import { useT } from '@/i18n'

type Props = { navigation: NativeStackNavigationProp<AuthStackParamList, 'Register'> }

export default function RegisterScreen({ navigation }: Props) {
  const { colors } = useTheme()
  const t = useT()
  const { signIn } = useAuthStore()
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  // Errors sit under the field they are about (or above the button), not in pop-ups.
  const [errors, setErrors] = useState<{ password?: string; confirm?: string; form?: string }>({})
  const emailRef = useRef<React.ComponentRef<typeof TextInput>>(null)
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null)
  const confirmRef = useRef<React.ComponentRef<typeof TextInput>>(null)

  // Errors are announced (iOS has no live regions) and the field gets focus.
  const fail = (e: typeof errors) => {
    setErrors(e)
    haptics.warning()
    const message = e.password ?? e.confirm ?? e.form
    if (message) AccessibilityInfo.announceForAccessibility(message)
    if (e.password) passwordRef.current?.focus()
    else if (e.confirm) confirmRef.current?.focus()
  }

  const handleRegister = async () => {
    if (!displayName || !email || !password || !confirm) { fail({ form: t('register.allRequired') }); return }
    if (password.length < 8) { fail({ password: t('register.passwordTooShort') }); return }
    if (password !== confirm) { fail({ confirm: t('register.passwordMismatch') }); return }
    setLoading(true)
    setErrors({})
    try {
      const resp = await register(email.trim().toLowerCase(), password, displayName.trim())
      await signIn(resp.accessToken, resp.refreshToken)
    } catch (e: any) {
      const form = t('register.failedWithReason', { reason: e?.response?.data?.message ?? t('common.tryAgain') })
      setErrors({ form })
      AccessibilityInfo.announceForAccessibility(form)
      haptics.error()
    } finally {
      setLoading(false)
    }
  }

  return (
    <ScreenWrapper scrollable padded header>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.textPrimary }]}>{t('register.title')}</Text>
      </View>

      <TextInput
        label={t('register.displayNameLabel')} value={displayName} onChangeText={v => { setDisplayName(v); setErrors({}) }}
        autoComplete="nickname" textContentType="nickname" returnKeyType="next" submitBehavior="submit"
        onSubmitEditing={() => emailRef.current?.focus()} placeholder={t('register.displayNamePlaceholder')}
      />
      <TextInput
        ref={emailRef} label={t('login.emailLabel')} value={email} onChangeText={v => { setEmail(v); setErrors({}) }}
        autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" textContentType="username"
        returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => passwordRef.current?.focus()} placeholder={t('login.emailPlaceholder')}
      />
      <TextInput
        ref={passwordRef} label={t('login.passwordLabel')} value={password} onChangeText={v => { setPassword(v); setErrors({}) }}
        secureTextEntry autoComplete="new-password" textContentType="newPassword" passwordRules="minlength: 8;"
        returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => confirmRef.current?.focus()} placeholder="••••••••"
        error={errors.password}
      />
      <TextInput
        ref={confirmRef} label={t('register.confirmLabel')} value={confirm} onChangeText={v => { setConfirm(v); setErrors({}) }}
        secureTextEntry autoComplete="new-password" textContentType="newPassword" returnKeyType="go" onSubmitEditing={handleRegister}
        placeholder="••••••••" error={errors.confirm}
      />
      {errors.form && (
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.formError, { color: colors.error }]}>{errors.form}</Text>
      )}

      <Button label={t('register.submit')} onPress={handleRegister} loading={loading} fullWidth />

      <Pressable onPress={() => navigation.popTo('Login')} accessibilityRole="link" style={({ pressed }) => [{ marginTop: 24, alignItems: 'center', minHeight: 44, justifyContent: 'center' }, pressed && { opacity: 0.6 }]}>
        <Text style={{ color: colors.textSecondary, fontSize: typography.sizes.sm }}>
          {t('register.haveAccount')}{' '}
          <Text style={{ color: colors.brandText, fontWeight: '600' }}>{t('login.submit')}</Text>
        </Text>
      </Pressable>
      <LegalLinks />
    </ScreenWrapper>
  )
}

const styles = StyleSheet.create({
  header: { marginBottom: 24, marginTop: 8 },
  title: { fontFamily: typography.display, fontSize: 36, lineHeight: 38 },
  formError: { fontSize: typography.sizes.sm, marginTop: -4, marginBottom: spacing.sm },
})
