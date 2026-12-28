import React, { useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useRoute, type RouteProp } from '@react-navigation/native'
import ScreenWrapper from '@/components/layout/ScreenWrapper'
import { Button, Card, Icon, Loader } from '@/components/ui'
import { useTheme } from '@/hooks/useTheme'
import { useAuthStore } from '@/store/authStore'
import { getCurrentSeasonCalendar, getDrivers, getRaceResults } from '@/api/f1data'
import { getMyLeagues, getStandings } from '@/api/leagues'
import { getPrediction } from '@/api/predictions'
import { getMyRaceScores } from '@/api/scoring'
import { spacing, typography } from '@/theme/tokens'
import { LOCALE, useT } from '@/i18n'
import type { MyRaceScore, Prediction, Race, RaceResult, SessionType } from '@/api/types'
import type { HomeStackParamList } from '@/navigation/AppNavigator'

interface SessionDetail {
  type: SessionType
  prediction: Prediction | null
  results: RaceResult[]
  predictionFailed: boolean
  resultsFailed: boolean
}

interface Round {
  race: Race
  /** The Grand Prix, then the sprint on a sprint weekend. */
  sessions: SessionDetail[]
  /** This race's scores, every league and session. */
  scores: MyRaceScore[]
}

/** A league with the user's points in its standings; null when they couldn't be loaded. */
interface LeagueTotal {
  id: string
  name: string
  points: number | null
}

/** Why a round may have no points to show. */
type ScoresState = 'ok' | 'failed' | 'no-leagues'

interface History {
  rounds: Round[]
  /** Null when they couldn't be loaded. */
  leagues: LeagueTotal[] | null
  driverNames: Map<string, string>
  scoresState: ScoresState
}

const date = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' })

/** "+23", "−5" (lost bets can make a race negative) or "0". */
const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0')
const number = (n: number): string => (n < 0 ? `−${Math.abs(n)}` : String(n))

/** Per league, this race's points summed over its sessions (race + sprint). */
function pointsByLeague(scores: MyRaceScore[]): number[] {
  const map = new Map<string, number>()
  for (const s of scores) map.set(s.leagueId, (map.get(s.leagueId) ?? 0) + (s.cancelled ? 0 : s.totalPoints))
  return [...map.values()]
}

/**
 * Finishing positions by driver code. Retired, disqualified and absent drivers
 * have a position in the feed too, but scoring gives them nothing.
 */
const finishers = (results: RaceResult[]) =>
  new Map(results.filter(r => r.timeOrStatus === 'CLASSIFIED' && r.position > 0).map(r => [r.driverCode, r.position]))

/** How many picks finished exactly where they were put; null without a prediction or a result. */
function exactCount(prediction: Prediction | null, results: RaceResult[]): number | null {
  if (!prediction || results.length === 0) return null
  const finished = finishers(results)
  return prediction.rankedDriverCodes.filter((code, i) => finished.get(code) === i + 1).length
}

/** A session's picks and result; each one missing on its own when it couldn't be loaded. */
async function loadSession(raceId: string, type: SessionType): Promise<SessionDetail> {
  const [prediction, results] = await Promise.allSettled([
    getPrediction(raceId, type),
    getRaceResults(raceId, type),
  ])
  return {
    type,
    prediction: prediction.status === 'fulfilled' ? prediction.value : null,
    results: results.status === 'fulfilled' ? results.value : [],
    predictionFailed: prediction.status === 'rejected',
    resultsFailed: results.status === 'rejected',
  }
}

/** A sprint without picks or a result (none was run, or it isn't in yet) has nothing to show. */
const hasContent = (s: SessionDetail) =>
  s.type === 'RACE' || s.prediction !== null || s.results.length > 0 || s.predictionFailed || s.resultsFailed

const loadSessions = (race: Race): Promise<SessionDetail[]> =>
  Promise.all((race.sprintWeekend ? ['RACE', 'SPRINT'] as const : ['RACE'] as const).map((type) => loadSession(race.id, type)))

/** The league table is the one source for totals: it includes catch-up points and season picks. */
async function loadTotals(userId: string | undefined): Promise<LeagueTotal[]> {
  const mine = await getMyLeagues()
  return Promise.all(mine.map(async ({ id, name }) => {
    const table = await getStandings(id).catch(() => null)
    return { id, name, points: table?.find(s => s.userId === userId)?.totalPoints ?? null }
  }))
}

