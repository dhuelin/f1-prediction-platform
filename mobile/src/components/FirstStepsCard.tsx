import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Card, Icon } from '@/components/ui'
import { useTheme } from '@/hooks/useTheme'
import { useT } from '@/i18n'
import type { FirstStep, StepId } from '@/lib/firstSteps'
import { spacing } from '@/theme/tokens'

/** What a new player can do before the first race (#381); `steps` come from firstSteps(). */
export default function FirstStepsCard({ steps, country, hasLeague, onStep }: {
  steps: FirstStep[]
  /** Of the next race. */
  country: string
  /** Inviting needs a league of one's own. */
  hasLeague: boolean
  onStep: (id: StepId) => void
}) {
  const { colors: c } = useTheme()
  const t = useT()

  const label = (id: StepId): string => {
    if (id === 'predict') return t('firstSteps.predict', { country })
    if (id === 'invite') return t(hasLeague ? 'firstSteps.invite' : 'firstSteps.inviteLater')
    return t(id === 'season' ? 'firstSteps.season' : 'firstSteps.league')
  }

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={[styles.title, { color: c.textPrimary }]}>{t('firstSteps.title')}</Text>
        <Text style={[styles.progress, { color: c.textMuted }]}>
          {t('firstSteps.progress', { done: steps.filter(s => s.done).length, total: steps.length })}
        </Text>
      </View>
      {steps.map(({ id, done }) => {
        const tappable = !done && (id !== 'invite' || hasLeague)
        const content = (
          <>
            <View style={[styles.mark, { borderColor: done ? 'transparent' : c.borderStrong }]}>
              {done && <Icon name="check" color={c.success} size={18} />}
            </View>
            <Text style={[styles.label, { color: tappable ? c.textPrimary : c.textMuted, fontWeight: tappable ? '500' : '400' }]}>{label(id)}</Text>
            {tappable && <Icon name="chevronRight" color={c.textMuted} size={18} />}
          </>
        )
        // Plain rows, not disabled buttons: screen readers would call a finished step "disabled".
        return tappable ? (
          <Pressable
            key={id}
            onPress={() => onStep(id)}
            accessibilityRole="button"
            accessibilityLabel={label(id)}
            android_ripple={{ color: c.surface3 }}
            style={({ pressed }) => [styles.row, { borderTopColor: c.border }, pressed && { backgroundColor: c.surfaceElevated }]}
          >
            {content}
          </Pressable>
        ) : (
          <View
            key={id}
            accessible
            accessibilityLabel={done ? `${label(id)}, ${t('firstSteps.done')}` : label(id)}
            style={[styles.row, { borderTopColor: c.border }]}
          >
            {content}
          </View>
        )
      })}
    </Card>
  )
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: 12 },
  title: { fontSize: 16, fontWeight: '600' },
  progress: { fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: spacing.md, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth },
  mark: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  label: { flex: 1, fontSize: 15 },
})
