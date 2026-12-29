import React, { useEffect, useState } from 'react'
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useRefreshControl } from '@/components/layout/ScreenWrapper'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { HomeStackParamList } from '@/navigation/AppNavigator'
import { useLiveRacePolling } from '@/hooks/useLiveRacePolling'
import { useAuthStore } from '@/store/authStore'
import { useTheme } from '@/hooks/useTheme'
import { Badge, Card, Icon, Loader } from '@/components/ui'
import { Stripes } from '@/components/brand/Brand'
import { colors, radius, spacing, typography } from '@/theme/tokens'
import { getDrivers, type LiveRaceState } from '@/api/f1data'
import { getMyLeagues } from '@/api/leagues'
import { getPrediction } from '@/api/predictions'
import type { League, ProjectedStanding } from '@/api/types'
import { useT } from '@/i18n'

type Props = NativeStackScreenProps<HomeStackParamList, 'LiveRace'>

type Closeness = 'exact' | 'near' | 'off' | 'unknown'

function closeness(predictedPos: number, actualPos: number | null): Closeness {
  if (actualPos === null) return 'unknown'
  const diff = Math.abs(predictedPos - actualPos)
  return diff === 0 ? 'exact' : diff <= 2 ? 'near' : 'off'
}

// ----------------------------------------------------------------
// Your picks against the live order (#120 + #122)
// ----------------------------------------------------------------
function PositionRow({
  predictedPos, driverCode, driverName, actualPos, first,
}: {
  predictedPos: number
  driverCode: string
  driverName: string | undefined
  actualPos: number | null
  first: boolean
}) {
  const { colors: c } = useTheme()
  const t = useT()
  const state = closeness(predictedPos, actualPos)
  const delta = actualPos !== null ? actualPos - predictedPos : null
  // Exact and within 2 carry a bar, a tint and an icon or number: never colour alone.
  const tone = state === 'exact' ? c.success : state === 'near' ? c.warning : null
  const tint = state === 'exact' ? c.successTint : state === 'near' ? c.warningTint : 'transparent'
  const deltaColor = tone ?? c.textMuted

  const a11y = [
    t('live.pickA11y', { position: predictedPos, name: driverName ?? driverCode }),
    actualPos === null
      ? t('live.noPosition')
      : delta === 0
        ? t('live.exactA11y', { position: actualPos })
        : delta! > 0
          ? t('live.behindA11y', { position: actualPos, count: delta! })
          : t('live.aheadA11y', { position: actualPos, count: -delta! }),
  ].join(', ')

  return (
    <View
      accessible
      accessibilityLabel={a11y}
      style={[styles.row, { backgroundColor: tint }, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }]}
    >
      {tone && <View style={[styles.bar, { backgroundColor: tone }]} />}
      <Text maxFontSizeMultiplier={1.2} style={[styles.pos, { color: c.textPrimary }]}>{predictedPos}</Text>
      <Text maxFontSizeMultiplier={1.3} style={[styles.code, { color: c.textSecondary }]}>{driverCode}</Text>
      <Text numberOfLines={1} style={[styles.name, { color: c.textPrimary }]}>{driverName ?? ''}</Text>
      <Text maxFontSizeMultiplier={1.3} style={[styles.live, { color: c.textPrimary }]}>
        {actualPos !== null ? t('live.position', { position: actualPos }) : t('common.none')}
      </Text>
      <View style={styles.delta}>
        {delta === null ? null : delta === 0 ? (
          <Icon name="check" color={deltaColor} size={16} />
        ) : (
          <>
            <Icon name={delta > 0 ? 'arrowDown' : 'arrowUp'} color={deltaColor} size={14} />
            <Text maxFontSizeMultiplier={1.3} style={[styles.deltaText, { color: deltaColor }]}>{Math.abs(delta)}</Text>
          </>
        )}
      </View>
    </View>
  )
}

