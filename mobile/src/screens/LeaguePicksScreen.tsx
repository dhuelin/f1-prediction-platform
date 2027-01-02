import React, { useEffect, useMemo, useRef, useState } from 'react'
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { RouteProp, useRoute } from '@react-navigation/native'
import ScreenWrapper, { useRefreshControl } from '@/components/layout/ScreenWrapper'
import { Button, Card, Loader } from '@/components/ui'
import PickStrip from '@/components/PickStrip'
import { useTheme } from '@/hooks/useTheme'
import { useAuthStore } from '@/store/authStore'
import { getPlayedCalendar, getRaceResults } from '@/api/f1data'
import { getLeaguePicks } from '@/api/leagues'
import { radius, spacing, typography } from '@/theme/tokens'
import { useT, type MessageId } from '@/i18n'
import { lockTime } from '@/lib/weekend'
import type { BetType, LeaguePicks, MemberPicks, Race, SessionType } from '@/api/types'
import type { LeagueStackParamList } from '@/navigation/AppNavigator'

type RoutePropType = RouteProp<LeagueStackParamList, 'LeaguePicks'>

const BET_LABELS: Record<BetType, MessageId> = {
  FASTEST_LAP: 'picks.bet.fastestLap',
  DNF_DSQ_DNS: 'picks.bet.dnf',
  SC_DEPLOYED: 'picks.bet.scDeployed',
  SC_COUNT: 'picks.bet.scCount',
}

/** When a session's predictions lock; the race start while that isn't known. */
const lockOf = (race: Race, session: SessionType) => new Date(lockTime(race, session) ?? race.raceDateTime).getTime()

const defaultSession = (race: Race): SessionType =>
  race.sprintWeekend && lockOf(race, 'RACE') > Date.now() ? 'SPRINT' : 'RACE'