/** `raceId`: the round Home's race report links to, listed even while the calendar still calls it live. */
async function loadHistory(userId: string | undefined, raceId: string | undefined): Promise<History> {
  const [calendar, scores] = await Promise.all([getCurrentSeasonCalendar(), getMyRaceScores().catch(() => null)])
  // Points arrive before the calendar calls a race finished (a sprint: a day before),
  // and the league totals already include them.
  const scored = new Set((scores ?? []).map(s => s.raceId))
  const past = calendar.races.filter(r => r.status === 'finished' || scored.has(r.id) || r.id === raceId)
  if (past.length === 0) return { rounds: [], leagues: [], driverNames: new Map(), scoresState: 'ok' }

  const [leagues, drivers, rounds] = await Promise.all([
    loadTotals(userId).catch(() => null),
    getDrivers().catch(() => []),
    Promise.all(past.map(async (race): Promise<Round> => ({
      race,
      sessions: await loadSessions(race),
      scores: (scores ?? []).filter(s => s.raceId === race.id),
    }))),
  ])
  return {
    // Newest first: the last race is the one people come to check.
    rounds: rounds.sort((a, b) => b.race.round - a.race.round),
    leagues,
    driverNames: new Map(drivers.map(d => [d.code, d.name])),
    scoresState: scores === null ? 'failed' : leagues?.length === 0 ? 'no-leagues' : 'ok',
  }
}

function SectionLabel({ children }: { children: string }) {
  const { colors: c } = useTheme()
  return <Text accessibilityRole="header" style={[styles.sectionLabel, { color: c.textMuted }]}>{children}</Text>
}

function DriverLabel({ code, name }: { code: string; name: string | undefined }) {
  const { colors: c } = useTheme()
  return (
    <View style={styles.driver}>
      <Text maxFontSizeMultiplier={1.3} style={[styles.code, { color: c.textPrimary }]}>{code}</Text>
      {name && <Text numberOfLines={1} style={[styles.driverName, { color: c.textSecondary }]}>{name}</Text>}
    </View>
  )
}

/** The picks in order, each with where the driver finished. */
function Comparison({ prediction, results, driverNames }: {
  prediction: Prediction
  results: RaceResult[]
  driverNames: Map<string, string>
}) {
  const { colors: c } = useTheme()
  const t = useT()
  const finished = finishers(results)
  return (
    <View>
      <View style={styles.headRow} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Text maxFontSizeMultiplier={1.2} style={[styles.head, styles.position, { color: c.textMuted }]}>{t('history.colPosition')}</Text>
        <Text maxFontSizeMultiplier={1.2} style={[styles.head, styles.flex, { color: c.textMuted }]}>{t('history.colPick')}</Text>
        <Text maxFontSizeMultiplier={1.2} style={[styles.head, { color: c.textMuted }]}>{t('history.colFinished')}</Text>
      </View>
      {prediction.rankedDriverCodes.map((code, i) => {
        const pos = i + 1
        const actual = finished.get(code) ?? 0
        const diff = actual > 0 ? actual - pos : null
        const driver = driverNames.get(code) ?? code
        return (
          <View
            key={code}
            accessible
            accessibilityLabel={diff === null ? t('history.pickNotClassifiedA11y', { position: pos, driver })
              : diff === 0 ? t('history.pickExactA11y', { position: pos, driver })
                : t('history.pickFinishedA11y', { position: pos, driver, actual })}
            style={[styles.driverRow, { borderTopColor: c.border }]}
          >
            <Text maxFontSizeMultiplier={1.3} style={[styles.position, styles.positionValue, { color: c.textSecondary }]}>{pos}</Text>
            <DriverLabel code={code} name={driverNames.get(code)} />
            {diff === 0 && <Icon name="check" color={c.success} size={14} />}
            <Text style={[styles.finished, {
              color: diff === 0 ? c.success : diff !== null && Math.abs(diff) <= 2 ? c.warning : c.textMuted,
            }]}>
              {diff === null ? t('history.notClassified')
                : diff === 0 ? t('history.finishedExact', { position: pos })
                  : t('history.finishedDelta', { position: actual, delta: signed(diff) })}
            </Text>
          </View>
        )
      })}
    </View>
  )
}

