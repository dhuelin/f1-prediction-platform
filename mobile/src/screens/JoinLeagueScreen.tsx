import React, { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { Button, TextInput } from '@/components/ui'
import { useTheme } from '@/hooks/useTheme'
import { joinLeague, joinLeagueById, previewInvite, type InvitePreview } from '@/api/leagues'
import { spacing, typography } from '@/theme/tokens'
import { useT } from '@/i18n'
import { haptics } from '@/lib/haptics'
import type { LeagueStackParamList } from '@/navigation/AppNavigator'

/**
 * "Join a league" as a sheet over the leagues list. An invite link
 * (https://app.pitwall.guru/join/<key>) opens it with the key filled in: the
 * code of a private league, or the id of a public one.
 */
export default function JoinLeagueScreen() {
  const { colors: c } = useTheme()
  const t = useT()
  const navigation = useNavigation<NativeStackNavigationProp<LeagueStackParamList, 'JoinLeague'>>()
  const { params } = useRoute<RouteProp<LeagueStackParamList, 'JoinLeague'>>()
  const [code, setCode] = useState(params?.code ?? '')
  const [error, setError] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)
  // From a link: which league it is, so the sheet can name it.
  const [preview, setPreview] = useState<InvitePreview | null>(null)
  useEffect(() => {
    if (!params?.code) return
    let cancelled = false
    previewInvite(params.code).then(p => { if (!cancelled) setPreview(p) }).catch(() => { /* the code still works */ })
    return () => { cancelled = true }
  }, [params?.code])

  const join = async () => {
    if (!code.trim()) { setError(t('leagues.joinCodeRequired')); haptics.warning(); return }
    setBusy(true)
    setError(undefined)
    try {
      // A public league's link carries its id, not a code.
      const league = preview && preview.visibility === 'PUBLIC' && code === params?.code
        ? await joinLeagueById(preview.leagueId, null)
        : await joinLeague(code.trim().toUpperCase())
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
      {preview && (
        <Text style={[styles.preview, { color: c.textSecondary }]}>
          {t('leagues.joinPreview', { league: preview.name, count: preview.memberCount })}
        </Text>
      )}
      {preview?.visibility !== 'PUBLIC' && (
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
      )}
      {preview?.visibility === 'PUBLIC' && error && (
        <Text accessibilityRole="alert" style={[styles.preview, { color: c.error }]}>{error}</Text>
      )}
      <Button label={t('leagues.join')} onPress={join} loading={busy} fullWidth />
      <Button label={t('common.cancel')} onPress={() => navigation.goBack()} variant="ghost" fullWidth style={{ marginTop: spacing.sm }} />
    </View>
  )
}

const styles = StyleSheet.create({
  sheet: { padding: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.xl },
  title: { fontFamily: typography.displayBold, fontSize: 26, marginBottom: spacing.md },
  preview: { fontSize: typography.sizes.base, marginBottom: spacing.md },
})
