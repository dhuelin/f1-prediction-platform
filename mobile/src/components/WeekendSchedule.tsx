import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import type { Race } from '@/api/types'
import { Icon } from '@/components/ui'
import { LOCALE, useT, type MessageId } from '@/i18n'
import { weekendSessions, type WeekendSession, type WeekendSessionType } from '@/lib/weekend'
import { colors, spacing, typography } from '@/theme/tokens'

const NAMES: Record<WeekendSessionType, MessageId> = {
  sprintQualifying: 'weekend.sprintQualifying',
  sprint: 'weekend.sprint',
  qualifying: 'weekend.qualifying',
  race: 'weekend.race',
}

function lockMessage(locks: NonNullable<WeekendSession['locks']>, sprintWeekend: boolean): MessageId {
  if (locks === 'both') return 'weekend.bothLock'
  if (locks === 'sprint') return 'weekend.sprintLocks'
  return sprintWeekend ? 'weekend.raceLocks' : 'weekend.predictionLocks'
}

/** "Sat 13 Dec, 15:00" in the phone's time zone. Formatted per call, so it follows a traveller. */
function formatStart(iso: string): string {
  return new Date(iso).toLocaleString(LOCALE, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

/**
 * The weekend's session times, inside the race hero on Home (#356). The hero
 * stays dark in light mode, so this reads the dark tokens directly too.
 */
export default function WeekendSchedule({ race }: { race: Race }) {
  const t = useT()
  const sessions = weekendSessions(race)
  if (sessions.length === 0) return null
  const now = Date.now()
  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.title}>{t('weekend.title')}</Text>
        <Text style={styles.hint}>{t('weekend.yourTime')}</Text>
      </View>
      {sessions.map((s) => {
        const started = new Date(s.startsAt).getTime() <= now
        return (
          <View key={s.type} accessible style={styles.row}>
            <View style={styles.what}>
              <Text style={[styles.name, started && styles.past]}>{t(NAMES[s.type])}</Text>
              {s.locks && (
                <View style={styles.lock}>
                  <Icon name="lock" color={started ? colors.textMuted : colors.warning} size={14} />
                  <Text style={[styles.lockText, started && styles.past]}>
                    {t(lockMessage(s.locks, !!race.sprintWeekend), { state: started ? 'locked' : 'open' })}
                  </Text>
                </View>
              )}
            </View>
            <Text style={[styles.time, started && styles.past]}>{formatStart(s.startsAt)}</Text>
          </View>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { marginTop: 20, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 12, marginBottom: 4 },
  title: { fontFamily: typography.display, fontSize: 13, letterSpacing: 1.1, textTransform: 'uppercase', color: colors.textMuted },
  hint: { fontSize: 12, color: colors.textMuted },
  row: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, paddingVertical: 8 },
  what: { flex: 1 },
  name: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: colors.textPrimary },
  lock: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  lockText: { flexShrink: 1, fontSize: 13, color: colors.warning },
  time: { fontSize: 14, lineHeight: 20, fontVariant: ['tabular-nums'], color: colors.textSecondary },
  past: { color: colors.textMuted },
})
