import React, { useEffect, useState, useCallback } from 'react'
import { usePageTitle } from '@/lib/usePageTitle'
import { useParams, useSearchParams } from 'react-router-dom'
import {
  DragDropContext,
  Droppable,
  Draggable,
  type DropResult,
} from '@hello-pangea/dnd'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Loader } from '@/components/ui/Loader'
import { ErrorState } from '@/components/ui/StateMessage'
import { errorMessage, httpStatus } from '@/lib/errors'
import * as f1Api from '@/api/f1data'
import * as predictionsApi from '@/api/predictions'
import * as leaguesApi from '@/api/leagues'
import * as scoringApi from '@/api/scoring'
import { useAuthStore } from '@/store/authStore'
import type { BetType, BonusBet, Driver, LeagueScoringConfig, Prediction, Race, SessionType, SubmitBetRequest } from '@/api/types'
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

/** Which bet type a server error is about (its message starts with the label). */
function betTypeOfMessage(message: string): BetType | null {
  // Longest label first, so "Safety car count" doesn't match "Safety car".
  const byLength = [...BET_TYPES].sort((a, b) => BET_LABELS[b].length - BET_LABELS[a].length)
  return byLength.find((t) => message.toLowerCase().startsWith(BET_LABELS[t].toLowerCase())) ?? null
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

const lockFormat = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
})

/** "Sat 13 Dec, 07:00" in the user's own time zone. */
function formatLockTime(iso: string): string {
  return lockFormat.format(new Date(iso))
}

/** "in 2 days", "in 5 h 12 min", "in 14 min 03 s". */
function formatRelative(secs: number): string {
  if (secs >= 2 * 86400) return `in ${Math.floor(secs / 86400)} days`
  if (secs >= 3600) return `in ${Math.floor(secs / 3600)} h ${Math.floor((secs % 3600) / 60)} min`
  return `in ${Math.floor(secs / 60)} min ${String(secs % 60).padStart(2, '0')} s`
}

// ---------------------------------------------------------------------------
// Small pieces
// ---------------------------------------------------------------------------
function DriverChip({ driver, compact }: { driver: Driver; compact?: boolean }) {
  return (
    <div className={cn('flex min-w-0 items-center gap-2', compact && 'text-sm')}>
      <span className="font-mono text-xs text-text-muted w-8 flex-shrink-0">{driver.code}</span>
      <span className="font-medium text-text-primary truncate">{driver.name}</span>
      {!compact && (
        <span className="ml-auto text-xs text-text-muted hidden sm:block truncate">{driver.team}</span>
      )}
    </div>
  )
}

