import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import ScreenWrapper from '@/components/layout/ScreenWrapper'
import { Button } from '@/components/ui'
import { APP_BUILD, APP_COMMIT, APP_VERSION } from '@/debug/build'
import { crashReportsOn, reportCrash, startCrashReports } from '@/debug/crash'
import { useDebugStore } from '@/debug/debugStore'
import { forgetLastError, lastErrorBeforeStart } from '@/debug/install'
import { clearLog, useLog, type LogEntry } from '@/debug/log'
import { useTheme } from '@/hooks/useTheme'
import { LOCALE, useT } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { apiBaseUrl, CAN_SWITCH_SERVER, useServerStore, type ServerChoice } from '@/lib/server'
import { getPushPermission, lastPushRegistration } from '@/notifications/push'
import { useAuthStore } from '@/store/authStore'
import { radius, spacing, typography } from '@/theme/tokens'

const CHECK_TIMEOUT_MS = 10_000
const clock = new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const dateTime = new Intl.DateTimeFormat(LOCALE, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

type Check = { state: 'checking' } | { state: 'ok' | 'failed'; detail: string }

/** Is the API there, and how fast does it answer? The endpoint needs no sign-in. */
async function checkServer(): Promise<Check> {
  const start = performance.now()
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), CHECK_TIMEOUT_MS)
  try {
    const response = await fetch(`${apiBaseUrl()}/actuator/health`, { signal: abort.signal })
    const took = `${Math.round(performance.now() - start)} ms`
    return { state: response.ok ? 'ok' : 'failed', detail: `HTTP ${response.status}, ${took}` }
  } catch (e) {
    return { state: 'failed', detail: e instanceof Error ? e.message : String(e) }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Debug mode (#350): what this build is, which server it talks to and what
 * happened lately, to read on the phone or to share as text. Opened from the
 * version line on Profile and the sign-in screen, so it works signed out.
 */
export default function DebugScreen() {
  const { colors: c, isDark } = useTheme()
  const t = useT()
  const navigation = useNavigation()
  const log = useLog()
  const setEnabled = useDebugStore(s => s.setEnabled)
  const { choice, setChoice } = useServerStore()
  const { user, accessToken, clearAuth } = useAuthStore()
  const [problemsOnly, setProblemsOnly] = useState(false)
  const [check, setCheck] = useState<Check>({ state: 'checking' })
  const [pushAllowed, setPushAllowed] = useState<boolean | null>(null)
  const [lastError, setLastError] = useState(lastErrorBeforeStart)
  const [switching, setSwitching] = useState(false)

  // Only the latest check counts: an older one may be about the other server.
  const checkNo = useRef(0)
  const runCheck = useCallback(() => {
    const no = ++checkNo.current
    setCheck({ state: 'checking' })
    void checkServer().then(result => { if (no === checkNo.current) setCheck(result) })
  }, [])
  useEffect(runCheck, [choice, runCheck])

  useFocusEffect(useCallback(() => {
    getPushPermission().then(p => setPushAllowed(p.granted)).catch(() => setPushAllowed(null))
  }, []))

  const registration = lastPushRegistration()
  const checkText =
    check.state === 'checking' ? t('debug.checking')
      : check.state === 'ok' ? t('debug.reachable', { detail: check.detail })
        : t('debug.unreachable', { detail: check.detail })

  const appRows: [string, string][] = [
    [t('debug.version'), APP_BUILD ? `${APP_VERSION} (${APP_BUILD})` : APP_VERSION],
    [t('debug.commit'), APP_COMMIT || t('debug.localBuild')],
    [t('debug.system'), `${Platform.OS === 'ios' ? 'iOS' : 'Android'} ${Platform.OS === 'android' ? `API ${Platform.Version}` : Platform.Version}`],
    [t('debug.account'), user && accessToken ? user.id : t('debug.signedOut')],
    [t('debug.crashReports'), t(crashReportsOn() ? 'debug.crashReportsOn' : 'debug.crashReportsOff')],
  ]
  const pushRows: [string, string][] = [
    [t('debug.pushAllowed'), pushAllowed === null ? t('debug.unknown') : t(pushAllowed ? 'debug.yes' : 'debug.no')],
    [t('debug.pushRegistered'), registration
      ? t(registration.ok ? 'debug.pushDone' : 'debug.pushFailed', { time: clock.format(registration.at) })
      : t('debug.pushNotYet')],
  ]

  const shown = (problemsOnly ? log.filter(e => e.problem) : log).slice().reverse()
  const line = (e: LogEntry) => `${clock.format(e.at)} ${e.message}`

  const share = () => {
    const rows = (list: [string, string][]) => list.map(([label, value]) => `${label}: ${value}`)
    const message = [
      `Pitwall Guru · ${t('debug.title')} · ${dateTime.format(new Date())}`,
      ...rows(appRows),
      ...rows([[t('debug.server'), apiBaseUrl()], [t('debug.connection'), checkText]]),
      ...rows(pushRows),
      ...(lastError ? ['', t('debug.lastError', { time: dateTime.format(new Date(lastError.at)) }), lastError.message, lastError.detail ?? ''] : []),
      '',
      t('debug.activity'),
      ...log.slice().reverse().flatMap(e => (e.detail ? [line(e), e.detail] : [line(e)])),
    ].join('\n')
    Share.share({ message }).catch(() => { /* closed without sharing */ })
  }

  const clear = () => {
    clearLog()
    forgetLastError()
    setLastError(null)
  }

  const sendTestCrash = () => {
    reportCrash(new Error('Test crash report from debug mode'))
    Alert.alert(t('debug.crashTestSent'))
  }

  const turnOff = () => {
    setEnabled(false)
    navigation.goBack()
  }

  const switchTo = async (next: ServerChoice) => {
    setSwitching(true)
    try {
      // Tokens belong to one server: sign out there first, which also
      // unregisters this phone's notifications.
      await clearAuth()
      await setChoice(next)
      startCrashReports()
    } catch (e) {
      console.warn('Switching server failed:', e)
      Alert.alert(t('common.error'), t('debug.switchFailed'))
    } finally {
      setSwitching(false)
    }
  }

  const pickServer = (next: ServerChoice) => {
    if (next === choice || switching) return
    haptics.select()
    if (!accessToken) { void switchTo(next); return }
    Alert.alert(t('debug.switchTitle'), t('debug.switchBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('debug.switchConfirm'), onPress: () => { void switchTo(next) } },
    ])
  }

  const groupStyle = [styles.group, { backgroundColor: c.surface, borderColor: isDark ? 'transparent' : c.border }]
  const divider = { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }
  const heading = (text: string) => (
    <Text accessibilityRole="header" style={[styles.sectionLabel, { color: c.textMuted }]}>{text}</Text>
  )
  const row = ([label, value]: [string, string], first: boolean, color = c.textPrimary) => (
    <View key={label} accessible style={[styles.row, !first && divider]}>
      <Text style={[styles.label, { color: c.textSecondary }]}>{label}</Text>
      <Text selectable style={[styles.value, { color }]}>{value}</Text>
    </View>
  )
  function segments<T extends string>(label: string, options: [T, string][], value: T, onPick: (v: T) => void, busy = false) {
    return (
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.segments, { backgroundColor: c.surface3 }]}>
        {options.map(([option, text]) => {
          const on = option === value
          return (
            <Pressable
              key={option}
              onPress={() => onPick(option)}
              accessibilityRole="radio"
              disabled={busy}
              accessibilityState={{ checked: on, disabled: busy, busy }}
              style={[styles.segment, busy && { opacity: 0.5 }, on && { backgroundColor: c.surface, borderColor: c.border }]}
            >
              <Text maxFontSizeMultiplier={1.4} style={[styles.segmentText, { color: on ? c.textPrimary : c.textSecondary }]}>{text}</Text>
            </Pressable>
          )
        })}
      </View>
    )
  }

  return (
    <ScreenWrapper scrollable padded header>
      <Text style={[styles.intro, { color: c.textSecondary }]}>{t('debug.intro')}</Text>
      <Button label={t('debug.share')} onPress={share} fullWidth />

      {heading(t('debug.app'))}
      <View style={groupStyle}>{appRows.map((r, i) => row(r, i === 0))}</View>

      {heading(t('debug.server'))}
      <View style={groupStyle}>
        {CAN_SWITCH_SERVER && (
          <View style={styles.padded}>
            {segments<ServerChoice>(t('debug.server'), [['build', t('server.production')], ['test', t('server.test')]], choice, pickServer, switching)}
            <Text style={[styles.hint, { color: c.textMuted }]}>{t('debug.serverHint')}</Text>
          </View>
        )}
        {row([t('debug.address'), apiBaseUrl()], !CAN_SWITCH_SERVER)}
        <Pressable
          onPress={runCheck}
          accessibilityRole="button"
          accessibilityHint={t('debug.checkAgain')}
          android_ripple={{ color: c.surface3 }}
          style={({ pressed }) => [styles.row, divider, pressed && { backgroundColor: c.surfaceElevated }]}
        >
          <Text style={[styles.label, { color: c.textSecondary }]}>{t('debug.connection')}</Text>
          <Text
            accessibilityLiveRegion="polite"
            style={[styles.value, { color: check.state === 'ok' ? c.success : check.state === 'failed' ? c.error : c.textMuted }]}
          >
            {checkText}
          </Text>
        </Pressable>
      </View>

      {heading(t('profile.notifications'))}
      <View style={groupStyle}>{pushRows.map((r, i) => row(r, i === 0))}</View>

      {lastError && (
        <>
          {heading(t('debug.lastError', { time: dateTime.format(new Date(lastError.at)) }))}
          <View style={[groupStyle, styles.padded]}>
            <Text selectable style={[styles.mono, { color: c.error }]}>{lastError.message}</Text>
            {!!lastError.detail && <Text selectable style={[styles.mono, { color: c.textMuted }]}>{lastError.detail}</Text>}
          </View>
        </>
      )}

      {heading(t('debug.activity'))}
      {segments(t('debug.activity'), [['all', t('debug.all')], ['problems', t('debug.problems')]], problemsOnly ? 'problems' : 'all', v => setProblemsOnly(v === 'problems'))}
      <View style={[groupStyle, styles.log]}>
        {shown.length === 0 && (
          <Text style={[styles.empty, { color: c.textMuted }]}>{t(problemsOnly ? 'debug.noProblems' : 'debug.noActivity')}</Text>
        )}
        {shown.map((e, i) => (
          <View key={e.id} accessible style={[styles.entry, i > 0 && divider]}>
            <Text selectable style={[styles.mono, { color: e.kind === 'warning' ? c.warning : e.problem ? c.error : c.textPrimary }]}>{line(e)}</Text>
            {!!e.detail && <Text selectable style={[styles.mono, { color: c.textMuted }]}>{e.detail}</Text>}
          </View>
        ))}
      </View>

      <View style={styles.actions}>
        <Button label={t('debug.clear')} variant="outline" onPress={clear} disabled={log.length === 0 && !lastError} fullWidth />
        {crashReportsOn() && <Button label={t('debug.crashTest')} variant="outline" onPress={sendTestCrash} fullWidth />}
        <Button label={t('debug.turnOff')} variant="outline" onPress={turnOff} fullWidth />
      </View>
    </ScreenWrapper>
  )
}

