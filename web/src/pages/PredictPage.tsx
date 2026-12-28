import React, { useEffect, useMemo, useState, useCallback } from 'react'
import { Toast } from '@/components/ui/Toast'
import { useToast } from '@/hooks/useToast'
import { formatDateTime } from '@/lib/dates'
import { usePageTitle } from '@/lib/usePageTitle'
import { useBlocker, useParams, useSearchParams } from 'react-router-dom'
import {
  DragDropContext,
  Droppable,
  Draggable,
  type DropResult,
} from '@hello-pangea/dnd'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Icon } from '@/components/ui/Icon'
import { useT, type MessageId } from '@/i18n'
import { teamColor } from '@/lib/teamColor'
import { Loader } from '@/components/ui/Loader'
import { EmptyState, ErrorState } from '@/components/ui/StateMessage'
import { errorMessage, httpStatus } from '@/lib/errors'
import * as f1Api from '@/api/f1data'
import * as predictionsApi from '@/api/predictions'
import * as leaguesApi from '@/api/leagues'
import * as scoringApi from '@/api/scoring'
import { REFRESH_TOKEN_KEY } from '@/api/client'
import { useAuthStore } from '@/store/authStore'
import { hasLocked, lockTime } from '@/lib/weekend'
import type { BetType, BonusBet, Driver, LeagueScoringConfig, Prediction, Race, SessionType, SubmitBetRequest } from '@/api/types'
import { ruleFacts } from '@/lib/scoring'
import { cn } from '@/lib/utils'
import { HowPointsWork } from '@/components/HowPointsWork'
import { Modal } from '@/components/ui/Modal'
import { prepareShareFile, raceLabel, shareFile, shareFileName } from '@/lib/shareImage'

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
// Default ranking length when the user is in no league. Otherwise the deepest
// league decides: one prediction is scored in every league, and each league
// only reads its own top N from it.
const DEFAULT_DEPTH = 10
const MAX_DEPTH = 20 // the API accepts at most 20 ranked drivers
const DEFAULT_STAKE = 10
const MAX_SC_COUNT = 10 // the API accepts 0..10
const MAX_DNF_PICKS = 10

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

/** activeBets JSON key for each bet type, as stored in a league's config. */
const ACTIVE_BET_KEYS: Record<BetType, string> = {
  FASTEST_LAP: 'fastestLap',
  DNF_DSQ_DNS: 'dnfDsqDns',
  SC_DEPLOYED: 'scDeployed',
  SC_COUNT: 'scCount',
}

const BET_TYPES: BetType[] = ['FASTEST_LAP', 'DNF_DSQ_DNS', 'SC_DEPLOYED', 'SC_COUNT']

/** The bets form. A bet is placed when its value is set; stake applies per bet. */
interface BetsState {
  fastestLap: string | null
  dnf: string[]
  scDeployed: boolean | null
  scCount: number | null
  stakes: Record<BetType, number>
}

function emptyBets(): BetsState {
  return {
    fastestLap: null,
    dnf: [],
    scDeployed: null,
    scCount: null,
    stakes: {
      FASTEST_LAP: DEFAULT_STAKE,
      DNF_DSQ_DNS: DEFAULT_STAKE,
      SC_DEPLOYED: DEFAULT_STAKE,
      SC_COUNT: DEFAULT_STAKE,
    },
  }
}

function betsFromServer(list: BonusBet[]): BetsState {
  const b = emptyBets()
  for (const bet of list) {
    b.stakes[bet.betType] = bet.stake
    switch (bet.betType) {
      case 'FASTEST_LAP': b.fastestLap = bet.betValue.toUpperCase(); break
      case 'DNF_DSQ_DNS': if (!b.dnf.includes(bet.betValue.toUpperCase())) b.dnf.push(bet.betValue.toUpperCase()); break
      case 'SC_DEPLOYED': b.scDeployed = ['true', 'yes'].includes(bet.betValue.toLowerCase()); break
      case 'SC_COUNT': {
        const n = Number.parseInt(bet.betValue, 10)
        b.scCount = Number.isNaN(n) ? null : n
        break
      }
    }
  }
  return b
}

function betsToRequest(b: BetsState, enabled: Set<BetType>): SubmitBetRequest[] {
  const out: SubmitBetRequest[] = []
  if (enabled.has('FASTEST_LAP') && b.fastestLap) {
    out.push({ betType: 'FASTEST_LAP', betValue: b.fastestLap, stake: b.stakes.FASTEST_LAP })
  }
  if (enabled.has('DNF_DSQ_DNS')) {
    for (const code of b.dnf) out.push({ betType: 'DNF_DSQ_DNS', betValue: code, stake: b.stakes.DNF_DSQ_DNS })
  }
  if (enabled.has('SC_DEPLOYED') && b.scDeployed !== null) {
    out.push({ betType: 'SC_DEPLOYED', betValue: String(b.scDeployed), stake: b.stakes.SC_DEPLOYED })
  }
  if (enabled.has('SC_COUNT') && b.scCount !== null) {
    out.push({ betType: 'SC_COUNT', betValue: String(b.scCount), stake: b.stakes.SC_COUNT })
  }
  return out
}

/**
 * How the API starts a bet's validation message (English, not shown as such).
 * Longest first, so "safety car count" doesn't match "safety car".
 */
const SERVER_BET_PREFIXES: Array<[string, BetType]> = [
  ['safety car count', 'SC_COUNT'],
  ['dnf / dsq / dns', 'DNF_DSQ_DNS'],
  ['fastest lap', 'FASTEST_LAP'],
  ['safety car', 'SC_DEPLOYED'],
]

/** Which bet type a server error is about (its message starts with the bet's name). */
function betTypeOfMessage(message: string): BetType | null {
  const lower = message.toLowerCase()
  return SERVER_BET_PREFIXES.find(([prefix]) => lower.startsWith(prefix))?.[1] ?? null
}

// ---------------------------------------------------------------------------
// Deadline text
// ---------------------------------------------------------------------------
/** Seconds until targetIso, or null while the target is unknown (never counts from epoch 0). */
function useSecondsLeft(targetIso: string | null): number | null {
  const calc = () =>
    targetIso === null
      ? null
      : Math.max(0, Math.floor((new Date(targetIso).getTime() - Date.now()) / 1000))
  const [secs, setSecs] = useState(calc)
  useEffect(() => {
    setSecs(calc())
    if (targetIso === null) return
    const id = setInterval(() => setSecs(calc()), 1000)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetIso])
  return secs
}


/** "Sat 13 Dec, 07:00" in the user's own time zone. */
function formatLockTime(iso: string): string {
  return formatDateTime(iso)
}

