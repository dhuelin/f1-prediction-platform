import React, { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { AccessibilityInfo, findNodeHandle, Platform, Pressable, StyleSheet, Text, View, type ScrollView } from 'react-native'
import ScreenWrapper from '@/components/layout/ScreenWrapper'
import { Badge, Button, Card, Icon, Loader } from '@/components/ui'
import { Emblem, Stripes, Wordmark } from '@/components/brand/Brand'
import { useReload } from '@/hooks/useReload'
import { useTheme } from '@/hooks/useTheme'
import { useAuthStore } from '@/store/authStore'
import { getCurrentSeasonCalendar, getNextRace } from '@/api/f1data'
import { getMembers, getMyLeagues, getStandings } from '@/api/leagues'
import { getPrediction } from '@/api/predictions'
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import type { HomeStackParamList } from '@/navigation/AppNavigator'
import { colors, radius, spacing, typography } from '@/theme/tokens'
import { maybeAskForRating } from '@/review/ratingPrompt'
import RaceReportCard from '@/components/RaceReportCard'
import SeasonPicksCard from '@/components/SeasonPicksCard'
import WeekendSchedule from '@/components/WeekendSchedule'
import { getLastRound, getMyRaceScores } from '@/api/scoring'
import FirstStepsCard from '@/components/FirstStepsCard'
import { firstSteps, ownLeagues, type StepId } from '@/lib/firstSteps'
import { LIVE_SCREEN } from '@/lib/features'
import { hasLocked, nextToLock, predictSessions, type PredictSession } from '@/lib/weekend'
import type { League, Prediction, Race, RoundReport, SeasonPicks, SessionType } from '@/api/types'
import { useT } from '@/i18n'

type Nav = NativeStackNavigationProp<HomeStackParamList, 'Home'>

interface LeagueSnapshot {
  league: League
  /** Null until the user has a standing in the league. */
  rank: number | null
  /** Null when the standings could not be loaded. */
  points: number | null
  members: number
  tied: boolean
  gapToLeader: number
  leadBy: number
  /** Points from the last scored round (race and sprint) in this league, as in its standings; null if none (#293). */
  lastRound: number | null
}

/** One session's prediction as the server has it; `failed` when it couldn't be loaded. */
interface SessionPrediction {
  prediction: Prediction | null
  failed: boolean
}
type WeekendPredictions = Partial<Record<SessionType, SessionPrediction>>

/** Which session a text names; 'only' on a weekend without a sprint, where it just says "prediction". */
type SessionLabel = SessionType | 'only'

const DAY = 86_400_000
const pad = (n: number) => String(n).padStart(2, '0')

/** Days, hours, minutes and seconds until the lock; ticks every second. */
function LockCountdown({ targetIso, session, onExpire }: { targetIso: string; session: SessionLabel; onExpire: () => void }) {
  const t = useT()
  const target = new Date(targetIso).getTime()
  const [left, setLeft] = useState(() => Math.max(0, target - Date.now()))

  useEffect(() => {
    const tick = () => {
      const ms = Math.max(0, target - Date.now())
      setLeft(ms)
      if (ms === 0) { clearInterval(id); onExpire() }
    }
    const id = setInterval(tick, 1000)
    tick()
    return () => clearInterval(id)
  }, [target, onExpire])

  const days = Math.floor(left / DAY)
  const hours = Math.floor((left % DAY) / 3_600_000)
  const minutes = Math.floor((left % 3_600_000) / 60_000)
  const seconds = Math.floor((left % 60_000) / 1000)
  // Amber inside the last day, red inside the last hour.
  const numeral = left < 3_600_000 ? colors.brandText : left < DAY ? colors.warning : colors.textPrimary

  const tiles: Array<[number, string]> = [
    [days, t('home.days')], [hours, t('home.hours')], [minutes, t('home.minutes')], [seconds, t('home.seconds')],
  ]
  return (
    <View
      accessible
      accessibilityRole="timer"
      accessibilityLabel={t('home.countdownLabel', { days, hours, minutes, session })}
    >
      <Text style={styles.heroLabel}>{t('home.locksIn', { session })}</Text>
      <View style={styles.tiles}>
        {tiles.map(([value, label]) => (
          <View key={label} style={styles.tile}>
            <View style={styles.tileBox}>
              <Text maxFontSizeMultiplier={1.2} style={[styles.tileValue, { color: numeral }]}>{pad(value)}</Text>
            </View>
            <Text maxFontSizeMultiplier={1.3} style={styles.tileLabel}>{label}</Text>
          </View>
        ))}
      </View>
    </View>
  )
}

/** The player's picks for each session of a race. */
async function weekendPredictions(race: Race | null): Promise<WeekendPredictions> {
  const sessions = await Promise.all((race ? predictSessions(race) : []).map(async ({ type }) => {
    const state = await getPrediction(race!.id, type)
      .then((p): SessionPrediction => ({ prediction: p && p.rankedDriverCodes.length > 0 ? p : null, failed: false }))
      .catch((): SessionPrediction => ({ prediction: null, failed: true }))
    return [type, state] as const
  }))
  return Object.fromEntries(sessions)
}

/** One session's prediction: saved, still to make, or missed. */
function SessionStatus({ race, type, prediction, open, next, onPredict }: {
  race: Race
  type: SessionType
  prediction: Prediction | null
  open: boolean
  /** The first session still to predict: it gets the red button. */
  next: boolean
  onPredict: () => void
}) {
  const t = useT()
  const session: SessionLabel = race.sprintWeekend ? type : 'only'
  if (!prediction && !race.sprintWeekend) {
    return open
      ? <Button label={t('home.predictNow')} onPress={onPredict} fullWidth />
      : <Text style={styles.heroBody}>{t('home.noPredictionLocked')}</Text>
  }
  return (
    <View style={styles.savedRow}>
      {prediction && <Icon name="check" color={colors.success} size={20} />}
      <View style={{ flex: 1 }}>
        <Text style={styles.savedTitle}>
          {prediction ? t('home.predictionSaved', { session }) : t(open ? 'home.notPredicted' : 'home.missed', { session })}
        </Text>
        {prediction && <Text style={styles.savedSub}>{t('home.topRanked', { count: prediction.rankedDriverCodes.length })}</Text>}
      </View>
      {open ? (
        <Pressable
          onPress={onPredict}
          accessibilityRole="button"
          accessibilityLabel={race.sprintWeekend ? t(prediction ? 'home.editA11y' : 'home.predictA11y', { session }) : undefined}
          style={({ pressed }) => [
            styles.heroOutline,
            next && styles.heroPrimary,
            pressed && (next ? { opacity: 0.7 } : { backgroundColor: colors.surface3 }),
          ]}
        >
          <Text style={[styles.heroOutlineText, next && { color: '#fff' }]}>{t(prediction ? 'home.edit' : 'home.predict')}</Text>
        </Pressable>
      ) : (
        <View style={styles.lockedPill}>
          <Text style={styles.lockedPillText}>{t('home.locked')}</Text>
        </View>
      )}
    </View>
  )
}

export default function HomeScreen() {
  const { colors: c } = useTheme()
  const t = useT()
  const { user } = useAuthStore()
  const navigation = useNavigation<Nav>()
  const [nextRace, setNextRace] = useState<Race | null>(null)
  /** The race running now, if any (#181). /f1/races/next skips started races. */
  const [liveRace, setLiveRace] = useState<Race | null>(null)
  const [predictions, setPredictions] = useState<WeekendPredictions>({})
  /** Of the race running now; `predictions` are the next race's. */
  const [livePredictions, setLivePredictions] = useState<WeekendPredictions>({})
  const [snapshots, setSnapshots] = useState<LeagueSnapshot[]>([])
  /** All of them, for the race report; the list below shows three. */
  const [leagues, setLeagues] = useState<League[]>([])
  const [report, setReport] = useState<RoundReport | null>(null)
  const [reportFailed, setReportFailed] = useState(false)
  const [races, setRaces] = useState<Race[]>([])
  /** Undefined while loading, null when it failed: the first steps then do without. */
  const [season, setSeason] = useState<SeasonPicks | null | undefined>(undefined)
  /** Whether the player has a scored race; null until known. */
  const [played, setPlayed] = useState<boolean | null>(null)
  const [leaguesFailed, setLeaguesFailed] = useState(false)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const loaded = useRef(false)
  /** A load has succeeded, so there is something to keep. */
  const shown = useRef(false)
  const [error, setError] = useState(false)
  // Drawn again when a countdown ends, so its button disappears without a reload.
  const [, onLockExpired] = useReducer((n: number) => n + 1, 0)

  /** `quiet`: coming back to the screen, when a dropped connection keeps what is shown. */
  const load = async (quiet = false) => {
    try {
      setLeaguesFailed(false)
      const [race, myLeagues, calendar, lastRound, scores] = await Promise.all([
        getNextRace(),
        getMyLeagues().catch(() => { setLeaguesFailed(true); return [] as League[] }),
        getCurrentSeasonCalendar().catch(() => null),
        getLastRound().then((r) => ({ failed: false, report: r })).catch(() => ({ failed: true, report: null })),
        getMyRaceScores().catch(() => null),
      ])
      // getNextRace() answers null on any failure, so offline looks like "no race":
      // with the calendar gone too, treat it as a load error.
      if (!race && !calendar) throw new Error('offline')
      const running = calendar?.races.find((r) => r.status === 'live') ?? null
      const [ahead, now] = await Promise.all([weekendPredictions(race), LIVE_SCREEN ? {} : weekendPredictions(running)])
      // Together with the race: never one race with the other's predictions.
      setPredictions(ahead)
      setLivePredictions(now)
      setNextRace(race)
      setLiveRace(running)
      setRaces(calendar?.races ?? [])
      setPlayed(scores === null ? null : scores.length > 0)
      setReport(lastRound.report)
      setLeagues(myLeagues)
      // Without the calendar the report can't name its race.
      setReportFailed(lastRound.failed || (lastRound.report !== null && calendar === null))

      const snaps = await Promise.all(
        myLeagues.slice(0, 3).map(async (league): Promise<LeagueSnapshot> => {
          const blank = { league, rank: null, points: 0 as number | null, members: league.memberCount, tied: false, gapToLeader: 0, leadBy: 0, lastRound: null }
          try {
            const [standings, members] = await Promise.all([
              getStandings(league.id),
              getMembers(league.id).catch(() => []),
            ])
            const me = standings.find((s) => s.userId === user?.id)
            if (!me) return { ...blank, members: Math.max(members.length, league.memberCount) }
            const sorted = [...standings].sort((a, b) => b.totalPoints - a.totalPoints)
            const top = sorted[0]?.totalPoints ?? 0
            const second = sorted[1]?.totalPoints ?? 0
            return {
              league,
              rank: me.rank,
              points: me.totalPoints,
              members: Math.max(members.length, league.memberCount, standings.length),
              tied: standings.some((s) => s.userId !== me.userId && s.totalPoints === me.totalPoints),
              gapToLeader: Math.max(0, top - me.totalPoints),
              leadBy: me.totalPoints === top ? top - second : 0,
              lastRound: me.lastRoundPoints ?? null,
            }
          } catch {
            return { ...blank, points: null }
          }
        })
      )
      setSnapshots(snaps)
      setError(false)
      shown.current = true
      // Points in any league mean at least one race has been scored for this player.
      // Asked after the screen has rendered, so the sheet never covers the loader.
      const hasScoredRace = snaps.some((s) => (s.points ?? 0) > 0)
      setTimeout(() => void maybeAskForRating(hasScoredRace), 1500)
    } catch {
      if (!quiet || !shown.current) setError(true)
    } finally {
      loaded.current = true
      setLoading(false)
      setRefreshing(false)
    }
  }

  // The spinner only on the first visit; coming back refreshes in place.
  useReload(useCallback(() => {
    if (!loaded.current) setLoading(true)
    void load(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []))
  const refresh = () => { setRefreshing(true); load() }

  const tabs = navigation.getParent() as { navigate: (name: string, params?: object) => void } | undefined
  const openPredict = (session: SessionType, raceId: string) =>
    tabs?.navigate('Predict', { screen: 'PredictHome', params: { session, raceId, at: Date.now() } })
  const openLeagues = () => tabs?.navigate('LeaguesTab')
  const browseLeagues = () => tabs?.navigate('LeaguesTab', { screen: 'BrowseLeagues', initial: false })
  const openPicks = (league: League, raceId: string) =>
    tabs?.navigate('LeaguesTab', {
      screen: 'LeaguePicks',
      params: { leagueId: league.id, leagueName: league.name, raceId, at: Date.now() },
      initial: false,
    })
  const openLeague = (league: League) =>
    tabs?.navigate('LeaguesTab', {
      screen: 'LeagueDetail',
      params: { leagueId: league.id, leagueName: league.name },
      initial: false,
    })

  const summaryOf = (s: LeagueSnapshot): string => {
    if (s.members <= 1) return t('home.inviteFriends')
    if (s.points === null) return t('home.leaguesError')
    if (s.rank === null) return t('home.noScoreYet')
    if (s.tied) return t('home.joint', { rank: s.rank })
    if (s.gapToLeader > 0) return t('home.offFirst', { points: s.gapToLeader })
    return t('home.leadingBy', { points: s.leadBy })
  }

  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null)
  const seasonY = useRef(0)
  const seasonBox = useRef<React.ComponentRef<typeof View>>(null)
  const showSeasonPicks = () => {
    scroll.current?.scrollTo({ y: seasonY.current, animated: true })
    const node = Platform.OS === 'web' ? null : findNodeHandle(seasonBox.current)
    if (node) AccessibilityInfo.setAccessibilityFocus(node)
  }
  // From Predict without a race: once the cards above have their height.
  const { params } = useRoute<RouteProp<HomeStackParamList, 'Home'>>()
  const settled = !loading && season !== undefined
  const scrolledFor = useRef<number | undefined>(undefined)
  useEffect(() => {
    // Once per request: a retry must not jump here again.
    if (params?.section !== 'seasonPicks' || !settled || scrolledFor.current === params.at) return
    const timer = setTimeout(() => { scrolledFor.current = params.at; showSeasonPicks() }, 100)
    return () => clearTimeout(timer)
  }, [params?.section, params?.at, settled])

  if (loading) return <Loader />

  const heroRace = liveRace ?? nextRace
  const sessions = heroRace ? predictSessions(heroRace) : []
  const heroPredictions = liveRace ? livePredictions : predictions
  // The server's lock wins over the device clock.
  const isOpen = (s: PredictSession) =>
    heroRace !== null && !hasLocked(heroRace, s.type) && !heroPredictions[s.type]?.prediction?.locked
  // The countdown runs to the next lock; on a sprint weekend that is the sprint's first.
  const nextLock = sessions.find(isOpen)
  const steps = season !== undefined && played !== null && !leaguesFailed && !error
    && !Object.values(predictions).some(p => p.failed)
    ? firstSteps({ race: nextRace, predicted: Object.values(predictions).some(p => p.prediction), season, leagues, played })
    : null
  const own = ownLeagues(leagues)[0]
  const picksLeague = own ?? leagues[0]
  const openStep = (id: StepId) => {
    if (id === 'predict' && nextRace) openPredict(nextToLock(nextRace)?.type ?? 'RACE', nextRace.id)
    else if (id === 'season') showSeasonPicks()
    else if (id === 'league') openLeagues()
    else if (id === 'invite' && own) openLeague(own)
  }
  const toPredict = sessions.find(s => isOpen(s) && !heroPredictions[s.type]?.failed && !heroPredictions[s.type]?.prediction)

  return (
    <ScreenWrapper scrollRef={scroll} scrollable padded onRefresh={refresh} refreshing={refreshing}>
      <View style={styles.brandRow}>
        <Emblem size={36} />
        <Wordmark height={20} />
      </View>

      {error ? (
        <Card>
          <Text accessibilityRole="alert" style={[styles.stateText, { color: c.textPrimary }]}>{t('home.calendarError')}</Text>
          <Button
            label={t('common.retry')}
            onPress={() => { setError(false); setLoading(true); load() }}
            variant="outline"
            style={{ marginTop: spacing.md }}
          />
        </Card>
      ) : !heroRace ? (
        <Card>
          <Text style={[styles.stateTitle, { color: c.textPrimary }]}>{t('home.noRaceTitle')}</Text>
          <Text style={[styles.stateText, { color: c.textSecondary }]}>{t('home.noRaceBody')}</Text>
        </Card>
      ) : (
        // The hero stays dark in light mode, so it reads the dark tokens directly.
        <View style={styles.hero}>
          <Stripes size={150} style={styles.heroStripes} />
          <View style={styles.heroTop}>
            {liveRace && <Badge label={t('home.live')} variant="live" />}
            <Text style={styles.heroRound}>
              {t('home.roundDate', { round: heroRace.round, date: new Date(heroRace.raceDateTime) })}
            </Text>
          </View>
          {/* The big title is the country; the race's name stays in plain text (see docs/DESIGN.md). */}
          <Text accessibilityRole="header" style={styles.heroTitle} numberOfLines={2} adjustsFontSizeToFit>
            {heroRace.country}
          </Text>
          <Text style={styles.heroLine}>
            {t('home.raceLine', { name: heroRace.name, circuit: heroRace.circuitName, city: heroRace.city })}
          </Text>

          <View style={{ marginTop: spacing.lg }}>
            {liveRace ? (
              <Text style={styles.heroBody}>{t(LIVE_SCREEN ? 'home.liveBody' : 'home.raceStartedBody')}</Text>
            ) : nextLock && !nextLock.locksAt ? (
              <Text style={styles.heroBody}>{t('home.lockUnknown')}</Text>
            ) : nextLock?.locksAt ? (
              <LockCountdown
                key={nextLock.type}
                targetIso={nextLock.locksAt}
                session={heroRace.sprintWeekend ? nextLock.type : 'only'}
                onExpire={onLockExpired}
              />
            ) : (
              <View style={styles.lockedRow}>
                <Icon name="lock" color={colors.warning} size={20} />
                <Text style={styles.heroBody}>{t('home.lockedBody')}</Text>
              </View>
            )}
          </View>

          <View style={styles.heroAction}>
            {liveRace && LIVE_SCREEN ? (
              <Button
                label={t('home.followLive')}
                onPress={() => navigation.navigate('LiveRace', { raceId: liveRace.id, raceNumber: liveRace.round })}
                fullWidth
              />
            ) : (
              <View style={{ gap: spacing.md }}>
                {sessions.map(s => heroPredictions[s.type]?.failed ? (
                  <View key={s.type} style={styles.savedRow}>
                    <Text accessibilityRole="alert" style={[styles.heroBody, { flex: 1 }]}>{t('home.predictionError', { session: heroRace.sprintWeekend ? s.type : 'only' })}</Text>
                    <Pressable
                      onPress={() => { setLoading(true); load() }}
                      accessibilityRole="button"
                      style={({ pressed }) => [styles.heroOutline, pressed && { backgroundColor: colors.surface3 }]}
                    >
                      <Text style={styles.heroOutlineText}>{t('common.retry')}</Text>
                    </Pressable>
                  </View>
                ) : (
                  <SessionStatus
                    key={s.type}
                    race={heroRace}
                    type={s.type}
                    prediction={heroPredictions[s.type]?.prediction ?? null}
                    open={isOpen(s)}
                    next={s === toPredict}
                    onPredict={() => openPredict(s.type, heroRace.id)}
                  />
                ))}
                {/* Predict has moved on to the next race, so this is the way to the picks. */}
                {liveRace && picksLeague && (
                  <Pressable
                    onPress={() => openPicks(picksLeague, liveRace.id)}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.heroOutline, pressed && { backgroundColor: colors.surface3 }]}
                  >
                    <Text style={styles.heroOutlineText}>{t('league.everyonesPicks')}</Text>
                  </Pressable>
                )}
              </View>
            )}
          </View>

          <WeekendSchedule race={heroRace} />
        </View>
      )}

      {steps && (
        <View style={{ marginTop: spacing.md }}>
          <FirstStepsCard steps={steps} country={nextRace?.country ?? ''} hasLeague={own !== undefined} onStep={openStep} />
        </View>
      )}

      {!error && (
        <RaceReportCard
          report={report}
          failed={reportFailed}
          races={races}
          leagues={leagues}
          onSeePicks={(raceId) => navigation.navigate('History', { raceId })}
          onRetry={() => { setLoading(true); load() }}
        />
      )}

      <View ref={seasonBox} style={{ marginTop: spacing.md }} onLayout={e => { seasonY.current = e.nativeEvent.layout.y }}>
        <SeasonPicksCard onLoaded={setSeason} />
      </View>

      <View style={styles.sectionHead}>
        <Text accessibilityRole="header" style={[styles.sectionLabel, { color: c.textMuted }]}>{t('home.myLeagues')}</Text>
        <Pressable onPress={openLeagues} accessibilityRole="link" style={styles.sectionLinkBox}>
          <Text style={[styles.sectionLink, { color: c.textSecondary }]}>{t('home.allLeagues')}</Text>
        </Pressable>
      </View>

      {leaguesFailed ? (
        <Card>
          <Text accessibilityRole="alert" style={[styles.stateText, { color: c.textPrimary }]}>{t('home.leaguesError')}</Text>
          <Button label={t('common.retry')} onPress={() => { setLoading(true); load() }} variant="outline" style={{ marginTop: spacing.md }} />
        </Card>
      ) : snapshots.length === 0 ? (
        <Card>
          <Text style={[styles.stateTitle, { color: c.textPrimary }]}>{t('home.noLeaguesTitle')}</Text>
          <Text style={[styles.stateText, { color: c.textSecondary }]}>{t('home.noLeaguesBody')}</Text>
          <Button label={t('home.browseLeagues')} onPress={browseLeagues} variant="outline" style={{ marginTop: spacing.md }} />
        </Card>
      ) : (
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          {snapshots.map((s, i) => (
            <Pressable
              key={s.league.id}
              onPress={() => openLeague(s.league)}
              accessibilityRole="button"
              accessibilityLabel={[
                t('home.leagueRowLabel', { name: s.league.name, summary: summaryOf(s), points: s.points ?? 0 }),
                s.lastRound !== null && s.lastRound > 0 && s.members > 1 ? t('home.lastRoundGain', { points: s.lastRound }) : null,
              ].filter(Boolean).join(' ')}
              style={({ pressed }) => [
                styles.leagueRow,
                i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
                pressed && { backgroundColor: c.surfaceElevated },
              ]}
            >
              <View style={styles.rankBox}>
                <Text maxFontSizeMultiplier={1.2} style={[styles.rank, { color: s.rank === null ? c.textMuted : c.textPrimary }]}>
                  {s.rank ?? t('common.none')}
                </Text>
                <Text maxFontSizeMultiplier={1.3} style={[styles.rankOf, { color: c.textMuted }]}>{t('home.ofMembers', { count: s.members })}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.leagueName, { color: c.textPrimary }]} numberOfLines={1}>{s.league.name}</Text>
                <Text style={[styles.leagueSummary, { color: c.textMuted }]} numberOfLines={1}>{summaryOf(s)}</Text>
              </View>
              {s.lastRound !== null && s.lastRound > 0 && s.members > 1 && (
                <Badge label={t('home.gain', { points: s.lastRound })} variant="success" />
              )}
              {/* Points are neutral: red is for the primary action and Live only. */}
              <Text style={[styles.points, { color: c.textPrimary }]}>{s.points ?? t('common.none')}</Text>
              <Icon name="chevronRight" color={c.textMuted} size={20} />
            </Pressable>
          ))}
        </Card>
      )}
    </ScreenWrapper>
  )
}