/** League members' picks for a race once it has locked (#215). */
export default function LeaguePicksScreen() {
  const { colors: c } = useTheme()
  const t = useT()
  const { params } = useRoute<RoutePropType>()
  const userId = useAuthStore(s => s.user?.id)

  const [races, setRaces] = useState<Race[] | null>(null)
  const [racesError, setRacesError] = useState(false)
  const [raceId, setRaceId] = useState<string | null>(null)
  const [session, setSession] = useState<SessionType>('RACE')
  const [picks, setPicks] = useState<LeaguePicks | null>(null)
  const [result, setResult] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<{ message: string; retry: boolean } | null>(null)
  const [reload, setReload] = useState(0)
  /** The visit (`params.at`) whose race has been opened. */
  const openedAt = useRef<number | undefined>(undefined)

  const betText = (b: MemberPicks['bets'][number]) => {
    const value = b.betType === 'SC_DEPLOYED'
      ? t(['true', 'yes'].includes(b.betValue.toLowerCase()) ? 'picks.yes' : 'picks.no')
      : b.betValue
    return t('picks.bet', { bet: t(BET_LABELS[b.betType]), value, stake: b.stake })
  }

  useEffect(() => {
    let cancelled = false
    setRacesError(false)
    getPlayedCalendar()
      .then(cal => {
        if (cancelled) return
        const now = Date.now()
        const locked = cal.races
          .filter(r => Math.min(lockOf(r, 'RACE'), r.sprintWeekend ? lockOf(r, 'SPRINT') : Infinity) <= now)
          .sort((a, b) => b.round - a.round)
        setRaces(locked)
        // A visit that names a race starts on it, also when the screen was already open.
        if (params.raceId && openedAt.current !== params.at && locked.some(r => r.id === params.raceId)) {
          openedAt.current = params.at
          setSession('RACE')
          setRaceId(params.raceId)
          return
        }
        // Keep the race the user picked across a refresh; start on the latest one.
        setRaceId(prev => {
          if (prev && locked.some(r => r.id === prev)) return prev
          if (locked.length > 0) setSession(defaultSession(locked[0]))
          return locked[0]?.id ?? null
        })
      })
      .catch(() => { if (!cancelled) setRacesError(true) })
    return () => { cancelled = true }
  }, [reload, params.raceId, params.at])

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
        const res = (e as { response?: { status?: number; data?: { code?: string; locksAt?: string } } })?.response
        if (res?.status === 403 && res.data?.code === 'NOT_LOCKED') {
          const when = res.data.locksAt
            ? new Date(res.data.locksAt).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })
            : null
          setError({ message: when ? t('picks.notLockedAt', { when }) : t('picks.notLocked'), retry: false })
        } else if (res?.status === 403) {
          setError({ message: t('picks.membersOnly'), retry: false })
        } else {
          setError({ message: t('picks.loadError'), retry: true })
        }
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.leagueId, raceId, session, reload])

  const race = useMemo(() => races?.find(r => r.id === raceId) ?? null, [races, raceId])
  const positionOf = useMemo(() => new Map(result.map((code, i) => [code, i + 1])), [result])

  // Selected is neutral (a stronger border and fill): red is for the primary action and Live.
  const chip = (label: string, on: boolean, onPress: () => void, key: string, a11y?: string) => (
    <Pressable key={key} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
      accessibilityLabel={a11y ?? label}
      style={[styles.chip, { borderColor: on ? c.textPrimary : c.border, backgroundColor: on ? c.surface3 : 'transparent' }]}>
      <Text maxFontSizeMultiplier={1.3} style={{ color: on ? c.textPrimary : c.textSecondary, fontSize: 14, fontWeight: on ? '600' : '400' }}>{label}</Text>
    </Pressable>
  )

  // The list shows its own loader, so the pull only starts a reload.
  const refreshControl = useRefreshControl(() => setReload(n => n + 1), loading)

  const summary = (m: MemberPicks) => {
    const parts = [m.userId === userId ? t('picks.nameYou', { name: m.username }) : m.username]
    if (m.points) parts.push(t('common.points', { count: m.points.totalPoints }))
    if (m.picks.length === 0) parts.push(t('picks.noPrediction'))
    else parts.push(m.picks.map((code, i) => {
      const actual = positionOf.get(code)
      return actual === i + 1
        ? t('picks.pickExactA11y', { position: i + 1, code })
        : actual
          ? t('picks.pickFinishedA11y', { position: i + 1, code, actual })
          : t('picks.pickA11y', { position: i + 1, code })
    }).join(', '))
    if (m.bets.length > 0) parts.push(m.bets.map(betText).join(', '))
    return parts.join('. ')
  }

  const renderMember = ({ item: m }: { item: MemberPicks }) => {
    const me = m.userId === userId
    return (
      <Card style={me ? { ...styles.member, backgroundColor: c.surface3 } : styles.member}>
        <View accessible accessibilityLabel={summary(m)}>
          <View style={styles.memberHead}>
            <Text numberOfLines={1} style={[styles.name, { color: c.textPrimary }]}>
              {m.username}{me && <Text style={[styles.you, { color: c.textMuted }]}>{`  ${t('league.you')}`}</Text>}
            </Text>
            {m.points && (
              <Text maxFontSizeMultiplier={1.3} style={[styles.points, { color: c.textPrimary }]}>{m.points.totalPoints}</Text>
            )}
          </View>
          {m.picks.length === 0 ? (
            <Text style={[styles.small, { color: c.textMuted }]}>{t('picks.noPrediction')}</Text>
          ) : (
            <View style={styles.picks}><PickStrip aligned codes={m.picks} tinted={me} numbered={m.picks.length > 10} positionOf={result.length > 0 ? positionOf : undefined} /></View>
          )}
          {m.bets.length > 0 && <Text style={[styles.small, { color: c.textSecondary }]}>{m.bets.map(betText).join(' · ')}</Text>}
        </View>
      </Card>
    )
  }

  let body: React.ReactNode
  if (racesError) {
    body = (
      <View style={styles.state}>
        <Text style={[styles.body, { color: c.textSecondary }]}>{t('picks.calendarError')}</Text>
        <Button label={t('common.retry')} variant="outline" onPress={() => setReload(n => n + 1)} />
      </View>
    )
  } else if (races === null) {
    body = <Loader />
  } else if (races.length === 0) {
    body = (
      <View style={styles.state}>
        <Text style={[styles.body, { color: c.textPrimary, fontWeight: '600' }]}>{t('picks.emptyTitle')}</Text>
        <Text style={[styles.body, { color: c.textSecondary }]}>{t('picks.emptyBody')}</Text>
      </View>
    )
  } else {
    body = (
      <FlatList
        data={!loading && !error && picks ? picks.members : []}
        keyExtractor={m => m.userId}
        renderItem={renderMember}
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={refreshControl}
        contentContainerStyle={styles.list}
        ListEmptyComponent={!loading && !error && picks
          ? <Text style={[styles.body, { color: c.textSecondary }]}>{t('picks.noMembers')}</Text>
          : undefined}
        ListHeaderComponent={
          <View style={{ gap: spacing.sm, paddingBottom: spacing.sm }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.raceScroll} contentContainerStyle={styles.raceChips}>
              {races.map(r => chip(t('picks.raceChip', { round: r.round, country: r.country }), r.id === raceId,
                () => { setRaceId(r.id); setSession(defaultSession(r)) }, r.id, t('picks.raceChipA11y', { round: r.round, race: r.name })))}
            </ScrollView>
            {race?.sprintWeekend && (
              <View style={styles.chips}>
                {(['RACE', 'SPRINT'] as const).map(st => chip(t(st === 'RACE' ? 'picks.sessionRace' : 'picks.sessionSprint'), session === st, () => setSession(st), st))}
              </View>
            )}
            {loading && <Loader />}
            {!loading && error && (
              <View style={{ gap: spacing.sm }}>
                <Text style={[styles.body, { color: c.textSecondary }]}>{error.message}</Text>
                {error.retry && <Button label={t('common.retry')} variant="outline" onPress={() => setReload(n => n + 1)} />}
              </View>
            )}
            {!loading && !error && picks && result.length > 0 && (
              <View style={styles.result}>
                <View accessible accessibilityLabel={t('picks.result', { result: result.slice(0, 10).map((code, i) => `${i + 1} ${code}`).join(' · ') })}>
                  <Text style={[styles.label, { color: c.textMuted }]}>{t('picks.resultTitle')}</Text>
                  <PickStrip aligned codes={result.slice(0, 10)} numbered />
                </View>
                <View style={styles.legend} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <View style={[styles.key, { backgroundColor: c.successTint, borderColor: c.success }]} />
                  <Text style={[styles.note, { color: c.textSecondary }]}>{t('picks.legendExact')}</Text>
                  <View style={[styles.key, { backgroundColor: c.warningTint, borderColor: c.warning, marginLeft: spacing.sm }]} />
                  <Text style={[styles.note, { color: c.textSecondary }]}>{t('picks.legendClose')}</Text>
                </View>
              </View>
            )}
            {!loading && !error && picks && !picks.scored && (
              <Text style={[styles.note, { color: c.textMuted }]}>{t('picks.notScored')}</Text>
            )}
          </View>
        }
      />
    )
  }

  return (
    <ScreenWrapper padded={false} header list>
      <View style={styles.header}>
        <Text style={[styles.subtitle, { color: c.textSecondary }]} numberOfLines={1}>{params.leagueName}</Text>
      </View>
      {body}
    </ScreenWrapper>
  )
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, marginBottom: spacing.md },
  subtitle: { fontSize: 14, marginTop: 2 },
  body: { fontSize: typography.sizes.base },
  small: { fontSize: typography.sizes.sm, marginTop: 8 },
  state: { paddingHorizontal: spacing.md, paddingVertical: spacing.lg, gap: spacing.md },
  list: { paddingHorizontal: spacing.md, paddingBottom: 40, gap: spacing.sm },
  // The race chips scroll edge to edge inside the padded list.
  raceScroll: { marginHorizontal: -spacing.md },
  raceChips: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.md },
  note: { fontSize: typography.sizes.sm },
  chips: { flexDirection: 'row', gap: spacing.sm },
  chip: { borderWidth: 1, borderRadius: radius.full, paddingHorizontal: spacing.md, minHeight: 44, justifyContent: 'center' },
  member: { paddingVertical: 12 },
  memberHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  name: { flex: 1, fontSize: 16, fontWeight: '600' },
  you: { fontSize: 13, fontWeight: '400' },
  points: { fontFamily: typography.displayBold, fontSize: 24, fontVariant: ['tabular-nums'] },
  picks: { marginTop: 8 },
  // In line with the cells inside the cards below.
  result: { paddingHorizontal: spacing.md, gap: 10, marginTop: spacing.sm },
  label: { fontFamily: typography.display, fontSize: 13, letterSpacing: 1.1, textTransform: 'uppercase', marginBottom: 6 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  key: { width: 14, height: 14, borderRadius: 4, borderWidth: 1 },
})