function ResultList({ results, driverNames }: { results: RaceResult[]; driverNames: Map<string, string> }) {
  const { colors: c } = useTheme()
  const t = useT()
  const top = results.filter(r => r.timeOrStatus === 'CLASSIFIED' && r.position > 0).sort((a, b) => a.position - b.position).slice(0, 10)
  return (
    <View>
      {top.map((r, i) => (
        <View key={r.driverId} accessible style={[styles.driverRow, { borderTopColor: c.border }, i === 0 && styles.first]}>
          <Text maxFontSizeMultiplier={1.3} style={[styles.position, styles.positionValue, { color: c.textSecondary }]}>{r.position}</Text>
          <DriverLabel code={r.driverCode} name={driverNames.get(r.driverCode)} />
          {r.fastestLap && <Text style={[styles.finished, { color: c.purple }]}>{t('predict.bet.fastestLap')}</Text>}
        </View>
      ))}
    </View>
  )
}

function PointsBreakdown({ scores, leagues }: { scores: MyRaceScore[]; leagues: LeagueTotal[] | null }) {
  const { colors: c } = useTheme()
  const t = useT()
  const nameOf = (id: string) => (leagues === null
    ? t('history.unknownLeague')
    : leagues.find(l => l.id === id)?.name ?? t('history.formerLeague'))
  const sorted = [...scores].sort(
    (a, b) => nameOf(a.leagueId).localeCompare(nameOf(b.leagueId)) || a.sessionType.localeCompare(b.sessionType),
  )
  const hasSprint = scores.some(s => s.sessionType === 'SPRINT')
  return (
    <View>
      {sorted.map((s, i) => {
        const notes = [
          hasSprint ? t(s.sessionType === 'SPRINT' ? 'picks.sessionSprint' : 'picks.sessionRace') : null,
          s.cancelled ? t('history.cancelled') : s.partialDistance ? t('history.halfPoints') : null,
          s.cancelled ? null : t('history.breakdown', { picks: signed(s.topNPoints), bets: signed(s.bonusPoints) }),
        ].filter(Boolean)
        return (
          <View key={`${s.leagueId}-${s.sessionType}`} accessible style={[styles.leagueRow, { borderTopColor: c.border }, i === 0 && styles.first]}>
            <View style={styles.flex}>
              <Text numberOfLines={1} style={[styles.league, { color: c.textPrimary }]}>{nameOf(s.leagueId)}</Text>
              <Text style={[styles.sub, { color: c.textMuted }]}>{notes.join(' · ')}</Text>
            </View>
            <Text maxFontSizeMultiplier={1.3} style={[styles.points, { color: c.textPrimary }]}>{signed(s.cancelled ? 0 : s.totalPoints)}</Text>
          </View>
        )
      })}
    </View>
  )
}