function LiveLeaderboard({ entries, currentUserId }: { entries: ProjectedStanding[]; currentUserId: string | undefined }) {
  const { colors: c } = useTheme()
  const t = useT()
  const sorted = [...entries].sort(
    (a, b) => b.currentLeaguePoints + b.projectedRacePoints - (a.currentLeaguePoints + a.projectedRacePoints),
  )
  return (
    <View>
      <Text accessibilityRole="header" style={[styles.sectionLabel, { color: c.textMuted }]}>{t('live.projectedStandings')}</Text>
      <Card style={styles.listCard}>
        {sorted.map((e, i) => {
          const me = e.userId === currentUserId
          const total = e.currentLeaguePoints + e.projectedRacePoints
          return (
            <View
              key={e.userId}
              accessible
              accessibilityLabel={[
                t('league.rankA11y', { rank: i + 1 }), e.username, me ? t('league.you') : null,
                t('common.points', { count: total }), t('live.gainA11y', { count: e.projectedRacePoints }),
              ].filter(Boolean).join(', ')}
              style={[
                styles.standing,
                me && { backgroundColor: c.surface3 },
                i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
              ]}
            >
              {/* Own row: a neutral bar and a tint, as in the league standings. */}
              {me && <View style={[styles.bar, { backgroundColor: c.textPrimary }]} />}
              <Text maxFontSizeMultiplier={1.2} style={[styles.rank, { color: c.textSecondary }]}>{i + 1}</Text>
              <Text numberOfLines={1} style={[styles.name, { color: c.textPrimary }]}>
                {e.username}{me && <Text style={[styles.you, { color: c.textMuted }]}>{`  ${t('league.you')}`}</Text>}
              </Text>
              {e.projectedRacePoints !== 0 && (
                <View style={{ alignSelf: 'center' }}>
                  <Badge
                    label={e.projectedRacePoints > 0 ? t('home.gain', { points: e.projectedRacePoints }) : t('live.loss', { points: -e.projectedRacePoints })}
                    variant={e.projectedRacePoints > 0 ? 'success' : 'default'}
                  />
                </View>
              )}
              <Text maxFontSizeMultiplier={1.3} style={[styles.points, { color: c.textPrimary }]}>{total}</Text>
            </View>
          )
        })}
      </Card>
    </View>
  )
}

function BonusBetTrackers({ state }: { state: LiveRaceState }) {
  const { colors: c } = useTheme()
  const t = useT()
  const tile = (label: string, children: React.ReactNode, wide = false) => (
    <View style={[wide ? styles.tileWide : styles.tile, { backgroundColor: c.surfaceElevated }]}>
      <Text style={[styles.tileLabel, { color: c.textSecondary }]}>{label}</Text>
      {children}
    </View>
  )
  return (
    <View>
      <Text accessibilityRole="header" style={[styles.sectionLabel, { color: c.textMuted }]}>{t('live.trackers')}</Text>
      <Card style={{ gap: spacing.sm }}>
        <View style={styles.tileRow}>
          {tile(t('live.safetyCars'), <Text maxFontSizeMultiplier={1.3} style={[styles.tileValue, { color: c.textPrimary }]}>{state.scCount}</Text>)}
          {tile(t('live.virtualSafetyCars'), <Text maxFontSizeMultiplier={1.3} style={[styles.tileValue, { color: c.textPrimary }]}>{state.vscCount}</Text>)}
        </View>
        {tile(t('live.fastestLap'), (
          <Text maxFontSizeMultiplier={1.3} style={[styles.tileCode, { color: state.fastestLapDriverCode ? c.purple : c.textMuted }]}>
            {state.fastestLapDriverCode ?? t('common.none')}
            {state.fastestLapDuration !== null && (
              <Text style={[styles.lapTime, { color: c.textSecondary }]}>{`  ${t('live.lapSeconds', { seconds: state.fastestLapDuration.toFixed(3) })}`}</Text>
            )}
          </Text>
        ), true)}
        {state.dnfDriverCodes.length > 0 && tile(t('live.dnf'), (
          <Text maxFontSizeMultiplier={1.3} style={[styles.tileCode, { color: c.textPrimary }]}>{state.dnfDriverCodes.join(' · ')}</Text>
        ), true)}
      </Card>
    </View>
  )
}

