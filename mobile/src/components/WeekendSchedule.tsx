import React, { useEffect, useState } from 'react'
import { Alert, AppState, Linking, Platform, Pressable, Share, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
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

const formatDay = (iso: string) => new Date(iso).toLocaleDateString(LOCALE, { weekday: 'short' })
const formatTime = (iso: string) => new Date(iso).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' })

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
  const { fontScale } = useWindowDimensions()
  const sessions = weekendSessions(race)
  if (sessions.length === 0) return null
  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.title}>{t('weekend.title')}</Text>
        <Text style={styles.hint}>{t('weekend.yourTime')}</Text>
      </View>
      <View style={styles.sessions}>
        {sessions.map((s) => {
          const started = new Date(s.startsAt).getTime() <= now
          return (
            <View
              key={s.type}
              accessible
              accessibilityLabel={[
                t(NAMES[s.type]), formatStart(s.startsAt),
                s.locks ? t(lockMessage(s.locks, !!race.sprintWeekend), { state: started ? 'locked' : 'open' }) : null,
              ].filter(Boolean).join(', ')}
              style={[styles.session, { flexBasis: Math.round(60 * Math.max(1, fontScale)) }, s.locks && !started && styles.locks]}
            >
              <View style={styles.dayRow}>
                <Text style={[styles.day, started && styles.past]}>{formatDay(s.startsAt)}</Text>
                {s.locks && <Icon name="lock" color={started ? colors.textMuted : colors.warning} size={13} />}
              </View>
              <Text maxFontSizeMultiplier={1.3} style={[styles.time, started && styles.past]}>{formatTime(s.startsAt)}</Text>
              <Text style={[styles.name, started && styles.past]}>{t(NAMES[s.type])}</Text>
            </View>
          )
        })}
      </View>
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
  // The cells grow with the text size, so at large sizes they wrap to a second line.
  sessions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  session: { flexGrow: 1, borderRadius: 12, borderWidth: 1, borderColor: 'transparent', backgroundColor: colors.surfaceElevated, paddingHorizontal: 5, paddingVertical: 8 },
  locks: { borderColor: colors.warning },
  day: { fontFamily: typography.display, fontSize: 13, letterSpacing: 0.8, textTransform: 'uppercase', color: colors.textMuted },
  dayRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  time: { fontFamily: typography.displayBold, fontSize: 20, lineHeight: 24, fontVariant: ['tabular-nums'], color: colors.textPrimary },
  name: { fontFamily: typography.display, fontSize: 14, lineHeight: 16, letterSpacing: 0.2, color: colors.textSecondary },
  calendar: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  calendarText: { fontSize: 14, fontWeight: '600', color: colors.textPrimary, textDecorationLine: 'underline' },
  past: { color: colors.textMuted },
})