function RoundRow({ round, history, open, first, onToggle }: {
  round: Round
  history: History
  open: boolean
  first: boolean
  onToggle: () => void
}) {
  const { colors: c } = useTheme()
  const t = useT()
  const { race, sessions, scores } = round
  const predicted = sessions.some(s => s.prediction)
  const predictionFailed = sessions.some(s => s.predictionFailed)
  const { leagues, driverNames, scoresState } = history

  // One prediction, scored by each league's rules: a range when they differ.
  const values = pointsByLeague(scores)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const points = values.length === 0 ? null
    : min === max ? t('history.points', { points: signed(max) })
      : t('history.pointsRange', { from: signed(min), to: signed(max) })
  const noPoints = scoresState === 'failed' || predictionFailed ? t('history.pointsUnavailable')
    : scoresState === 'no-leagues' ? t('history.noLeague')
      : predicted ? t('history.notScored') : t('history.noPoints')
  const summary = [
    date.format(new Date(race.raceDateTime)),
    !predicted && !predictionFailed ? t('history.noPrediction') : null,
    ...sessions.map(({ type, prediction, results }) => {
      const exact = exactCount(prediction, results)
      return prediction && exact !== null
        ? t(type === 'SPRINT' ? 'history.sprintExact' : 'history.exact', { count: exact, total: prediction.rankedDriverCodes.length })
        : null
    }),
    // Breaks only between the parts, never inside "7 of 10 exact".
  ].flatMap(part => (part ? [part.replaceAll(' ', '\u00a0')] : [])).join('\u00a0· ')

  return (
    <View style={!first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={[t('home.round', { round: race.round }), race.country, summary, points ?? noPoints].join(', ')}
        android_ripple={{ color: c.surface3 }}
        style={({ pressed }) => [styles.roundRow, pressed && { backgroundColor: c.surfaceElevated }]}
      >
        <Text maxFontSizeMultiplier={1.2} style={[styles.roundNumber, { color: c.textSecondary }]}>{race.round}</Text>
        <View style={styles.flex}>
          <Text numberOfLines={2} style={[styles.country, { color: c.textPrimary }]}>{race.country}</Text>
          <Text style={[styles.sub, { color: c.textMuted }]}>{summary}</Text>
        </View>
        {points
          ? <Text maxFontSizeMultiplier={1.3} style={[styles.points, { color: c.textPrimary }]}>{points}</Text>
          : <Text style={[styles.sub, { color: c.textMuted }]}>{noPoints}</Text>}
        <View style={open && styles.chevronOpen}>
          <Icon name="chevronRight" color={c.textMuted} size={18} />
        </View>
      </Pressable>

      {open && (
        <View style={[styles.detail, { borderTopColor: c.border }]}>
          <Text style={[styles.sub, { color: c.textSecondary }]}>
            {t('home.raceLine', { name: race.name, circuit: race.circuitName, city: race.city })}
          </Text>
          {scores.length > 0 && (
            <View>
              <SectionLabel>{t('history.pointsThisRound')}</SectionLabel>
              <PointsBreakdown scores={scores} leagues={leagues} />
            </View>
          )}
          {sessions.filter(hasContent).map(({ type, prediction, results, predictionFailed, resultsFailed }) => (
            <View key={type}>
              <SectionLabel>
                {t(prediction ? 'history.pickVsResult' : 'history.result', { session: race.sprintWeekend ? type : 'only' })}
              </SectionLabel>
              {predictionFailed || resultsFailed ? (
                <Text style={[styles.body, { color: c.textSecondary }]}>
                  {t(predictionFailed ? 'history.predictionError' : 'history.resultsError')}
                </Text>
              ) : results.length === 0 ? (
                <Text style={[styles.body, { color: c.textSecondary }]}>{t('history.noResults')}</Text>
              ) : prediction ? (
                <Comparison prediction={prediction} results={results} driverNames={driverNames} />
              ) : (
                <ResultList results={results} driverNames={driverNames} />
              )}
            </View>
          ))}
        </View>
      )}
    </View>
  )
}

/**
 * Past rounds with the picks against the result and the points each league gave
 * (#357), like the web's History page. Opens from Home's race report, on that
 * round, and from Profile.
 */
export default function HistoryScreen() {
  const { colors: c } = useTheme()
  const t = useT()
  const { params } = useRoute<RouteProp<HomeStackParamList, 'History'>>()
  const raceId = params?.raceId
  const userId = useAuthStore(s => s.user?.id)
  const [history, setHistory] = useState<History | null>(null)
  const [failed, setFailed] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [reload, setReload] = useState(0)
  // Rounds stay open until tapped again: closing one above the tapped round
  // would move that round off the screen.
  const [openRaceIds, setOpenRaceIds] = useState<string[]>(raceId ? [raceId] : [])

  useEffect(() => {
    let cancelled = false
    loadHistory(userId, raceId)
      .then(h => { if (!cancelled) { setHistory(h); setFailed(false) } })
      // A failed refresh keeps the rounds already on screen.
      .catch(() => { if (!cancelled) setFailed(true) })
      .finally(() => { if (!cancelled) setRefreshing(false) })
    return () => { cancelled = true }
  }, [userId, raceId, reload])

  const refresh = () => { setRefreshing(true); setReload(n => n + 1) }
  // With rounds on screen, a retry that fails again must not take them away.
  const retry = () => {
    if (history) { refresh(); return }
    setFailed(false)
    setReload(n => n + 1)
  }
  const toggle = (id: string) =>
    setOpenRaceIds(prev => (prev.includes(id) ? prev.filter(open => open !== id) : [...prev, id]))

  const errorCard = (message: string) => (
    <Card>
      <Text accessibilityRole="alert" style={[styles.body, styles.center, { color: c.textPrimary }]}>{message}</Text>
      <Button label={t('common.retry')} variant="outline" onPress={retry} style={{ marginTop: spacing.md }} />
    </Card>
  )

  if (!history && !failed) return <Loader />

  return (
    <ScreenWrapper scrollable padded header onRefresh={refresh} refreshing={refreshing}>
      {!history ? errorCard(t('history.loadError')) : history.rounds.length === 0 ? (
        <Card>
          <Text style={[styles.country, styles.center, { color: c.textPrimary }]}>{t('history.emptyTitle')}</Text>
          <Text style={[styles.body, styles.center, { color: c.textSecondary, marginTop: 4 }]}>{t('history.emptyBody')}</Text>
        </Card>
      ) : (
        <View style={{ gap: spacing.md }}>
          {failed && errorCard(t('history.loadError'))}
          {history.leagues === null && errorCard(t('history.totalsError'))}
          {history.leagues !== null && history.leagues.length > 0 && (
            <View>
              <SectionLabel>{t('history.seasonTotals')}</SectionLabel>
              <Card style={styles.list}>
                {history.leagues.map((l, i) => (
                  <View key={l.id} accessible style={[styles.leagueRow, styles.inset, { borderTopColor: c.border }, i === 0 && styles.first]}>
                    <Text numberOfLines={1} style={[styles.league, styles.flex, { color: c.textPrimary }]}>{l.name}</Text>
                    {l.points === null
                      ? <Text style={[styles.sub, { color: c.textMuted }]}>{t('history.pointsUnavailable')}</Text>
                      : <Text maxFontSizeMultiplier={1.3} style={[styles.points, { color: c.textPrimary }]}>{number(l.points)}</Text>}
                  </View>
                ))}
              </Card>
            </View>
          )}
          {history.scoresState === 'failed' && errorCard(t('history.pointsError'))}
          <Card style={styles.list}>
            {history.rounds.map((round, i) => (
              <RoundRow
                key={round.race.id}
                round={round}
                history={history}
                first={i === 0}
                open={openRaceIds.includes(round.race.id)}
                onToggle={() => toggle(round.race.id)}
              />
            ))}
          </Card>
        </View>
      )}
    </ScreenWrapper>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  center: { textAlign: 'center' },
  list: { padding: 0, overflow: 'hidden' },
  inset: { paddingHorizontal: spacing.md },
  first: { borderTopWidth: 0 },
  sectionLabel: { fontFamily: typography.display, fontSize: 13, letterSpacing: 1.1, textTransform: 'uppercase', marginBottom: spacing.sm },
  body: { fontSize: 14, lineHeight: 20 },
  sub: { fontSize: 13, marginTop: 1 },
  leagueRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
  league: { fontSize: 15, fontWeight: '500' },
  points: { fontFamily: typography.displayBold, fontSize: 20, fontVariant: ['tabular-nums'] },
  roundRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingHorizontal: spacing.md, paddingVertical: 10 },
  roundNumber: { width: 32, textAlign: 'center', fontFamily: typography.displayBold, fontSize: 26, fontVariant: ['tabular-nums'] },
  country: { fontSize: 16, fontWeight: '600' },
  chevronOpen: { transform: [{ rotate: '90deg' }] },
  detail: { padding: spacing.md, gap: 20, borderTopWidth: StyleSheet.hairlineWidth },
  headRow: { flexDirection: 'row', alignItems: 'center', paddingBottom: 6 },
  head: { fontFamily: typography.display, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase' },
  driverRow: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 40, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth },
  position: { width: 36 },
  positionValue: { fontFamily: typography.displayBold, fontSize: 18, fontVariant: ['tabular-nums'] },
  driver: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  code: { minWidth: 36, fontFamily: typography.display, fontSize: 15, letterSpacing: 0.7 },
  driverName: { flexShrink: 1, fontSize: 14 },
  finished: { fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
})
