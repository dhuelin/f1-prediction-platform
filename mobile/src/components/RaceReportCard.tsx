import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Button, Card } from '@/components/ui'
import Icon from '@/components/ui/Icon'
import { useTheme } from '@/hooks/useTheme'
import { useT, type MessageId } from '@/i18n'
import { useShareCard } from '@/share/ShareCard'
import { radius, spacing, typography } from '@/theme/tokens'
import type { League, LeagueRound, Race, RoundReport } from '@/api/types'

/** As many as the web card shows. */
const MAX_LEAGUES = 5

const number = (n: number): string => (n < 0 ? `−${Math.abs(n)}` : String(n))

/** Which sentence describes the best pick. */
function bestPickMessage(pick: NonNullable<RoundReport['bestPick']>): MessageId {
  const exact = pick.predictedPosition === pick.finishPosition
  if (pick.sessionType === 'SPRINT') return exact ? 'report.bestPickSprintExact' : 'report.bestPickSprint'
  return exact ? 'report.bestPickExact' : 'report.bestPick'
}

/**
 * The race report (#355): the last weekend that is fully scored, with the
 * player's points next to the average and best of each league. Home loads the report with the rest of
 * the screen; it renders nothing before the first one.
 */
export default function RaceReportCard({ report, failed, races, leagues, onSeePicks, onRetry }: {
  report: RoundReport | null
  failed: boolean
  races: Race[]
  leagues: League[]
  /** Opens History on this round. */
  onSeePicks: (raceId: string) => void
  onRetry: () => void
}) {
  const { colors: c } = useTheme()
  const t = useT()
  const { host, share, sharing } = useShareCard()

  const placeIn = (round: LeagueRound): string => (round.rank === null
    ? t('report.notScored')
    : t(round.tied ? 'report.jointRankOf' : 'report.rankOf', { rank: round.rank, players: round.players }))

  if (leagues.length === 0) return null
  if (failed) {
    return (
      <Card style={styles.errorCard}>
        <Text accessibilityRole="alert" style={[styles.line, { color: c.textPrimary }]}>{t('report.error')}</Text>
        <Button label={t('common.retry')} variant="outline" onPress={onRetry} style={{ marginTop: spacing.md }} />
      </Card>
    )
  }

  // Last season's final round is not in this season's calendar: no report then.
  const race = report ? races.find(r => r.id === report.raceId) : undefined
  const rows = leagues.flatMap(league => {
    const round = report?.leagues.find(l => l.leagueId === league.id)
    return round ? [{ league, round }] : []
  }).slice(0, MAX_LEAGUES)
  if (!report || !race || rows.length === 0) return null

  const own = report.leagues.flatMap(l => l.points ?? [])
  const predicted = own.length > 0
  const canShare = rows.some(r => r.round.points !== null)
  const pick = report.bestPick

  const shareRound = () => void share(() => ({
    eyebrow: t('report.shareEyebrow', { round: race.round }),
    title: race.country,
    rows: rows.flatMap(({ league, round }) => (round.points === null || round.rank === null ? [] : [{
      rank: round.rank,
      label: league.name,
      value: t('report.shareValue', { points: number(round.points), rank: placeIn(round) }),
    }])),
  }), t('report.shareText', { country: race.country }))

  const headCell = (label: string) => (
    <Text key={label} maxFontSizeMultiplier={1.2} style={[styles.head, styles.cell, { color: c.textMuted }]}>{label}</Text>
  )

  return (
    <Card style={styles.card}>
      {host}
      <View style={styles.top}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.eyebrow, { color: c.textMuted }]}>{t('home.lastRound')} · {t('home.round', { round: race.round })}</Text>
          <Text accessibilityRole="header" style={[styles.title, { color: c.textPrimary }]}>{t('report.title', { country: race.country })}</Text>
        </View>
        {canShare && (
          <Pressable
            onPress={shareRound}
            disabled={sharing}
            accessibilityRole="button"
            accessibilityLabel={t('report.share')}
            accessibilityState={{ busy: sharing, disabled: sharing }}
            style={({ pressed }) => [styles.share, (pressed || sharing) && { opacity: 0.5 }]}
          >
            <Icon name="share" color={c.textSecondary} size={20} />
          </Pressable>
        )}
      </View>
      <Text style={[styles.line, { color: c.textSecondary }]}>
        {!predicted ? t('report.noPrediction')
          : pick ? t(bestPickMessage(pick), { driver: pick.driverCode, predicted: pick.predictedPosition, finished: pick.finishPosition })
            // Points without a best pick: bets, or the result couldn't be read.
            : own.every(p => p <= 0) ? t('report.noBestPick') : null}
      </Text>

      <View style={styles.headRow} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={{ flex: 1 }} />
        {headCell(t('report.you'))}
        {headCell(t('report.average'))}
        {headCell(t('report.best'))}
      </View>
      {rows.map(({ league, round }) => {
        const place = placeIn(round)
        return (
          <View
            key={league.id}
            accessible
            accessibilityLabel={t('report.rowA11y', {
              league: league.name,
              result: round.points === null ? place : t('report.resultA11y', { points: round.points, rank: place }),
              average: round.average,
              best: round.best,
            })}
            style={[styles.row, { borderTopColor: c.border }]}
          >
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={[styles.league, { color: c.textPrimary }]}>{league.name}</Text>
              <Text numberOfLines={1} style={[styles.sub, { color: c.textMuted }]}>{place}</Text>
            </View>
            <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2} style={[styles.cell, styles.points, { color: c.textPrimary }]}>
              {round.points === null ? t('common.none') : number(round.points)}
            </Text>
            <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2} style={[styles.cell, styles.other, { color: c.textSecondary }]}>{number(round.average)}</Text>
            <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2} style={[styles.cell, styles.other, { color: c.textSecondary }]}>{number(round.best)}</Text>
          </View>
        )
      })}
      <Pressable
        onPress={() => onSeePicks(race.id)}
        accessibilityRole="button"
        android_ripple={{ color: c.surface3 }}
        style={({ pressed }) => [styles.more, { borderTopColor: c.border }, pressed && { backgroundColor: c.surfaceElevated }]}
      >
        <Text style={[styles.league, { flex: 1, color: c.textPrimary }]}>{t('report.seePicks')}</Text>
        <Icon name="chevronRight" color={c.textMuted} size={18} />
      </Pressable>
    </Card>
  )
}