const styles = StyleSheet.create({
  intro: { fontSize: 14, lineHeight: 20, marginBottom: spacing.md },
  group: { borderRadius: radius.lg, borderWidth: 1, overflow: 'hidden' },
  padded: { padding: spacing.md, gap: spacing.sm },
  sectionLabel: { fontFamily: typography.display, fontSize: 13, letterSpacing: 1.1, textTransform: 'uppercase', marginTop: spacing.lg, marginBottom: spacing.sm, paddingHorizontal: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md, minHeight: 48, paddingHorizontal: spacing.md, paddingVertical: 10 },
  label: { fontSize: 15 },
  value: { fontSize: 15, flex: 1, textAlign: 'right' },
  hint: { fontSize: 13, lineHeight: 18 },
  segments: { flexDirection: 'row', borderRadius: radius.sm, padding: 2 },
  segment: { flex: 1, minHeight: 44, paddingHorizontal: 10, borderRadius: radius.sm - 2, borderWidth: 1, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  segmentText: { fontSize: 14, fontWeight: '600' },
  log: { marginTop: spacing.sm },
  entry: { paddingHorizontal: spacing.md, paddingVertical: 8 },
  mono: { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: 13, lineHeight: 18 },
  empty: { fontSize: 14, padding: spacing.md, textAlign: 'center' },
  actions: { gap: spacing.sm, marginTop: spacing.lg, marginBottom: spacing.xl },
})
