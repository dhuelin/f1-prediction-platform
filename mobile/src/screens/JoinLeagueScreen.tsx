import React, { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { Button, TextInput } from '@/components/ui'
import { useTheme } from '@/hooks/useTheme'
import { joinLeague } from '@/api/leagues'
import { spacing, typography } from '@/theme/tokens'
import { useT } from '@/i18n'
import { haptics } from '@/lib/haptics'
import type { LeagueStackParamList } from '@/navigation/AppNavigator'

/** "Join a league" as a sheet over the leagues list. */
export default function JoinLeagueScreen() {
  const { colors: c } = useTheme()
  const t = useT()
  const navigation = useNavigation<NativeStackNavigationProp<LeagueStackParamList, 'JoinLeague'>>()
  const { params } = useRoute<RouteProp<LeagueStackParamList, 'JoinLeague'>>()
  const [code, setCode] = useState(params?.code ?? '')
  const [error, setError] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)

  const join = async () => {
    if (!code.trim()) { setError(t('leagues.joinCodeRequired')); haptics.warning(); return }
    setBusy(true)
    setError(undefined)
    try {
      const league = await joinLeague(code.trim().toUpperCase())
      haptics.success()
      navigation.goBack()
      navigation.navigate('LeagueDetail', { leagueId: league.id, leagueName: league.name })
    } catch (e: unknown) {
      const message = (e as { response?: { data?: { message?: unknown } } })?.response?.data?.message
      setError(typeof message === 'string' && message ? message : t('leagues.joinCodeInvalid'))
      haptics.error()
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={styles.sheet}>
      <Text accessibilityRole="header" style={[styles.title, { color: c.textPrimary }]}>{t('leagues.joinTitle')}</Text>
      <TextInput
        label={t('leagues.inviteCode')}
        value={code}
        onChangeText={v => { setCode(v); setError(undefined) }}
        autoCapitalize="characters"
        autoCorrect={false}
        autoFocus={!params?.code}
        returnKeyType="go"
        onSubmitEditing={join}
        placeholder={t('leagues.inviteCodePlaceholder')}
        error={error}
      />
      <Button label={t('leagues.join')} onPress={join} loading={busy} fullWidth />
      <Button label={t('common.cancel')} onPress={() => navigation.goBack()} variant="ghost" fullWidth style={{ marginTop: spacing.sm }} />
    </View>
  )
}

const styles = StyleSheet.create({
  sheet: { padding: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.xl },
  title: { fontFamily: typography.displayBold, fontSize: 26, marginBottom: spacing.md },
})
