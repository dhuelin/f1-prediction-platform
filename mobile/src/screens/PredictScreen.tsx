import React, { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native'
import { useRefreshControl } from '@/components/layout/ScreenWrapper'
import { haptics } from '@/lib/haptics'
import { hasLocked, lockTime, nextToLock } from '@/lib/weekend'
import { askForPushAfterPicks } from '@/notifications/push'
import { Badge, Button, Card, Icon, Loader } from '@/components/ui'
import { useReload } from '@/hooks/useReload'
import { useTheme } from '@/hooks/useTheme'
import type { PredictStackParamList } from '@/navigation/AppNavigator'
import { byChampionship, getCurrentSeasonCalendar, getDriverStandings, getDrivers, getNextRace, getRaceResults } from '@/api/f1data'
import { getBets, getPrediction, replaceBets, submitPrediction, updatePrediction } from '@/api/predictions'
import { getConfig, getMyLeagues } from '@/api/leagues'
import { getUserBalance } from '@/api/scoring'
import { useAuthStore } from '@/store/authStore'
import { radius, spacing, typography } from '@/theme/tokens'
import { LOCALE, useT, type MessageId } from '@/i18n'
import type { BetType, BonusBet, Driver, League, LeagueScoringConfig, Race, SessionType, SubmitBetRequest } from '@/api/types'
import HowPointsWorkSheet from '@/components/HowPointsWorkSheet'
import RankingList from '@/components/RankingList'
import DriverGrid from '@/components/DriverGrid'
import PickStrip from '@/components/PickStrip'
import { teamColor } from '@/lib/teamColor'
import { ScrollViewContainer } from 'react-native-reorderable-list'
import { raceLabel, useShareCard } from '@/share/ShareCard'

// Same model as the web predict page (#180): tap drivers in finishing order,
// reorder with the arrows, bets with pickers, one request saves all bets.
const DEFAULT_DEPTH = 10
const MAX_DEPTH = 20
const DEFAULT_STAKE = 10
const MAX_SC_COUNT = 10
const MAX_DNF_PICKS = 10

const BET_TYPES: BetType[] = ['FASTEST_LAP', 'DNF_DSQ_DNS', 'SC_DEPLOYED', 'SC_COUNT']
const BET_LABELS: Record<BetType, MessageId> = {
  FASTEST_LAP: 'predict.bet.fastestLap',
  DNF_DSQ_DNS: 'predict.bet.dnf',
  SC_DEPLOYED: 'predict.bet.scDeployed',
  SC_COUNT: 'predict.bet.scCount',
}
const BET_HINTS: Record<BetType, MessageId> = {
  FASTEST_LAP: 'predict.bet.fastestLapHint',
  DNF_DSQ_DNS: 'predict.bet.dnfHint',
  SC_DEPLOYED: 'predict.bet.scDeployedHint',
  SC_COUNT: 'predict.bet.scCountHint',
}
// The server's 422 messages start with its own (English) bet names, whatever the app's language.
const SERVER_BET_PREFIXES: Record<BetType, string> = {
  FASTEST_LAP: 'Fastest lap',
  DNF_DSQ_DNS: 'DNF / DSQ / DNS',
  SC_DEPLOYED: 'Safety car',
  SC_COUNT: 'Safety car count',
}
const ACTIVE_BET_KEYS: Record<BetType, string> = {
  FASTEST_LAP: 'fastestLap',
  DNF_DSQ_DNS: 'dnfDsqDns',
  SC_DEPLOYED: 'scDeployed',
  SC_COUNT: 'scCount',
}

interface BetsState {
  fastestLap: string | null
  dnf: string[]
  scDeployed: boolean | null
  scCount: number | null
  stakes: Record<BetType, number>
}

const emptyBets = (): BetsState => ({
  fastestLap: null,
  dnf: [],
  scDeployed: null,
  scCount: null,
  stakes: { FASTEST_LAP: DEFAULT_STAKE, DNF_DSQ_DNS: DEFAULT_STAKE, SC_DEPLOYED: DEFAULT_STAKE, SC_COUNT: DEFAULT_STAKE },
})

function betsFromServer(list: BonusBet[]): BetsState {
  const b = emptyBets()
  for (const bet of list) {
    b.stakes[bet.betType] = bet.stake
    const v = bet.betValue
    if (bet.betType === 'FASTEST_LAP') b.fastestLap = v.toUpperCase()
    if (bet.betType === 'DNF_DSQ_DNS' && !b.dnf.includes(v.toUpperCase())) b.dnf.push(v.toUpperCase())
    if (bet.betType === 'SC_DEPLOYED') b.scDeployed = ['true', 'yes'].includes(v.toLowerCase())
    if (bet.betType === 'SC_COUNT') {
      const n = Number.parseInt(v, 10)
      b.scCount = Number.isNaN(n) ? null : n
    }
  }
  return b
}

function betsToRequest(b: BetsState, enabled: Set<BetType>): SubmitBetRequest[] {
  const out: SubmitBetRequest[] = []
  if (enabled.has('FASTEST_LAP') && b.fastestLap) out.push({ betType: 'FASTEST_LAP', betValue: b.fastestLap, stake: b.stakes.FASTEST_LAP })
  if (enabled.has('DNF_DSQ_DNS')) for (const code of b.dnf) out.push({ betType: 'DNF_DSQ_DNS', betValue: code, stake: b.stakes.DNF_DSQ_DNS })
  if (enabled.has('SC_DEPLOYED') && b.scDeployed !== null) out.push({ betType: 'SC_DEPLOYED', betValue: String(b.scDeployed), stake: b.stakes.SC_DEPLOYED })
  if (enabled.has('SC_COUNT') && b.scCount !== null) out.push({ betType: 'SC_COUNT', betValue: String(b.scCount), stake: b.stakes.SC_COUNT })
  return out
}

function betTypeOfMessage(message: string): BetType | null {
  const byLength = [...BET_TYPES].sort((a, b) => SERVER_BET_PREFIXES[b].length - SERVER_BET_PREFIXES[a].length)
  return byLength.find(type => message.toLowerCase().startsWith(SERVER_BET_PREFIXES[type].toLowerCase())) ?? null
}

/** "Sat 13 Dec, 07:00" in the phone's time zone. */
function formatLockTime(iso: string): string {
  return new Date(iso).toLocaleString(LOCALE, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

function apiMessage(e: unknown, fallback: string): string {
  const m = (e as { response?: { data?: { message?: unknown } } })?.response?.data?.message
  return typeof m === 'string' && m ? m : fallback
}

function apiStatus(e: unknown): number | undefined {
  return (e as { response?: { status?: number } })?.response?.status
}

export default function PredictScreen() {
  const { colors: c } = useTheme()
  const t = useT()
  const formatRelative = (ms: number): string => {
    const secs = Math.max(0, Math.floor(ms / 1000))
    if (secs >= 2 * 86400) return t('predict.inDays', { days: Math.floor(secs / 86400) })
    if (secs >= 3600) return t('predict.inHours', { hours: Math.floor(secs / 3600), minutes: Math.floor((secs % 3600) / 60) })
    return t('predict.inMinutes', { minutes: Math.floor(secs / 60) })
  }
  const navigation = useNavigation()
  const userId = useAuthStore(s => s.user?.id)
  const { host: shareHost, share: shareCard, sharing } = useShareCard()

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [race, setRace] = useState<Race | null>(null)
  const [previousRace, setPreviousRace] = useState<Race | null>(null)
  const [drivers, setDrivers] = useState<Driver[]>([])
  /** How many of `drivers`, from the start, are in the championship; the others are reserves. */
  const [racing, setRacing] = useState(0)
  const [leagues, setLeagues] = useState<League[]>([])
  const [depth, setDepth] = useState(DEFAULT_DEPTH)
  const [enabledBets, setEnabledBets] = useState<Set<BetType>>(new Set())
  const [maxStake, setMaxStake] = useState<number | null>(null)
  const [balance, setBalance] = useState<number | null>(null)

  const [hasPrediction, setHasPrediction] = useState(false)
  const [isLocked, setIsLocked] = useState(false)
  const [savedCodes, setSavedCodes] = useState<string[] | null>(null)
  const [savedBets, setSavedBets] = useState<BonusBet[]>([])
  const [showSummary, setShowSummary] = useState(false)

  const [picks, setPicks] = useState<string[]>([])
  const [bets, setBets] = useState<BetsState>(emptyBets)
  const [betErrors, setBetErrors] = useState<Partial<Record<BetType, string>>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [startingFrom, setStartingFrom] = useState<string | null>(null)
  // Grand Prix or sprint. The sprint only exists on a sprint weekend; the ref
  // lets load() read the choice without being re-created for it.
  const [session, setSession] = useState<SessionType>('RACE')
  // The session asked for by the player, Home or a reminder, and for which race
  // (null: whichever is next). Without one, the session that locks next opens.
  const chosen = useRef<{ session: SessionType; raceId: string | null } | null>(null)
  /** The session on screen, for load() and the lock. */
  const shownRef = useRef<SessionType>('RACE')
  /** Picks were just closed by the lock: the next reload stays, so its message is read. */
  const stay = useRef(false)
  // Leagues that score sprints (null = some configs didn't load).
  const [sprintLeagueCount, setSprintLeagueCount] = useState<number | null>(null)
  // Each league's rules, for "How points work".
  const [leagueRules, setLeagueRules] = useState<{ id: string; name: string; config: LeagueScoringConfig }[]>([])
  const [rulesOpen, setRulesOpen] = useState(false)
  // Editing is two steps on the phone: the ranking, then the bonus bets.
  const [step, setStep] = useState<'top' | 'bets'>('top')
  // A ranking that is already full is there to be put in order, so it comes first. While
  // picking it stays below the drivers: above them it would move them with every tap.
  const [rankingFirst, setRankingFirst] = useState(false)

  // Unsaved edits: a tab switch must not reload over them.
  const dirty = useRef(false)
  // Counts edits, so a reload that started before one never lands on top of it.
  const edits = useRef(0)
  const touch = () => { dirty.current = true; edits.current += 1 }
  // Each load gets an id; a slower, older load never overwrites a newer one.
  const loadId = useRef(0)
  const spinning = useRef(false)
  // The race on screen, for load() and the lock.
  const raceRef = useRef<string | null>(null)
  const lockRef = useRef<number | null>(null)

  // `quiet`: the race on screen stays, with its message, until the new data is
  // there, also when the connection fails. Phones often come back without one.
  const load = useCallback(async (quiet = false) => {
    const keep = quiet && raceRef.current !== null
    // A load with the spinner is under way: it brings the same data.
    if (keep && spinning.current) return
    const id = ++loadId.current
    const editsBefore = edits.current
    const stale = () => id !== loadId.current || (keep && edits.current !== editsBefore)
    if (!keep) {
      spinning.current = true
      setLoading(true)
      setLoadError(null)
      setNotice(null)
      setFormError(null)
      setBetErrors({})
    }
    try {
      const [r, d, l, cal, championship] = await Promise.all([
        getNextRace(),
        getDrivers(),
        getMyLeagues(),
        getCurrentSeasonCalendar().catch(() => null),
        // Only sets the order of the list; without it the list still works.
        getDriverStandings().catch(() => null),
      ])
      if (stale()) return
      const prev = r && cal
        ? cal.races.filter(x => x.round < r.round && x.status === 'finished').sort((a, b) => b.round - a.round)[0] ?? null
        : null

      const configs = await Promise.allSettled(l.map(league => getConfig(league.id)))
      if (stale()) return
      const ok = configs.flatMap(cfg => (cfg.status === 'fulfilled' ? [cfg.value] : []))
      const dep = ok.length > 0 ? Math.min(MAX_DEPTH, Math.max(1, ...ok.map(x => x.predictionDepth))) : DEFAULT_DEPTH
      const caps = ok.flatMap(x => (x.maxStakePerBet != null ? [x.maxStakePerBet] : []))
      const types = new Set<BetType>()
      for (const cfg of ok) {
        let active: Record<string, unknown> = {}
        try { active = JSON.parse(cfg.activeBets || '{}') as Record<string, unknown> } catch { /* none */ }
        for (const type of BET_TYPES) if (active[ACTIVE_BET_KEYS[type]] !== false) types.add(type)
      }
      let lowestBalance: number | null = null
      if (userId && l.length > 0) {
        const bal = await Promise.allSettled(l.map(league => getUserBalance(userId, league.id)))
        const nums = bal.flatMap(b => (b.status === 'fulfilled' ? [b.value] : []))
        lowestBalance = nums.length === l.length ? Math.min(...nums) : null
      }
      let st: SessionType = 'RACE'
      if (r?.sprintWeekend) {
        const next = nextToLock(r)
        const choice = chosen.current
        // A choice made for another weekend says nothing about this one. Coming back
        // to the tab, one that has locked gives way to the session still open.
        const otherRace = choice !== null && choice.raceId !== null && choice.raceId !== r.id
        const lockedNow = choice?.session === 'SPRINT' && next?.type === 'RACE'
        if (otherRace || (keep && lockedNow && !stay.current)) chosen.current = null
        stay.current = false
        if (chosen.current) chosen.current.raceId = r.id
        st = chosen.current?.session ?? next?.type ?? 'RACE'
      }
      const existing = r ? await getPrediction(r.id, st) : null
      const existingBets = r && existing ? await getBets(r.id, st) : []
      if (stale()) return

      // Everything at once: a quiet reload must not show half of the new state.
      if (keep && (raceRef.current !== r?.id || shownRef.current !== st)) setNotice(null)
      raceRef.current = r?.id ?? null
      dirty.current = false
      setLoadError(null)
      setFormError(null)
      setBetErrors({})
      setRace(r)
      setDrivers(byChampionship(d, championship))
      const placed = new Set((championship?.drivers ?? []).map(x => x.driverCode))
      setRacing(d.filter(x => placed.has(x.code)).length)
      setLeagues(l)
      setPreviousRace(prev)
      setLeagueRules(l.flatMap((league, i) => {
        const cfg = configs[i]
        return cfg.status === 'fulfilled' ? [{ id: league.id, name: league.name, config: cfg.value }] : []
      }))
      setDepth(dep)
      setMaxStake(caps.length > 0 ? Math.min(...caps) : null)
      setEnabledBets(types)
      setSprintLeagueCount(ok.length === l.length ? ok.filter(x => x.sprintScoringEnabled).length : null)
      setBalance(lowestBalance)
      shownRef.current = st
      setSession(st)
      setHasPrediction(existing !== null)
      setIsLocked(existing?.locked ?? false)
      setSavedCodes(existing?.rankedDriverCodes ?? null)
      setPicks(existing?.rankedDriverCodes.slice(0, dep) ?? [])
      setSavedBets(existingBets)
      setBets(betsFromServer(existingBets))
      setShowSummary(existing !== null)
      setRankingFirst((existing?.rankedDriverCodes.length ?? 0) >= dep)
      setStep('top')
    } catch (e) {
      if (!keep && !stale()) setLoadError(apiMessage(e, t('predict.loadError')))
    } finally {
      if (id === loadId.current) { spinning.current = false; setLoading(false) }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])

  const switchSession = (next: SessionType, raceId: string | null = raceRef.current) => {
    if (saving) return
    // Already on screen. During a first load `session` isn't known yet, so that one starts over.
    if (next === session && !spinning.current && (raceId === null || raceId === raceRef.current)) {
      chosen.current = { session: next, raceId }
      return
    }
    const go = () => {
      chosen.current = { session: next, raceId }
      dirty.current = false
      void load()
    }
    if (dirty.current) {
      Alert.alert(t('predict.switchTitle'), t('predict.switchBody'), [
        { text: t('predict.keepEditing'), style: 'cancel' },
        { text: t('predict.switch'), style: 'destructive', onPress: go },
      ])
    } else {
      go()
    }
  }

  // Reload when the tab gains focus, so a league joined elsewhere counts.
  // Coming back to the app counts too, so a lock that passed meanwhile shows.
  // Picks still being edited stay, until their lock has passed.
  const closeAtLock = useCallback(() => {
    if (lockRef.current === null || Date.now() < lockRef.current) return
    if (dirty.current) {
      dirty.current = false
      setNotice(t('predict.closedUnsaved'))
      chosen.current = { session: shownRef.current, raceId: raceRef.current }
      stay.current = true
    }
  }, [t])
  useReload(useCallback(() => {
    closeAtLock()
    if (!dirty.current) void load(true)
  }, [load, closeAtLock]))

  // Home and reminders name a session: open that one, asking first when there are unsaved edits.
  const { params } = useRoute<RouteProp<PredictStackParamList, 'PredictHome'>>()
  const asked = params?.session
  const askedAt = params?.at
  const askedRace = params?.raceId ?? null
  useEffect(() => {
    if (asked) switchSession(asked, askedRace)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked, askedAt, askedRace])

  // Close at the lock while the screen is open: draw it again when the time comes.
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  // Without a known lock time it stays open until the race starts, as in hasLocked().
  const lockAt = race ? lockTime(race, session) ?? race.raceDateTime : null
  lockRef.current = lockAt ? new Date(lockAt).getTime() : null
  useEffect(() => {
    if (!lockAt) return
    const lock = new Date(lockAt).getTime()
    let timer: ReturnType<typeof setTimeout>
    // Also keeps "locks in" current. Timers sleep in the background and run on return.
    const next = () => {
      const left = lock - Date.now()
      if (left > 0) timer = setTimeout(tick, Math.min(left, left < 3600_000 ? 1_000 : 30_000))
    }
    const tick = () => { closeAtLock(); redraw(); next() }
    next()
    return () => clearTimeout(timer)
  }, [lockAt, closeAtLock])

  const driverByCode = useMemo(() => {
    const m = new Map<string, Driver>()
    drivers.forEach(d => m.set(d.code, d))
    return m
  }, [drivers])

  const full = picks.length >= depth

  const addPick = (code: string) => {
    haptics.select()
    touch()
    setFormError(null)
    setPicks(prev => (prev.length >= depth || prev.includes(code) ? prev : [...prev, code]))
  }
  const removePick = (i: number) => {
    haptics.select()
    touch()
    setPicks(prev => prev.filter((_, j) => j !== i))
    // Starting over: the drivers come first again.
    if (picks.length <= 1) setRankingFirst(false)
  }
  const movePick = (from: number, to: number) => { haptics.tap(); touch(); setPicks(prev => {
    if (to < 0 || to >= prev.length) return prev
    const next = [...prev]
    const [m] = next.splice(from, 1)
    next.splice(to, 0, m)
    return next
  }) }

  const startFrom = async (source: 'lastResult' | 'championship' | 'lastPrediction') => {
    setStartingFrom(source)
    setNotice(null)
    try {
      let codes: string[] = []
      if (source === 'lastResult') {
        if (!previousRace) throw new Error(t('predict.noFinishedRace'))
        codes = (await getRaceResults(previousRace.id)).filter(x => x.position > 0).map(x => x.driverCode)
      } else if (source === 'championship') {
        codes = (await getDriverStandings()).drivers.map(x => x.driverCode)
      } else {
        if (!previousRace) throw new Error(t('predict.noEarlierRace'))
        const p = await getPrediction(previousRace.id)
        if (!p) throw new Error(t('predict.notPredicted', { race: raceLabel(previousRace.name) }))
        codes = p.rankedDriverCodes
      }
      const onGrid = codes.filter(code => driverByCode.has(code))
      const unique = onGrid.filter((code, i) => onGrid.indexOf(code) === i).slice(0, depth)
      if (unique.length === 0) throw new Error(t('predict.nothingToCopy'))
      touch()
      setPicks(unique)
      setRankingFirst(unique.length >= depth)
      setFormError(null)
      setNotice(unique.length < depth
        ? t('predict.filledPart', { count: unique.length, depth })
        : t('predict.filled'))
    } catch (e) {
      setNotice(e instanceof Error && !('response' in e) ? e.message : apiMessage(e, t('predict.listError')))
    } finally {
      setStartingFrom(null)
    }
  }

  const stakeMax = maxStake !== null && balance !== null
    ? Math.max(1, Math.min(maxStake, balance))
    : maxStake ?? (balance !== null ? Math.max(1, balance) : null)

  useEffect(() => {
    if (stakeMax === null) return
    setBets(b => (BET_TYPES.some(type => b.stakes[type] > stakeMax)
      ? { ...b, stakes: Object.fromEntries(BET_TYPES.map(type => [type, Math.min(stakeMax, b.stakes[type])])) as Record<BetType, number> }
      : b))
  }, [stakeMax])

  const updateBets = (type: BetType, patch: Partial<BetsState>) => {
    haptics.select()
    touch()
    setBets(b => ({ ...b, ...patch }))
    setBetErrors(e => ({ ...e, [type]: undefined }))
  }
  const setStake = (type: BetType, n: number) => {
    touch()
    const clamped = Math.max(1, stakeMax === null ? n : Math.min(stakeMax, n))
    setBets(b => ({ ...b, stakes: { ...b.stakes, [type]: clamped } }))
    setBetErrors(e => ({ ...e, [type]: undefined }))
  }

  const handleSave = async () => {
    if (!race) return
    if (picks.length < depth) {
      setFormError(t('predict.pickMore', { count: depth - picks.length, depth }))
      setStep('top')
      return
    }
    setSaving(true)
    setFormError(null)
    setBetErrors({})
    let rankingSaved = false
    try {
      if (hasPrediction) await updatePrediction(race.id, picks, session)
      else await submitPrediction(race.id, picks, session)
      rankingSaved = true
      setHasPrediction(true)
      setSavedCodes(picks)
      if (enabledBets.size > 0) {
        // The request replaces the whole set: keep saved bets of types not shown here.
        const kept = savedBets.filter(b => !enabledBets.has(b.betType))
          .map(b => ({ betType: b.betType, betValue: b.betValue, stake: b.stake }))
        const capped = stakeMax === null ? bets : {
          ...bets,
          stakes: Object.fromEntries(BET_TYPES.map(type => [type, Math.max(1, Math.min(stakeMax, bets.stakes[type]))])) as Record<BetType, number>,
        }
        setSavedBets(await replaceBets(race.id, [...betsToRequest(capped, enabledBets), ...kept], session))
      }
      dirty.current = false
      setShowSummary(true)
      setNotice(t('predict.saved'))
      haptics.success()
      // The moment a lock reminder makes sense: ask for notifications (once).
      void askForPushAfterPicks({
        title: t('push.askTitle'), body: t('push.askBody'), yes: t('push.askYes'), no: t('push.askNo'),
      })
    } catch (e) {
      const status = apiStatus(e)
      if (status === 409) {
        dirty.current = false
        // Stay on the session the message is about, also when the other one is open now.
        chosen.current = { session, raceId: race.id }
        await load()
        setNotice(t('predict.conflict'))
      } else if (rankingSaved) {
        const msg = apiMessage(e, t('predict.betsError'))
        const type = status === 422 ? betTypeOfMessage(msg) : null
        if (type) setBetErrors({ [type]: msg })
        setStep('bets')
        setFormError(t('predict.betsNotSaved', { reason: type ? t('predict.fixMarkedBet') : msg }))
        haptics.error()
      } else {
        setFormError(apiMessage(e, t('predict.saveError')))
        haptics.error()
      }
    } finally {
      setSaving(false)
    }
  }

  const sharePrediction = () => {
    if (!race || !savedCodes || savedCodes.length === 0) return
    const raceTitle = session === 'SPRINT' ? t('predict.sprintTitle', { race: raceLabel(race.name) }) : raceLabel(race.name)
    void shareCard(
      () => ({
        eyebrow: raceTitle,
        title: t('predict.shareTitle', { count: savedCodes.length }),
        rows: savedCodes.map((code, i) => ({ rank: i + 1, label: driverByCode.get(code)?.name ?? code, value: code })),
      }),
      t('predict.shareHeading', { race: raceTitle }),
    )
  }

  // The bar carries the title (the country, as the redesign's big title; the
  // race name stays in plain text below) and Share once there is a saved prediction.
  const canShare = !!savedCodes && savedCodes.length > 0
  const headerTitle = !loadError && race && leagues.length > 0 ? race.country.toUpperCase() : t('nav.predict')
  // The bar button calls the latest share function without being rebuilt on every render.
  const shareRef = useRef(sharePrediction)
  shareRef.current = sharePrediction
  useLayoutEffect(() => {
    navigation.setOptions({
      title: headerTitle,
      headerRight: canShare
        ? () => (
          <Pressable
            onPress={() => shareRef.current()}
            disabled={sharing}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('predict.share')}
            accessibilityState={{ busy: sharing, disabled: sharing }}
            android_ripple={{ borderless: true, radius: 22 }}
            style={({ pressed }) => [styles.headerIcon, (pressed || sharing) && { opacity: 0.5 }]}
          >
            <Icon name="share" color={c.textPrimary} size={22} />
          </Pressable>
        )
        : undefined,
    })
  }, [navigation, headerTitle, canShare, sharing, c.textPrimary, t])

  // Pull to refresh, except while editing: a reload would throw the edits away.
  const [refreshing, setRefreshing] = useState(false)
  const openSeasonPicks = () =>
    (navigation.getParent() as { navigate: (name: string, params?: object) => void } | undefined)
      ?.navigate('HomeTab', { screen: 'Home', params: { section: 'seasonPicks', at: Date.now() } })

  const refreshControl = useRefreshControl(
    dirty.current ? undefined : () => { setRefreshing(true); void load().finally(() => setRefreshing(false)) },
    refreshing,
  )

  if (loading && !refreshing) return <Loader />
  // Round and lock state above the content; the title is in the bar.
  const header = (eyebrow?: string) => (eyebrow || isLocked) ? (
    <View style={styles.header}>
      {eyebrow && <Text maxFontSizeMultiplier={1.3} style={[styles.eyebrow, { flex: 1, color: c.textMuted }]}>{eyebrow}</Text>}
      {isLocked && <Badge label={t('predict.locked')} variant="warning" />}
    </View>
  ) : null

  const stateScreen = (title: string, body: string, retry?: () => void, action?: React.ReactNode) => (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={[styles.container, { backgroundColor: c.background }]}>
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.emptyState} refreshControl={refreshControl}>
        <Card style={{ alignItems: 'center', paddingVertical: spacing.lg }}>
          <Text style={[styles.emptyTitle, { color: c.textPrimary }]}>{title}</Text>
          <Text style={[styles.body, { color: c.textSecondary, textAlign: 'center' }]}>{body}</Text>
          {retry && <Button label={t('common.retry')} variant="outline" onPress={retry} style={{ marginTop: spacing.md }} />}
          {action}
        </Card>
      </ScrollView>
    </SafeAreaView>
  )

  if (loadError) return stateScreen(t('predict.loadErrorTitle'), loadError, () => void load())
  if (leagues.length === 0) return stateScreen(t('predict.noLeagueTitle'), t('predict.noLeagueBody'))
  if (!race) {
    return stateScreen(t('predict.offSeasonTitle'), t('predict.offSeasonBody'), undefined, (
      <Button label={t('home.seasonPicksLink')} variant="outline" onPress={openSeasonPicks} style={{ marginTop: spacing.md }} />
    ))
  }

  const isSprint = session === 'SPRINT'
  const lockIso = lockTime(race, session)
  const lockMs = lockIso ? new Date(lockIso).getTime() - Date.now() : Infinity
  const closed = hasLocked(race, session)
  const lockText = lockIso ? formatLockTime(lockIso) : ''
  const soon = !closed && lockMs < 3600_000
  const lockLine = !lockIso ? t(closed ? 'predict.lockedUnknown' : 'predict.lockUnknown', { race: race.name }) : closed
    ? t(isSprint ? 'predict.lockedAtSprint' : 'predict.lockedAt', { race: race.name, time: lockText })
    : t(isSprint ? 'predict.locksAtSprint' : 'predict.locksAt', { race: race.name, time: lockText, left: formatRelative(lockMs) })
  const leagueLine = isSprint
    ? sprintLeagueCount === 0
      ? t('predict.noLeagueSprint')
      : sprintLeagueCount === null
        ? t('predict.countsSprintUnknown')
        : t('predict.countsSprint', { count: sprintLeagueCount })
    : t('predict.counts', { count: leagues.length })
  const rulesDiffer = new Set(leagueRules.map(l => JSON.stringify([
    l.config.predictionDepth, l.config.exactPositionPoints, l.config.inRangePoints, l.config.offsetTiers,
    l.config.betMultiplier, l.config.activeBets, l.config.sprintScoringEnabled, l.config.maxStakePerBet,
  ]))).size > 1
  const eyebrow = isSprint ? t('predict.roundSprint', { round: race.round }) : t('predict.round', { round: race.round })

  // Selected is neutral (a stronger border and fill): red is for the primary action and Live.
  const chip = (label: string, on: boolean, onPress: () => void, opts: { disabled?: boolean; a11y?: string; code?: boolean; check?: boolean } = {}) => (
    <Pressable
      key={label}
      onPress={onPress}
      disabled={opts.disabled}
      accessibilityRole="button"
      accessibilityState={{ selected: on, disabled: opts.disabled }}
      accessibilityLabel={opts.a11y ?? label}
      android_ripple={{ color: c.surface3 }}
      style={({ pressed }) => [styles.chip, { borderColor: on ? c.textPrimary : c.border, backgroundColor: on || pressed ? c.surface3 : c.surface, opacity: opts.disabled ? 0.4 : 1 }]}
    >
      {on && opts.check && <Icon name="check" color={c.textPrimary} size={14} />}
      <Text maxFontSizeMultiplier={1.3} style={[opts.code ? styles.chipCode : styles.chipText, { color: on ? c.textPrimary : c.textSecondary }]}>{label}</Text>
    </Pressable>
  )

  const segment = (label: string, on: boolean, onPress: () => void, disabled = false) => (
    <Pressable
      key={label}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="tab"
      accessibilityState={{ selected: on, disabled }}
      style={[styles.segment, on && { backgroundColor: c.surface3 }, disabled && { opacity: 0.4 }]}
    >
      <Text maxFontSizeMultiplier={1.3} style={[styles.segmentText, { color: on ? c.textPrimary : c.textSecondary }]}>{label}</Text>
    </Pressable>
  )

  const stepper = (label: string, value: number, min: number, max: number | null, onChange: (n: number) => void) => (
    <View style={styles.stepper}>
      <Pressable style={[styles.stepBtn, { borderColor: c.borderStrong, opacity: value <= min ? 0.3 : 1 }]} onPress={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min} accessibilityRole="button" accessibilityLabel={t('predict.less', { label })}>
        <Icon name="minus" color={c.textPrimary} size={20} />
      </Pressable>
      <TextInput
        style={[styles.stepInput, { borderColor: c.borderStrong, color: c.textPrimary, backgroundColor: c.surfaceElevated }]}
        keyboardType="number-pad"
        selectTextOnFocus
        value={String(value)}
        accessibilityLabel={label}
        onChangeText={text => {
          const n = Number.parseInt(text, 10)
          if (!Number.isNaN(n)) onChange(Math.max(min, max === null ? n : Math.min(max, n)))
        }}
      />
      <Pressable style={[styles.stepBtn, { borderColor: c.borderStrong, opacity: max !== null && value >= max ? 0.3 : 1 }]} onPress={() => onChange(max === null ? value + 1 : Math.min(max, value + 1))}
        disabled={max !== null && value >= max} accessibilityRole="button" accessibilityLabel={t('predict.more', { label })}>
        <Icon name="plus" color={c.textPrimary} size={20} />
      </Pressable>
    </View>
  )

  const betValueText = (b: BonusBet) => {
    if (b.betType === 'SC_DEPLOYED') return t(['true', 'yes'].includes(b.betValue.toLowerCase()) ? 'predict.yes' : 'predict.no')
    if (b.betType === 'SC_COUNT') return b.betValue
    return driverByCode.get(b.betValue.toUpperCase())?.name ?? b.betValue
  }

  const colorOf = (code: string) => teamColor(driverByCode.get(code)?.team)

  const pickRow = (code: string, i: number, actions?: React.ReactNode) => (
    <View key={code} style={[styles.row, { backgroundColor: c.surface }]}>
      <Text maxFontSizeMultiplier={1.2} style={[styles.pos, { color: c.textPrimary }]}>{i + 1}</Text>
      <View style={[styles.teamBar, { backgroundColor: colorOf(code) }]} />
      <Text maxFontSizeMultiplier={1.3} style={[styles.code, { color: c.textSecondary }]}>{code}</Text>
      <Text style={[styles.name, { color: c.textPrimary }]} numberOfLines={1}>{driverByCode.get(code)?.name ?? ''}</Text>
      {actions}
    </View>
  )

  const intro = (
    <View style={styles.section}>
      <View style={styles.lockRow}>
        <Icon name="lock" color={soon ? c.warning : c.textMuted} size={16} />
        <Text style={[styles.body, { flex: 1, color: soon ? c.warning : c.textSecondary }]}>{lockLine}</Text>
      </View>
      {race.sprintWeekend && (
        <View style={[styles.segments, { backgroundColor: c.surface, marginTop: spacing.sm }]} accessibilityRole="tablist" accessibilityLabel={t('predict.session')}>
          {(['RACE', 'SPRINT'] as const).map(st => segment(t(st === 'RACE' ? 'predict.sessionRace' : 'predict.sessionSprint'), session === st, () => switchSession(st), saving))}
        </View>
      )}
      <HowPointsWorkSheet visible={rulesOpen} onClose={() => setRulesOpen(false)} leagues={leagueRules} />
      {notice && (
        <View style={[styles.notice, { backgroundColor: c.surface3 }]} accessibilityLiveRegion="polite">
          <Text style={[styles.body, { color: c.textPrimary }]}>{notice}</Text>
        </View>
      )}
    </View>
  )

  /** Where these picks count; below the picks, as it is read once. */
  const rules = (
    <View style={styles.section}>
      <Text style={[styles.small, { color: c.textMuted }]}>{leagueLine}</Text>
      {leagueRules.length > 0 && (
        <Pressable onPress={() => setRulesOpen(true)} accessibilityRole="button" style={styles.link}>
          <Text style={[styles.linkText, { color: c.textPrimary }]}>
            {rulesDiffer ? t('predict.leaguesDiffer') : t('predict.howPointsWork')}
          </Text>
        </Pressable>
      )}
    </View>
  )

  // Locked (by the server or by the clock) or saved: read-only summary.
  if (isLocked || closed || (showSummary && savedCodes)) {
    const codes = savedCodes ?? []
    return (
      <SafeAreaView edges={['bottom', 'left', 'right']} style={[styles.container, { backgroundColor: c.background }]}>
        <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ paddingBottom: spacing.lg }} refreshControl={refreshControl}>
          {header(eyebrow)}
          {intro}
          <View style={styles.section}>
            <Text accessibilityRole="header" style={[styles.sectionTitle, { color: c.textMuted }]}>
              {isLocked || closed ? t('predict.lockedPrediction') : t('predict.yourTop', { count: codes.length })}
            </Text>
            {codes.length === 0 && (
              <Text style={[styles.body, { color: c.textSecondary }]}>{t('predict.lockedNone')}</Text>
            )}
            {codes.map((code, i) => pickRow(code, i))}
          </View>
          <View style={styles.section}>
            <Text accessibilityRole="header" style={[styles.sectionTitle, { color: c.textMuted }]}>{t('predict.bonusBets')}</Text>
            {savedBets.length === 0
              ? <Text style={[styles.body, { color: c.textSecondary }]}>{t('predict.noBets')}</Text>
              : (
                <Card style={{ paddingVertical: spacing.sm }}>
                  {savedBets.map(b => (
                    <View key={b.id} style={styles.betLine}>
                      <Text style={[styles.body, { color: c.textSecondary }]}>{t(BET_LABELS[b.betType])}</Text>
                      <Text style={[styles.body, { color: c.textPrimary, fontWeight: '600', flexShrink: 1, textAlign: 'right' }]}>{t('predict.betValueStake', { value: betValueText(b), points: b.stake })}</Text>
                    </View>
                  ))}
                </Card>
              )}
          </View>
          {rules}
          {!isLocked && !closed && (
            <View style={styles.section}>
              <Text style={[styles.small, { color: c.textMuted, marginBottom: spacing.sm }]}>{lockIso ? t('predict.editUntil', { time: lockText }) : t('predict.editUntilUnknown')}</Text>
              <Button label={t('predict.edit')} variant="outline" onPress={() => { edits.current += 1; setShowSummary(false); setNotice(null); setStep('top') }} fullWidth />
            </View>
          )}
        </ScrollView>
        {shareHost}
      </SafeAreaView>
    )
  }

  const hasBets = enabledBets.size > 0
  const onBets = hasBets && step === 'bets'
  const hasBetError = Object.values(betErrors).some(Boolean)
  const ranking = picks.length > 0 && (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={[styles.sectionTitle, { color: c.textMuted }]}>
        {t('predict.yourTopProgress', { depth, picked: picks.length })}
      </Text>
      <RankingList
        codes={picks}
        nameOf={code => driverByCode.get(code)?.name ?? code}
        colorOf={colorOf}
        onMove={movePick}
        onRemove={removePick}
      />
      {picks.length > 1 && (
        <Text style={[styles.small, { color: c.textMuted }]}>{t('predict.dragHint')}</Text>
      )}
    </View>
  )
  // A first prediction walks through both steps; later edits can save from either.
  const nextStep = hasBets && !onBets && full && !hasPrediction && !closed

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={[styles.container, { backgroundColor: c.background }]}>
      {/* A ScrollView that can hold the draggable ranking. */}
      <ScrollViewContainer contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ paddingBottom: spacing.lg }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets refreshControl={refreshControl}>
        {header(eyebrow)}
        {intro}

        {hasBets && (
          <View style={styles.section}>
            <View style={[styles.segments, { backgroundColor: c.surface }]} accessibilityRole="tablist" accessibilityLabel={t('predict.steps')}>
              {segment(t('predict.stepTopProgress', { depth, picked: picks.length }), !onBets, () => setStep('top'))}
              {segment(hasBetError && !onBets ? t('predict.bonusBetsFix') : t('predict.bonusBets'), onBets, () => setStep('bets'))}
            </View>
          </View>
        )}

        {!onBets && (
          <>
            <View style={styles.startFrom}>
              <Text style={[styles.small, { flexShrink: 0, color: c.textMuted }]}>{t('predict.startFrom')}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.startChips}>
                {chip(t('predict.fromLastResult'), false, () => void startFrom('lastResult'), { disabled: !previousRace || startingFrom !== null })}
                {chip(t('predict.fromChampionship'), false, () => void startFrom('championship'), { disabled: startingFrom !== null })}
                {chip(t('predict.fromLastPrediction'), false, () => void startFrom('lastPrediction'), { disabled: !previousRace || startingFrom !== null })}
              </ScrollView>
            </View>
            {rankingFirst && ranking}
            <View style={styles.section}>
              <Text accessibilityRole="header" style={[styles.sectionTitle, { color: c.textMuted }]}>
                {full ? t('predict.drivers') : t('predict.whoFinishes', { position: picks.length + 1 })}
              </Text>
              <DriverGrid drivers={drivers} racing={racing} picks={picks} full={full} onAdd={addPick} onRemove={removePick} />
            </View>
            {!rankingFirst && ranking}
            {rules}
          </>
        )}

        {onBets && (
          <View style={styles.section}>
            <Text style={[styles.small, { color: c.textMuted, marginBottom: spacing.sm }]}>
              {[
                t('predict.betsHelp'),
                stakeMax !== null ? t('predict.maxStake', { points: stakeMax }) : null,
                balance !== null ? t('predict.yourPoints', { points: balance }) : null,
                balance === 0 ? t('predict.zeroPoints') : null,
              ].filter(Boolean).join(' ')}
            </Text>
            {BET_TYPES.filter(type => enabledBets.has(type)).map(type => {
              const placed = type === 'FASTEST_LAP' ? bets.fastestLap !== null
                : type === 'DNF_DSQ_DNS' ? bets.dnf.length > 0
                : type === 'SC_DEPLOYED' ? bets.scDeployed !== null
                : bets.scCount !== null
              return (
                <Card key={type} style={{ marginBottom: spacing.sm }}>
                  <Text style={[styles.betTitle, { color: c.textPrimary }]}>{t(BET_LABELS[type])}</Text>
                  <Text style={[styles.small, { color: c.textMuted, marginBottom: spacing.sm }]}>{t(BET_HINTS[type])}</Text>
                  {type === 'FASTEST_LAP' && (
                    <View style={styles.wrap}>
                      {chip(t('predict.noBet'), bets.fastestLap === null, () => updateBets(type, { fastestLap: null }), { check: true })}
                      {drivers.map(d => chip(d.code, bets.fastestLap === d.code, () => updateBets(type, { fastestLap: d.code }), { code: true, check: true, a11y: t('predict.fastestLapLabel', { name: d.name }) }))}
                    </View>
                  )}
                  {type === 'DNF_DSQ_DNS' && (
                    <View style={styles.wrap}>
                      {drivers.map(d => {
                        const on = bets.dnf.includes(d.code)
                        return chip(d.code, on, () => updateBets(type, { dnf: on ? bets.dnf.filter(x => x !== d.code) : [...bets.dnf, d.code] }),
                          { code: true, check: true, disabled: !on && bets.dnf.length >= MAX_DNF_PICKS, a11y: t('predict.dnfLabel', { name: d.name }) })
                      })}
                    </View>
                  )}
                  {type === 'SC_DEPLOYED' && (
                    <View style={styles.wrap}>
                      {chip(t('predict.noBet'), bets.scDeployed === null, () => updateBets(type, { scDeployed: null }), { check: true })}
                      {chip(t('predict.yes'), bets.scDeployed === true, () => updateBets(type, { scDeployed: true }), { check: true })}
                      {chip(t('predict.no'), bets.scDeployed === false, () => updateBets(type, { scDeployed: false }), { check: true })}
                    </View>
                  )}
                  {type === 'SC_COUNT' && (bets.scCount === null
                    ? <Button label={t('predict.placeBet')} variant="outline" onPress={() => updateBets(type, { scCount: 1 })} />
                    : (
                      <View style={[styles.wrap, { alignItems: 'center' }]}>
                        {stepper(t('predict.scPeriods'), bets.scCount, 0, MAX_SC_COUNT, n => updateBets(type, { scCount: n }))}
                        <Button label={t('predict.removeBet')} variant="ghost" onPress={() => updateBets(type, { scCount: null })} />
                      </View>
                    ))}
                  {placed && (
                    <View style={[styles.wrap, { marginTop: spacing.md, alignItems: 'center' }]}>
                      <Text style={[styles.small, { color: c.textSecondary }]}>{t(type === 'DNF_DSQ_DNS' ? 'predict.stakePerDriver' : 'predict.stake')}</Text>
                      {stepper(t('predict.stakeLabel', { bet: t(BET_LABELS[type]) }), bets.stakes[type], 1, stakeMax, n => setStake(type, n))}
                    </View>
                  )}
                  {betErrors[type] && (
                    <Text style={[styles.small, { color: c.error, marginTop: spacing.sm }]} accessibilityLiveRegion="assertive">{betErrors[type]}</Text>
                  )}
                </Card>
              )
            })}
          </View>
        )}
      </ScrollViewContainer>

      <View style={[styles.footer, { backgroundColor: c.surface, borderTopColor: c.border, paddingBottom: spacing.md }]}>
        {!onBets && !closed && (
          <View style={styles.strip}>
            <PickStrip codes={picks} length={depth} colorOf={colorOf} />
          </View>
        )}
        {formError && <Text style={[styles.small, { color: c.error, marginBottom: spacing.sm }]} accessibilityLiveRegion="assertive">{formError}</Text>}
        <Button
          label={closed
            ? t('predict.lockedButton')
            : nextStep
              ? t('predict.nextBets')
              : full ? t(hasPrediction ? 'predict.saveChanges' : 'predict.save') : t('predict.saveProgress', { picked: picks.length, depth })}
          onPress={() => (nextStep ? setStep('bets') : void handleSave())}
          loading={saving}
          disabled={closed}
          fullWidth
        />
        {hasPrediction && savedCodes && (
          <Button label={t('common.cancel')} variant="ghost" fullWidth onPress={() => {
            dirty.current = false; setPicks(savedCodes.slice(0, depth)); setRankingFirst(savedCodes.length >= depth); setBets(betsFromServer(savedBets)); setFormError(null); setBetErrors({}); setShowSummary(true)
          }} />
        )}
      </View>
      {shareHost}
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  eyebrow: { fontFamily: typography.display, fontSize: 13, letterSpacing: 1.1, textTransform: 'uppercase' },
  headerIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  section: { paddingHorizontal: spacing.md, paddingTop: spacing.md },
  sectionTitle: { fontFamily: typography.display, fontSize: 13, letterSpacing: 1.1, textTransform: 'uppercase', marginBottom: spacing.sm },
  body: { fontSize: 14, lineHeight: 20 },
  small: { fontSize: 13, lineHeight: 18 },
  lockRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  link: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  linkText: { fontSize: 13, fontWeight: '600', textDecorationLine: 'underline' },
  notice: { marginTop: spacing.sm, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  segments: { flexDirection: 'row', borderRadius: radius.md, padding: 4, gap: 4 },
  segment: { flex: 1, minHeight: 44, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm },
  segmentText: { fontSize: 14, fontWeight: '600' },
  startFrom: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: spacing.md, paddingTop: spacing.md },
  startChips: { gap: spacing.sm, paddingRight: spacing.md },
  strip: { marginBottom: 12 },
  teamBar: { width: 4, height: 26, borderRadius: 2 },
  row: {
    flexDirection: 'row', alignItems: 'center', borderRadius: radius.md,
    paddingLeft: 12, paddingRight: 4, marginBottom: 6, minHeight: 48, gap: 10,
  },
  pos: { width: 26, fontFamily: typography.displayBold, fontSize: 22, textAlign: 'center', fontVariant: ['tabular-nums'] },
  code: { width: 40, fontFamily: typography.display, fontSize: 15, letterSpacing: 0.8 },
  name: { flex: 1, fontSize: 15, fontWeight: '500' },
  chip: { flexDirection: 'row', gap: 4, minHeight: 44, minWidth: 56, paddingHorizontal: 12, borderWidth: 1, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  chipText: { fontSize: 14, fontWeight: '600' },
  chipCode: { fontFamily: typography.display, fontSize: 16, letterSpacing: 0.8 },
  betTitle: { fontSize: 16, fontWeight: '600' },
  betLine: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, paddingVertical: 6 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepBtn: { width: 44, height: 44, borderWidth: 1, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  stepInput: { width: 60, height: 44, borderWidth: 1, borderRadius: radius.md, textAlign: 'center', fontFamily: typography.displayBold, fontSize: 20 },
  footer: { padding: spacing.md, borderTopWidth: StyleSheet.hairlineWidth },
  emptyState: { flexGrow: 1, justifyContent: 'center', padding: spacing.lg },
  emptyTitle: { fontSize: 16, fontWeight: '600', marginBottom: 4, textAlign: 'center' },
})
