import React, { useCallback, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { CountdownCircleTimer } from 'react-native-countdown-circle-timer'
import ScreenWrapper from '@/components/layout/ScreenWrapper'
import { Button, Card, Loader } from '@/components/ui'
import { useTheme } from '@/hooks/useTheme'
import { useAuthStore } from '@/store/authStore'
import { getCurrentSeasonCalendar, getNextRace } from '@/api/f1data'
import { getMembers, getMyLeagues, getStandings } from '@/api/leagues'
import { rankSummary } from '@/lib/standing'
import { useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import type { HomeStackParamList } from '@/navigation/AppNavigator'
import { colors, spacing, typography } from '@/theme/tokens'
import { useFocusEffect } from '@react-navigation/native'
import { maybeAskForRating } from '@/review/ratingPrompt'
import SeasonPicksCard from '@/components/SeasonPicksCard'
import type { Race, League } from '@/api/types'

type Nav = NativeStackNavigationProp<HomeStackParamList, 'Home'>

export default function HomeScreen() {
  const { colors: c } = useTheme()
  const { user } = useAuthStore()
  const navigation = useNavigation<Nav>()
  const [nextRace, setNextRace] = useState<Race | null>(null)
  /** The race running now, if any (#181). /f1/races/next skips started races. */
  const [liveRace, setLiveRace] = useState<Race | null>(null)
  const [leagueSnapshots, setLeagueSnapshots] = useState<
    Array<{ league: League; summary: string | null; totalPoints: number }>
  >([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  const load = async () => {
    try {
      const [race, leagues, calendar] = await Promise.all([
        getNextRace(),
        getMyLeagues().catch(() => []),
        getCurrentSeasonCalendar().catch(() => null),
      ])
      setNextRace(race)
      setLiveRace(calendar?.races.find((r) => r.status === 'live') ?? null)
      const snapshots = await Promise.all(
        leagues.slice(0, 3).map(async (league: League) => {
          try {
            const [s, members] = await Promise.all([
              getStandings(league.id),
              getMembers(league.id).catch(() => []),
            ])
            const me = s.find((st) => st.userId === user?.id)
            const names = new Map(members.map((m) => [m.userId, m.username]))
            const summary = user
              ? rankSummary(s, user.id, members.length || league.memberCount, (id) => names.get(id))
              : null
            return { league, summary, totalPoints: me?.totalPoints ?? 0 }
          } catch {
            return { league, summary: null, totalPoints: 0 }
          }
        })
      )
      setLeagueSnapshots(snapshots)
      // Points in any league mean at least one race has been scored for this player.
      // Asked after the screen has rendered, so the sheet never covers the loader.
      const hasScoredRace = snapshots.some((s) => s.totalPoints > 0)
      setTimeout(() => void maybeAskForRating(hasScoredRace), 1500)
    } catch {
      setError(true)
    } finally {
      setLoading(false)
    }
  }

  useFocusEffect(
    useCallback(() => {
      setLoading(true)
      load()
    }, [])
  )

  const secondsUntilRace = nextRace
    ? Math.max(0, Math.floor((new Date(nextRace.raceDateTime).getTime() - Date.now()) / 1000))
    : 0

  const secondsUntilQualifying = nextRace
    ? Math.max(0, Math.floor((new Date(nextRace.qualifyingDateTime).getTime() - Date.now()) / 1000))
    : 0

  if (loading) return <Loader />

  return (
    <ScreenWrapper scrollable padded>
      <View style={styles.headerRow}>
        <Text style={[styles.greeting, { color: c.textPrimary }]}>
          Hey, {user?.username ?? 'Racer'}!
        </Text>
      </View>

      {liveRace && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${liveRace.name} is live. Follow your picks.`}
          onPress={() => navigation.navigate('LiveRace', { raceId: liveRace.id, raceNumber: liveRace.round })}
        >
          <Card style={{ ...styles.raceCard, borderColor: colors.primary, borderWidth: 1 }}>
            <Text style={[styles.cardLabel, { color: colors.primary }]}>● LIVE NOW</Text>
            <Text style={[styles.raceName, { color: c.textPrimary }]}>{liveRace.name}</Text>
            <Text style={[styles.raceDetail, { color: c.textSecondary, marginBottom: 0 }]}>
              The race is live. Follow your picks →
            </Text>
          </Card>
        </Pressable>
      )}

      {nextRace && (
        <Card style={styles.raceCard}>
          <Text style={[styles.cardLabel, { color: c.textMuted }]}>NEXT RACE</Text>
          <Text style={[styles.raceName, { color: c.textPrimary }]}>{nextRace.name}</Text>
          <Text style={[styles.raceDetail, { color: c.textSecondary }]}>
            {nextRace.circuitName} · {nextRace.country}
          </Text>

          <View style={styles.countdownRow}>
            <View style={styles.countdownItem}>
              <Text style={[styles.countdownLabel, { color: c.textMuted }]}>RACE IN</Text>
              <CountdownCircleTimer
                isPlaying
                duration={secondsUntilRace}
                initialRemainingTime={secondsUntilRace}
                colors={colors.primary as any}
                size={80}
                strokeWidth={6}
              >
                {({ remainingTime }) => {
                  const d = Math.floor(remainingTime / 86400)
                  const h = Math.floor((remainingTime % 86400) / 3600)
                  return (
                    <Text style={{ color: c.textPrimary, fontSize: 13, fontWeight: '700', textAlign: 'center' }}>
                      {d > 0 ? `${d}d ${h}h` : `${h}h`}
                    </Text>
                  )
                }}
              </CountdownCircleTimer>
            </View>

            <View style={styles.countdownItem}>
              <Text style={[styles.countdownLabel, { color: c.textMuted }]}>DEADLINE</Text>
              <CountdownCircleTimer
                isPlaying
                duration={secondsUntilQualifying}
                initialRemainingTime={secondsUntilQualifying}
                colors={secondsUntilQualifying < 3600 ? colors.accent as any : colors.primary as any}
                size={80}
                strokeWidth={6}
              >
                {({ remainingTime }) => {
                  const d = Math.floor(remainingTime / 86400)
                  const h = Math.floor((remainingTime % 86400) / 3600)
                  const m = Math.floor((remainingTime % 3600) / 60)
                  return (
                    <Text style={{ color: c.textPrimary, fontSize: 13, fontWeight: '700', textAlign: 'center' }}>
                      {d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m`}
                    </Text>
                  )
                }}
              </CountdownCircleTimer>
            </View>
          </View>
        </Card>
      )}

      {error && (
        <Card>
          <Text style={[styles.emptyText, { color: c.error }]}>
            Couldn't load race data. Check your connection.
          </Text>
          <Button label="Retry" onPress={() => { setError(false); setLoading(true); load() }} variant="outline" style={{ marginTop: spacing.sm }} />
        </Card>
      )}

      {!nextRace && !error && (
        <Card>
          <Text style={[styles.emptyText, { color: c.textMuted }]}>No upcoming races found.</Text>
        </Card>
      )}

      <SeasonPicksCard />

      {leagueSnapshots.length > 0 && (
        <View style={{ marginTop: spacing.md }}>
          <Text style={[styles.cardLabel, { color: c.textMuted, marginBottom: spacing.sm }]}>MY LEAGUES</Text>
          {leagueSnapshots.map(({ league, summary, totalPoints }) => (
            <Card key={league.id} style={{ marginBottom: spacing.sm }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View style={{ flex: 1, marginRight: spacing.sm }}>
                  <Text style={{ fontSize: typography.sizes.base, fontWeight: '700', color: c.textPrimary }} numberOfLines={1}>
                    {league.name}
                  </Text>
                  <Text style={{ fontSize: typography.sizes.sm, color: c.textMuted }} numberOfLines={2}>
                    {summary ?? `${league.memberCount} members`}
                  </Text>
                </View>
                <Text style={{ fontSize: typography.sizes.xl, fontWeight: '800', color: colors.primary }}>
                  {totalPoints} pts
                </Text>
              </View>
            </Card>
          ))}
        </View>
      )}
    </ScreenWrapper>
  )
}

const styles = StyleSheet.create({
  headerRow: { marginBottom: spacing.lg },
  greeting: { fontSize: typography.sizes['2xl'], fontWeight: '700' },
  raceCard: { marginBottom: spacing.md },
  cardLabel: { fontSize: typography.sizes.xs, fontWeight: '700', letterSpacing: 1.5, marginBottom: 4 },
  raceName: { fontSize: typography.sizes.xl, fontWeight: '700', marginBottom: 4 },
  raceDetail: { fontSize: typography.sizes.sm, marginBottom: spacing.md },
  countdownRow: { flexDirection: 'row', justifyContent: 'space-around', marginTop: spacing.md },
  countdownItem: { alignItems: 'center', gap: 8 },
  countdownLabel: { fontSize: typography.sizes.xs, fontWeight: '600', letterSpacing: 1 },
  emptyText: { textAlign: 'center', paddingVertical: spacing.md },
})
