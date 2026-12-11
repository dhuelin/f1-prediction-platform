import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Badge, Button, Card, Loader } from '@/components/ui'
import { useTheme } from '@/hooks/useTheme'
import { getCurrentSeasonCalendar, getDriverStandings, getDrivers, getNextRace, getRaceResults } from '@/api/f1data'
import { getBets, getPrediction, replaceBets, submitPrediction, updatePrediction } from '@/api/predictions'
import { getConfig, getMyLeagues } from '@/api/leagues'
import { getUserBalance } from '@/api/scoring'
import { useAuthStore } from '@/store/authStore'
import { spacing, typography, colors as rawColors } from '@/theme/tokens'
import type { BetType, BonusBet, Driver, League, LeagueScoringConfig, Race, SessionType, SubmitBetRequest } from '@/api/types'
import HowPointsWorkSheet from '@/components/HowPointsWorkSheet'
import { raceLabel, useShareCard } from '@/share/ShareCard'

// Same model as the web predict page (#180): tap drivers in finishing order,
// reorder with the arrows, bets with pickers, one request saves all bets.
const DEFAULT_DEPTH = 10
const MAX_DEPTH = 20
const DEFAULT_STAKE = 10
const MAX_SC_COUNT = 10
const MAX_DNF_PICKS = 10

const BET_TYPES: BetType[] = ['FASTEST_LAP', 'DNF_DSQ_DNS', 'SC_DEPLOYED', 'SC_COUNT']
const BET_LABELS: Record<BetType, string> = {
  FASTEST_LAP: 'Fastest lap',
  DNF_DSQ_DNS: 'DNF / DSQ / DNS',
  SC_DEPLOYED: 'Safety car',
  SC_COUNT: 'Safety car count',
}
const BET_HINTS: Record<BetType, string> = {
  FASTEST_LAP: 'Who sets the fastest lap?',
  DNF_DSQ_DNS: 'Who doesn’t finish? Each driver is a separate bet.',
  SC_DEPLOYED: 'Will the safety car come out?',
  SC_COUNT: 'How many safety car periods?',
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
  const byLength = [...BET_TYPES].sort((a, b) => BET_LABELS[b].length - BET_LABELS[a].length)
  return byLength.find(t => message.toLowerCase().startsWith(BET_LABELS[t].toLowerCase())) ?? null
}

/** "Sat 13 Dec, 07:00" in the phone's time zone. */
function formatLockTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

