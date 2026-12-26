import React, { useEffect, useState } from 'react'
import { AccessibilityInfo, ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { Button, TextInput } from '@/components/ui'
import { confirmReportName } from '@/lib/reportName'
import { useTheme } from '@/hooks/useTheme'
import { joinLeague, joinLeagueById, previewInvite, type InvitePreview } from '@/api/leagues'
import { spacing, typography } from '@/theme/tokens'
import { useT } from '@/i18n'
import { haptics } from '@/lib/haptics'
import type { LeagueStackParamList } from '@/navigation/AppNavigator'

type LinkState = 'none' | 'loading' | 'ready' | 'broken'

/**
 * "Join a league" as a sheet over the leagues list. An invite link
 * (https://app.pitwall.guru/join/<key>) opens it with the key: the code of a
 * private league or the id of a public one. Then the sheet names the league
 * and needs one tap, like the web app's join page.
 */
export default function JoinLeagueScreen() {
  const { colors: c } = useTheme()
  const t = useT()
  const navigation = useNavigation<NativeStackNavigationProp<LeagueStackParamList, 'JoinLeague'>>()
  const { params } = useRoute<RouteProp<LeagueStackParamList, 'JoinLeague'>>()
  const linkKey = params?.code
  const [code, setCode] = useState(linkKey ?? '')
  const [error, setError] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<InvitePreview | null>(null)
  const [link, setLink] = useState<LinkState>(linkKey ? 'loading' : 'none')

  // A link (also a second one while the sheet is open): look the league up.
  useEffect(() => {
    if (!linkKey) return
    let cancelled = false
    setCode(linkKey)
    setPreview(null)
    setError(undefined)
    setLink('loading')
    previewInvite(linkKey)
      .then(p => { if (!cancelled) { setPreview(p); setLink('ready') } })
      .catch(() => { if (!cancelled) { setLink('broken'); setCode('') } })
    return () => { cancelled = true }
  }, [linkKey])

  const openLeague = (id: string, name: string) => {
    navigation.goBack()
    navigation.navigate('LeagueDetail', { leagueId: id, leagueName: name })
  }

  const showError = (message: string) => {
    setError(message)
    AccessibilityInfo.announceForAccessibility(message)
  }

  const join = async () => {
    const fromLink = link === 'ready' && preview !== null
    if (!fromLink && !code.trim()) { showError(t('leagues.joinCodeRequired')); haptics.warning(); return }
    setBusy(true)
    setError(undefined)
    try {
      const league = fromLink && preview.visibility === 'PUBLIC'
        ? await joinLeagueById(preview.leagueId, null)
        : await joinLeague((fromLink ? linkKey! : code).trim().toUpperCase())
      haptics.success()
      openLeague(league.id, league.name)
    } catch (e: unknown) {
      const res = (e as { response?: { status?: number; data?: { message?: unknown } } })?.response
      // Already in it: just open it.
      if (res?.status === 409 && preview) { openLeague(preview.leagueId, preview.name); return }
      const message = res?.data?.message
      showError(typeof message === 'string' && message ? message : t('leagues.joinCodeInvalid'))
      haptics.error()
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={styles.sheet}>
      <Text accessibilityRole="header" style={[styles.title, { color: c.textPrimary }]}>{t('leagues.joinTitle')}</Text>
      {link === 'loading' && <ActivityIndicator color={c.textSecondary} style={styles.preview} />}
      {link === 'ready' && preview && (
        <Text style={[styles.preview, styles.league, { color: c.textPrimary }]}>
          {t('leagues.joinPreview', { league: preview.name, count: preview.memberCount })}
        </Text>
      )}
      {link === 'broken' && <Text style={[styles.preview, { color: c.textSecondary }]}>{t('leagues.joinLinkBroken')}</Text>}
      {(link === 'none' || link === 'broken') && (
        <TextInput
          label={t('leagues.inviteCode')}
          value={code}
          onChangeText={v => { setCode(v); setError(undefined) }}
          autoCapitalize="characters"
          autoCorrect={false}
          autoFocus
          returnKeyType="go"
          onSubmitEditing={join}
          placeholder={t('leagues.inviteCodePlaceholder')}
          error={error}
        />
      )}
      {link === 'ready' && error && (
        <Text accessibilityLiveRegion="polite" style={[styles.preview, { color: c.error }]}>{error}</Text>
      )}
      <Button label={t('leagues.join')} onPress={join} loading={busy} disabled={link === 'loading'} fullWidth />
      <Button label={t('common.cancel')} onPress={() => navigation.goBack()} variant="ghost" fullWidth style={{ marginTop: spacing.sm }} />
      {link === 'ready' && preview?.visibility === 'PUBLIC' && (
        <Button label={t('reportName.linkLeague')} onPress={() => confirmReportName(t, 'LEAGUE', preview.leagueId, preview.name)} variant="ghost" fullWidth />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  sheet: { padding: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.xl },
  title: { fontFamily: typography.displayBold, fontSize: 26, marginBottom: spacing.md },
  preview: { fontSize: typography.sizes.base, marginBottom: spacing.md },
  league: { fontWeight: '600' },
})