const styles = StyleSheet.create({
  errorCard: { marginTop: spacing.md },
  card: { marginTop: spacing.md, paddingBottom: 0 },
  top: { flexDirection: 'row', alignItems: 'flex-start' },
  eyebrow: { fontFamily: typography.display, fontSize: 13, letterSpacing: 1.1, textTransform: 'uppercase' },
  title: { fontSize: 16, fontWeight: '600', marginTop: 2 },
  share: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginTop: -8, marginRight: -10 },
  line: { fontSize: 14, lineHeight: 20, marginTop: 4 },
  headRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm, paddingBottom: 4 },
  head: { fontFamily: typography.display, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 56, borderTopWidth: StyleSheet.hairlineWidth },
  league: { fontSize: 15, fontWeight: '500' },
  sub: { fontSize: 13, marginTop: 1 },
  cell: { width: 52, textAlign: 'right' },
  points: { fontFamily: typography.displayBold, fontSize: 24, fontVariant: ['tabular-nums'] },
  // Edge to edge, with the card's corners, so the pressed state fills its foot.
  // The card must not clip: it holds the off-screen share image.
  more: { borderBottomLeftRadius: radius.lg - 1, borderBottomRightRadius: radius.lg - 1, flexDirection: 'row', alignItems: 'center', minHeight: 48, marginHorizontal: -spacing.md, paddingHorizontal: spacing.md, borderTopWidth: StyleSheet.hairlineWidth },
  other: { fontFamily: typography.display, fontSize: 18, fontVariant: ['tabular-nums'] },
})
