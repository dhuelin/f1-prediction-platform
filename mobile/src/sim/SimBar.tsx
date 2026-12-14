import React, { useCallback, useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { isAxiosError } from 'axios'
import { useTheme } from '@/hooks/useTheme'
import { colors as palette } from '@/theme/tokens'
import { LOCALE, useT, type MessageId } from '@/i18n'
import { simApi, type SimState } from './simApi'
import { syncClock } from './clock'
import { useSimStore } from './simStore'

const POLL_MS = 15_000
const AUTO_SECONDS = 60
const dateTime = new Intl.DateTimeFormat(LOCALE, {
  weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
})

const SESSION_LABEL: Record<string, MessageId> = {
  QUALIFYING: 'sim.session.qualifying',
  RACE: 'sim.session.race',
  SPRINT: 'sim.session.sprint',
  SPRINT_SHOOTOUT: 'sim.session.sprintShootout',
}

function whatLabel(what: string): MessageId {
  if (what === 'started') return 'sim.what.started'
  if (what === 'closed') return 'sim.what.closed'
  if (what === 'results') return 'sim.what.results'
  if (what === 'amended') return 'sim.what.amended'
  return 'sim.what.ruling'
}

/**
 * The season-simulation bar (test site only, see lib/server.ts): the simulated
 * time, the next milestone, and for the sim admin a step and an auto-step
 * button. Keeps Date.now() in step with the server and remounts the screens
 * (RootNavigator) whenever the clock jumps.
 */
export default function SimBar() {
  const { colors } = useTheme()
  const t = useT()
  const { ready, markReady, bump } = useSimStore()
  const [state, setState] = useState<SimState | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<MessageId | null>(null)

  const apply = useCallback((s: SimState, moved: boolean) => {
    // The server's clock runs in real time between jumps; a gap of more than a
    // minute from ours means the season moved (a step, auto-step or simctl).
    const jumped = ready && Math.abs(new Date(s.now).getTime() - Date.now()) > 60_000
    syncClock(s.now)
    setState(s)
    markReady()
    if (moved || jumped) bump()
  }, [ready, markReady, bump])

  useEffect(() => {
    let cancelled = false
    const load = () =>
      simApi.state()
        .then((s) => { if (!cancelled) apply(s, false) })
        .catch(() => {
          if (cancelled) return
          setError('sim.unavailable')
          markReady()   // show the app on the real clock rather than nothing
        })
    void load()
    const id = setInterval(load, POLL_MS)
    return () => { cancelled = true; clearInterval(id) }
  }, [apply, markReady])

  async function run(action: () => Promise<SimState>) {
    setBusy(true)
    setError(null)
    try {
      apply(await action(), true)
    } catch (e) {
      setError(isAxiosError(e) && e.response?.status === 403 ? 'sim.notAdmin' : 'sim.failed')
    } finally {
      setBusy(false)
    }
  }

  const next = state?.next
  const auto = (state?.autoAdvanceSeconds ?? 0) > 0

  return (
    <SafeAreaView edges={['top']} style={[styles.bar, { backgroundColor: colors.surfaceElevated, borderColor: palette.warning }]}>
      <View style={styles.row}>
        <Text style={styles.badge}>{t('sim.label')}</Text>
        {state && (
          <Text style={[styles.clock, { color: colors.textPrimary }]} numberOfLines={1}>
            {dateTime.format(Date.now())}
          </Text>
        )}
        {state && next && (
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => run(simApi.advance)}
              style={[styles.button, { borderColor: colors.borderStrong, opacity: busy ? 0.5 : 1 }]}
            >
              <Text style={[styles.buttonText, { color: colors.textPrimary }]}>{t('sim.step')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => run(() => simApi.auto(auto ? 0 : AUTO_SECONDS))}
              style={[styles.button, { borderColor: 'transparent', opacity: busy ? 0.5 : 1 }]}
            >
              <Text style={[styles.buttonText, { color: colors.textSecondary }]}>
                {auto ? t('sim.autoStop') : t('sim.autoStart')}
              </Text>
            </Pressable>
          </View>
        )}
      </View>
      {state && (
        <Text style={[styles.next, { color: colors.textSecondary }]} numberOfLines={2}>
          {next
            ? t('sim.next', {
                race: next.raceName,
                session: t(SESSION_LABEL[next.session] ?? 'sim.session.race'),
                what: t(whatLabel(next.what)),
                time: dateTime.format(new Date(next.at)),
              })
            : t('sim.finished')}
        </Text>
      )}
      {error && <Text style={[styles.next, { color: colors.error }]}>{t(error)}</Text>}
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  bar: { borderBottomWidth: 1, paddingHorizontal: 12, paddingBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 6 },
  badge: {
    backgroundColor: palette.warning, color: '#000', fontSize: 11, fontWeight: '700',
    paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, overflow: 'hidden', textTransform: 'uppercase',
  },
  clock: { flexShrink: 1, fontSize: 14, fontWeight: '600' },
  actions: { flexDirection: 'row', marginLeft: 'auto', gap: 4 },
  button: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, minHeight: 36, justifyContent: 'center' },
  buttonText: { fontSize: 13, fontWeight: '600' },
  next: { fontSize: 13, marginTop: 4 },
})