// ---------------------------------------------------------------------------
// Small pieces
// ---------------------------------------------------------------------------
/** Code and name behind a 4 px team-colour bar. No team name: the colour is the key. */
function DriverChip({ driver, short = false }: { driver: Driver; short?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span aria-hidden="true" className="h-7 w-1 shrink-0 rounded-full" style={{ backgroundColor: teamColor(driver.team) }} />
      <span className="w-9 shrink-0 font-display text-[15px] font-semibold tracking-wider text-text-secondary">{driver.code}</span>
      <span className="truncate text-[15px] font-medium text-text-primary">
        {/* Next to the row's buttons a phone has room for the surname only. */}
        {short ? <><span className="sm:hidden">{driver.name.split(' ').pop()}</span><span className="hidden sm:inline">{driver.name}</span></> : driver.name}
      </span>
    </div>
  )
}

/** A whole-number stepper. Buttons are 44 px for touch. */
function Stepper({
  value, min, max, onChange, label, suffix,
}: {
  value: number
  min: number
  max: number | null
  onChange: (n: number) => void
  label: string
  suffix?: string
}) {
  const t = useT()
  const clamp = (n: number) => Math.max(min, max === null ? n : Math.min(max, n))
  const button = 'inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border-strong text-text-primary hover:bg-surface-raised disabled:opacity-40'
  return (
    <div className="inline-flex items-center gap-1.5" role="group" aria-label={label}>
      <button type="button" className={button} onClick={() => onChange(clamp(value - 1))} disabled={value <= min}
        aria-label={t('predict.less', { label })}>
        <Icon name="minus" size={18} />
      </button>
      <input
        type="number"
        inputMode="numeric"
        className="h-11 w-16 rounded-xl border border-border-strong bg-surface-raised text-center font-display text-xl font-semibold tabular-nums text-text-primary"
        value={value}
        min={min}
        max={max ?? undefined}
        aria-label={label}
        onChange={(e) => {
          const n = Number.parseInt(e.target.value, 10)
          if (!Number.isNaN(n)) onChange(clamp(n))
        }}
      />
      <button type="button" className={button} onClick={() => onChange(clamp(value + 1))} disabled={max !== null && value >= max}
        aria-label={t('predict.more', { label })}>
        <Icon name="plus" size={18} />
      </button>
      {suffix && <span className="ml-1 text-sm text-text-secondary">{suffix}</span>}
    </div>
  )
}

// ---------------------------------------------------------------------------
// PredictPage
// ---------------------------------------------------------------------------
type StartFrom = 'lastResult' | 'championship' | 'lastPrediction'

