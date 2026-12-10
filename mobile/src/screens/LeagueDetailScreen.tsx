import React, { useEffect, useState } from 'react'
import { Alert, FlatList, StyleSheet, Text, View } from 'react-native'
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import ScreenWrapper from '@/components/layout/ScreenWrapper'
import { Avatar, Badge, Button, Loader } from '@/components/ui'
import { useAuthStore } from '@/store/authStore'
import { useTheme } from '@/hooks/useTheme'
import { getLeague, getMembers, getStandings, leaveLeague } from '@/api/leagues'
import { spacing, typography } from '@/theme/tokens'
import type { League, LeagueMember, Standing } from '@/api/types'
import type { LeagueStackParamList } from '@/navigation/AppNavigator'

type RoutePropType = RouteProp<LeagueStackParamList, 'LeagueDetail'>

export default function LeagueDetailScreen() {
  const { colors: c } = useTheme()
  const { params } = useRoute<RoutePropType>()
  const [league, setLeague] = useState<League | null>(null)
  const [standings, setStandings] = useState<Standing[]>([])
  // Standings carry user ids only; usernames come from the members endpoint.
  const [members, setMembers] = useState<LeagueMember[]>([])
  const [loading, setLoading] = useState(true)
  const [leaving, setLeaving] = useState(false)
  const navigation = useNavigation<NativeStackNavigationProp<LeagueStackParamList>>()
  const userId = useAuthStore(s => s.user?.id)

  useEffect(() => {
    const load = async () => {
      try {
        const [l, s, m] = await Promise.all([
          getLeague(params.leagueId),
          getStandings(params.leagueId),
          getMembers(params.leagueId).catch(() => [] as LeagueMember[]),
        ])
        setLeague(l)
        setStandings(s)
        setMembers(m)
      } catch { /* ignore */ }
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

  if (loading) return <Loader />

  const usernameById = new Map(members.map(m => [m.userId, m.username]))
  const usernameFor = (userId: string) =>
    usernameById.get(userId) ?? `User ${userId.slice(0, 8)}`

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
          <Text style={[styles.races, { color: c.textMuted }]}>Rank {item.rank}</Text>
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
          {league?.memberCount} members · Invite: {league?.inviteCode}
        </Text>
      </View>

      <FlatList
        data={standings}
        keyExtractor={s => s.userId}
        renderItem={renderStanding}
        ListHeaderComponent={
          <Text style={[styles.sectionTitle, { color: c.textMuted }]}>STANDINGS</Text>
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
          ) : null
        }
      />
    </ScreenWrapper>
  )
}

const styles = StyleSheet.create({
  footer: { marginTop: spacing.xl },
  header: { padding: spacing.md, borderBottomWidth: 1, marginBottom: spacing.sm },
  leagueName: { fontSize: typography.sizes.xl, fontWeight: '700' },
  leagueMeta: { fontSize: typography.sizes.sm, marginTop: 4 },
  sectionTitle: { fontSize: typography.sizes.xs, fontWeight: '700', letterSpacing: 1.5, marginBottom: spacing.sm, paddingHorizontal: spacing.md },
  list: { paddingBottom: 40 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2, borderBottomWidth: 1, gap: spacing.sm },
  rank: { width: 28, fontSize: typography.sizes.base, fontWeight: '700', textAlign: 'center' },
  rowInfo: { flex: 1 },
  displayName: { fontSize: typography.sizes.base, fontWeight: '600' },
  races: { fontSize: typography.sizes.xs },
  points: { fontSize: typography.sizes.lg, fontWeight: '800' },
  empty: { textAlign: 'center', paddingTop: 40 },
})
