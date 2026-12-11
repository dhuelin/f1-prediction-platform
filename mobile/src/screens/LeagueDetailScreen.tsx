import React, { useEffect, useState } from 'react'
import { Alert, FlatList, Platform, Share, StyleSheet, Text, View } from 'react-native'
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import ScreenWrapper from '@/components/layout/ScreenWrapper'
import { Avatar, Badge, Button, Loader } from '@/components/ui'
import { useAuthStore } from '@/store/authStore'
import { useTheme } from '@/hooks/useTheme'
import { getConfig, getLeague, getMembers, getStandings, leaveLeague } from '@/api/leagues'
import HowPointsWorkSheet from '@/components/HowPointsWorkSheet'
import { spacing, typography } from '@/theme/tokens'
import { getCurrentSeasonCalendar } from '@/api/f1data'
import { raceLabel, standingsRows, useShareCard } from '@/share/ShareCard'
import type { League, LeagueMember, LeagueScoringConfig, Standing } from '@/api/types'
import type { LeagueStackParamList } from '@/navigation/AppNavigator'

// Invite links open the web app, which works logged out (#179).
const WEB_APP_URL = process.env.EXPO_PUBLIC_WEB_APP_URL ?? 'https://app.pitwall.guru'

type RoutePropType = RouteProp<LeagueStackParamList, 'LeagueDetail'>