export function PredictPage() {
  const t = useT()
  const { raceId } = useParams<{ raceId: string }>()
  const { user } = useAuthStore()
  // ?session=sprint picks the sprint on a sprint weekend; anything else is the Grand Prix.
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedSession: SessionType = searchParams.get('session') === 'sprint' ? 'SPRINT' : 'RACE'

  const [drivers, setDrivers] = useState<Driver[]>([])
  /** Drivers shown before "Show more"; null shows all. */
  const [mainCodes, setMainCodes] = useState<Set<string> | null>(null)
  const [race, setRace] = useState<Race | null>(null)
  const [previousRace, setPreviousRace] = useState<Race | null>(null)
  usePageTitle(race
    ? t(race.sprintWeekend && requestedSession === 'SPRINT' ? 'predict.pageTitleSprint' : 'predict.pageTitle', { race: race.name })
    : t('nav.predict'))
  /** Phones edit in two steps, kept in the URL (?step=bets); from lg up both columns show. */
  const step: 'top' | 'bets' = searchParams.get('step') === 'bets' ? 'bets' : 'top'
  const setStep = useCallback((next: 'top' | 'bets') => {
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev)
      if (next === 'bets') params.set('step', 'bets')
      else params.delete('step')
      return params
    }, { replace: true })
  }, [setSearchParams])
  const [existingPrediction, setExistingPrediction] = useState<Prediction | null>(null)
  const [isUpdateMode, setIsUpdateMode] = useState(false)
  const [isLocked, setIsLocked] = useState(false)
  /** The ranking as last saved on the server: what the share image and summary show. */
  const [savedCodes, setSavedCodes] = useState<string[] | null>(null)
  const [savedBets, setSavedBets] = useState<BonusBet[]>([])
  /** After a save, show the summary instead of the form until the user taps Edit. */
  const [showSummary, setShowSummary] = useState(false)
  const [sharing, setSharing] = useState(false)
  const predictionFile = React.useRef<Promise<File> | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [showAllDrivers, setShowAllDrivers] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [startingFrom, setStartingFrom] = useState<StartFrom | null>(null)
  const { toast, show: showToast, dismiss: dismissToast } = useToast()
  const [depth, setDepth] = useState(DEFAULT_DEPTH)
  // null = the leagues request failed, so we can't say where this counts.
  const [leagueCount, setLeagueCount] = useState<number | null>(0)
  // Smallest max stake per bet across the user's leagues (null = no limit set).
  const [maxStake, setMaxStake] = useState<number | null>(null)
  // Lowest points balance across the user's leagues (null = unknown).
  const [balance, setBalance] = useState<number | null>(null)
  // Bet types at least one of the user's leagues scores.
  const [enabledBets, setEnabledBets] = useState<Set<BetType>>(new Set())
  // Each league's rules, for "How points work".
  const [leagueRules, setLeagueRules] = useState<{ id: string; name: string; config: LeagueScoringConfig }[]>([])
  const [rulesOpen, setRulesOpen] = useState(false)
  const [rulesLeague, setRulesLeague] = useState(0)

  /** Ranked driver ids, top first. Only filled positions; never empty slots. */
  const [picks, setPicks] = useState<string[]>([])
  const [bets, setBets] = useState<BetsState>(emptyBets)
  const [betErrors, setBetErrors] = useState<Partial<Record<BetType, string>>>({})
  const [formError, setFormError] = useState<string | null>(null)

  // Fetch data
  useEffect(() => {
    if (!raceId) return
    let cancelled = false

    async function load() {
      if (!raceId) return
      // Reset everything so a new race (or a retry) never inherits the previous form.
      setLoading(true)
      setLoadError(null)
      setRace(null)
      setPreviousRace(null)
      setExistingPrediction(null)
      setIsUpdateMode(false)
      setIsLocked(false)
      setShowSummary(false)
      setSavedCodes(null)
      setSavedBets([])
      setLeagueCount(0)
      setMaxStake(null)
      setBalance(null)
      setEnabledBets(new Set())
      setLeagueRules([])
      setDepth(DEFAULT_DEPTH)
      setPicks([])
      setBets(emptyBets())
      setBetErrors({})
      setFormError(null)
      try {
        const [driverList, calendar, championship] = await Promise.all([
          f1Api.getDrivers(),
          // The season is in the race id ("2027-01"): the next race can be next season's.
          f1Api.getSeasonCalendar(Number(raceId?.split('-')[0])),
          // Only sets the order of the list; without it the list still works.
          f1Api.getDriverStandings().catch(() => null),
        ])
        if (cancelled) return

        const r = calendar.races.find((x) => x.id === raceId) ?? null
        if (!r) {
          setLoadError(t('predict.raceNotFound'))
          return
        }
        setRace(r)
        setDrivers(f1Api.byChampionship(driverList, championship))
        setMainCodes(f1Api.mainDrivers(driverList, championship))
        const st: SessionType = r.sprintWeekend ? requestedSession : 'RACE'
        const earlier = calendar.races
          .filter((x) => x.round < r.round && x.status === 'finished')
          .sort((a, b) => b.round - a.round)
        setPreviousRace(earlier[0] ?? null)

        // One prediction counts in every league the user is in; rank as many
        // positions as the deepest league scores.
        let d = DEFAULT_DEPTH
        try {
          const leagueList = await leaguesApi.getMyLeagues()
          const configs = await Promise.allSettled(leagueList.map((l) => leaguesApi.getConfig(l.id)))
          if (!cancelled) {
            setLeagueRules(leagueList.flatMap((l, i) => {
              const c = configs[i]
              return c.status === 'fulfilled' ? [{ id: l.id, name: l.name, config: c.value }] : []
            }))
            setRulesLeague(0)
          }
          const ok = configs.flatMap((c) => (c.status === 'fulfilled' ? [c.value] : []))
          if (ok.length > 0) d = Math.min(MAX_DEPTH, Math.max(1, ...ok.map((c) => c.predictionDepth)))
          const caps = ok.flatMap((c) => (c.maxStakePerBet != null ? [c.maxStakePerBet] : []))
          const types = new Set<BetType>()
          for (const c of ok) {
            let active: Record<string, unknown> = {}
            try { active = JSON.parse(c.activeBets || '{}') as Record<string, unknown> } catch { /* treat as none */ }
            // A missing key counts as on, as on the server (LeagueLookup).
            for (const t of BET_TYPES) if (active[ACTIVE_BET_KEYS[t]] !== false) types.add(t)
          }
          let lowest: number | null = null
          if (user && leagueList.length > 0) {
            const balances = await Promise.allSettled(leagueList.map((l) => scoringApi.getBalance(user.id, l.id)))
            const nums = balances.flatMap((b) => (b.status === 'fulfilled' ? [b.value] : []))
            if (nums.length === leagueList.length) lowest = Math.min(...nums)
          }
          if (cancelled) return
          // A sprint counts only in leagues that score sprints.
          // A sprint counts only in leagues that score sprints; unknown if a config failed.
          setLeagueCount(st === 'SPRINT'
            ? (ok.length === leagueList.length ? ok.filter((c) => c.sprintScoringEnabled).length : null)
            : leagueList.length)
          setMaxStake(caps.length > 0 ? Math.min(...caps) : null)
          setEnabledBets(types)
          setBalance(lowest)
        } catch {
          // Leagues unavailable: fall back to the default depth, no bets.
          if (!cancelled) setLeagueCount(null)
        }
        if (cancelled) return
        setDepth(d)

        // Try to load the existing prediction. Bonus bets are a separate resource:
        // GET /predictions/{raceId} returns the ranking only.
        try {
          const p = await predictionsApi.getPrediction(raceId, st)
          if (cancelled) return
          setExistingPrediction(p)
          setSavedCodes(p ? p.rankedDriverCodes : null)
          if (p && p.locked) {
            setIsLocked(true)
            const lockedBets = await predictionsApi.getBets(raceId, st)
            if (!cancelled) setSavedBets(lockedBets)
          } else if (p) {
            setIsUpdateMode(true)
            // Driver ids from /f1/drivers are the 3-letter codes the prediction
            // endpoints expect, so these need no translation.
            setPicks(p.rankedDriverCodes.slice(0, d))
            // A failed bets load must not look like "no bets" (the user might re-place them).
            const existingBets = await predictionsApi.getBets(raceId, st)
            if (cancelled) return
            setBets(betsFromServer(existingBets))
            setSavedBets(existingBets)
            setShowSummary(true)
          }
        } catch (err: unknown) {
          // getPrediction maps "none yet" (404) to null, so anything here is a real
          // failure. Without knowing what exists we can't safely offer Submit.
          if (!cancelled) {
            setLoadError(t('predict.loadPredictionError', { reason: errorMessage(err) }))
          }
        }
      } catch (err: unknown) {
        if (!cancelled) setLoadError(t('predict.loadError', { reason: errorMessage(err) }))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void load()
    return () => { cancelled = true }
  }, [raceId, reload, user, requestedSession, t])

  // The form as loaded or last saved, to tell whether leaving loses edits.
  const [cleanForm, setCleanForm] = useState({ picks, bets })
  useEffect(() => {
    if (!loading) setCleanForm({ picks, bets })
    // Only when a load finishes (and after a save, below); edits in between are what we compare.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading])

  /** The session this page predicts: the sprint only on a sprint weekend. */
  const sessionType: SessionType = race?.sprintWeekend ? requestedSession : 'RACE'
  const isSprint = sessionType === 'SPRINT'

  // The same picks earn different points where the leagues' rules differ (#293).
  // On a sprint, only leagues that score sprints count.
  const leagueFacts = useMemo(
    () => leagueRules
      .filter((l) => !isSprint || l.config.sprintScoringEnabled)
      .map((l) => ({ id: l.id, name: l.name, facts: ruleFacts(l.config) })),
    [leagueRules, isSprint],
  )
  const rulesDiffer = new Set(leagueFacts.map((l) => JSON.stringify(l.facts))).size > 1

  function switchSession(next: SessionType) {
    if (next === sessionType || submitting) return
    setSearchParams(next === 'SPRINT' ? { session: 'sprint' } : {}, { replace: true })
  }


  const driverMap = React.useMemo(() => {
    const m = new Map<string, Driver>()
    drivers.forEach((d) => m.set(d.id, d))
    return m
  }, [drivers])

  const pickedSet = React.useMemo(() => new Set(picks), [picks])
  const full = picks.length >= depth

  // --- Ranking actions ---------------------------------------------------
  function addPick(id: string) {
    setFormError(null)
    setPicks((prev) => (prev.length >= depth || prev.includes(id) ? prev : [...prev, id]))
  }

  function removePick(index: number) {
    setPicks((prev) => prev.filter((_, i) => i !== index))
  }

  function movePick(from: number, to: number) {
    setPicks((prev) => {
      if (to < 0 || to >= prev.length) return prev
      const next = [...prev]
      const [moved] = next.splice(from, 1)
      next.splice(to, 0, moved)
      return next
    })
  }

  const onDragEnd = useCallback((result: DropResult) => {
    if (!result.destination) return
    movePick(result.source.index, result.destination.index)
  }, [])

  /** Fill the ranking from a source, keeping only drivers on the current grid. */
  async function startFrom(source: StartFrom) {
    if (!raceId) return
    setStartingFrom(source)
    try {
      let codes: string[] = []
      if (source === 'lastResult') {
        if (!previousRace) throw new Error(t('predict.noFinishedRace'))
        const results = await f1Api.getRaceResults(previousRace.id)
        codes = results.filter((r) => r.position > 0).map((r) => r.driverCode)
      } else if (source === 'championship') {
        const standings = await f1Api.getDriverStandings()
        codes = standings.drivers.map((d) => d.driverCode)
      } else {
        if (!previousRace) throw new Error(t('predict.noEarlierRace'))
        const p = await predictionsApi.getPrediction(previousRace.id)
        if (!p) throw new Error(t('predict.notPredicted', { race: previousRace.name }))
        codes = p.rankedDriverCodes
      }
      const onGrid = codes.filter((c) => driverMap.has(c))
      const unique = onGrid.filter((c, i) => onGrid.indexOf(c) === i).slice(0, depth)
      if (unique.length === 0) throw new Error(t('predict.nothingToCopy'))
      setPicks(unique)
      setFormError(null)
      showToast(
        unique.length < depth
          ? t('predict.filledPart', { count: unique.length, depth })
          : t('predict.filled'),
        'success',
      )
    } catch (err: unknown) {
      showToast(err instanceof Error && !('response' in err) ? err.message : errorMessage(err), 'error')
    } finally {
      setStartingFrom(null)
    }
  }

  // --- Bets ---------------------------------------------------------------
  function setStake(type: BetType, n: number) {
    setBets((b) => ({ ...b, stakes: { ...b.stakes, [type]: n } }))
    setBetErrors((e) => ({ ...e, [type]: undefined }))
  }

  function updateBets(type: BetType, patch: Partial<BetsState>) {
    setBets((b) => ({ ...b, ...patch }))
    setBetErrors((e) => ({ ...e, [type]: undefined }))
  }

  const stakeMax = maxStake !== null && balance !== null
    ? Math.max(1, Math.min(maxStake, balance))
    : maxStake ?? (balance !== null ? Math.max(1, balance) : null)

  /** Stakes as they will count: never above the max the UI shows. */
  function clampStakes(b: BetsState): BetsState {
    if (stakeMax === null) return b
    const stakes = { ...b.stakes }
    for (const t of BET_TYPES) stakes[t] = Math.max(1, Math.min(stakeMax, stakes[t]))
    return { ...b, stakes }
  }

  // Show stakes already capped once the limits are known.
  useEffect(() => {
    if (stakeMax === null) return
    setBets((b) => {
      const over = BET_TYPES.some((t) => b.stakes[t] > stakeMax)
      if (!over) return b
      const stakes = { ...b.stakes }
      for (const t of BET_TYPES) stakes[t] = Math.min(stakeMax, stakes[t])
      return { ...b, stakes }
    })
  }, [stakeMax])

  // --- Submit -----------------------------------------------------------
  async function handleSubmit() {
    if (!raceId) return
    if (picks.length < depth) {
      setFormError(t('predict.pickMore', { count: depth - picks.length, depth }))
      setStep('top')
      return
    }
    setFormError(null)
    setBetErrors({})
    setSubmitting(true)
    let rankingSaved = false
    try {
      // The prediction body is the ranking alone; the league is not part of it.
      if (isUpdateMode && existingPrediction) {
        await predictionsApi.updatePrediction(raceId, { rankedDriverCodes: picks, sessionType })
      } else {
        const p = await predictionsApi.submitPrediction(raceId, { rankedDriverCodes: picks, sessionType })
        setExistingPrediction(p)
      }
      rankingSaved = true
      setIsUpdateMode(true)
      setSavedCodes(picks)

      // Bets: one request for the whole set, so either all are saved or none.
      // Only send them when a league scores bets; otherwise leave any saved ones alone.
      if (enabledBets.size > 0) {
        // Keep saved bets of types not shown here (e.g. a league whose config
        // didn't load), since the request replaces the whole set.
        const kept = savedBets
          .filter((b) => !enabledBets.has(b.betType))
          .map((b) => ({ betType: b.betType, betValue: b.betValue, stake: b.stake }))
        const saved = await predictionsApi.replaceBets(raceId, [...betsToRequest(clampStakes(bets), enabledBets), ...kept], sessionType)
        setSavedBets(saved)
      }
      setCleanForm({ picks, bets })
      setShowSummary(true)
      showToast(t('predict.saved'), 'success')
    } catch (err: unknown) {
      const status = httpStatus(err)
      if (status === 409) {
        // "Already submitted" or "deadline passed": reload to show the true state.
        showToast(t('predict.conflict'), 'error')
        setReload((n) => n + 1)
      } else if (rankingSaved) {
        const msg = errorMessage(err)
        const type = status === 422 ? betTypeOfMessage(msg) : null
        if (type) setBetErrors({ [type]: msg })
        setStep('bets')
        setFormError(t('predict.betsNotSaved', { reason: type ? t('predict.fixMarkedBet') : msg }))
      } else {
        setFormError(errorMessage(err))
      }
    } finally {
      setSubmitting(false)
    }
  }

  const raceTitle = race
    ? (isSprint ? t('predict.sprintTitle', { race: raceLabel(race.name) }) : raceLabel(race.name))
    : ''

  // Draw the image ahead of the click, so the share sheet still counts as the user's action.
  useEffect(() => {
    if (!savedCodes || savedCodes.length === 0) {
      predictionFile.current = null
      return
    }
    predictionFile.current = prepareShareFile(
      {
        eyebrow: raceTitle,
        title: t('predict.shareTitle', { count: savedCodes.length }),
        rows: savedCodes.map((code, i) => {
          const driver = driverMap.get(code)
          return { rank: i + 1, label: driver ? driver.name : code, value: driver?.code }
        }),
      },
      shareFileName(t('predict.shareHeading', { race: raceTitle })),
    )
    predictionFile.current.catch(() => {
      // Reported when the user clicks Share.
    })
  }, [savedCodes, raceTitle, driverMap, t])

  async function handleSharePrediction() {
    if (!predictionFile.current) return
    setSharing(true)
    try {
      const file = await predictionFile.current
      const result = await shareFile(file, t('predict.shareHeading', { race: raceTitle }), t('predict.shareText', { race: raceTitle }))
      if (result === 'downloaded') showToast(t('predict.imageSaved'), 'success')
    } catch {
      showToast(t('predict.imageError'), 'error')
    } finally {
      setSharing(false)
    }
  }

  // Deadline
  // Null while the time isn't known yet: open, "to be confirmed" (#381).
  const lockIso = race ? lockTime(race, sessionType) : null
  // Without it the page still closes when the race starts, as in hasLocked().
  const secsToClose = useSecondsLeft(lockIso ?? race?.raceDateTime ?? null)
  const secsLeft = lockIso ? secsToClose : null
  const deadlineExpired = race !== null && (secsToClose === 0 || hasLocked(race, sessionType))
  const closed = isLocked || deadlineExpired

  // Move focus to the page heading when the form and the summary swap or the lock closes the form, so
  // keyboard and screen-reader users don't land on <body> (WCAG 2.4.3).
  const headingRef = React.useRef<HTMLHeadingElement>(null)
  const firstView = React.useRef(true)
  useEffect(() => {
    if (firstView.current) { firstView.current = false; return }
    headingRef.current?.focus()
  }, [showSummary, closed])

  // Compared as they would be saved: a stake without a bet, or one above the limit, is no edit.
  const asSaved = (form: { picks: string[]; bets: BetsState }) =>
    JSON.stringify([form.picks, betsToRequest(clampStakes({ ...form.bets, dnf: [...form.bets.dnf].sort() }), enabledBets)])
  const edited = !loading && !loadError && !showSummary && asSaved({ picks, bets }) !== asSaved(cleanForm)
  // A save that is on its way goes through, whether the page stays open or not.
  const unsaved = edited && !closed && !submitting

  // Leaving with unsaved picks asks first. The steps of the form share an address, so they don't count.
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    unsaved && (currentLocation.pathname !== nextLocation.pathname
      || new URLSearchParams(currentLocation.search).get('session') !== new URLSearchParams(nextLocation.search).get('session')))
  // The lock passed while the question was open: nothing is left to save.
  useEffect(() => {
    if (blocker.state === 'blocked' && !unsaved) blocker.proceed()
  }, [blocker, unsaved])
  useEffect(() => {
    if (!unsaved) return
    // Closing the tab or reloading: the browser asks, in its own words.
    // Not when the session is over: staying would show a page that can't save.
    const ask = (e: BeforeUnloadEvent) => { if (localStorage.getItem(REFRESH_TOKEN_KEY)) e.preventDefault() }
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [unsaved])

  const deadlineUrgent = secsLeft !== null && secsLeft > 0 && secsLeft < 3600

  if (loading) {
    return (
      <div className="flex min-h-96 items-center justify-center">
        <Loader size="lg" label={t('predict.loading')} />
      </div>
    )
  }

  if (loadError || !race) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-6">
        <Card>
          <ErrorState
            message={loadError ?? t('predict.raceNotFound')}
            onRetry={() => setReload((n) => n + 1)}
          />
        </Card>
      </div>
    )
  }

  const lockText = lockIso ? formatLockTime(lockIso) : ''

  function betSummary(b: BonusBet): string {
    const name = (code: string) => driverMap.get(code.toUpperCase())?.name ?? code
    switch (b.betType) {
      case 'FASTEST_LAP': return name(b.betValue)
      case 'DNF_DSQ_DNS': return name(b.betValue)
      case 'SC_DEPLOYED': return ['true', 'yes'].includes(b.betValue.toLowerCase()) ? t('predict.yes') : t('predict.no')
      case 'SC_COUNT': return b.betValue
    }
  }

  const betsCount =
    (bets.fastestLap !== null && enabledBets.has('FASTEST_LAP') ? 1 : 0)
    + (enabledBets.has('DNF_DSQ_DNS') ? bets.dnf.length : 0)
    + (bets.scDeployed !== null && enabledBets.has('SC_DEPLOYED') ? 1 : 0)
    + (bets.scCount !== null && enabledBets.has('SC_COUNT') ? 1 : 0)
  const hasBets = enabledBets.size > 0
  const betsHelp = [
    t('predict.betsHelp'),
    stakeMax !== null ? t('predict.maxStake', { points: stakeMax }) : null,
    balance !== null ? t(leagueCount && leagueCount > 1 ? 'predict.yourPointsLowest' : 'predict.yourPoints', { points: balance }) : null,
    t('predict.leagueCaps'),
    balance === 0 ? t('predict.zeroPoints') : null,
  ].filter(Boolean).join(' ')
  const hiddenDrivers = mainCodes && !showAllDrivers ? drivers.length - mainCodes.size : 0
  const shownDrivers = hiddenDrivers > 0 && mainCodes ? drivers.filter((d) => mainCodes.has(d.code)) : drivers
  /** The button goes away, so focus moves to the first driver that took its place. */
  function showMoreDrivers(e: React.MouseEvent<HTMLButtonElement>) {
    const list = e.currentTarget.parentElement
    const at = list ? [...list.children].indexOf(e.currentTarget) : -1
    setShowAllDrivers(true)
    requestAnimationFrame(() => (list?.children[at] as HTMLElement | undefined)?.focus())
  }
  const moreDrivers = hiddenDrivers > 0 && (
    <button type="button" className="min-h-11 text-sm text-text-secondary underline underline-offset-2" onClick={showMoreDrivers}>
      {t('predict.moreDrivers', { count: hiddenDrivers })}
    </button>
  )

  const countdown = secsLeft === null ? null : secsLeft >= 86400
    ? t('predict.leftDays', { days: Math.floor(secsLeft / 86400), hours: Math.floor((secsLeft % 86400) / 3600) })
    : secsLeft >= 3600
      ? t('predict.leftHours', { hours: Math.floor(secsLeft / 3600), minutes: Math.floor((secsLeft % 3600) / 60) })
      : t('predict.leftMinutes', { minutes: Math.floor(secsLeft / 60), seconds: String(secsLeft % 60).padStart(2, '0') })

  const leaguesLine = leagueCount === null
    ? t('predict.leaguesUnknown')
    : leagueCount === 0
      ? t(isSprint ? 'predict.noLeagueSprint' : 'predict.noLeague')
      : t(isSprint ? 'predict.countsSprint' : 'predict.counts', { count: leagueCount })

  // Selected chips and segments are neutral: the one red fill is Save.
  const segment = (on: boolean) => cn(
    'min-h-11 rounded-lg px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-fill',
    on ? 'bg-surface-3 text-text-primary' : 'text-text-secondary hover:text-text-primary',
  )
  const rowButton = 'inline-flex h-11 w-10 items-center justify-center rounded-lg text-text-muted hover:bg-surface-raised hover:text-text-primary disabled:opacity-30'

  return (
    <div className="mx-auto max-w-6xl px-4 pb-44 pt-4 md:pb-28 lg:pb-6 lg:pt-8">
      {leagueRules.length > 0 && (
        <Modal open={rulesOpen} onClose={() => setRulesOpen(false)} title={t('predict.howPointsWork')} size="lg"
          description={leagueRules.length === 1 ? t('predict.scoringIn', { league: leagueRules[0].name }) : t('predict.eachLeagueRules')}
         >
          {leagueRules.length > 1 && (
            <label className="mb-4 block text-sm text-text-secondary">
              {t('predict.league')}
              <select
                value={rulesLeague}
                onChange={(e) => setRulesLeague(Number(e.target.value))}
                className="ml-2 rounded-md border border-border bg-surface px-2 py-1 text-text-primary"
              >
                {leagueRules.map((l, i) => <option key={l.id} value={i}>{l.name}</option>)}
              </select>
            </label>
          )}
          <div className="max-h-[65vh] overflow-y-auto pr-1"><HowPointsWork config={(leagueRules[rulesLeague] ?? leagueRules[0]).config} /></div>
        </Modal>
      )}

      {/* Header: the country is the title; the race's name stays in plain text (docs/DESIGN.md). */}
      <header className="mb-4 lg:mb-6">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h1 ref={headingRef} tabIndex={-1} className="font-display text-[26px] font-semibold leading-tight text-text-primary focus:outline-none lg:text-[32px]">
              {race ? t('predict.titleRound', { country: race.country, round: race.round }) : t('nav.predict')}
            </h1>
            <p className="mt-0.5 text-[13px] text-text-muted">
              {!lockIso ? t(deadlineExpired ? 'predict.lockedUnknown' : 'predict.lockUnknown', { race: race.name }) : deadlineExpired
                ? t(isSprint ? 'predict.lockedAtSprint' : 'predict.lockedAt', { race: race?.name ?? '', time: lockText })
                : t(isSprint ? 'predict.locksAtSprint' : 'predict.locksAt', { race: race?.name ?? '', time: lockText })}
            </p>
          </div>
          {closed ? (
            <Badge variant="locked">{t('home.locked')}</Badge>
          ) : secsLeft !== null && (
            <span
              className={cn(
                'inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-semibold tabular-nums',
                deadlineUrgent ? 'bg-brand-tint text-brand' : secsLeft < 86400 ? 'bg-warning-tint text-warning' : 'bg-info-tint text-info',
              )}
            >
              <Icon name="clock" size={14} />
              {countdown}
            </span>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          {race?.sprintWeekend && (
            <div role="group" aria-label={t('predict.session')} className="inline-flex rounded-xl border border-border p-0.5">
              {(['RACE', 'SPRINT'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  aria-pressed={sessionType === st}
                  disabled={submitting}
                  onClick={() => switchSession(st)}
                  className={segment(sessionType === st)}
                >
                  {t(st === 'RACE' ? 'predict.sessionRace' : 'predict.sessionSprint')}
                </button>
              ))}
            </div>
          )}
          <p className="min-w-0 flex-1 basis-64 text-[13px] text-text-secondary">
            {leaguesLine}
            {leagueRules.length > 0 && (
              <>
                {' '}
                <button type="button" onClick={() => setRulesOpen(true)}
                  className="rounded font-semibold text-text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-fill">
                  {t('predict.howPointsWork')}
                </button>
              </>
            )}
          </p>
          {savedCodes && savedCodes.length > 0 && (
            <Button size="sm" variant="outline" loading={sharing} onClick={() => void handleSharePrediction()}>
              <Icon name="share" size={16} />
              {t('predict.share')}
            </Button>
          )}
          {rulesDiffer && (
            <details className="basis-full text-[13px] text-text-secondary">
              <summary className="cursor-pointer rounded font-semibold text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-fill">
                {t('predict.leaguesDiffer')}
              </summary>
              <ul role="list" className="mt-1 space-y-1">
                {leagueFacts.map((l) => (
                  <li key={l.id}>{t('predict.leagueRule', { name: l.name, ...l.facts })}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </header>

      <Modal open={blocker.state === 'blocked'} onClose={() => blocker.reset?.()} title={t('predict.leaveTitle')} size="sm">
        <p className="text-sm text-text-secondary">{t('predict.leaveBody')}</p>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => blocker.proceed?.()}>{t('predict.leaveDiscard')}</Button>
          <Button onClick={() => blocker.reset?.()}>{t('predict.leaveStay')}</Button>
        </div>
      </Modal>

      {closed && edited && savedCodes && (
        <p role="alert" className="mb-4 rounded-xl border border-border bg-surface-raised px-3 py-2 text-sm text-text-secondary">
          {t('predict.closedUnsaved')}
        </p>
      )}

      {closed && !savedCodes ? (
        <Card><EmptyState title={t(isSprint ? 'predict.lockedNoneSprint' : 'predict.lockedNone')} /></Card>
      ) : (closed || showSummary) && savedCodes ? (
        // Summary after a save
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6">
          <Card
            header={<span className="font-semibold text-text-primary">{closed ? t('predict.lockedPrediction') : t('predict.yourTop', { count: savedCodes.length })}</span>}
            noPadding
          >
            <ol className="divide-y divide-border">
              {savedCodes.map((code, i) => {
                const driver = driverMap.get(code)
                return (
                  <li key={code} className="flex min-h-12 items-center gap-3 px-4 py-1.5">
                    <span className="w-7 text-center font-display text-xl font-bold tabular-nums text-text-primary">{i + 1}</span>
                    {driver ? <DriverChip driver={driver} /> : <span className="font-display text-[15px] font-semibold tracking-wider">{code}</span>}
                  </li>
                )
              })}
            </ol>
          </Card>
          <div className="space-y-4">
            <Card header={<span className="font-semibold text-text-primary">{t('predict.bonusBets')}</span>}>
              {savedBets.length === 0 ? (
                <p className="text-sm text-text-secondary">{t('predict.noBets')}</p>
              ) : (
                <ul className="space-y-2">
                  {savedBets.map((b) => (
                    <li key={b.id} className="flex items-center justify-between gap-3 text-sm">
                      <span className="text-text-secondary">{t(BET_LABELS[b.betType])}</span>
                      <span className="font-medium text-text-primary">
                        {betSummary(b)} <span className="text-text-muted">{t('predict.stakeOf', { points: b.stake })}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <p className="text-sm text-text-secondary">
              {closed ? t('home.lockedBody') : lockIso ? t('predict.editUntil', { time: lockText }) : t('predict.editUntilUnknown')}
            </p>
            {!closed && (
              <Button variant="primary" size="lg" className="w-full" onClick={() => { setShowSummary(false); setStep('top') }}>
                {t('predict.edit')}
              </Button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Phones edit in two steps; from lg up both columns show side by side. */}
          {hasBets && (
            <div role="tablist" aria-label={t('predict.steps')} className="mb-4 flex gap-6 border-b border-border lg:hidden">
              {(['top', 'bets'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  role="tab"
                  aria-selected={step === st}
                  onClick={() => setStep(st)}
                  className={cn(
                    '-mb-px inline-flex min-h-11 items-center gap-1.5 border-b-[3px] text-[15px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-fill',
                    step === st ? 'border-text-primary text-text-primary' : 'border-transparent text-text-muted',
                  )}
                >
                  {st === 'top' ? t('predict.stepTop', { depth }) : t('predict.bonusBets')}
                  <span className={cn('tabular-nums', st === 'top' && full ? 'text-success' : 'text-text-secondary')}>
                    {st === 'top' ? t('predict.progress', { picked: picks.length, depth }) : betsCount}
                  </span>
                </button>
              ))}
            </div>
          )}

          {formError && (
            <p role="alert" className="mb-4 rounded-xl border border-danger/40 bg-brand-tint px-3 py-2 text-sm text-danger">
              {formError}
            </p>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6">
            {/* Left: ranking */}
            <div className={cn('space-y-4', hasBets && step !== 'top' && 'hidden lg:block')}>
              <Card
                header={
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-text-primary">
                      {t('predict.yourTop', { count: depth })}
                      <span className={cn('ml-1.5 font-normal tabular-nums', full ? 'text-success' : 'text-text-muted')}>
                        {t('predict.progress', { picked: picks.length, depth })}
                      </span>
                    </span>
                    {picks.length > 0 && (
                      <button type="button" className="min-h-11 text-sm text-text-secondary underline underline-offset-2" onClick={() => setPicks([])}>
                        {t('predict.clear')}
                      </button>
                    )}
                  </div>
                }
                noPadding
              >
                <div className="space-y-3 p-3">
                  <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('predict.startFrom')}>
                    <span className="text-[13px] text-text-muted">{t('predict.startFrom')}</span>
                    <Button size="sm" variant="secondary" disabled={!previousRace} loading={startingFrom === 'lastResult'}
                      onClick={() => void startFrom('lastResult')}>
                      {t('predict.fromLastResult')}
                    </Button>
                    <Button size="sm" variant="secondary" loading={startingFrom === 'championship'}
                      onClick={() => void startFrom('championship')}>
                      {t('predict.fromChampionship')}
                    </Button>
                    <Button size="sm" variant="secondary" disabled={!previousRace} loading={startingFrom === 'lastPrediction'}
                      onClick={() => void startFrom('lastPrediction')}>
                      {t('predict.fromLastPrediction')}
                    </Button>
                  </div>

                  {picks.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-border-strong px-3 py-5 text-center text-sm text-text-secondary">
                      {t('predict.emptyRanking')}
                    </p>
                  ) : (
                    <DragDropContext onDragEnd={onDragEnd}>
                      <Droppable droppableId="ranked">
                        {(provided) => (
                          <ol ref={provided.innerRef} {...provided.droppableProps} className="space-y-1.5" aria-label={t('predict.yourTop', { count: depth })}>
                            {picks.map((driverId, idx) => {
                              const driver = driverMap.get(driverId)
                              const name = driver?.name ?? driverId
                              return (
                                <Draggable key={driverId} draggableId={driverId} index={idx}>
                                  {(drag, snap) => (
                                    <li
                                      ref={drag.innerRef}
                                      {...drag.draggableProps}
                                      className={cn(
                                        'flex items-center gap-1 rounded-xl border pl-1 pr-1',
                                        snap.isDragging ? 'border-border-strong bg-surface-3 shadow-overlay' : 'border-border bg-surface-raised',
                                      )}
                                    >
                                      <span
                                        {...drag.dragHandleProps}
                                        className="flex h-11 w-7 cursor-grab items-center justify-center text-text-muted active:cursor-grabbing"
                                        aria-label={t('predict.dragLabel', { name })}
                                      >
                                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h16M4 16h16" />
                                        </svg>
                                      </span>
                                      <span className="w-7 text-center font-display text-xl font-bold tabular-nums text-text-primary">{idx + 1}</span>
                                      <div className="min-w-0 flex-1 pl-1">
                                        {driver ? <DriverChip driver={driver} short /> : <span className="font-display text-[15px] font-semibold tracking-wider">{driverId}</span>}
                                      </div>
                                      <button type="button" className={rowButton}
                                        onClick={() => movePick(idx, idx - 1)} disabled={idx === 0} aria-label={t('predict.moveUp', { name })}>
                                        <Icon name="arrowUp" size={18} />
                                      </button>
                                      <button type="button" className={rowButton}
                                        onClick={() => movePick(idx, idx + 1)} disabled={idx === picks.length - 1} aria-label={t('predict.moveDown', { name })}>
                                        <Icon name="arrowDown" size={18} />
                                      </button>
                                      <button type="button" className={rowButton}
                                        onClick={() => removePick(idx)} aria-label={t('predict.remove', { name })}>
                                        <Icon name="x" size={18} />
                                      </button>
                                    </li>
                                  )}
                                </Draggable>
                              )
                            })}
                            {provided.placeholder}
                          </ol>
                        )}
                      </Droppable>
                    </DragDropContext>
                  )}
                  {!full && picks.length > 0 && (
                    <p className="text-[13px] text-text-muted">{t('predict.next', { position: picks.length + 1 })}</p>
                  )}
                </div>
              </Card>

              <Card
                header={<span className="font-semibold text-text-primary">{t('predict.drivers')}</span>}
                noPadding
              >
                <div className="grid grid-cols-1 gap-1.5 p-3 sm:grid-cols-2">
                  {drivers.length === 0 && <p className="py-3 text-sm text-text-secondary">{t('predict.noDrivers')}</p>}
                  {shownDrivers.map((d) => {
                    const picked = pickedSet.has(d.id)
                    const pos = picked ? picks.indexOf(d.id) + 1 : null
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => (picked ? removePick(picks.indexOf(d.id)) : addPick(d.id))}
                        disabled={!picked && full}
                        aria-pressed={picked}
                        aria-label={picked
                          ? t('predict.pickedLabel', { name: d.name, position: pos ?? 0 })
                          : t('predict.pickLabel', { name: d.name, position: picks.length + 1 })}
                        className={cn(
                          'flex min-h-12 items-center gap-2 rounded-xl border px-3 py-1.5 text-left transition-colors',
                          picked
                            ? 'border-border-strong bg-surface-3'
                            : 'border-border bg-surface-raised hover:bg-surface-3 disabled:cursor-not-allowed disabled:opacity-40',
                        )}
                      >
                        <div className="min-w-0 flex-1"><DriverChip driver={d} /></div>
                        {pos !== null && (
                          <span className="shrink-0 font-display text-lg font-bold tabular-nums text-text-primary">
                            {t('predict.position', { position: pos })}
                          </span>
                        )}
                      </button>
                    )
                  })}
                  {moreDrivers}
                </div>
              </Card>
            </div>

            {/* Right: bets and save */}
            <div className="space-y-4">
              {hasBets && (
                <Card
                  className={cn(step !== 'bets' && 'hidden lg:block')}
                  header={<span className="font-semibold text-text-primary">{t('predict.bonusBets')}</span>}
                >
                  <p id="stake-help" className="mb-4 text-sm text-text-secondary">
                    {betsHelp}
                  </p>
                  <div className="space-y-6">
                    {BET_TYPES.filter((type) => enabledBets.has(type)).map((type) => {
                      const err = betErrors[type]
                      const placed =
                        type === 'FASTEST_LAP' ? bets.fastestLap !== null
                          : type === 'DNF_DSQ_DNS' ? bets.dnf.length > 0
                          : type === 'SC_DEPLOYED' ? bets.scDeployed !== null
                          : bets.scCount !== null
                      return (
                        <fieldset key={type} className="space-y-2" aria-describedby={err ? `${type}-error` : undefined}>
                          <legend className="text-[15px] font-semibold text-text-primary">{t(BET_LABELS[type])}</legend>
                          <p className="text-[13px] text-text-muted">{t(BET_HINTS[type])}</p>

                          {type === 'FASTEST_LAP' && (
                            <select
                              className="h-12 w-full rounded-xl border border-border-strong bg-surface-raised px-3 text-text-primary"
                              value={bets.fastestLap ?? ''}
                              onChange={(e) => updateBets(type, { fastestLap: e.target.value || null })}
                              aria-label={t('predict.fastestLapDriver')}
                            >
                              <option value="">{t('predict.noBet')}</option>
                              {drivers.map((d) => <option key={d.id} value={d.code}>{t('predict.driverOption', { name: d.name, code: d.code })}</option>)}
                            </select>
                          )}

                          {type === 'DNF_DSQ_DNS' && (
                            <div className="flex flex-wrap gap-1.5">
                              {drivers.filter((d) => shownDrivers.includes(d) || bets.dnf.includes(d.code)).map((d) => {
                                const on = bets.dnf.includes(d.code)
                                return (
                                  <button
                                    key={d.id}
                                    type="button"
                                    aria-pressed={on}
                                    disabled={!on && bets.dnf.length >= MAX_DNF_PICKS}
                                    onClick={() => updateBets(type, { dnf: on ? bets.dnf.filter((c) => c !== d.code) : [...bets.dnf, d.code] })}
                                    className={cn(
                                      'min-h-11 min-w-14 rounded-full border px-3 font-display text-[15px] font-semibold tracking-wider',
                                      on ? 'border-text-primary bg-surface-3 text-text-primary' : 'border-border-strong text-text-secondary disabled:opacity-40',
                                    )}
                                    title={d.name}
                                    aria-label={t('predict.dnfLabel', { name: d.name })}
                                  >
                                    {d.code}
                                  </button>
                                )
                              })}
                              {moreDrivers}
                            </div>
                          )}

                          {type === 'SC_DEPLOYED' && (
                            <div className="inline-flex rounded-xl border border-border p-0.5" role="radiogroup" aria-label={t('predict.scComesOut')}>
                              {([['predict.noBet', null], ['predict.yes', true], ['predict.no', false]] as const).map(([label, v]) => (
                                <button
                                  key={label}
                                  type="button"
                                  role="radio"
                                  aria-checked={bets.scDeployed === v}
                                  onClick={() => updateBets(type, { scDeployed: v })}
                                  className={segment(bets.scDeployed === v)}
                                >
                                  {t(label)}
                                </button>
                              ))}
                            </div>
                          )}

                          {type === 'SC_COUNT' && (
                            <div className="flex flex-wrap items-center gap-3">
                              {bets.scCount === null ? (
                                <Button size="sm" variant="secondary" onClick={() => updateBets(type, { scCount: 1 })}>
                                  {t('predict.placeBet')}
                                </Button>
                              ) : (
                                <>
                                  <Stepper label={t('predict.scPeriods')} value={bets.scCount} min={0} max={MAX_SC_COUNT}
                                    onChange={(n) => updateBets(type, { scCount: n })} />
                                  <button type="button" className="min-h-11 text-sm text-text-secondary underline underline-offset-2"
                                    onClick={() => updateBets(type, { scCount: null })}>
                                    {t('predict.removeBet')}
                                  </button>
                                </>
                              )}
                            </div>
                          )}

                          {placed && (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <span className="text-[13px] text-text-muted">
                                {t(type === 'DNF_DSQ_DNS' ? 'predict.stakePerDriver' : 'predict.stake')}
                              </span>
                              <Stepper
                                label={t('predict.stakeLabel', { bet: t(BET_LABELS[type]) })}
                                value={bets.stakes[type]}
                                min={1}
                                max={stakeMax}
                                onChange={(n) => setStake(type, n)}
                                suffix={t('predict.pts')}
                              />
                            </div>
                          )}
                          {err && <p id={`${type}-error`} role="alert" className="text-sm text-danger">{err}</p>}
                        </fieldset>
                      )
                    })}
                  </div>
                </Card>
              )}

              {/* Below md it sits on top of the app's tab bar (60 px). */}
              <div className="fixed inset-x-0 bottom-[calc(60px+env(safe-area-inset-bottom))] z-20 border-t border-border bg-surface p-3 md:bottom-0 md:pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:sticky lg:bottom-4 lg:border-0 lg:bg-transparent lg:p-0">
                <Button
                  variant="primary"
                  size="lg"
                  loading={submitting}
                  onClick={() => void handleSubmit()}
                  className="w-full shadow-overlay"
                >
                  {!full
                    ? t('predict.saveProgress', { picked: picks.length, depth })
                    : isUpdateMode
                    ? t('predict.saveChanges')
                    : t('predict.save')}
                </Button>
              </div>
              {isUpdateMode && savedCodes && (
                <button type="button" className="min-h-11 w-full text-center text-sm text-text-secondary underline underline-offset-2"
                  onClick={() => { setShowSummary(true); setPicks(savedCodes.slice(0, depth)); setBets(betsFromServer(savedBets)); setFormError(null); setBetErrors({}) }}>
                  {t('predict.cancelEdit')}
                </button>
              )}
            </div>
          </div>
        </>
      )}

      <Toast toast={toast} onDismiss={dismissToast} offsetClass="bottom-40 md:bottom-24 lg:bottom-6" />
      {/* Always mounted, so screen readers announce each new message. */}
    </div>
  )
}

export default PredictPage
