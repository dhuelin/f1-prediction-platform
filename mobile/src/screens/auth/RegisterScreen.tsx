import React, { useState } from 'react'
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { NativeStackNavigationProp } from '@react-navigation/native-stack'
import ScreenWrapper from '@/components/layout/ScreenWrapper'
import { Button, TextInput } from '@/components/ui'
import { useTheme } from '@/hooks/useTheme'
import { useAuthStore } from '@/store/authStore'
import { register } from '@/api/auth'
import { typography } from '@/theme/tokens'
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

  const handleRegister = async () => {
    if (!displayName || !email || !password || !confirm) { Alert.alert(t('common.error'), t('register.allRequired')); return }
    if (password !== confirm) { Alert.alert(t('common.error'), t('register.passwordMismatch')); return }
    if (password.length < 8) { Alert.alert(t('common.error'), t('register.passwordTooShort')); return }
    setLoading(true)
    try {
      const resp = await register(email.trim().toLowerCase(), password, displayName.trim())
      await signIn(resp.accessToken, resp.refreshToken)
    } catch (e: any) {
      Alert.alert(t('register.failedTitle'), e?.response?.data?.message ?? t('common.tryAgain'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <ScreenWrapper scrollable padded header>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.textPrimary }]}>{t('register.title')}</Text>
      </View>

      <TextInput label={t('register.displayNameLabel')} value={displayName} onChangeText={setDisplayName} autoComplete="name" placeholder={t('register.displayNamePlaceholder')} />
      <TextInput label={t('login.emailLabel')} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" placeholder={t('login.emailPlaceholder')} />
      <TextInput label={t('login.passwordLabel')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" placeholder="••••••••" />
      <TextInput label={t('register.confirmLabel')} value={confirm} onChangeText={setConfirm} secureTextEntry placeholder="••••••••" />

      <Button label={t('register.submit')} onPress={handleRegister} loading={loading} fullWidth />

      <TouchableOpacity onPress={() => navigation.navigate('Login')} style={{ marginTop: 24, alignItems: 'center' }}>
        <Text style={{ color: colors.textSecondary, fontSize: typography.sizes.sm }}>
          {t('register.haveAccount')}{' '}
          <Text style={{ color: colors.brandText, fontWeight: '600' }}>{t('login.submit')}</Text>
        </Text>
      </TouchableOpacity>
    </ScreenWrapper>
  )
}

const styles = StyleSheet.create({
  header: { marginBottom: 32, marginTop: 24 },
  title: { fontFamily: typography.display, fontSize: 36, lineHeight: 38 },
})