// ----------------------------------------------------------------
// Main screen (#120)
// ----------------------------------------------------------------
export default function LiveRaceScreen({ route }: Props) {
  const { raceId, raceNumber } = route.params
  const { user } = useAuthStore()
  const { colors: c } = useTheme()
  const t = useT()

  // Opened from Home's live card with only the race: load the pick, the
  // user's leagues and driver names here (#181).
  const [rankedDriverCodes, setRankedDriverCodes] = useState<string[]>(route.params.rankedDriverCodes ?? [])
  const [predictionLoading, setPredictionLoading] = useState(!route.params.rankedDriverCodes)
  const [leagues, setLeagues] = useState<League[]>([])
  const [chosenLeagueId, setChosenLeagueId] = useState<string | undefined>(route.params.leagueId)
  const [driverNames, setDriverNames] = useState<Map<string, string>>(new Map())
  const leagueId = chosenLeagueId ?? leagues[0]?.id

  useEffect(() => {
    let cancelled = false
    if (!route.params.rankedDriverCodes) {
      getPrediction(raceId)
        .then((p) => { if (!cancelled) setRankedDriverCodes(p?.rankedDriverCodes ?? []) })
        .catch(() => {})
        .finally(() => { if (!cancelled) setPredictionLoading(false) })
    }
    getMyLeagues().then((ls) => { if (!cancelled) setLeagues(ls) }).catch(() => {})
    getDrivers()
      .then((ds) => { if (!cancelled) setDriverNames(new Map(ds.map((d) => [d.code, d.name]))) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [raceId, route.params.rankedDriverCodes])

  const { positions, raceState, projected, lastUpdatedAt, offline, isLoading, refresh } = useLiveRacePolling({
    raceId,
    leagueId,
    raceNumber,
  })

  const liveMap = new Map<string, number>(positions.map((p) => [p.driverCode, p.position]))
  const myProjected = projected.find((e) => e.userId === user?.id)
  const isLive = positions.length > 0 && !offline
  const league = leagues.find((l) => l.id === leagueId)

  const [refreshing, setRefreshing] = useState(false)
  const refreshControl = useRefreshControl(() => { setRefreshing(true); void refresh().finally(() => setRefreshing(false)) }, refreshing)

  if (isLoading) {
    return <View style={[styles.center, { backgroundColor: c.background }]}><Loader /></View>
  }

  return (
    // iOS leaves the bottom to the scroll view; Android keeps clear of the system bars.
    <SafeAreaView edges={Platform.OS === 'android' ? ['bottom'] : []} style={{ backgroundColor: c.background }}>
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={refreshControl}
    >
      {/* Scoreboard: stays dark in light mode, like the Home hero. */}
      <View style={styles.hero}>
        <Stripes size={150} style={styles.heroStripes} />
        <View style={styles.heroTop}>
          {isLive
            ? <Badge label={t('home.live')} variant="live" />
            : <View style={styles.waiting}><Text style={styles.waitingText}>{t(offline ? 'live.offline' : 'live.waiting')}</Text></View>}
          <Text maxFontSizeMultiplier={1.3} style={styles.heroRound}>{t('predict.round', { round: raceNumber })}</Text>
        </View>
        {myProjected !== undefined ? (
          <View style={styles.heroStats}>
            <View accessible accessibilityLabel={`${t('live.projectedRacePoints')}: ${myProjected.projectedRacePoints}`}>
              <Text maxFontSizeMultiplier={1.3} style={styles.heroLabel}>{t('live.projectedRacePoints')}</Text>
              <Text maxFontSizeMultiplier={1.2} style={styles.heroValue}>{myProjected.projectedRacePoints}</Text>
            </View>
            <View style={{ flex: 1 }} accessible accessibilityLabel={`${league ? t('live.leagueTotal', { league: league.name }) : t('live.leagueTotalPlain')}: ${myProjected.currentLeaguePoints + myProjected.projectedRacePoints}`}>
              <Text maxFontSizeMultiplier={1.3} numberOfLines={2} style={styles.heroLabel}>
                {league ? t('live.leagueTotal', { league: league.name }) : t('live.leagueTotalPlain')}
              </Text>
              <Text maxFontSizeMultiplier={1.2} style={[styles.heroValue, { color: colors.textSecondary }]}>
                {myProjected.currentLeaguePoints + myProjected.projectedRacePoints}
              </Text>
            </View>
          </View>
        ) : (
          <Text style={styles.heroBody}>{offline ? t('live.offlineNote') : isLive ? t('live.noProjection') : t('live.noTimingYet')}</Text>
        )}
      </View>

      {/* Your picks against the live order (#120 + #122) */}
      <View>
        <View style={styles.sectionHead}>
          <Text accessibilityRole="header" style={[styles.sectionLabel, { color: c.textMuted, marginBottom: 0 }]}>{t('live.yourPicks')}</Text>
          <View style={styles.legend} accessible accessibilityLabel={`${t('live.exact')}, ${t('live.within2')}`}>
            <View style={[styles.legendDot, { backgroundColor: c.success }]} />
            <Text style={[styles.legendLabel, { color: c.textSecondary }]}>{t('live.exact')}</Text>
            <View style={[styles.legendDot, { backgroundColor: c.warning, marginLeft: spacing.sm }]} />
            <Text style={[styles.legendLabel, { color: c.textSecondary }]}>{t('live.within2')}</Text>
          </View>
        </View>
        <Card style={styles.listCard}>
          {predictionLoading ? (
            <ActivityIndicator color={c.textSecondary} style={{ paddingVertical: spacing.lg }} />
          ) : rankedDriverCodes.length === 0 ? (
            <Text style={[styles.empty, { color: c.textSecondary }]}>{t('live.noPrediction')}</Text>
          ) : (
            rankedDriverCodes.map((code, idx) => (
              <PositionRow
                key={code}
                first={idx === 0}
                predictedPos={idx + 1}
                driverCode={code}
                driverName={driverNames.get(code)}
                actualPos={liveMap.get(code) ?? null}
              />
            ))
          )}
        </Card>
      </View>

      {/* League picker: one prediction scores in every league */}
      {leagues.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chips}>
          {leagues.map((l) => {
            const active = l.id === leagueId
            return (
              <Pressable
                key={l.id}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setChosenLeagueId(l.id)}
                style={[styles.chip, { borderColor: active ? c.textPrimary : c.border, backgroundColor: active ? c.surface3 : 'transparent' }]}
              >
                <Text maxFontSizeMultiplier={1.3} style={{ fontSize: 14, fontWeight: active ? '600' : '400', color: active ? c.textPrimary : c.textSecondary }}>{l.name}</Text>
              </Pressable>
            )
          })}
        </ScrollView>
      )}

      {projected.length > 0 && <LiveLeaderboard entries={projected} currentUserId={user?.id} />}

      <BonusBetTrackers state={raceState} />

      {lastUpdatedAt && (
        <Text style={[styles.timestamp, { color: c.textMuted }]}>
          {t('live.lastUpdate', { time: lastUpdatedAt.toLocaleTimeString() })}
        </Text>
      )}
    </ScrollView>
    </SafeAreaView>
  )
}

