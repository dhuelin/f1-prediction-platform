import React, { useEffect, useState } from 'react'
import { Alert, AppState, Linking, Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native'
import type { Race } from '@/api/types'
import { Icon } from '@/components/ui'
import { LOCALE, useT, type MessageId } from '@/i18n'
import { apiBaseUrl } from '@/lib/server'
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

/** The current time, refreshed twice a minute and when the app comes back to the front. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const update = () => setNow(Date.now())
    const id = setInterval(update, 30_000)
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') update() })
    return () => { clearInterval(id); sub.remove() }
  }, [])
  return now
}

/**
 * The season's lock times (#394). The iPhone subscribes, so changed times follow. Google
 * Calendar on Android can't subscribe from a link, only on a computer, so Android offers
 * the link to share and the file.
 */
function addToCalendar(t: ReturnType<typeof useT>): void {
  const feed = `${apiBaseUrl()}/f1/calendar.ics`
  const open = (url: string) => { Linking.openURL(url).catch(() => Alert.alert(t('calendar.error'))) }
  if (Platform.OS === 'ios') {
    open(feed.replace(/^https?:/, 'webcal:'))
    return
  }
  Alert.alert(t('calendar.add'), t('calendar.androidAbout'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('calendar.openFile'), onPress: () => open(feed) },
    { text: t('calendar.shareLink'), onPress: () => { Share.share({ message: feed }).catch(() => { /* closed without sharing */ }) } },
  ], { cancelable: true })
}

/**
 * The weekend's session times, inside the race hero on Home (#356). The hero
 * stays dark in light mode, so this reads the dark tokens directly too.
 */
export default function WeekendSchedule({ race }: { race: Race }) {
  const t = useT()
  const now = useNow()
  const sessions = weekendSessions(race)
  if (sessions.length === 0) return null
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
      <Pressable
        accessibilityRole="button"
        onPress={() => addToCalendar(t)}
        style={({ pressed }) => [styles.calendar, pressed && { opacity: 0.6 }]}
      >
        <Text style={styles.calendarText}>{t('calendar.add')}</Text>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { marginTop: 20, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 12, marginBottom: 4 },
  title: { fontFamily: typography.display, fontSize: 13, letterSpacing: 1.1, textTransform: 'uppercase', color: colors.textMuted },
  hint: { fontSize: 13, color: colors.textMuted },
  // At large text sizes the time wraps below the name instead of squeezing it.
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', columnGap: 12, rowGap: 2, paddingVertical: 8 },
  what: { flexGrow: 1, flexShrink: 1 },
  name: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: colors.textPrimary },
  lock: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  lockText: { flexShrink: 1, fontSize: 13, color: colors.warning },
  time: { flexShrink: 1, fontSize: 14, lineHeight: 20, fontVariant: ['tabular-nums'], color: colors.textSecondary },
  calendar: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  calendarText: { fontSize: 14, fontWeight: '600', color: colors.textPrimary, textDecorationLine: 'underline' },
  past: { color: colors.textMuted },
})
