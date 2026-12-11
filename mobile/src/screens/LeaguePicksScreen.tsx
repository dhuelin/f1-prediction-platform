import React, { useEffect, useMemo, useState } from 'react'
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import ScreenWrapper from '@/components/layout/ScreenWrapper'
import { Button, Loader } from '@/components/ui'
import { useTheme } from '@/hooks/useTheme'
import { useAuthStore } from '@/store/authStore'
import { getCurrentSeasonCalendar, getRaceResults } from '@/api/f1data'
import { getLeaguePicks } from '@/api/leagues'
import { spacing, typography, colors as rawColors } from '@/theme/tokens'
import type { BetType, LeaguePicks, MemberPicks, Race, SessionType } from '@/api/types'
import type { LeagueStackParamList } from '@/navigation/AppNavigator'

type RoutePropType = RouteProp<LeagueStackParamList, 'LeaguePicks'>

const BET_LABELS: Record<BetType, string> = {
  FASTEST_LAP: 'Fastest lap',
  DNF_DSQ_DNS: 'DNF',
  SC_DEPLOYED: 'Safety car',
  SC_COUNT: 'Safety cars',
}

const betText = (b: MemberPicks['bets'][number]) => {
  const v = b.betType === 'SC_DEPLOYED' ? (['true', 'yes'].includes(b.betValue.toLowerCase()) ? 'yes' : 'no') : b.betValue
  return `${BET_LABELS[b.betType]}: ${v} (${b.stake})`
}

const lockOf = (race: Race, session: SessionType) =>
  new Date(session === 'SPRINT' ? race.sprintLockDateTime ?? race.qualifyingDateTime : race.qualifyingDateTime).getTime()