export default function LeagueDetailScreen() {
  const { colors: c } = useTheme()
  const { params } = useRoute<RoutePropType>()
  const [league, setLeague] = useState<League | null>(null)
  const [standings, setStandings] = useState<Standing[]>([])
  // Standings carry user ids only; usernames come from the members endpoint.
  const [members, setMembers] = useState<LeagueMember[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [config, setConfig] = useState<LeagueScoringConfig | null>(null)
  const [rulesOpen, setRulesOpen] = useState(false)
  const navigation = useNavigation<NativeStackNavigationProp<LeagueStackParamList>>()
  const userId = useAuthStore(s => s.user?.id)
  const { host: shareHost, share: shareCard, sharing } = useShareCard()

  useEffect(() => {
    const load = async () => {
      try {
        const [l, s, m, cfg] = await Promise.all([
          getLeague(params.leagueId),
          getStandings(params.leagueId).catch(() => [] as Standing[]),
          getMembers(params.leagueId).catch(() => [] as LeagueMember[]),
          getConfig(params.leagueId).catch(() => null),
        ])
        setConfig(cfg)
        setLeague(l)
        setStandings(s)
        setMembers(m)
        setLoadError(null)
      } catch (e: unknown) {
        const status = (e as { response?: { status?: number } })?.response?.status
        setLoadError(status === 403
          ? 'This is a private league, and you’re not a member.'
          : status === 404
            ? 'This league doesn’t exist or was deleted.'
            : 'Couldn’t load this league. Check your connection and try again.')
      }
      finally { setLoading(false) }
    }
    load()
  }, [params.leagueId])

  const isAdmin = !!league && league.adminUserId === userId
  const ADMIN_FIRST = 'You’re the admin. Make another member admin (Members tab on the web app), then you can leave.'

  const backToLeagues = () => {
    // Opened from a notification there may be nothing behind this screen.
    if (navigation.canGoBack()) navigation.goBack()
    else navigation.navigate('Leagues')
  }

  const doLeave = async () => {
    setLeaving(true)
    try {
      await leaveLeague(params.leagueId)
      backToLeagues()
    } catch (e: any) {
      setLeaving(false)
      const status = e?.response?.status
      if (status === 404) {
        Alert.alert('Leave league', 'This league no longer exists.')
        backToLeagues()
        return
      }
      Alert.alert('Leave league', status === 409 ? ADMIN_FIRST : 'Couldn’t leave the league. Please try again.')
    }
  }

  // The member count may be stale, so the server has the final say (409 for an
  // admin who isn't the last member).
  const confirmLeave = () => {
    const lastMember = (league?.memberCount ?? 0) <= 1
    Alert.alert(
      'Leave league?',
      isAdmin
        ? lastMember
          ? 'You’re the last member, so the league will be deleted.'
          : ADMIN_FIRST
        : 'Your points in this league are removed. Your predictions still count in your other leagues.',
      isAdmin && !lastMember
        ? [{ text: 'OK' }]
        : [
            { text: 'Cancel', style: 'cancel' },
            { text: isAdmin ? 'Delete league' : 'Leave', style: 'destructive', onPress: doLeave },
          ],
    )
  }

  const inviteKey = league ? (league.visibility === 'PRIVATE' ? league.inviteCode : league.id) : null
  const shareInvite = () => {
    if (!league || !inviteKey) return
    const url = `${WEB_APP_URL}/join/${inviteKey}`
    const text = `Join my league “${league.name}” on Pitwall Guru and predict every race`
    // iOS shows `url` as its own item, so leave it out of the text; Android only reads `message`.
    Share.share(
      Platform.OS === 'ios'
        ? { title: league.name, message: `${text}.`, url }
        : { title: league.name, message: `${text}: ${url}` },
    ).catch(() => Alert.alert('Share invite', `Couldn’t open the share sheet. Send this link: ${url}`))
  }

  if (loading) return <Loader />

  if (!league && loadError) {
    return (
      <ScreenWrapper>
        <View style={{ padding: 24 }}>
          <Text style={[styles.leagueName, { color: c.textPrimary }]}>League unavailable</Text>
          <Text style={[styles.leagueMeta, { color: c.textMuted }]}>{loadError}</Text>
        </View>
      </ScreenWrapper>
    )
  }

  const usernameById = new Map(members.map(m => [m.userId, m.username]))
  const usernameFor = (userId: string) =>
    usernameById.get(userId) ?? `User ${userId.slice(0, 8)}`

  const shareStandings = () => {
    if (!league || standings.length === 0) return
    void shareCard(async () => {
      // "after <race>": the latest finished race. Leave it out if the calendar fails.
      let after = ''
      try {
        const calendar = await getCurrentSeasonCalendar()
        const last = calendar.races
          .filter(r => r.status === 'finished')
          .sort((a, b) => b.raceDateTime.localeCompare(a.raceDateTime))[0]
        if (last) after = `after ${raceLabel(last.name)}`
      } catch { /* the image works without it */ }
      return {
        eyebrow: league.name,
        title: after ? `Standings ${after}` : 'Standings',
        rows: standingsRows(standings, usernameFor, userId),
      }
    }, `${league.name} standings`)
  }

  const renderStanding = ({ item, index }: { item: Standing; index: number }) => {
    const username = usernameFor(item.userId)
    const medal = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : null
    return (
      <View style={[styles.row, { borderBottomColor: c.border }]}>
        <Text style={[styles.rank, { color: index < 3 ? c.primary : c.textMuted }]}>
          {medal ?? item.rank}
        </Text>
        <Avatar name={username} size={36} />
        <View style={styles.rowInfo}>
          <Text style={[styles.displayName, { color: c.textPrimary }]}>{username}</Text>
          <Text style={[styles.races, { color: c.textMuted }]}>
            Rank {item.rank}{item.seasonPoints > 0 ? ` · incl. ${item.seasonPoints} pts from season picks` : ''}
          </Text>
        </View>
        <Text style={[styles.points, { color: c.primary }]}>{item.totalPoints} pts</Text>
      </View>
    )
  }

  return (
    <ScreenWrapper>
      <View style={[styles.header, { backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <Text style={[styles.leagueName, { color: c.textPrimary }]}>{league?.name}</Text>
        {league?.founding && <View style={{ marginTop: 4 }}><Badge label="Founding league" variant="primary" /></View>}
        <Text style={[styles.leagueMeta, { color: c.textMuted }]}>
          {league?.memberCount} members{league?.inviteCode ? ` · Invite code: ${league.inviteCode}` : ''}
        </Text>
        {inviteKey && (
          <View style={styles.shareRow}>
            <Button label="Share invite" onPress={shareInvite} fullWidth />
          </View>
        )}
        {league && members.some(m => m.userId === userId) && (
          <View style={styles.shareRow}>
            <Button label="Everyone’s picks" variant="outline" fullWidth
              onPress={() => navigation.navigate('LeaguePicks', { leagueId: league.id, leagueName: league.name })} />
          </View>
        )}
        {config && league && (
          <View style={styles.shareRow}>
            <Button label="How points work" variant="ghost" onPress={() => setRulesOpen(true)} fullWidth />
            <HowPointsWorkSheet visible={rulesOpen} onClose={() => setRulesOpen(false)}
              leagues={[{ id: league.id, name: league.name, config }]} />
          </View>
        )}
        {isAdmin && league && (
          <View style={styles.shareRow}>
            <Button
              label="Scoring rules"
              variant="outline"
              onPress={() => navigation.navigate('LeagueSettings', { leagueId: league.id, leagueName: league.name })}
              fullWidth
            />
          </View>
        )}
      </View>

      <FlatList
        data={standings}
        keyExtractor={s => s.userId}
        renderItem={renderStanding}
        ListHeaderComponent={
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: c.textMuted }]}>STANDINGS</Text>
            {standings.length > 0 && (
              <Button label="Share standings" variant="outline" onPress={shareStandings} loading={sharing} />
            )}
          </View>
        }
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: c.textMuted }]}>No standings yet.</Text>
        }
        ListFooterComponent={
          league ? (
            <View style={styles.footer}>
              <Button label="Leave league" variant="danger" onPress={confirmLeave} loading={leaving} fullWidth />
            </View>
          ) : undefined
        }
      />
      {shareHost}
    </ScreenWrapper>
  )
}

const styles = StyleSheet.create({
  footer: { marginTop: spacing.xl },
  shareRow: { marginTop: spacing.md },
  header: { padding: spacing.md, borderBottomWidth: 1, marginBottom: spacing.sm },
  leagueName: { fontSize: typography.sizes.xl, fontWeight: '700' },
  leagueMeta: { fontSize: typography.sizes.sm, marginTop: 4 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.md, marginBottom: spacing.sm },
  sectionTitle: { fontSize: typography.sizes.xs, fontWeight: '700', letterSpacing: 1.5 },
  list: { paddingBottom: 40 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2, borderBottomWidth: 1, gap: spacing.sm },
  rank: { width: 28, fontSize: typography.sizes.base, fontWeight: '700', textAlign: 'center' },
  rowInfo: { flex: 1 },
  displayName: { fontSize: typography.sizes.base, fontWeight: '600' },
  races: { fontSize: typography.sizes.xs },
  points: { fontSize: typography.sizes.lg, fontWeight: '800' },
  empty: { textAlign: 'center', paddingTop: 40 },
})
