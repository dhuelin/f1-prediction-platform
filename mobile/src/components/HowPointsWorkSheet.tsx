import React, { useEffect, useState } from 'react'
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@/hooks/useTheme'
import { radius, spacing, typography } from '@/theme/tokens'
import { useT } from '@/i18n'
import type { LeagueScoringConfig } from '@/api/types'
import { activeBetRules, hasSafetyCarBets, offsetTiers, workedExample } from '@/lib/scoring'

function Line({ strong, text, color, strongColor }: { strong: string; text: string; color: string; strongColor: string }) {
  return (
    <Text style={[styles.body, { color }]}>
      <Text style={{ color: strongColor, fontWeight: '600' }}>{strong}</Text> {text}
    </Text>
  )
}

interface Props {
  visible: boolean
  onClose: () => void
  /** One entry per league; a picker shows when there are several. */
  leagues: { id: string; name: string; config: LeagueScoringConfig }[]
}

/** "How points work" for a league's own rules (#217). */
export default function HowPointsWorkSheet({ visible, onClose, leagues }: Props) {
  const { colors: c } = useTheme()
  const t = useT()
  const pts = (n: number) => t('howPoints.pts', { count: n })
  const insets = useSafeAreaInsets()
  const [index, setIndex] = useState(0)
  useEffect(() => { setIndex(0) }, [leagues])
  const league = leagues[index] ?? leagues[0]
  if (!league) return null
  const config = league.config
  const tiers = offsetTiers(config)
  const bets = activeBetRules(config)
  const example = workedExample(config)

  const L = (props: { strong: string; text: string }) => <Line {...props} color={c.textSecondary} strongColor={c.textPrimary} />

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.sheet, { backgroundColor: c.background, paddingTop: Platform.OS === 'android' ? insets.top + spacing.sm : spacing.md }]}>
        <View style={[styles.header, { borderBottomColor: c.border }]}>
          <Text style={[styles.title, { color: c.textPrimary }]} accessibilityRole="header">{t('howPoints.title')}</Text>
          <Pressable onPress={onClose} accessibilityRole="button" hitSlop={12} style={styles.close}>
            <Text style={{ color: c.primary, fontSize: typography.sizes.base, fontWeight: '600' }}>{t('howPoints.done')}</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: spacing.md, paddingBottom: insets.bottom + spacing.xl, gap: spacing.lg }}>
          {leagues.length > 1 ? (
            <View style={styles.chips}>
              {leagues.map((l, i) => (
                <Pressable key={l.id} onPress={() => setIndex(i)} accessibilityRole="button" hitSlop={6}
                  accessibilityState={{ selected: i === index }}
                  style={[styles.chip, { borderColor: i === index ? c.primary : c.border, backgroundColor: i === index ? c.surfaceElevated : c.surface }]}>
                  <Text style={{ color: i === index ? c.textPrimary : c.textSecondary, fontSize: typography.sizes.sm }}>{l.name}</Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <Text style={[styles.small, { color: c.textMuted }]}>{t('howPoints.scoringIn', { league: league.name })}</Text>
          )}

          <View style={{ gap: spacing.xs }}>
            <Text style={[styles.h2, { color: c.textPrimary }]}>{t('howPoints.topN', { depth: config.predictionDepth })}</Text>
            <Text style={[styles.body, { color: c.textSecondary }]}>
              {t('howPoints.topNIntro', { depth: config.predictionDepth })}
            </Text>
            <L strong={pts(config.exactPositionPoints)} text={t('howPoints.exact')} />
            {tiers.map((tier, i) => (
              <L key={tier.offset} strong={pts(tier.points)}
                text={i === 0 || tiers[i - 1].offset + 1 === tier.offset
                  ? t('howPoints.off', { places: tier.offset })
                  : t('howPoints.offRange', { from: tiers[i - 1].offset + 1, to: tier.offset })} />
            ))}
            <L strong={pts(config.inRangePoints)} text={t('howPoints.inRange', { depth: config.predictionDepth })} />
            <L strong={pts(0)} text={t('howPoints.zero')} />
          </View>

          <View>
            <Text style={[styles.h2, { color: c.textPrimary, marginBottom: spacing.xs }]}>{t('howPoints.example')}</Text>
            <View style={styles.row} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <Text style={[styles.cell, styles.colHead, { color: c.textMuted, flex: 1.2 }]}>{t('howPoints.colPick')}</Text>
              <Text style={[styles.cell, styles.colHead, { color: c.textMuted, flex: 0.8 }]}>{t('howPoints.colFinished')}</Text>
              <Text style={[styles.cell, styles.colHead, { color: c.textMuted, flex: 1.4 }]}>{t('howPoints.colWhy')}</Text>
              <Text style={[styles.cell, styles.colHead, { color: c.textMuted, flex: 0.6, textAlign: 'right' }]}>{t('howPoints.colPoints')}</Text>
            </View>
            {example.rows.map(r => (
              <View key={r.driver} style={[styles.row, { borderTopColor: c.border }]}
                accessible accessibilityLabel={r.actual === null
                  ? t('howPoints.rowDnfA11y', { driver: r.driver, predicted: r.predicted, points: pts(r.points) })
                  : t('howPoints.rowA11y', { driver: r.driver, predicted: r.predicted, actual: r.actual, why: t(r.why.id, r.why.values), points: pts(r.points) })}>
                <Text style={[styles.cell, { color: c.textPrimary, flex: 1.2 }]}>{t('live.position', { position: r.predicted })} {r.driver}</Text>
                <Text style={[styles.cell, { color: c.textSecondary, flex: 0.8 }]}>{r.actual === null ? t('howPoints.dnf') : t('live.position', { position: r.actual })}</Text>
                <Text style={[styles.cell, { color: c.textSecondary, flex: 1.4 }]}>{t(r.why.id, r.why.values)}</Text>
                <Text style={[styles.cell, { color: c.textPrimary, flex: 0.6, textAlign: 'right' }]}>{r.points}</Text>
              </View>
            ))}
            <View style={[styles.row, { borderTopColor: c.border }]}>
              <Text style={[styles.cell, { color: c.textPrimary, fontWeight: '700', flex: 1 }]}>{t('howPoints.total')}</Text>
              <Text style={[styles.cell, { color: c.textPrimary, fontWeight: '700' }]}>{example.total}</Text>
            </View>
          </View>

          {bets.length > 0 && (
            <View style={{ gap: spacing.xs }}>
              <Text style={[styles.h2, { color: c.textPrimary }]}>{t('howPoints.bets')}</Text>
              <Text style={[styles.body, { color: c.textSecondary }]}>
                {t('howPoints.betsIntro', { multiplier: Number(config.betMultiplier) })}
                {config.maxStakePerBet != null ? ` ${t('howPoints.maxStake', { points: pts(config.maxStakePerBet) })}` : ''}
              </Text>
              {bets.map(b => <L key={b.key} strong={`${t(b.label)}:`} text={t(b.hint)} />)}
              {hasSafetyCarBets(config) && (
                <Text style={[styles.small, { color: c.textMuted }]}>{t('howPoints.scVoid')}</Text>
              )}
            </View>
          )}

          <View style={{ gap: spacing.xs }}>
            <Text style={[styles.h2, { color: c.textPrimary }]}>{t('howPoints.sprints')}</Text>
            <Text style={[styles.body, { color: c.textSecondary }]}>
              {t(config.sprintScoringEnabled ? 'howPoints.sprintsOn' : 'howPoints.sprintsOff')}{' '}
              {t('howPoints.oddRaces')}
            </Text>
          </View>
          {config.seasonPicksEnabled !== false && (
            <View>
              <Text style={[styles.h2, { color: c.textPrimary }]}>{t('howPoints.seasonPicks')}</Text>
              <Text style={[styles.body, { color: c.textSecondary }]}>
                {t('howPoints.seasonPicksBody', { points: config.seasonPickPoints ?? 20 })}
              </Text>
            </View>
          )}
        </ScrollView>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.md, paddingBottom: spacing.sm, borderBottomWidth: 1 },
  title: { fontFamily: typography.displayBold, fontSize: 28, lineHeight: 32 },
  close: { minHeight: 44, justifyContent: 'center' },
  h2: { fontFamily: typography.displayBold, fontSize: 20, lineHeight: 24, letterSpacing: 0.3 },
  body: { fontSize: typography.sizes.base, lineHeight: 22 },
  small: { fontSize: typography.sizes.sm },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.sm, borderTopWidth: 1, gap: spacing.xs },
  cell: { fontSize: typography.sizes.sm },
  colHead: { fontSize: typography.sizes.xs, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: { borderWidth: 1, borderRadius: radius.full, paddingHorizontal: spacing.md, minHeight: 36, justifyContent: 'center' },
})