/** League members' picks for a race once it has locked (#215). */
export default function LeaguePicksScreen() {
  const { colors: c } = useTheme()
  const { params } = useRoute<RoutePropType>()
  const navigation = useNavigation<NativeStackNavigationProp<LeagueStackParamList>>()
  const userId = useAuthStore(s => s.user?.id)

  const [races, setRaces] = useState<Race[] | null>(null)
  const [racesError, setRacesError] = useState(false)
  const [raceId, setRaceId] = useState<string | null>(null)
  const [session, setSession] = useState<SessionType>('RACE')
  const [picks, setPicks] = useState<LeaguePicks | null>(null)
  const [result, setResult] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let cancelled = false
    setRacesError(false)
    getCurrentSeasonCalendar()
      .then(cal => {
        if (cancelled) return
        const now = Date.now()
        const locked = cal.races
          .filter(r => Math.min(lockOf(r, 'RACE'), r.sprintWeekend ? lockOf(r, 'SPRINT') : Infinity) <= now)
          .sort((a, b) => b.round - a.round)
        setRaces(locked)
        if (locked.length > 0) {
          setRaceId(locked[0].id)
          setSession(locked[0].sprintWeekend && lockOf(locked[0], 'RACE') > now ? 'SPRINT' : 'RACE')
        }
      })
      .catch(() => { if (!cancelled) setRacesError(true) })
    return () => { cancelled = true }
  }, [reload])

  useEffect(() => {
    if (!raceId) return
    let cancelled = false
    setLoading(true)
    setError(null)
    setPicks(null)
    setResult([])
    Promise.all([getLeaguePicks(params.leagueId, raceId, session), getRaceResults(raceId, session).catch(() => [])])
      .then(([p, res]) => {
        if (cancelled) return
        setPicks(p)
        setResult(res.filter(r => r.position > 0).sort((a, b) => a.position - b.position).map(r => r.driverCode))
      })
      .catch((e: unknown) => {
        if (cancelled) return
        const status = (e as { response?: { status?: number } })?.response?.status
        setError(status === 403 ? 'Picks are revealed when predictions lock.' : 'Couldn’t load the picks. Check your connection and try again.')
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [params.leagueId, raceId, session, reload])

  const race = useMemo(() => races?.find(r => r.id === raceId) ?? null, [races, raceId])
  const positionOf = useMemo(() => new Map(result.map((code, i) => [code, i + 1])), [result])

  const chip = (label: string, on: boolean, onPress: () => void, key: string) => (
    <Pressable key={key} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} hitSlop={4}
      style={[styles.chip, { borderColor: on ? rawColors.primary : c.border, backgroundColor: on ? c.surfaceElevated : c.surface }]}>
      <Text style={{ color: on ? c.textPrimary : c.textSecondary, fontSize: typography.sizes.sm }}>{label}</Text>
    </Pressable>
  )

  const back = (
    <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" hitSlop={12} style={styles.back}>
      <Text style={{ color: c.primary, fontSize: typography.sizes.base }}>‹ Back</Text>
    </TouchableOpacity>
  )

  const renderMember = ({ item: m }: { item: MemberPicks }) => (
    <View style={[styles.member, { borderBottomColor: c.border, backgroundColor: m.userId === userId ? c.surfaceElevated : 'transparent' }]}>
      <View style={styles.memberHead}>
        <Text style={[styles.name, { color: c.textPrimary }]}>{m.username}{m.userId === userId ? ' (you)' : ''}</Text>
        {m.points && <Text style={[styles.points, { color: c.textPrimary }]}>{m.points.totalPoints} pts</Text>}
      </View>
      {m.picks.length === 0 ? (
        <Text style={[styles.small, { color: c.textMuted }]}>No prediction</Text>
      ) : (
        <View style={styles.picks}>
          {m.picks.map((code, i) => {
            const actual = positionOf.get(code)
            const exact = actual === i + 1
            return (
              <View key={code} style={[styles.pick, { borderColor: exact ? rawColors.success : c.border }]}
                accessible accessibilityLabel={`${i + 1}: ${code}${actual ? `, finished P${actual}` : ''}${exact ? ', exact' : ''}`}>
                <Text style={{ color: exact ? rawColors.success : c.textSecondary, fontSize: typography.sizes.xs }}>
                  {i + 1} {code}{actual && !exact ? ` → P${actual}` : ''}
                </Text>
              </View>
            )
          })}
        </View>
      )}
      {m.bets.length > 0 && <Text style={[styles.small, { color: c.textMuted }]}>{m.bets.map(betText).join(' · ')}</Text>}
    </View>
  )

  let body: React.ReactNode
  if (racesError) {
    body = (
      <View style={styles.state}>
        <Text style={[styles.body, { color: c.textSecondary }]}>Couldn’t load the calendar.</Text>
        <Button label="Try again" onPress={() => setReload(n => n + 1)} />
      </View>
    )
  } else if (races === null) {
    body = <Loader />
  } else if (races.length === 0) {
    body = (
      <View style={styles.state}>
        <Text style={[styles.body, { color: c.textPrimary, fontWeight: '600' }]}>No picks to show yet</Text>
        <Text style={[styles.body, { color: c.textSecondary }]}>Everyone’s picks are revealed here when a race’s predictions lock at qualifying.</Text>
      </View>
    )
  } else {
    body = (
      <FlatList
        data={!loading && !error && picks ? picks.members : []}
        keyExtractor={m => m.userId}
        renderItem={renderMember}
        contentContainerStyle={{ paddingBottom: 40 }}
        ListHeaderComponent={
          <View style={{ gap: spacing.sm, paddingHorizontal: spacing.md, paddingBottom: spacing.sm }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {races.map(r => chip(`R${r.round} ${r.name.replace(/ Grand Prix$/, '')}`, r.id === raceId, () => { setRaceId(r.id); setSession('RACE') }, r.id))}
            </ScrollView>
            {race?.sprintWeekend && (
              <View style={styles.chips}>
                {(['RACE', 'SPRINT'] as const).map(st => chip(st === 'RACE' ? 'Grand Prix' : 'Sprint', session === st, () => setSession(st), st))}
              </View>
            )}
            {loading && <Loader />}
            {!loading && error && (
              <View style={{ gap: spacing.sm }}>
                <Text style={[styles.body, { color: c.textSecondary }]}>{error}</Text>
                <Button label="Try again" variant="outline" onPress={() => setReload(n => n + 1)} />
              </View>
            )}
            {!loading && !error && picks && result.length > 0 && (
              <Text style={[styles.small, { color: c.textMuted }]}>Result: {result.slice(0, 10).map((code, i) => `${i + 1} ${code}`).join(' · ')}</Text>
            )}
            {!loading && !error && picks && !picks.scored && (
              <Text style={[styles.small, { color: c.textMuted }]}>Not scored yet. Points appear once the results are in.</Text>
            )}
          </View>
        }
      />
    )
  }

  return (
    <ScreenWrapper>
      <View style={[styles.header, { borderBottomColor: c.border }]}>
        {back}
        <Text style={[styles.title, { color: c.textPrimary }]} accessibilityRole="header">Picks</Text>
        <Text style={[styles.small, { color: c.textMuted }]}>{params.leagueName}</Text>
      </View>
      {body}
    </ScreenWrapper>
  )
}

const styles = StyleSheet.create({
  header: { padding: spacing.md, borderBottomWidth: 1, marginBottom: spacing.sm },
  back: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  title: { fontSize: typography.sizes['2xl'], fontWeight: '700' },
  body: { fontSize: typography.sizes.base },
  small: { fontSize: typography.sizes.sm, marginTop: 4 },
  state: { padding: spacing.lg, gap: spacing.md },
  chips: { flexDirection: 'row', gap: spacing.xs },
  chip: { borderWidth: 1, borderRadius: 16, paddingHorizontal: spacing.md, minHeight: 36, justifyContent: 'center' },
  member: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2, borderBottomWidth: 1 },
  memberHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  name: { fontSize: typography.sizes.base, fontWeight: '600' },
  points: { fontSize: typography.sizes.base, fontWeight: '800' },
  picks: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 6 },
  pick: { borderWidth: 1, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
})