const styles = StyleSheet.create({
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md },

  hero: { backgroundColor: colors.surface, borderRadius: radius.xl, padding: 20, overflow: 'hidden' },
  heroStripes: { position: 'absolute', right: 0, top: 0 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  heroRound: { fontFamily: typography.display, fontSize: 14, letterSpacing: 1.1, textTransform: 'uppercase', color: colors.brandText },
  heroTitle: { fontFamily: typography.displayItalic, fontSize: 44, lineHeight: 46, textTransform: 'uppercase', color: colors.textPrimary, marginTop: 6 },
  heroLine: { fontSize: 13, color: colors.textSecondary, marginTop: 6 },
  heroLabel: { fontFamily: typography.display, fontSize: 13, letterSpacing: 1.1, textTransform: 'uppercase', color: colors.textMuted, marginBottom: spacing.sm },
  heroBody: { fontSize: 14, lineHeight: 20, color: colors.textSecondary },
  tiles: { flexDirection: 'row', gap: spacing.sm },
  tile: { flex: 1, maxWidth: 68, alignItems: 'center' },
  tileBox: {
    alignSelf: 'stretch', height: 64, borderRadius: radius.md, backgroundColor: colors.surfaceElevated,
    alignItems: 'center', justifyContent: 'center',
  },
  tileValue: { fontFamily: typography.displayBold, fontSize: 40, lineHeight: 44, fontVariant: ['tabular-nums'] },
  tileLabel: { fontFamily: typography.display, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', color: colors.textMuted, marginTop: 6 },
  heroAction: { marginTop: 20, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  lockedRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  lockedPill: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.full, backgroundColor: colors.warningTint },
  lockedPillText: { fontSize: 13, fontWeight: '600', color: colors.warning },
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  savedTitle: { fontSize: 16, fontWeight: '600', color: colors.textPrimary },
  savedSub: { fontSize: 13, color: colors.textMuted },
  heroOutline: {
    minHeight: 44, minWidth: 64, paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1,
    borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center',
  },
  heroPrimary: { backgroundColor: colors.primary, borderColor: colors.primary },
  heroOutlineText: { fontSize: 15, fontWeight: '600', color: colors.textPrimary },

  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.sm, paddingHorizontal: 4 },
  sectionLinkBox: { minHeight: 44, minWidth: 44, alignItems: 'flex-end', justifyContent: 'center' },
  sectionLabel: { fontFamily: typography.display, fontSize: 13, letterSpacing: 1.1, textTransform: 'uppercase' },
  sectionLink: { fontSize: 13, fontWeight: '600', textDecorationLine: 'underline' },
  leagueRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingHorizontal: spacing.md, paddingVertical: 10 },
  rankBox: { width: 40, alignItems: 'center' },
  rank: { fontFamily: typography.displayBold, fontSize: 28, lineHeight: 30 },
  rankOf: { fontSize: 11 },
  leagueName: { fontSize: 16, fontWeight: '600' },
  leagueSummary: { fontSize: 13, marginTop: 1 },
  points: { fontFamily: typography.displayBold, fontSize: 24, fontVariant: ['tabular-nums'] },

  stateTitle: { fontSize: 16, fontWeight: '600', textAlign: 'center', marginBottom: 4 },
  stateText: { fontSize: 14, textAlign: 'center' },
})