function Toast({ message, type }: { message: string; type: 'success' | 'error' }) {
  return (
    <div
      className={cn(
        'fixed bottom-24 right-6 left-6 sm:left-auto lg:bottom-6 z-50 rounded-lg border px-5 py-3 text-sm font-medium shadow-lg',
        'animate-in fade-in-0 slide-in-from-bottom-4 duration-300',
        type === 'success'
          ? 'border-green-500/30 bg-green-500/10 text-green-400'
          : 'border-red-500/30 bg-red-500/10 text-red-400',
      )}
      aria-hidden="true"
    >
      {message}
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
  const clamp = (n: number) => Math.max(min, max === null ? n : Math.min(max, n))
  return (
    <div className="inline-flex items-center gap-1" role="group" aria-label={label}>
      <button
        type="button"
        className="h-11 w-11 rounded-md border border-border bg-surface text-lg text-text-primary disabled:opacity-40"
        onClick={() => onChange(clamp(value - 1))}
        disabled={value <= min}
        aria-label={`${label}: less`}
      >
        −
      </button>
      <input
        type="number"
        inputMode="numeric"
        className="h-11 w-16 rounded-md border border-border bg-surface text-center text-text-primary tabular-nums"
        value={value}
        min={min}
        max={max ?? undefined}
        aria-label={label}
        onChange={(e) => {
          const n = Number.parseInt(e.target.value, 10)
          if (!Number.isNaN(n)) onChange(clamp(n))
        }}
      />
      <button
        type="button"
        className="h-11 w-11 rounded-md border border-border bg-surface text-lg text-text-primary disabled:opacity-40"
        onClick={() => onChange(clamp(value + 1))}
        disabled={max !== null && value >= max}
        aria-label={`${label}: more`}
      >
        +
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
  const { raceId } = useParams<{ raceId: string }>()
  const { user } = useAuthStore()
  // ?session=sprint picks the sprint on a sprint weekend; anything else is the Grand Prix.
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedSession: SessionType = searchParams.get('session') === 'sprint' ? 'SPRINT' : 'RACE'

  const [drivers, setDrivers] = useState<Driver[]>([])
  const [race, setRace] = useState<Race | null>(null)
  const [previousRace, setPreviousRace] = useState<Race | null>(null)
  usePageTitle(race ? `Predict ${race.name}${race.sprintWeekend && requestedSession === 'SPRINT' ? ' Sprint' : ''}` : 'Predict')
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
  const [submitting, setSubmitting] = useState(false)
  const [startingFrom, setStartingFrom] = useState<StartFrom | null>(null)
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null)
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
        const [driverList, calendar] = await Promise.all([
          f1Api.getDrivers(),
          f1Api.getCalendar(),
        ])
        if (cancelled) return

        const r = calendar.races.find((x) => x.id === raceId) ?? null
        if (!r) {
          setLoadError('We couldn’t find this race in the calendar.')
          return
        }
        setRace(r)
        setDrivers(driverList)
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
            for (const t of BET_TYPES) if (active[ACTIVE_BET_KEYS[t]] === true) types.add(t)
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
            setLoadError(`Couldn’t load your existing prediction. ${errorMessage(err)}`)
          }
        }
      } catch (err: unknown) {
        if (!cancelled) setLoadError(`Couldn’t load the drivers and race. ${errorMessage(err)}`)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void load()
    return () => { cancelled = true }
  }, [raceId, reload, user, requestedSession])

  // The form as loaded or last saved, to tell whether a session switch loses edits.
  const cleanForm = React.useRef('')
  useEffect(() => {
    if (!loading) cleanForm.current = JSON.stringify({ picks, bets })
    // Only when a load finishes (and after a save, below); edits in between are what we compare.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading])

  /** The session this page predicts: the sprint only on a sprint weekend. */
  const sessionType: SessionType = race?.sprintWeekend ? requestedSession : 'RACE'
  const isSprint = sessionType === 'SPRINT'

  function switchSession(next: SessionType) {
    if (next === sessionType || submitting) return
    const unsaved = !isLocked && !showSummary && JSON.stringify({ picks, bets }) !== cleanForm.current
    if (unsaved && !window.confirm('Switch without saving? Your changes to this prediction will be lost.')) return
    setSearchParams(next === 'SPRINT' ? { session: 'sprint' } : {}, { replace: true })
  }

  function showToast(message: string, type: 'success' | 'error') {
    setToast({ message, type })
    setTimeout(() => setToast(null), 3500)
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
      let what = ''
      if (source === 'lastResult') {
        if (!previousRace) throw new Error('No finished race yet this season.')
        const results = await f1Api.getRaceResults(previousRace.id)
        codes = results.filter((r) => r.position > 0).map((r) => r.driverCode)
        what = `the ${raceLabel(previousRace.name)} result`
      } else if (source === 'championship') {
        const standings = await f1Api.getDriverStandings()
        codes = standings.drivers.map((d) => d.driverCode)
        what = `the ${standings.season} championship order`
      } else {
        if (!previousRace) throw new Error('No earlier race to copy from.')
        const p = await predictionsApi.getPrediction(previousRace.id)
        if (!p) throw new Error(`You didn’t predict the ${raceLabel(previousRace.name)}.`)
        codes = p.rankedDriverCodes
        what = `your ${raceLabel(previousRace.name)} prediction`
      }
      const onGrid = codes.filter((c) => driverMap.has(c))
      const unique = onGrid.filter((c, i) => onGrid.indexOf(c) === i).slice(0, depth)
      if (unique.length === 0) throw new Error('Nothing to copy yet.')
      setPicks(unique)
      setFormError(null)
      showToast(
        unique.length < depth
          ? `Filled ${unique.length} of ${depth} from ${what}. Pick the rest below.`
          : `Filled from ${what}. Reorder as you like.`,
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

  // Move focus to the page heading when the form and the summary swap, so
  // keyboard and screen-reader users don't land on <body> (WCAG 2.4.3).
  const headingRef = React.useRef<HTMLHeadingElement>(null)
  const firstView = React.useRef(true)
  useEffect(() => {
    if (firstView.current) { firstView.current = false; return }
    headingRef.current?.focus()
  }, [showSummary])

  // --- Submit -----------------------------------------------------------
  async function handleSubmit() {
    if (!raceId) return
    if (picks.length < depth) {
      setFormError(`Pick ${depth - picks.length} more driver${depth - picks.length === 1 ? '' : 's'} to complete your top ${depth}.`)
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
      cleanForm.current = JSON.stringify({ picks, bets })
      setShowSummary(true)
      showToast('Prediction saved.', 'success')
    } catch (err: unknown) {
      const status = httpStatus(err)
      if (status === 409) {
        // "Already submitted" or "deadline passed": reload to show the true state.
        showToast('This prediction changed or locked since you opened the page. Reloaded the latest version.', 'error')
        setReload((n) => n + 1)
      } else if (rankingSaved) {
        const msg = errorMessage(err)
        const type = status === 422 ? betTypeOfMessage(msg) : null
        if (type) setBetErrors({ [type]: msg })
        setFormError(`Your ranking is saved, but your bets are not. ${type ? 'Fix the bet marked below and save again.' : msg}`)
      } else {
        setFormError(errorMessage(err))
      }
    } finally {
      setSubmitting(false)
    }
  }

  const raceTitle = race ? `${raceLabel(race.name)}${isSprint ? ' Sprint' : ''}` : 'This race'

  // Draw the image ahead of the click, so the share sheet still counts as the user's action.
  useEffect(() => {
    if (!savedCodes || savedCodes.length === 0) {
      predictionFile.current = null
      return
    }
    predictionFile.current = prepareShareFile(
      {
        eyebrow: raceTitle,
        title: `My top ${savedCodes.length}`,
        rows: savedCodes.map((code, i) => {
          const driver = driverMap.get(code)
          return { rank: i + 1, label: driver ? driver.name : code, value: driver?.code }
        }),
      },
      shareFileName(`${raceTitle} prediction`),
    )
    predictionFile.current.catch(() => {
      // Reported when the user clicks Share.
    })
  }, [savedCodes, raceTitle, driverMap])

  async function handleSharePrediction() {
    if (!predictionFile.current) return
    setSharing(true)
    try {
      const file = await predictionFile.current
      const result = await shareFile(file, `My ${raceTitle} prediction`, `My ${raceTitle} prediction on Pitwall Guru. Can you beat it?`)
      if (result === 'downloaded') showToast('Image saved. Share it from your downloads.', 'success')
    } catch {
      showToast('Couldn’t create the image. Try again.', 'error')
    } finally {
      setSharing(false)
    }
  }

  // Deadline
  const lockIso = (isSprint ? race?.sprintLockDateTime : null) ?? race?.qualifyingDateTime ?? null
  const lockSession = isSprint ? 'sprint qualifying' : 'qualifying'
  const secsLeft = useSecondsLeft(lockIso)
  const deadlineExpired = secsLeft === 0
  const deadlineUrgent = secsLeft !== null && secsLeft > 0 && secsLeft < 3600

  if (loading) {
    return (
      <div className="flex min-h-96 items-center justify-center">
        <Loader size="lg" label="Loading prediction form…" />
      </div>
    )
  }

  if (loadError || secsLeft === null || !lockIso) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-6">
        <Card>
          <ErrorState
            message={loadError ?? 'We couldn’t find this race in the calendar.'}
            onRetry={() => setReload((n) => n + 1)}
          />
        </Card>
      </div>
    )
  }

  const lockText = formatLockTime(lockIso)

  function betSummary(b: BonusBet): string {
    const name = (code: string) => driverMap.get(code.toUpperCase())?.name ?? code
    switch (b.betType) {
      case 'FASTEST_LAP': return name(b.betValue)
      case 'DNF_DSQ_DNS': return name(b.betValue)
      case 'SC_DEPLOYED': return ['true', 'yes'].includes(b.betValue.toLowerCase()) ? 'Yes' : 'No'
      case 'SC_COUNT': return b.betValue
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 pb-28 lg:pb-6">
      {leagueRules.length > 0 && (
        <Modal open={rulesOpen} onClose={() => setRulesOpen(false)} title="How points work" size="lg"
          description={leagueRules.length === 1 ? `Scoring in ${leagueRules[0].name}` : 'Each league sets its own rules.'}
         >
          {leagueRules.length > 1 && (
            <label className="mb-4 block text-sm text-text-secondary">
              League{' '}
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

      {/* Header with the lock time */}
      <div
        className={cn(
          'mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-5 py-3',
          deadlineUrgent
            ? 'border-red-500/40 bg-red-500/10'
            : deadlineExpired
            ? 'border-amber-500/30 bg-amber-500/10'
            : 'border-border bg-surface',
        )}
      >
        <div className="min-w-0">
          <h1 ref={headingRef} tabIndex={-1} className="text-xl font-bold text-text-primary focus:outline-none">
            {race?.name ?? `Race ${raceId ?? ''}`}
          </h1>
          {isLocked && <Badge variant="locked" className="mt-1">Locked</Badge>}
          <p
            className={cn('mt-1 text-sm', deadlineUrgent ? 'text-red-400 font-medium' : 'text-text-secondary')}
          >
            {deadlineExpired
              ? `Locked at ${lockSession}: ${lockText}`
              : <>Locks at {lockSession}: {lockText} <span className="tabular-nums">({formatRelative(secsLeft)})</span></>}
          </p>
          {race?.sprintWeekend && (
            <div role="group" aria-label="Session" className="mt-2 inline-flex rounded-md border border-border p-0.5">
              {(['RACE', 'SPRINT'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  aria-pressed={sessionType === st}
                  disabled={submitting}
                  onClick={() => switchSession(st)}
                  className={cn(
                    'min-h-11 rounded px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-f1-red',
                    sessionType === st ? 'bg-f1-red text-white' : 'text-text-secondary hover:text-text-primary',
                  )}
                >
                  {st === 'RACE' ? 'Grand Prix' : 'Sprint'}
                </button>
              ))}
            </div>
          )}
          <p className="text-sm text-text-secondary mt-1">
            {leagueCount === null
              ? 'Couldn’t load your leagues. Your prediction still counts in each of them.'
              : leagueCount === 0
                ? (isSprint ? 'None of your leagues scores sprints, so this prediction won’t earn points.' : 'Join a league to have this prediction scored.')
                : isSprint
                  ? `Counts in ${leagueCount === 1 ? '1 league' : `${leagueCount} leagues`} that score sprints. Each league scores its own top N.`
                  : `Counts in ${leagueCount === 1 ? 'your league' : `all ${leagueCount} of your leagues`}. Each league scores its own top N.`}
          {leagueRules.length > 0 && (
              <>
                {' '}
                <button type="button" onClick={() => setRulesOpen(true)}
                  className="text-f1-red underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-f1-red rounded">
                  How points work
                </button>
              </>
            )}
          </p>
        </div>
        {savedCodes && savedCodes.length > 0 && (
          <Button size="sm" variant="secondary" loading={sharing} onClick={() => void handleSharePrediction()}>
            Share prediction
          </Button>
        )}
      </div>

      {(isLocked || showSummary) && savedCodes ? (
        // Summary after a save
        <div className="grid gap-6 lg:grid-cols-2">
          <Card header={<span className="font-semibold text-text-primary">{isLocked ? 'Your locked prediction' : `Your top ${savedCodes.length}`}</span>}>
            <ol className="space-y-1.5">
              {savedCodes.map((code, i) => {
                const driver = driverMap.get(code)
                return (
                  <li key={code} className="flex items-center gap-3 rounded-md border border-border px-3 py-2">
                    <span className="w-6 text-right text-sm font-bold text-f1-red">{i + 1}</span>
                    {driver ? <DriverChip driver={driver} /> : <span className="font-mono text-sm">{code}</span>}
                  </li>
                )
              })}
            </ol>
          </Card>
          <div className="space-y-4">
            <Card header={<span className="font-semibold text-text-primary">Bonus bets</span>}>
              {savedBets.length === 0 ? (
                <p className="text-sm text-text-secondary">No bets placed.</p>
              ) : (
                <ul className="space-y-2">
                  {savedBets.map((b) => (
                    <li key={b.id} className="flex items-center justify-between gap-3 text-sm">
                      <span className="text-text-secondary">{BET_LABELS[b.betType]}</span>
                      <span className="font-medium text-text-primary">
                        {betSummary(b)} <span className="text-text-muted">· {b.stake} pts</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <p className="text-sm text-text-secondary">
              {isLocked || deadlineExpired ? 'Predictions are closed.' : `You can edit until ${lockText}.`}
            </p>
            {!deadlineExpired && !isLocked && (
              <Button variant="primary" size="lg" className="w-full" onClick={() => setShowSummary(false)}>
                Edit prediction
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Left: ranking */}
          <div className="space-y-4">
            <Card
              header={
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-text-primary">
                    Your top {depth} <span className="font-normal text-text-muted">({picks.length}/{depth})</span>
                  </span>
                  {picks.length > 0 && (
                    <button type="button" className="text-sm text-text-muted underline" onClick={() => setPicks([])}>
                      Clear
                    </button>
                  )}
                </div>
              }
              noPadding
            >
              <div className="p-3 space-y-3">
                <div className="flex flex-wrap gap-2" role="group" aria-label="Start from">
                  <span className="self-center text-xs text-text-muted">Start from:</span>
                  <Button size="sm" variant="secondary" disabled={!previousRace} loading={startingFrom === 'lastResult'}
                    onClick={() => void startFrom('lastResult')}>
                    Last race result
                  </Button>
                  <Button size="sm" variant="secondary" loading={startingFrom === 'championship'}
                    onClick={() => void startFrom('championship')}>
                    Championship order
                  </Button>
                  <Button size="sm" variant="secondary" disabled={!previousRace} loading={startingFrom === 'lastPrediction'}
                    onClick={() => void startFrom('lastPrediction')}>
                    My last prediction
                  </Button>
                </div>

                {picks.length === 0 ? (
                  <p className="rounded-md border border-dashed border-border px-3 py-4 text-center text-sm text-text-muted">
                    Tap drivers below in finishing order, or start from a list above.
                  </p>
                ) : (
                  <DragDropContext onDragEnd={onDragEnd}>
                    <Droppable droppableId="ranked">
                      {(provided) => (
                        <ol ref={provided.innerRef} {...provided.droppableProps} className="space-y-1.5" aria-label={`Your top ${depth}`}>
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
                                      'flex items-center gap-2 rounded-md border px-2 py-1.5',
                                      snap.isDragging ? 'border-f1-red/60 bg-f1-red/10 shadow-md' : 'border-border bg-surface',
                                    )}
                                  >
                                    <span
                                      {...drag.dragHandleProps}
                                      className="flex h-9 w-6 cursor-grab items-center justify-center text-text-muted active:cursor-grabbing"
                                      aria-label={`Drag to reorder ${name}`}
                                    >
                                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h16M4 16h16" />
                                      </svg>
                                    </span>
                                    <span className="w-6 text-right text-sm font-bold text-f1-red">{idx + 1}</span>
                                    <div className="min-w-0 flex-1">
                                      {driver ? <DriverChip driver={driver} compact /> : <span className="font-mono text-sm">{driverId}</span>}
                                    </div>
                                    <button type="button" className="h-9 w-9 rounded text-text-muted hover:bg-surface-raised disabled:opacity-30"
                                      onClick={() => movePick(idx, idx - 1)} disabled={idx === 0} aria-label={`Move ${name} up`}>↑</button>
                                    <button type="button" className="h-9 w-9 rounded text-text-muted hover:bg-surface-raised disabled:opacity-30"
                                      onClick={() => movePick(idx, idx + 1)} disabled={idx === picks.length - 1} aria-label={`Move ${name} down`}>↓</button>
                                    <button type="button" className="h-9 w-9 rounded text-text-muted hover:bg-surface-raised"
                                      onClick={() => removePick(idx)} aria-label={`Remove ${name}`}>✕</button>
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
                  <p className="text-xs text-text-muted">Next: P{picks.length + 1}. Tap a driver below.</p>
                )}
              </div>
            </Card>

            <Card
              header={<span className="font-semibold text-text-primary">Drivers</span>}
              noPadding
            >
              <div className="grid grid-cols-1 gap-1.5 p-3 sm:grid-cols-2">
                {drivers.map((d) => {
                  const picked = pickedSet.has(d.id)
                  const pos = picked ? picks.indexOf(d.id) + 1 : null
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => (picked ? removePick(picks.indexOf(d.id)) : addPick(d.id))}
                      disabled={!picked && full}
                      aria-pressed={picked}
                      aria-label={picked ? `${d.name}, picked P${pos}. Tap to remove.` : `Pick ${d.name} for P${picks.length + 1}`}
                      className={cn(
                        'flex min-h-11 items-center gap-2 rounded-md border px-3 py-2 text-left transition-colors',
                        picked
                          ? 'border-f1-red/40 bg-f1-red/5'
                          : 'border-border bg-surface hover:bg-surface-raised disabled:opacity-40 disabled:cursor-not-allowed',
                      )}
                    >
                      <span className="w-7 text-xs font-bold text-f1-red">{pos ? `P${pos}` : ''}</span>
                      <DriverChip driver={d} compact />
                    </button>
                  )
                })}
              </div>
            </Card>
          </div>

          {/* Right: bets and save */}
          <div className="space-y-4">
            {enabledBets.size > 0 && (
              <Card header={<span className="font-semibold text-text-primary">Bonus bets</span>}>
                <p id="stake-help" className="mb-4 text-sm text-text-secondary">
                  Optional. Win and you gain the stake, miss and you lose it.
                  {stakeMax !== null && ` Max stake: ${stakeMax} pts per bet.`}
                  {balance !== null && ` Your points: ${balance}${leagueCount && leagueCount > 1 ? ' (lowest of your leagues)' : ''}.`}
                  {' '}Each league caps a stake at its own limit and your points there.
                  {balance === 0 && ' With 0 points in a league, a bet doesn’t count there yet.'}
                </p>
                <div className="space-y-6">
                  {BET_TYPES.filter((t) => enabledBets.has(t)).map((type) => {
                    const err = betErrors[type]
                    const placed =
                      type === 'FASTEST_LAP' ? bets.fastestLap !== null
                        : type === 'DNF_DSQ_DNS' ? bets.dnf.length > 0
                        : type === 'SC_DEPLOYED' ? bets.scDeployed !== null
                        : bets.scCount !== null
                    return (
                      <fieldset key={type} className="space-y-2" aria-describedby={err ? `${type}-error` : undefined}>
                        <legend className="text-sm font-medium text-text-primary">{BET_LABELS[type]}</legend>
                        <p className="text-xs text-text-muted">{BET_HINTS[type]}</p>

                        {type === 'FASTEST_LAP' && (
                          <select
                            className="h-11 w-full rounded-md border border-border bg-surface px-3 text-text-primary"
                            value={bets.fastestLap ?? ''}
                            onChange={(e) => updateBets(type, { fastestLap: e.target.value || null })}
                            aria-label="Fastest lap driver"
                          >
                            <option value="">No bet</option>
                            {drivers.map((d) => <option key={d.id} value={d.code}>{d.name} ({d.code})</option>)}
                          </select>
                        )}

                        {type === 'DNF_DSQ_DNS' && (
                          <div className="flex flex-wrap gap-1.5">
                            {drivers.map((d) => {
                              const on = bets.dnf.includes(d.code)
                              return (
                                <button
                                  key={d.id}
                                  type="button"
                                  aria-pressed={on}
                                  disabled={!on && bets.dnf.length >= MAX_DNF_PICKS}
                                  onClick={() => updateBets(type, { dnf: on ? bets.dnf.filter((c) => c !== d.code) : [...bets.dnf, d.code] })}
                                  className={cn(
                                    'min-h-9 rounded-full border px-3 font-mono text-xs',
                                    on ? 'border-f1-red bg-f1-red/10 text-text-primary' : 'border-border text-text-secondary disabled:opacity-40',
                                  )}
                                  title={d.name}
                                  aria-label={`${d.name} does not finish`}
                                >
                                  {d.code}
                                </button>
                              )
                            })}
                          </div>
                        )}

                        {type === 'SC_DEPLOYED' && (
                          <div className="inline-flex rounded-md border border-border" role="radiogroup" aria-label="Safety car comes out">
                            {([['No bet', null], ['Yes', true], ['No', false]] as const).map(([label, v]) => (
                              <button
                                key={label}
                                type="button"
                                role="radio"
                                aria-checked={bets.scDeployed === v}
                                onClick={() => updateBets(type, { scDeployed: v })}
                                className={cn(
                                  'min-h-11 px-4 text-sm',
                                  bets.scDeployed === v ? 'bg-f1-red text-white' : 'text-text-secondary',
                                )}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        )}

                        {type === 'SC_COUNT' && (
                          <div className="flex flex-wrap items-center gap-3">
                            {bets.scCount === null ? (
                              <Button size="sm" variant="secondary" onClick={() => updateBets(type, { scCount: 1 })}>
                                Place a bet
                              </Button>
                            ) : (
                              <>
                                <Stepper label="Safety car periods" value={bets.scCount} min={0} max={MAX_SC_COUNT}
                                  onChange={(n) => updateBets(type, { scCount: n })} />
                                <button type="button" className="text-sm text-text-muted underline"
                                  onClick={() => updateBets(type, { scCount: null })}>
                                  Remove bet
                                </button>
                              </>
                            )}
                          </div>
                        )}

                        {placed && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <span className="text-xs text-text-muted">
                              Stake{type === 'DNF_DSQ_DNS' ? ' per driver' : ''}:
                            </span>
                            <Stepper
                              label={`${BET_LABELS[type]} stake`}
                              value={bets.stakes[type]}
                              min={1}
                              max={stakeMax}
                              onChange={(n) => setStake(type, n)}
                              suffix="pts"
                            />
                          </div>
                        )}
                        {err && <p id={`${type}-error`} role="alert" className="text-sm text-red-400">{err}</p>}
                      </fieldset>
                    )
                  })}
                </div>
              </Card>
            )}

            {formError && (
              <p role="alert" className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
                {formError}
              </p>
            )}

            <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:sticky lg:bottom-4 lg:border-0 lg:bg-transparent lg:p-0">
              <Button
                variant="primary"
                size="lg"
                loading={submitting}
                disabled={deadlineExpired}
                onClick={() => void handleSubmit()}
                className="w-full shadow-lg"
              >
                {deadlineExpired
                  ? 'Predictions closed'
                  : !full
                  ? `Save prediction (${picks.length}/${depth} picked)`
                  : isUpdateMode
                  ? 'Save changes'
                  : 'Save prediction'}
              </Button>
            </div>
            {isUpdateMode && savedCodes && (
              <button type="button" className="w-full text-center text-sm text-text-muted underline"
                onClick={() => { setShowSummary(true); setPicks(savedCodes.slice(0, depth)); setBets(betsFromServer(savedBets)); setFormError(null); setBetErrors({}) }}>
                Cancel and keep the saved prediction
              </button>
            )}
          </div>
        </div>
      )}

      {toast && <Toast message={toast.message} type={toast.type} />}
      {/* Always mounted, so screen readers announce each new message. */}
      <div className="sr-only" role="status" aria-live="polite">{toast?.message ?? ''}</div>
    </div>
  )
}

export default PredictPage
