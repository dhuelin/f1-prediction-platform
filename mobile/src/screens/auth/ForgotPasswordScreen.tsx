import React, { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import ScreenWrapper from '@/components/layout/ScreenWrapper'
import { Button, TextInput } from '@/components/ui'
import { useTheme } from '@/hooks/useTheme'
import { forgotPassword } from '@/api/auth'
import { useT } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { typography } from '@/theme/tokens'

export default function ForgotPasswordScreen() {
  const { colors } = useTheme()
  const t = useT()
  const navigation = useNavigation()
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | undefined>()
  const [loading, setLoading] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)

  const handleSubmit = async () => {
    const address = email.trim().toLowerCase()
    if (!address) { setError(t('recovery.emailRequired')); haptics.warning(); return }
    setLoading(true)
    setError(undefined)
    try {
      await forgotPassword(address)
      setSentTo(address)
      haptics.success()
    } catch {
      setError(t('recovery.sendError'))
      haptics.error()
    } finally {
      setLoading(false)
    }
  }

  return (
    <ScreenWrapper padded scrollable header>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.textPrimary }]}>{t('recovery.forgotTitle')}</Text>
        <Text accessibilityLiveRegion="polite" style={[styles.subtitle, { color: colors.textSecondary }]}>
          {sentTo ? t('recovery.sent', { email: sentTo }) : t('recovery.forgotIntro')}
        </Text>
      </View>
      {sentTo ? (
        <Button label={t('recovery.backToSignIn')} variant="outline" onPress={() => navigation.goBack()} fullWidth />
      ) : (
        <>
          <TextInput
            label={t('login.emailLabel')}
            value={email}
            onChangeText={v => { setEmail(v); setError(undefined) }}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="emailAddress"
            autoComplete="email"
            returnKeyType="send"
            onSubmitEditing={handleSubmit}
            placeholder={t('login.emailPlaceholder')}
            error={error}
          />
          <Button label={t('recovery.sendLink')} onPress={handleSubmit} loading={loading} fullWidth />
        </>
      )}
    </ScreenWrapper>
  )
}

const styles = StyleSheet.create({
  header: { marginBottom: 24, marginTop: 8 },
  title: { fontFamily: typography.displayBold, fontSize: 30, lineHeight: 34, marginBottom: 8 },
  subtitle: { fontSize: 15, lineHeight: 22 },
})
