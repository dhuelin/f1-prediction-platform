import React, { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, Alert, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { NativeStackNavigationProp } from '@react-navigation/native-stack'
import * as AppleAuthentication from 'expo-apple-authentication'
import * as Google from 'expo-auth-session/providers/google'
import { ResponseType } from 'expo-auth-session'
import * as WebBrowser from 'expo-web-browser'
import ScreenWrapper from '@/components/layout/ScreenWrapper'
import { Button, TextInput } from '@/components/ui'
import { Emblem, Stripes, Wordmark } from '@/components/brand/Brand'
import { useTheme } from '@/hooks/useTheme'
import { useAuthStore } from '@/store/authStore'
import { login, loginWithApple, loginWithGoogle } from '@/api/auth'
import { typography, spacing } from '@/theme/tokens'
import type { AuthStackParamList } from '@/navigation/AuthNavigator'
import { useT } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { usePendingInvite } from '@/lib/pendingInvite'
import Constants from 'expo-constants'
import { useServerStore } from '@/lib/server'

// Required for Google OAuth redirect handling on Android/iOS
WebBrowser.maybeCompleteAuthSession()

type Props = { navigation: NativeStackNavigationProp<AuthStackParamList, 'Login'> }

export default function LoginScreen({ navigation }: Props) {
  const { colors, isDark } = useTheme()
  const t = useT()
  const { signIn, accountDeleted, dismissAccountDeleted } = useAuthStore()
  const pendingInvite = usePendingInvite(s => s.code)

  // VoiceOver doesn't announce a view that mounts with an alert role.
  useEffect(() => {
    if (accountDeleted && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibility(t('login.accountDeleted'))
    }
  }, [accountDeleted])
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  // Shown under the fields, not as a pop-up.
  const [formError, setFormError] = useState<string | null>(null)
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null)
  const { choice: server, setChoice: setServer } = useServerStore()
  const versionTaps = useRef(0)

  // Hidden for testers: tap the version seven times to switch to the test
  // season (test.pitwall.guru) and back. Nobody is signed in here, so no
  // tokens of the other server are left behind.
  const onVersionTap = () => {
    versionTaps.current += 1
    if (versionTaps.current < 7) return
    versionTaps.current = 0
    Alert.alert(t('server.title'), t('server.message'), [
      { text: t('server.production'), onPress: () => { void setServer('build') } },
      { text: t('server.test'), onPress: () => { void setServer('test') } },
      { text: t('common.cancel'), style: 'cancel' },
    ])
  }

  // Google OAuth
  const [, , promptGoogleAsync] = Google.useAuthRequest({
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
    androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    responseType: ResponseType.IdToken,
  })

  const handleLogin = async () => {
    if (!email || !password) {
      setFormError(t('login.credentialsRequired'))
      AccessibilityInfo.announceForAccessibility(t('login.credentialsRequired'))
      haptics.warning()
      return
    }
    setLoading(true)
    setFormError(null)
    try {
      const resp = await login(email.trim().toLowerCase(), password)
      await signIn(resp.accessToken, resp.refreshToken)
    } catch (e: any) {
      const message = e?.response?.data?.message ?? t('login.failedMessage')
      setFormError(message)
      AccessibilityInfo.announceForAccessibility(message)
      haptics.error()
    } finally {
      setLoading(false)
    }
  }

  const handleGoogleLogin = async () => {
    try {
      const result = await promptGoogleAsync()
      if (result?.type !== 'success') return
      const idToken = result.params?.id_token
      if (!idToken) {
        Alert.alert(t('login.googleFailedTitle'), t('login.googleNoToken'))
        return
      }
      const resp = await loginWithGoogle(idToken)
      await signIn(resp.accessToken, resp.refreshToken)
    } catch (e: any) {
      Alert.alert(t('login.googleFailedTitle'), e?.message ?? t('common.tryAgain'))
    }
  }

  const handleAppleLogin = async () => {
    try {
      const cred = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      })
      if (!cred.identityToken) {
        Alert.alert(t('login.appleFailedTitle'), t('login.appleNoToken'))
        return
      }
      // /auth/oauth/apple/callback accepts only { idToken }; the display name
      // Apple returns has no field on the request.
      const resp = await loginWithApple(cred.identityToken)
      await signIn(resp.accessToken, resp.refreshToken)
    } catch (e: any) {
      if (e.code !== 'ERR_CANCELED') {
        Alert.alert(t('login.appleFailedTitle'), e.message)
      }
    }
  }

  return (
    <ScreenWrapper scrollable padded backdrop={<Stripes style={styles.stripes} />}>
      <View style={styles.header}>
        <Emblem size={104} />
        <View style={styles.wordmark}><Wordmark height={38} /></View>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{t('login.tagline')}</Text>
      </View>

      {pendingInvite && (
        <View accessibilityLiveRegion="polite" style={[styles.invite, { backgroundColor: colors.surface3 }]}>
          <Text style={{ color: colors.textPrimary, fontSize: typography.sizes.sm }}>{t('login.joinAfterSignIn')}</Text>
        </View>
      )}

      {accountDeleted && (
        <View
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={[styles.notice, { borderColor: colors.success, backgroundColor: colors.surface }]}
        >
          <Text style={[styles.noticeText, { color: colors.textPrimary }]}>
            {t('login.accountDeleted')}
          </Text>
          <TouchableOpacity
            onPress={dismissAccountDeleted}
            accessibilityRole="button"
            accessibilityLabel={t('common.dismiss')}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Text style={{ color: colors.textSecondary, fontSize: typography.sizes.base }}>✕</Text>
          </TouchableOpacity>
        </View>
      )}

      <TextInput
        label={t('login.emailLabel')}
        value={email}
        onChangeText={v => { setEmail(v); setFormError(null) }}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        autoComplete="email"
        textContentType="username"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordRef.current?.focus()}
        placeholder={t('login.emailPlaceholder')}
      />
      <TextInput
        ref={passwordRef}
        label={t('login.passwordLabel')}
        value={password}
        onChangeText={v => { setPassword(v); setFormError(null) }}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={handleLogin}
        placeholder="••••••••"
      />
      {formError && (
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.formError, { color: colors.error }]}>{formError}</Text>
      )}

      <TouchableOpacity
        onPress={() => navigation.navigate('ForgotPassword')}
        style={{ alignSelf: 'flex-end', marginBottom: spacing.lg }}
      >
        <Text style={{ color: colors.textSecondary, fontSize: typography.sizes.sm, fontWeight: '500' }}>{t('login.forgotPassword')}</Text>
      </TouchableOpacity>

      <Button label={t('login.submit')} onPress={handleLogin} loading={loading} fullWidth />

      {Platform.OS === 'ios' && (
        // Apple's white style on dark backgrounds: black on near-black disappears. The key
        // rebuilds the native button when the theme changes.
        <AppleAuthentication.AppleAuthenticationButton
          key={isDark ? 'white' : 'black'}
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
          buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle[isDark ? 'WHITE' : 'BLACK']}
          cornerRadius={8}
          style={{ height: 48, marginTop: spacing.md }}
          onPress={handleAppleLogin}
        />
      )}

      <Button
        label={t('login.continueWithGoogle')}
        onPress={handleGoogleLogin}
        variant="outline"
        fullWidth
        style={{ marginTop: spacing.sm }}
      />

      <TouchableOpacity
        onPress={() => navigation.navigate('Register')}
        style={{ marginTop: spacing.xl, alignItems: 'center' }}
      >
        <Text style={{ color: colors.textSecondary, fontSize: typography.sizes.sm }}>
          {t('login.noAccount')}{' '}
          <Text style={{ color: colors.brandText, fontWeight: '600' }}>{t('login.register')}</Text>
        </Text>
      </TouchableOpacity>

      <Text style={[styles.disclaimer, { color: colors.textSecondary }]}>
        {t('common.disclaimer')}
      </Text>

      {server === 'test' && (
        <Text style={[styles.version, { color: colors.warning }]}>{t('login.testServer')}</Text>
      )}
      <Text
        onPress={onVersionTap}
        suppressHighlighting
        style={[styles.version, { color: colors.textMuted }]}
      >
        {t('login.version', { version: Constants.expoConfig?.version ?? '' })}
      </Text>
    </ScreenWrapper>
  )
}

const styles = StyleSheet.create({
  invite: { borderRadius: 12, padding: spacing.md, marginBottom: spacing.md },
  formError: { fontSize: typography.sizes.sm, marginTop: -4, marginBottom: spacing.sm },
  // In the wrapper's backdrop: the screen's top right corner, under the status bar.
  stripes: { position: 'absolute', right: 0, top: 0 },
  header: { marginBottom: 28, marginTop: 56 },
  wordmark: { marginTop: 16 },
  subtitle: { fontSize: 17, marginTop: 12 },
  disclaimer: { fontSize: 12, textAlign: 'center', marginTop: 32 },
  version: { fontSize: 12, textAlign: 'center', marginTop: 12, paddingVertical: 4 },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginBottom: 16,
  },
  noticeText: { flex: 1, fontSize: 14 },
})