function formatRelative(ms: number): string {
  const secs = Math.max(0, Math.floor(ms / 1000))
  if (secs >= 2 * 86400) return `in ${Math.floor(secs / 86400)} days`
  if (secs >= 3600) return `in ${Math.floor(secs / 3600)} h ${Math.floor((secs % 3600) / 60)} min`
  return `in ${Math.floor(secs / 60)} min`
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
  const insets = useSafeAreaInsets()
  const userId = useAuthStore(s => s.user?.id)
  const { host: shareHost, share: shareCard, sharing } = useShareCard()

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [race, setRace] = useState<Race | null>(null)
  const [previousRace, setPreviousRace] = useState<Race | null>(null)
  const [drivers, setDrivers] = useState<Driver[]>([])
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
  const sessionRef = useRef<SessionType>('RACE')
  // Leagues that score sprints (null = some configs didn't load).
  const [sprintLeagueCount, setSprintLeagueCount] = useState<number | null>(null)
  // Each league's rules, for "How points work".
  const [leagueRules, setLeagueRules] = useState<{ id: string; name: string; config: LeagueScoringConfig }[]>([])
  const [rulesOpen, setRulesOpen] = useState(false)

  // Unsaved edits: a tab switch must not reload over them.
  const dirty = useRef(false)
  // Each load gets an id; a slower, older load never overwrites a newer one.
  const loadId = useRef(0)

  const load = useCallback(async () => {
    const id = ++loadId.current
    const stale = () => id !== loadId.current
    setLoading(true)
    setLoadError(null)
    setNotice(null)
    setFormError(null)
    setBetErrors({})
    try {
      const [r, d, l, cal] = await Promise.all([
        getNextRace(),
        getDrivers(),
        getMyLeagues(),
        getCurrentSeasonCalendar().catch(() => null),
      ])
      if (stale()) return
      setRace(r)
      setDrivers(d)
      setLeagues(l)
      const prev = r && cal
        ? cal.races.filter(x => x.round < r.round && x.status === 'finished').sort((a, b) => b.round - a.round)[0] ?? null
        : null
      setPreviousRace(prev)

      const configs = await Promise.allSettled(l.map(league => getConfig(league.id)))
      if (stale()) return
      const ok = configs.flatMap(cfg => (cfg.status === 'fulfilled' ? [cfg.value] : []))
      setLeagueRules(l.flatMap((league, i) => {
        const cfg = configs[i]
        return cfg.status === 'fulfilled' ? [{ id: league.id, name: league.name, config: cfg.value }] : []
      }))
      const dep = ok.length > 0 ? Math.min(MAX_DEPTH, Math.max(1, ...ok.map(x => x.predictionDepth))) : DEFAULT_DEPTH
      setDepth(dep)
      const caps = ok.flatMap(x => (x.maxStakePerBet != null ? [x.maxStakePerBet] : []))
      setMaxStake(caps.length > 0 ? Math.min(...caps) : null)
      const types = new Set<BetType>()
      for (const cfg of ok) {
        let active: Record<string, unknown> = {}
        try { active = JSON.parse(cfg.activeBets || '{}') as Record<string, unknown> } catch { /* none */ }
        for (const t of BET_TYPES) if (active[ACTIVE_BET_KEYS[t]] === true) types.add(t)
      }
      setEnabledBets(types)
      setSprintLeagueCount(ok.length === l.length ? ok.filter(x => x.sprintScoringEnabled).length : null)
      if (userId && l.length > 0) {
        const bal = await Promise.allSettled(l.map(league => getUserBalance(userId, league.id)))
        const nums = bal.flatMap(b => (b.status === 'fulfilled' ? [b.value] : []))
        if (stale()) return
        setBalance(nums.length === l.length ? Math.min(...nums) : null)
      } else {
        setBalance(null)
      }

      dirty.current = false

      setPicks([])
      setBets(emptyBets())
      setHasPrediction(false)
      setIsLocked(false)
      setSavedCodes(null)
      setSavedBets([])
      setShowSummary(false)
      const st: SessionType = r?.sprintWeekend ? sessionRef.current : 'RACE'
      setSession(st)
      if (r) {
        const existing = await getPrediction(r.id, st)
        if (stale()) return
        if (existing) {
          setHasPrediction(true)
          setIsLocked(existing.locked)
          setSavedCodes(existing.rankedDriverCodes)
          setPicks(existing.rankedDriverCodes.slice(0, dep))
          const existingBets = await getBets(r.id, st)
          if (stale()) return
          setSavedBets(existingBets)
          setBets(betsFromServer(existingBets))
          setShowSummary(true)
        }
      }
    } catch (e) {
      if (!stale()) setLoadError(apiMessage(e, 'Couldn’t load the race and your prediction. Check your connection and try again.'))
    } finally {
      if (!stale()) setLoading(false)
    }
  }, [userId])

  const switchSession = (next: SessionType) => {
    if (next === session || saving) return
    const go = () => {
      sessionRef.current = next
      dirty.current = false
      void load()
    }
    if (dirty.current) {
      Alert.alert('Switch without saving?', 'Your changes to this prediction will be lost.', [
        { text: 'Keep editing', style: 'cancel' },
        { text: 'Switch', style: 'destructive', onPress: go },
      ])
    } else {
      go()
    }
  }

  // Reload when the tab gains focus, so a league joined elsewhere counts.
  useFocusEffect(useCallback(() => { if (!dirty.current) void load() }, [load]))

  const driverByCode = useMemo(() => {
    const m = new Map<string, Driver>()
    drivers.forEach(d => m.set(d.code, d))
    return m
  }, [drivers])

  const full = picks.length >= depth

  const addPick = (code: string) => {
    dirty.current = true
    setFormError(null)
    setPicks(prev => (prev.length >= depth || prev.includes(code) ? prev : [...prev, code]))
  }
  const removePick = (i: number) => { dirty.current = true; setPicks(prev => prev.filter((_, j) => j !== i)) }
  const movePick = (from: number, to: number) => { dirty.current = true; setPicks(prev => {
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
      let what = ''
      if (source === 'lastResult') {
        if (!previousRace) throw new Error('No finished race yet this season.')
        codes = (await getRaceResults(previousRace.id)).filter(x => x.position > 0).map(x => x.driverCode)
        what = `the ${raceLabel(previousRace.name)} result`
      } else if (source === 'championship') {
        const s = await getDriverStandings()
        codes = s.drivers.map(x => x.driverCode)
        what = `the ${s.season} championship order`
      } else {
        if (!previousRace) throw new Error('No earlier race to copy from.')
        const p = await getPrediction(previousRace.id)
        if (!p) throw new Error(`You didn’t predict the ${raceLabel(previousRace.name)}.`)
        codes = p.rankedDriverCodes
        what = `your ${raceLabel(previousRace.name)} prediction`
      }
      const onGrid = codes.filter(code => driverByCode.has(code))
      const unique = onGrid.filter((code, i) => onGrid.indexOf(code) === i).slice(0, depth)
      if (unique.length === 0) throw new Error('Nothing to copy yet.')
      dirty.current = true
      setPicks(unique)
      setFormError(null)
      setNotice(unique.length < depth
        ? `Filled ${unique.length} of ${depth} from ${what}. Pick the rest below.`
        : `Filled from ${what}. Reorder with the arrows.`)
    } catch (e) {
      setNotice(e instanceof Error && !('response' in e) ? e.message : apiMessage(e, 'Couldn’t load that list.'))
    } finally {
      setStartingFrom(null)
    }
  }

  const stakeMax = maxStake !== null && balance !== null
    ? Math.max(1, Math.min(maxStake, balance))
    : maxStake ?? (balance !== null ? Math.max(1, balance) : null)

  useEffect(() => {
    if (stakeMax === null) return
    setBets(b => (BET_TYPES.some(t => b.stakes[t] > stakeMax)
      ? { ...b, stakes: Object.fromEntries(BET_TYPES.map(t => [t, Math.min(stakeMax, b.stakes[t])])) as Record<BetType, number> }
      : b))
  }, [stakeMax])

  const updateBets = (type: BetType, patch: Partial<BetsState>) => {
    dirty.current = true
    setBets(b => ({ ...b, ...patch }))
    setBetErrors(e => ({ ...e, [type]: undefined }))
  }
  const setStake = (type: BetType, n: number) => {
    dirty.current = true
    const clamped = Math.max(1, stakeMax === null ? n : Math.min(stakeMax, n))
    setBets(b => ({ ...b, stakes: { ...b.stakes, [type]: clamped } }))
    setBetErrors(e => ({ ...e, [type]: undefined }))
  }

  const handleSave = async () => {
    if (!race) return
    if (picks.length < depth) {
      const missing = depth - picks.length
      setFormError(`Pick ${missing} more driver${missing === 1 ? '' : 's'} to complete your top ${depth}.`)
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
          stakes: Object.fromEntries(BET_TYPES.map(t => [t, Math.max(1, Math.min(stakeMax, bets.stakes[t]))])) as Record<BetType, number>,
        }
        setSavedBets(await replaceBets(race.id, [...betsToRequest(capped, enabledBets), ...kept], session))
      }
      dirty.current = false
      setShowSummary(true)
      setNotice('Prediction saved.')
    } catch (e) {
      const status = apiStatus(e)
      if (status === 409) {
        dirty.current = false
        await load()
        setNotice('This prediction changed or locked since you opened it. Showing the latest version.')
      } else if (rankingSaved) {
        const msg = apiMessage(e, 'Couldn’t save your bets.')
        const type = status === 422 ? betTypeOfMessage(msg) : null
        if (type) setBetErrors({ [type]: msg })
        setFormError(`Your ranking is saved, but your bets are not. ${type ? 'Fix the bet marked below and save again.' : msg}`)
      } else {
        setFormError(apiMessage(e, 'Couldn’t save your prediction. Try again.'))
      }
    } finally {
      setSaving(false)
    }
  }

  const sharePrediction = () => {
    if (!race || !savedCodes || savedCodes.length === 0) return
    const raceTitle = `${raceLabel(race.name)}${session === 'SPRINT' ? ' Sprint' : ''}`
    void shareCard(
      () => ({
        eyebrow: raceTitle,
        title: `My top ${savedCodes.length}`,
        rows: savedCodes.map((code, i) => ({ rank: i + 1, label: driverByCode.get(code)?.name ?? code, value: code })),
      }),
      `My ${raceTitle} prediction`,
    )
  }

  if (loading) return <Loader />

  const header = (title: string) => (
    <View style={[styles.header, { backgroundColor: c.surface, borderBottomColor: c.border }]}>
      <Text style={[styles.headerTitle, { color: c.textPrimary }]} accessibilityRole="header">{title}</Text>
      {savedCodes && savedCodes.length > 0 && (
        <View style={styles.shareButton}>
          <Button label="Share" variant="outline" onPress={sharePrediction} loading={sharing} />
        </View>
      )}
      {isLocked && <Badge label="LOCKED" variant="error" />}
    </View>
  )

  if (loadError) {
    return (
      <View style={[styles.container, { backgroundColor: c.background, paddingTop: insets.top }]}>
        {header('Predict')}
        <View style={styles.emptyState}>
          <Card>
            <Text style={[styles.emptyTitle, { color: c.textPrimary }]}>Couldn’t load</Text>
            <Text style={[styles.body, { color: c.textMuted, marginBottom: spacing.md }]}>{loadError}</Text>
            <Button label="Try again" onPress={() => void load()} />
          </Card>
        </View>
      </View>
    )
  }

  if (leagues.length === 0) {
    return (
      <View style={[styles.container, { backgroundColor: c.background, paddingTop: insets.top }]}>
        {header('Predict')}
        <View style={styles.emptyState}>
          <Card>
            <Text style={[styles.emptyTitle, { color: c.textPrimary }]}>No league joined yet</Text>
            <Text style={[styles.body, { color: c.textMuted }]}>
              Join or create a league from the Leagues tab before submitting a prediction.
            </Text>
          </Card>
        </View>
      </View>
    )
  }

  if (!race) {
    return (
      <View style={[styles.container, { backgroundColor: c.background, paddingTop: insets.top }]}>
        {header('Predict')}
        <View style={styles.emptyState}>
          <Card>
            <Text style={[styles.emptyTitle, { color: c.textPrimary }]}>Off-season</Text>
            <Text style={[styles.body, { color: c.textMuted }]}>
              No upcoming race found. Check back when the next race weekend is announced.
            </Text>
          </Card>
        </View>
      </View>
    )
  }

  const isSprint = session === 'SPRINT'
  const lockIso = (isSprint ? race.sprintLockDateTime : null) ?? race.qualifyingDateTime
  const lockSession = isSprint ? 'sprint qualifying' : 'qualifying'
  const lockMs = new Date(lockIso).getTime() - Date.now()
  const closed = lockMs <= 0
  const lockText = formatLockTime(lockIso)
  const leagueLine = isSprint
    ? sprintLeagueCount === 0
      ? 'None of your leagues scores sprints, so this prediction won’t earn points.'
      : sprintLeagueCount === null
        ? 'Counts in your leagues that score sprints.'
        : `Counts in ${sprintLeagueCount === 1 ? '1 league' : `${sprintLeagueCount} leagues`} that score sprints. Each league scores its own top N.`
    : `Counts in ${leagues.length === 1 ? 'your league' : `all ${leagues.length} of your leagues`}. Each league scores its own top N.`

  const chip = (label: string, on: boolean, onPress: () => void, opts: { disabled?: boolean; a11y?: string } = {}) => (
    <Pressable
      key={label}
      onPress={onPress}
      disabled={opts.disabled}
      accessibilityRole="button"
      accessibilityState={{ selected: on, disabled: opts.disabled }}
      accessibilityLabel={opts.a11y ?? label}
      style={[styles.chip, { borderColor: on ? rawColors.primary : c.border, backgroundColor: on ? c.surfaceElevated : c.surface, opacity: opts.disabled ? 0.4 : 1 }]}
    >
      <Text style={[styles.chipText, { color: on ? c.textPrimary : c.textSecondary }]}>{label}</Text>
    </Pressable>
  )

  const stepper = (label: string, value: number, min: number, max: number | null, onChange: (n: number) => void) => (
    <View style={styles.stepper} accessibilityLabel={label}>
      <Pressable style={[styles.stepBtn, { borderColor: c.border }]} onPress={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min} accessibilityRole="button" accessibilityLabel={`${label}: less`}>
        <Text style={[styles.stepText, { color: c.textPrimary, opacity: value <= min ? 0.3 : 1 }]}>−</Text>
      </Pressable>
      <TextInput
        style={[styles.stepInput, { borderColor: c.border, color: c.textPrimary }]}
        keyboardType="number-pad"
        value={String(value)}
        accessibilityLabel={label}
        onChangeText={t => {
          const n = Number.parseInt(t, 10)
          if (!Number.isNaN(n)) onChange(Math.max(min, max === null ? n : Math.min(max, n)))
        }}
      />
      <Pressable style={[styles.stepBtn, { borderColor: c.border }]} onPress={() => onChange(max === null ? value + 1 : Math.min(max, value + 1))}
        disabled={max !== null && value >= max} accessibilityRole="button" accessibilityLabel={`${label}: more`}>
        <Text style={[styles.stepText, { color: c.textPrimary, opacity: max !== null && value >= max ? 0.3 : 1 }]}>+</Text>
      </Pressable>
    </View>
  )

  const betValueText = (b: BonusBet) => {
    if (b.betType === 'SC_DEPLOYED') return ['true', 'yes'].includes(b.betValue.toLowerCase()) ? 'Yes' : 'No'
    if (b.betType === 'SC_COUNT') return b.betValue
    return driverByCode.get(b.betValue.toUpperCase())?.name ?? b.betValue
  }

  const intro = (
    <View style={styles.section}>
      <Text style={[styles.body, { color: !closed && lockMs < 3600_000 ? c.error : c.textSecondary }]}>
        {closed ? `Locked at ${lockSession}: ${lockText}` : `Locks at ${lockSession}: ${lockText} (${formatRelative(lockMs)})`}
      </Text>
      {race.sprintWeekend && (
        <View style={[styles.wrap, { marginTop: spacing.xs }]} accessibilityLabel="Session">
          {(['RACE', 'SPRINT'] as const).map(st => chip(st === 'RACE' ? 'Grand Prix' : 'Sprint', session === st, () => switchSession(st), { disabled: saving }))}
        </View>
      )}
      <Text style={[styles.small, { color: c.textMuted }]}>{leagueLine}</Text>
      {leagueRules.length > 0 && (
        <Pressable onPress={() => setRulesOpen(true)} accessibilityRole="button" hitSlop={8} style={{ alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' }}>
          <Text style={[styles.small, { color: rawColors.primary, fontWeight: '600' }]}>How points work</Text>
        </Pressable>
      )}
      <HowPointsWorkSheet visible={rulesOpen} onClose={() => setRulesOpen(false)} leagues={leagueRules} />
      {notice && <Text style={[styles.small, { color: c.textPrimary, marginTop: spacing.xs }]} accessibilityLiveRegion="polite">{notice}</Text>}
    </View>
  )

  // Locked or saved: read-only summary.
  if (isLocked || (showSummary && savedCodes)) {
    const codes = savedCodes ?? []
    return (
      <View style={[styles.container, { backgroundColor: c.background, paddingTop: insets.top }]}>
        {header(race.name)}
        <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + spacing.lg }}>
          {intro}
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: c.textPrimary }]}>{isLocked ? 'Your locked prediction' : `Your top ${codes.length}`}</Text>
            {codes.map((code, i) => (
              <View key={code} style={[styles.row, { borderColor: c.border, backgroundColor: c.surface }]}>
                <Text style={[styles.pos, { color: rawColors.primary }]}>{i + 1}</Text>
                <Text style={[styles.code, { color: c.textPrimary }]}>{code}</Text>
                <Text style={[styles.name, { color: c.textSecondary }]} numberOfLines={1}>{driverByCode.get(code)?.name ?? ''}</Text>
              </View>
            ))}
          </View>
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: c.textPrimary }]}>Bonus bets</Text>
            {savedBets.length === 0
              ? <Text style={[styles.body, { color: c.textMuted }]}>No bets placed.</Text>
              : savedBets.map(b => (
                <View key={b.id} style={styles.betLine}>
                  <Text style={[styles.body, { color: c.textSecondary }]}>{BET_LABELS[b.betType]}</Text>
                  <Text style={[styles.body, { color: c.textPrimary }]}>{`${betValueText(b)} · ${b.stake} pts`}</Text>
                </View>
              ))}
          </View>
          {!isLocked && !closed && (
            <View style={styles.section}>
              <Text style={[styles.small, { color: c.textMuted, marginBottom: spacing.sm }]}>{`You can edit until ${lockText}.`}</Text>
              <Button label="Edit prediction" onPress={() => { setShowSummary(false); setNotice(null) }} fullWidth />
            </View>
          )}
        </ScrollView>
        {shareHost}
      </View>
    )
  }

  return (
    <View style={[styles.container, { backgroundColor: c.background, paddingTop: insets.top }]}>
      {header(race.name)}
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.lg }} keyboardShouldPersistTaps="handled">
        {intro}

        {/* After the lock nothing here can be changed, not only Save. */}
        <View pointerEvents={closed ? 'none' : 'auto'} accessibilityElementsHidden={closed}
          importantForAccessibility={closed ? 'no-hide-descendants' : 'auto'} style={closed ? { opacity: 0.5 } : undefined}>
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: c.textPrimary }]}>{`Your top ${depth} (${picks.length}/${depth})`}</Text>
          <Text style={[styles.small, { color: c.textMuted, marginBottom: spacing.xs }]}>Start from:</Text>
          <View style={styles.wrap}>
            <Button label="Last race" variant="outline" disabled={!previousRace} loading={startingFrom === 'lastResult'} onPress={() => void startFrom('lastResult')} />
            <Button label="Championship" variant="outline" loading={startingFrom === 'championship'} onPress={() => void startFrom('championship')} />
            <Button label="My last pick" variant="outline" disabled={!previousRace} loading={startingFrom === 'lastPrediction'} onPress={() => void startFrom('lastPrediction')} />
          </View>
          {picks.length === 0 ? (
            <Text style={[styles.body, styles.dashed, { color: c.textMuted, borderColor: c.border }]}>
              Tap drivers below in finishing order, or start from a list above.
            </Text>
          ) : picks.map((code, i) => {
            const name = driverByCode.get(code)?.name ?? code
            return (
              <View key={code} style={[styles.row, { borderColor: c.border, backgroundColor: c.surface }]}>
                <Text style={[styles.pos, { color: rawColors.primary }]}>{i + 1}</Text>
                <Text style={[styles.code, { color: c.textPrimary }]}>{code}</Text>
                <Text style={[styles.name, { color: c.textSecondary }]} numberOfLines={1}>{name}</Text>
                <Pressable style={styles.iconBtn} onPress={() => movePick(i, i - 1)} disabled={i === 0}
                  accessibilityRole="button" accessibilityLabel={`Move ${name} up`}>
                  <Text style={[styles.icon, { color: c.textMuted, opacity: i === 0 ? 0.3 : 1 }]}>↑</Text>
                </Pressable>
                <Pressable style={styles.iconBtn} onPress={() => movePick(i, i + 1)} disabled={i === picks.length - 1}
                  accessibilityRole="button" accessibilityLabel={`Move ${name} down`}>
                  <Text style={[styles.icon, { color: c.textMuted, opacity: i === picks.length - 1 ? 0.3 : 1 }]}>↓</Text>
                </Pressable>
                <Pressable style={styles.iconBtn} onPress={() => removePick(i)} accessibilityRole="button" accessibilityLabel={`Remove ${name}`}>
                  <Text style={[styles.icon, { color: c.textMuted }]}>✕</Text>
                </Pressable>
              </View>
            )
          })}
        </View>

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: c.textPrimary }]}>Drivers</Text>
          <View style={styles.wrap}>
            {drivers.map(d => {
              const pos = picks.indexOf(d.code)
              const picked = pos >= 0
              return chip(
                picked ? `P${pos + 1} ${d.code}` : d.code,
                picked,
                () => (picked ? removePick(pos) : addPick(d.code)),
                { disabled: !picked && full, a11y: picked ? `${d.name}, picked P${pos + 1}. Tap to remove.` : `Pick ${d.name} for P${picks.length + 1}` },
              )
            })}
          </View>
        </View>

        {enabledBets.size > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: c.textPrimary }]}>Bonus bets</Text>
            <Text style={[styles.small, { color: c.textMuted, marginBottom: spacing.sm }]}>
              {`Optional. Win and you gain the stake, miss and you lose it.${stakeMax !== null ? ` Max stake: ${stakeMax} pts per bet.` : ''}${balance !== null ? ` Your points: ${balance}.` : ''}`}
            </Text>
            {BET_TYPES.filter(t => enabledBets.has(t)).map(type => {
              const placed = type === 'FASTEST_LAP' ? bets.fastestLap !== null
                : type === 'DNF_DSQ_DNS' ? bets.dnf.length > 0
                : type === 'SC_DEPLOYED' ? bets.scDeployed !== null
                : bets.scCount !== null
              return (
                <Card key={type} style={{ marginBottom: spacing.sm }}>
                  <Text style={[styles.betTitle, { color: c.textPrimary }]}>{BET_LABELS[type]}</Text>
                  <Text style={[styles.small, { color: c.textMuted, marginBottom: spacing.sm }]}>{BET_HINTS[type]}</Text>
                  {type === 'FASTEST_LAP' && (
                    <View style={styles.wrap}>
                      {chip('No bet', bets.fastestLap === null, () => updateBets(type, { fastestLap: null }))}
                      {drivers.map(d => chip(d.code, bets.fastestLap === d.code, () => updateBets(type, { fastestLap: d.code }), { a11y: `${d.name} sets the fastest lap` }))}
                    </View>
                  )}
                  {type === 'DNF_DSQ_DNS' && (
                    <View style={styles.wrap}>
                      {drivers.map(d => {
                        const on = bets.dnf.includes(d.code)
                        return chip(d.code, on, () => updateBets(type, { dnf: on ? bets.dnf.filter(x => x !== d.code) : [...bets.dnf, d.code] }),
                          { disabled: !on && bets.dnf.length >= MAX_DNF_PICKS, a11y: `${d.name} does not finish` })
                      })}
                    </View>
                  )}
                  {type === 'SC_DEPLOYED' && (
                    <View style={styles.wrap}>
                      {chip('No bet', bets.scDeployed === null, () => updateBets(type, { scDeployed: null }))}
                      {chip('Yes', bets.scDeployed === true, () => updateBets(type, { scDeployed: true }))}
                      {chip('No', bets.scDeployed === false, () => updateBets(type, { scDeployed: false }))}
                    </View>
                  )}
                  {type === 'SC_COUNT' && (bets.scCount === null
                    ? <Button label="Place a bet" variant="outline" onPress={() => updateBets(type, { scCount: 1 })} />
                    : (
                      <View style={styles.wrap}>
                        {stepper('Safety car periods', bets.scCount, 0, MAX_SC_COUNT, n => updateBets(type, { scCount: n }))}
                        <Button label="Remove" variant="ghost" onPress={() => updateBets(type, { scCount: null })} />
                      </View>
                    ))}
                  {placed && (
                    <View style={[styles.wrap, { marginTop: spacing.sm, alignItems: 'center' }]}>
                      <Text style={[styles.small, { color: c.textMuted }]}>{type === 'DNF_DSQ_DNS' ? 'Stake per driver (pts):' : 'Stake (pts):'}</Text>
                      {stepper(`${BET_LABELS[type]} stake`, bets.stakes[type], 1, stakeMax, n => setStake(type, n))}
                    </View>
                  )}
                  {betErrors[type] && (
                    <Text style={[styles.small, { color: c.error, marginTop: spacing.xs }]} accessibilityLiveRegion="assertive">{betErrors[type]}</Text>
                  )}
                </Card>
              )
            })}
          </View>
        )}
        </View>
      </ScrollView>

      <View style={[styles.footer, { backgroundColor: c.surface, borderTopColor: c.border, paddingBottom: insets.bottom + spacing.md }]}>
        {formError && <Text style={[styles.small, { color: c.error, marginBottom: spacing.sm }]} accessibilityLiveRegion="assertive">{formError}</Text>}
        <Button
          label={closed ? 'Predictions locked' : full ? (hasPrediction ? 'Save changes' : 'Save prediction') : `Save prediction (${picks.length}/${depth})`}
          onPress={() => void handleSave()}
          loading={saving}
          disabled={closed}
          fullWidth
        />
        {hasPrediction && savedCodes && (
          <Button label="Cancel" variant="ghost" fullWidth onPress={() => {
            dirty.current = false; setPicks(savedCodes.slice(0, depth)); setBets(betsFromServer(savedBets)); setFormError(null); setBetErrors({}); setShowSummary(true)
          }} />
        )}
      </View>
      {shareHost}
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    padding: spacing.md,
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerTitle: { fontSize: typography.sizes.lg, fontWeight: '700', flex: 1 },
  shareButton: { marginRight: spacing.sm },
  section: { paddingHorizontal: spacing.md, paddingTop: spacing.md },
  sectionTitle: { fontSize: typography.sizes.base, fontWeight: '700', marginBottom: spacing.sm },
  body: { fontSize: typography.sizes.sm, lineHeight: 20 },
  small: { fontSize: typography.sizes.xs, lineHeight: 16 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  dashed: { borderWidth: 1, borderStyle: 'dashed', borderRadius: 8, padding: spacing.md, textAlign: 'center', marginTop: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 8,
    paddingLeft: spacing.sm,
    marginTop: spacing.xs,
    minHeight: 44,
    gap: spacing.xs,
  },
  pos: { width: 24, fontSize: typography.sizes.base, fontWeight: '700', textAlign: 'right' },
  code: { width: 40, fontSize: typography.sizes.sm, fontWeight: '700', letterSpacing: 0.5 },
  name: { flex: 1, fontSize: typography.sizes.xs },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  icon: { fontSize: 18 },
  chip: { minHeight: 44, minWidth: 52, paddingHorizontal: spacing.sm, borderWidth: 1, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontSize: typography.sizes.sm, fontWeight: '600' },
  betTitle: { fontSize: typography.sizes.base, fontWeight: '700' },
  betLine: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.xs },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stepBtn: { width: 44, height: 44, borderWidth: 1, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 20 },
  stepInput: { width: 56, height: 44, borderWidth: 1, borderRadius: 8, textAlign: 'center' },
  footer: { padding: spacing.md, borderTopWidth: 1 },
  emptyState: { flex: 1, justifyContent: 'center', padding: spacing.lg },
  emptyTitle: { fontSize: typography.sizes.lg, fontWeight: '700', marginBottom: spacing.sm },
})
