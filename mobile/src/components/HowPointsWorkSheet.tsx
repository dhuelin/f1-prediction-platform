import React, { useEffect, useState } from 'react'
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@/hooks/useTheme'
import { spacing, typography } from '@/theme/tokens'
import type { LeagueScoringConfig } from '@/api/types'
import { activeBetRules, hasSafetyCarBets, offsetTiers, workedExample } from '@/lib/scoring'

const pts = (n: number) => `${n} pt${n === 1 ? '' : 's'}`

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
          <Text style={[styles.title, { color: c.textPrimary }]} accessibilityRole="header">How points work</Text>
          <Pressable onPress={onClose} accessibilityRole="button" hitSlop={12} style={styles.close}>
            <Text style={{ color: c.primary, fontSize: typography.sizes.base, fontWeight: '600' }}>Done</Text>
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
            <Text style={[styles.small, { color: c.textMuted }]}>Scoring in {league.name}</Text>
          )}

          <View style={{ gap: spacing.xs }}>
            <Text style={[styles.h2, { color: c.textPrimary }]}>Your top {config.predictionDepth}</Text>
            <Text style={[styles.body, { color: c.textSecondary }]}>
              Rank the drivers you think finish in the top {config.predictionDepth}. Your prediction locks when qualifying starts. Each pick scores on its own:
            </Text>
            <L strong={pts(config.exactPositionPoints)} text="for the exact position" />
            {tiers.map((t, i) => (
              <L key={t.offset} strong={pts(t.points)}
                text={i === 0 || tiers[i - 1].offset + 1 === t.offset
                  ? `when ${t.offset} place${t.offset === 1 ? '' : 's'} off`
                  : `when ${tiers[i - 1].offset + 1} to ${t.offset} places off`} />
            ))}
            <L strong={pts(config.inRangePoints)} text={`when further off, but the driver still finishes in the top ${config.predictionDepth}`} />
            <L strong="0 pts" text="otherwise, or if the driver doesn’t finish" />
          </View>

          <View>
            <Text style={[styles.h2, { color: c.textPrimary, marginBottom: spacing.xs }]}>Example</Text>
            <View style={styles.row} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <Text style={[styles.cell, styles.colHead, { color: c.textMuted, flex: 1.2 }]}>Pick</Text>
              <Text style={[styles.cell, styles.colHead, { color: c.textMuted, flex: 0.8 }]}>Finished</Text>
              <Text style={[styles.cell, styles.colHead, { color: c.textMuted, flex: 1.4 }]}>Why</Text>
              <Text style={[styles.cell, styles.colHead, { color: c.textMuted, flex: 0.6, textAlign: 'right' }]}>Points</Text>
            </View>
            {example.rows.map(r => (
              <View key={r.driver} style={[styles.row, { borderTopColor: c.border }]}
                accessible accessibilityLabel={`Picked ${r.driver} P${r.predicted}, ${r.actual === null ? 'did not finish' : `finished P${r.actual}`}: ${r.why}, ${pts(r.points)}`}>
                <Text style={[styles.cell, { color: c.textPrimary, flex: 1.2 }]}>P{r.predicted} {r.driver}</Text>
                <Text style={[styles.cell, { color: c.textSecondary, flex: 0.8 }]}>{r.actual === null ? 'DNF' : `P${r.actual}`}</Text>
                <Text style={[styles.cell, { color: c.textSecondary, flex: 1.4 }]}>{r.why}</Text>
                <Text style={[styles.cell, { color: c.textPrimary, flex: 0.6, textAlign: 'right' }]}>{r.points}</Text>
              </View>
            ))}
            <View style={[styles.row, { borderTopColor: c.border }]}>
              <Text style={[styles.cell, { color: c.textPrimary, fontWeight: '700', flex: 1 }]}>Total</Text>
              <Text style={[styles.cell, { color: c.textPrimary, fontWeight: '700' }]}>{example.total}</Text>
            </View>
          </View>

          {bets.length > 0 && (
            <View style={{ gap: spacing.xs }}>
              <Text style={[styles.h2, { color: c.textPrimary }]}>Bonus bets</Text>
              <Text style={[styles.body, { color: c.textSecondary }]}>
                Stake points from your balance in this league (you can’t stake more than you have). If the bet wins, you win the stake × {Number(config.betMultiplier)} (rounded down); if it loses, you lose the stake.
                {config.maxStakePerBet != null ? ` You can stake at most ${pts(config.maxStakePerBet)} per bet.` : ''}
              </Text>
              {bets.map(b => <L key={b.key} strong={`${b.label}:`} text={b.hint} />)}
              {hasSafetyCarBets(config) && (
                <Text style={[styles.small, { color: c.textMuted }]}>If the safety-car data isn’t available, safety-car bets are void: nothing won or lost.</Text>
              )}
            </View>
          )}

          <View style={{ gap: spacing.xs }}>
            <Text style={[styles.h2, { color: c.textPrimary }]}>Sprints and odd races</Text>
            <Text style={[styles.body, { color: c.textSecondary }]}>
              {config.sprintScoringEnabled
                ? 'Sprint weekends have their own prediction, scored the same way and locking at sprint qualifying.'
                : 'This league doesn’t score sprints.'}{' '}
              A race stopped early can score half points; a cancelled race scores nothing.
            </Text>
          </View>
          {config.seasonPicksEnabled !== false && (
            <View>
              <Text style={[styles.h2, { color: c.textPrimary }]}>Season picks</Text>
              <Text style={[styles.body, { color: c.textSecondary }]}>
                Before the opener’s qualifying, pick the top 3 of the drivers’ and constructors’ championships.
                After the last race, each pick in its exact place scores {config.seasonPickPoints ?? 20} points,
                and half that if they finished in the top 3 in another place.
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
  title: { fontSize: typography.sizes.xl, fontWeight: '700' },
  close: { minHeight: 44, justifyContent: 'center' },
  h2: { fontSize: typography.sizes.lg, fontWeight: '700' },
  body: { fontSize: typography.sizes.base, lineHeight: 22 },
  small: { fontSize: typography.sizes.sm },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.sm, borderTopWidth: 1, gap: spacing.xs },
  cell: { fontSize: typography.sizes.sm },
  colHead: { fontSize: typography.sizes.xs, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: { borderWidth: 1, borderRadius: 16, paddingHorizontal: spacing.md, minHeight: 36, justifyContent: 'center' },
})