// ----------------------------------------------------------------
// Styles
// ----------------------------------------------------------------
const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.md, paddingBottom: 40 },
  center: { flex: 1 },

  // The hero uses the dark palette directly so it stays dark in light mode.
  hero: { backgroundColor: colors.surface, borderRadius: radius.xl, padding: 20, overflow: 'hidden' },
  heroStripes: { position: 'absolute', right: 0, top: 0 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  heroRound: { fontFamily: typography.display, fontSize: 14, letterSpacing: 1.1, textTransform: 'uppercase', color: colors.brandText },
  waiting: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.full, backgroundColor: colors.surface3 },
  waitingText: { fontSize: 12, fontWeight: '600', color: colors.textSecondary },
  heroStats: { flexDirection: 'row', gap: spacing.lg, marginTop: 20, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  heroLabel: { fontFamily: typography.display, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: colors.textMuted },
  heroValue: { fontFamily: typography.displayBold, fontSize: 44, lineHeight: 48, color: colors.textPrimary, fontVariant: ['tabular-nums'] },
  heroBody: { fontSize: 14, lineHeight: 20, color: colors.textSecondary, marginTop: spacing.md, maxWidth: '75%' },

  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm, paddingHorizontal: 4 },
  sectionLabel: { fontFamily: typography.display, fontSize: 13, letterSpacing: 1.1, textTransform: 'uppercase', marginBottom: spacing.sm, paddingHorizontal: 4 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 3 },
  legendLabel: { fontSize: 13 },

  listCard: { padding: 0, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingLeft: 14, paddingRight: 12 },
  bar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 3 },
  pos: { width: 26, textAlign: 'center', fontFamily: typography.displayBold, fontSize: 20, fontVariant: ['tabular-nums'] },
  code: { width: 38, fontFamily: typography.display, fontSize: 15, letterSpacing: 0.8 },
  name: { flex: 1, fontSize: 15, fontWeight: '500' },
  live: { width: 40, textAlign: 'right', fontFamily: typography.display, fontSize: 18, fontVariant: ['tabular-nums'] },
  delta: { width: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 2 },
  deltaText: { fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  empty: { textAlign: 'center', fontSize: 14, paddingVertical: spacing.lg, paddingHorizontal: spacing.md },

  chipScroll: { marginHorizontal: -spacing.md },
  chips: { gap: spacing.sm, paddingHorizontal: spacing.md },
  chip: { minHeight: 44, paddingHorizontal: spacing.md, borderRadius: radius.full, borderWidth: 1, justifyContent: 'center' },

  standing: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingLeft: 14, paddingRight: spacing.md },
  rank: { width: 26, textAlign: 'center', fontFamily: typography.displayBold, fontSize: 20, fontVariant: ['tabular-nums'] },
  you: { fontSize: 13, fontWeight: '400' },
  points: { minWidth: 44, textAlign: 'right', fontFamily: typography.displayBold, fontSize: 22, fontVariant: ['tabular-nums'] },

  tileRow: { flexDirection: 'row', gap: spacing.sm },
  tile: { flex: 1, borderRadius: radius.md, padding: 12 },
  tileWide: { borderRadius: radius.md, padding: 12 },
  tileLabel: { fontSize: 13, marginBottom: 4 },
  tileValue: { fontFamily: typography.displayBold, fontSize: 30, lineHeight: 34, fontVariant: ['tabular-nums'] },
  tileCode: { fontFamily: typography.displayBold, fontSize: 22, letterSpacing: 1 },
  lapTime: { fontFamily: typography.display, fontSize: 15, letterSpacing: 0 },

  timestamp: { textAlign: 'center', fontSize: 13 },
})
