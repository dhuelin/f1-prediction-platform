import React, { useEffect, useState, useCallback } from 'react'
import { usePageTitle } from '@/lib/usePageTitle'
import { useParams } from 'react-router-dom'
import {
  DragDropContext,
  Droppable,
  Draggable,
  type DropResult,
} from '@hello-pangea/dnd'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Loader } from '@/components/ui/Loader'
import { ErrorState } from '@/components/ui/StateMessage'
import { errorMessage, httpStatus } from '@/lib/errors'
import * as f1Api from '@/api/f1data'
import * as predictionsApi from '@/api/predictions'
import * as leaguesApi from '@/api/leagues'
import type { BetType, Driver, Prediction, Race } from '@/api/types'
import { cn } from '@/lib/utils'
import { prepareShareFile, raceLabel, shareFile, shareFileName } from '@/lib/shareImage'

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
// Default ranking length when the user is in no league. Otherwise the deepest
// league decides: one prediction is scored in every league, and each league
// only reads its own top N from it.
const DEFAULT_DEPTH = 10
const MAX_DEPTH = 20 // the API accepts at most 20 ranked drivers

function initialBets(): BetEntry[] {
  return [
    { type: 'FASTEST_LAP', enabled: false, value: '', stake: '10' },
    { type: 'DNF_DSQ_DNS', enabled: false, value: '', stake: '10' },
    { type: 'SC_DEPLOYED', enabled: false, value: '', stake: '10' },
    { type: 'SC_COUNT', enabled: false, value: '', stake: '10' },
  ]
}

const BET_LABELS: Record<BetType, string> = {
  FASTEST_LAP: 'Fastest Lap',
  DNF_DSQ_DNS: 'DNF / DSQ / DNS',
  SC_DEPLOYED: 'Safety Car Deployed',
  SC_COUNT: 'Safety Car Count',
}

/** Input hints (HTML placeholder attribute), not fallback data. */
const BET_PLACEHOLDERS: Record<BetType, string> = {
  FASTEST_LAP: 'Driver code, e.g. VER',
  DNF_DSQ_DNS: 'Driver code, e.g. HAM',
  SC_DEPLOYED: 'YES or NO',
  SC_COUNT: 'Number, e.g. 2',
}

interface BetEntry {
  type: BetType
  enabled: boolean
  value: string
  stake: string
}

// ---------------------------------------------------------------------------
// Countdown for header bar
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

// ---------------------------------------------------------------------------
// Driver chip
// ---------------------------------------------------------------------------
function DriverChip({ driver, compact }: { driver: Driver; compact?: boolean }) {
  return (
    <div className={cn('flex items-center gap-2', compact && 'text-sm')}>
      <span className="font-mono text-xs text-text-muted w-8">{driver.code}</span>
      <span className="font-medium text-text-primary truncate">{driver.name}</span>
      {!compact && (
        <span className="ml-auto text-xs text-text-muted hidden sm:block">{driver.team}</span>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Toast
// ---------------------------------------------------------------------------
function Toast({ message, type }: { message: string; type: 'success' | 'error' }) {
  return (
    <div
      className={cn(
        'fixed bottom-6 right-6 z-50 rounded-lg border px-5 py-3 text-sm font-medium shadow-lg',
        'animate-in fade-in-0 slide-in-from-bottom-4 duration-300',
        type === 'success'
          ? 'border-green-500/30 bg-green-500/10 text-green-400'
          : 'border-red-500/30 bg-red-500/10 text-red-400',
      )}
      role="status"
    >
      {message}
    </div>
  )
}

// ---------------------------------------------------------------------------
// PredictPage
// ---------------------------------------------------------------------------
export function PredictPage() {
  const { raceId } = useParams<{ raceId: string }>()

  const [drivers, setDrivers] = useState<Driver[]>([])
  const [race, setRace] = useState<Race | null>(null)
  usePageTitle(race ? `Predict ${race.name}` : 'Predict')
  const [existingPrediction, setExistingPrediction] = useState<Prediction | null>(null)
  const [isUpdateMode, setIsUpdateMode] = useState(false)
  const [isLocked, setIsLocked] = useState(false)
  /** The ranking as last saved on the server: what the share image shows. */
  const [savedCodes, setSavedCodes] = useState<string[] | null>(null)
  const [sharing, setSharing] = useState(false)
  const predictionFile = React.useRef<Promise<File> | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null)
  const [depth, setDepth] = useState(DEFAULT_DEPTH)
  // null = the leagues request failed, so we can't say where this counts.
  const [leagueCount, setLeagueCount] = useState<number | null>(0)
  // Smallest max stake per bet across the user's leagues (null = no limit set).
  const [maxStake, setMaxStake] = useState<number | null>(null)

  // Drag state: ranked slots (driverId | null), pool of remaining drivers
  const [ranked, setRanked] = useState<Array<string | null>>(Array(DEFAULT_DEPTH).fill(null))
  const [pool, setPool] = useState<string[]>([])

  // Bonus bets
  const [bets, setBets] = useState<BetEntry[]>(initialBets)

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
      setExistingPrediction(null)
      setIsUpdateMode(false)
      setIsLocked(false)
      setLeagueCount(0)
      setMaxStake(null)
      setDepth(DEFAULT_DEPTH)
      setRanked(Array(DEFAULT_DEPTH).fill(null))
      setBets(initialBets())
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
        setPool(driverList.map((d) => d.id))

        // One prediction counts in every league the user is in; rank as many
        // positions as the deepest league scores.
        let d = DEFAULT_DEPTH
        try {
          const leagueList = await leaguesApi.getMyLeagues()
          const configs = await Promise.allSettled(leagueList.map((l) => leaguesApi.getConfig(l.id)))
          const depths = configs.flatMap((c) => (c.status === 'fulfilled' ? [c.value.predictionDepth] : []))
          if (depths.length > 0) d = Math.min(MAX_DEPTH, Math.max(1, ...depths))
          const caps = configs.flatMap((c) =>
            c.status === 'fulfilled' && c.value.maxStakePerBet != null ? [c.value.maxStakePerBet] : [],
          )
          if (cancelled) return
          setLeagueCount(leagueList.length)
          setMaxStake(caps.length > 0 ? Math.min(...caps) : null)
        } catch {
          // Leagues unavailable: fall back to the default depth.
          if (!cancelled) setLeagueCount(null)
        }
        if (cancelled) return
        setDepth(d)
        setRanked(Array(d).fill(null))

        // Try to load existing prediction. Bonus bets are a separate resource —
        // GET /predictions/{raceId} returns the ranking only.
        try {
          const p = await predictionsApi.getPrediction(raceId)
          if (cancelled) return
          setExistingPrediction(p)
          setSavedCodes(p ? p.rankedDriverCodes : null)
          if (p && p.locked) {
            setIsLocked(true)
          } else if (p) {
            setIsUpdateMode(true)
            // Driver ids from /f1/drivers are the 3-letter codes the prediction
            // endpoints expect, so these need no translation.
            const positions = p.rankedDriverCodes
            const newRanked: Array<string | null> = Array(d).fill(null)
            positions.forEach((code, i) => {
              if (i < d) newRanked[i] = code
            })
            setRanked(newRanked)
            const usedSet = new Set(positions.slice(0, d))
            setPool(driverList.map((d) => d.id).filter((id) => !usedSet.has(id)))

            // A failed bets load must not look like "no bets" (the user might re-place them).
            const existingBets = await predictionsApi.getBets(raceId)
            if (!cancelled && existingBets.length > 0) {
              setBets((prev) =>
                prev.map((b) => {
                  const existing = existingBets.find((pb) => pb.betType === b.type)
                  if (existing) {
                    return { ...b, enabled: true, value: existing.betValue, stake: String(existing.stake) }
                  }
                  return b
                }),
              )
            }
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
  }, [raceId, reload])

  function showToast(message: string, type: 'success' | 'error') {
    setToast({ message, type })
    setTimeout(() => setToast(null), 3500)
  }

  const driverMap = React.useMemo(() => {
    const m = new Map<string, Driver>()
    drivers.forEach((d) => m.set(d.id, d))
    return m
  }, [drivers])

  const onDragEnd = useCallback(
    (result: DropResult) => {
      const { source, destination } = result
      if (!destination) return

      const srcId = source.droppableId
      const dstId = destination.droppableId

      if (srcId === dstId && srcId === 'pool') {
        // reorder within pool
        const next = [...pool]
        const [moved] = next.splice(source.index, 1)
        next.splice(destination.index, 0, moved)
        setPool(next)
        return
      }

      if (srcId === 'pool' && dstId === 'ranked') {
        const driverId = pool[source.index]
        const nextPool = [...pool]
        nextPool.splice(source.index, 1)

        const nextRanked = [...ranked]
        // if target slot is occupied, push displaced driver back to pool
        const displaced = nextRanked[destination.index]
        nextRanked[destination.index] = driverId
        if (displaced !== null) nextPool.push(displaced)
        setPool(nextPool)
        setRanked(nextRanked)
        return
      }

      if (srcId === 'ranked' && dstId === 'pool') {
        const driverId = ranked[source.index]
        if (driverId === null) return
        const nextRanked = [...ranked]
        nextRanked[source.index] = null
        const nextPool = [...pool]
        nextPool.splice(destination.index, 0, driverId)
        setRanked(nextRanked)
        setPool(nextPool)
        return
      }

      if (srcId === 'ranked' && dstId === 'ranked') {
        // Swap the two slots
        const nextRanked = [...ranked]
        const a = nextRanked[source.index]
        nextRanked[source.index] = nextRanked[destination.index]
        nextRanked[destination.index] = a
        setRanked(nextRanked)
      }
    },
    [pool, ranked],
  )

  async function handleSubmit() {
    if (!raceId) return
    const positions = ranked.filter((id): id is string => id !== null)
    if (positions.length < depth) {
      showToast(`Please rank all ${depth} positions before submitting.`, 'error')
      return
    }

    setSubmitting(true)
    try {
      // The prediction body is the ranking alone; the league is not part of it.
      if (isUpdateMode && existingPrediction) {
        await predictionsApi.updatePrediction(raceId, { rankedDriverCodes: positions })
      } else {
        await predictionsApi.submitPrediction(raceId, { rankedDriverCodes: positions })
      }

      // Bets are a separate resource. They count in every league; each league
      // caps the stake at its own limit and the points available there.
      const enabledBets = bets.filter((b) => b.enabled && b.value.trim())
      await Promise.allSettled(
        enabledBets.map((b) =>
          predictionsApi.submitBet(
            raceId,
            {
              betType: b.type,
              betValue: b.value.trim(),
              stake: Number(b.stake) || 10,
            },
          ),
        ),
      )

      setSavedCodes(positions)
      showToast(isUpdateMode ? 'Prediction updated!' : 'Prediction submitted!', 'success')
      setIsUpdateMode(true)
    } catch (err: unknown) {
      // 409 means either "already submitted" or "deadline passed": reload to show the true state.
      if (httpStatus(err) === 409) {
        showToast('This prediction changed since you opened the page. Reloaded the latest version.', 'error')
        setReload((n) => n + 1)
      } else {
        showToast(errorMessage(err), 'error')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const raceTitle = race ? raceLabel(race.name) : 'This race'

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

  // Deadline countdown
  const secsLeft = useSecondsLeft(race?.qualifyingDateTime ?? null)
  const deadlineExpired = secsLeft === 0
  const deadlineUrgent = secsLeft !== null && secsLeft > 0 && secsLeft < 3600

  if (loading) {
    return (
      <div className="flex min-h-96 items-center justify-center">
        <Loader size="lg" label="Loading prediction form…" />
      </div>
    )
  }

  if (loadError || secsLeft === null) {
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

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      {/* Header bar with deadline countdown */}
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
        <div>
          <h1 className="text-xl font-bold text-text-primary">
            {race?.name ?? `Race ${raceId ?? ''}`}
          </h1>
          {isUpdateMode && !isLocked && (
            <p className="text-sm text-blue-400 mt-0.5">Editing existing prediction</p>
          )}
          {isLocked && <Badge variant="locked" className="mt-1">Locked</Badge>}
          {!loading && !loadError && (
            <p className="text-sm text-text-secondary mt-1">
              {leagueCount === null
                ? 'Couldn’t load your leagues. Your prediction still counts in each of them.'
                : leagueCount === 0
                  ? 'Join a league to have this prediction scored.'
                  : `Counts in ${leagueCount === 1 ? 'your league' : `all ${leagueCount} of your leagues`}. Each league scores its own top N.`}
            </p>
          )}
        </div>
        <div className="flex items-center gap-3">
          {savedCodes && savedCodes.length > 0 && (
            <Button size="sm" variant="secondary" loading={sharing} onClick={() => void handleSharePrediction()}>
              Share prediction
            </Button>
          )}
          <div
            className={cn(
              'text-sm font-medium tabular-nums',
              deadlineUrgent ? 'text-red-400' : 'text-text-secondary',
            )}
          >
            {deadlineExpired ? (
              'Predictions closed'
            ) : (
              <>
                Closes in{' '}
                {secsLeft >= 3600
                  ? `${Math.floor(secsLeft / 3600)}h ${Math.floor((secsLeft % 3600) / 60)}m`
                  : `${Math.floor(secsLeft / 60)}m ${secsLeft % 60}s`}
              </>
            )}
          </div>
        </div>
      </div>

      {isLocked ? (
        // Read-only view
        <Card header={<span className="font-semibold text-text-primary">Locked Prediction</span>}>
          <div className="space-y-2">
            {existingPrediction?.rankedDriverCodes.map((driverId, i) => {
              const driver = driverMap.get(driverId)
              return (
                <div
                  key={driverId}
                  className="flex items-center gap-3 rounded-md border border-border px-3 py-2"
                >
                  <span className="w-6 text-sm font-bold text-text-muted text-right">
                    {i + 1}
                  </span>
                  {driver ? (
                    <DriverChip driver={driver} />
                  ) : (
                    <span className="text-text-muted text-sm">{driverId}</span>
                  )}
                </div>
              )
            })}
          </div>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Left panel: drag-to-rank */}
          <DragDropContext onDragEnd={onDragEnd}>
            <div className="space-y-4">
              <Card
                header={
                  <span className="font-semibold text-text-primary">
                    Top {depth} Finishing Order
                  </span>
                }
                noPadding
              >
                <Droppable droppableId="ranked">
                  {(provided, snapshot) => (
                    <div
                      ref={provided.innerRef}
                      {...provided.droppableProps}
                      className={cn(
                        'min-h-[20rem] p-3 space-y-1.5 transition-colors',
                        snapshot.isDraggingOver && 'bg-f1-red/5',
                      )}
                    >
                      {ranked.map((driverId, idx) => {
                        const driver = driverId ? driverMap.get(driverId) : null
                        if (!driverId) {
                          return (
                            <div
                              key={`empty-${idx}`}
                              className="flex items-center gap-3 rounded-md border border-dashed border-border px-3 py-2 opacity-50"
                            >
                              <span className="w-6 text-right text-sm font-bold text-text-muted">
                                {idx + 1}
                              </span>
                              <span className="text-xs text-text-muted">Drag a driver here</span>
                            </div>
                          )
                        }
                        return (
                          <Draggable key={driverId} draggableId={driverId} index={idx}>
                            {(drag, dragSnapshot) => (
                              <div
                                ref={drag.innerRef}
                                {...drag.draggableProps}
                                {...drag.dragHandleProps}
                                className={cn(
                                  'flex items-center gap-3 rounded-md border px-3 py-2 cursor-grab active:cursor-grabbing transition-colors',
                                  dragSnapshot.isDragging
                                    ? 'border-f1-red/60 bg-f1-red/10 shadow-md'
                                    : 'border-border bg-surface hover:bg-surface-raised',
                                )}
                              >
                                <span className="w-6 text-right text-sm font-bold text-f1-red">
                                  {idx + 1}
                                </span>
                                {driver ? (
                                  <DriverChip driver={driver} />
                                ) : (
                                  <span className="text-text-muted text-sm font-mono">{driverId}</span>
                                )}
                                <svg
                                  className="ml-auto h-4 w-4 text-text-muted flex-shrink-0"
                                  fill="none"
                                  viewBox="0 0 24 24"
                                  stroke="currentColor"
                                  aria-hidden="true"
                                >
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h16M4 16h16" />
                                </svg>
                              </div>
                            )}
                          </Draggable>
                        )
                      })}
                      {provided.placeholder}
                    </div>
                  )}
                </Droppable>
              </Card>

              {/* Driver pool */}
              <Card
                header={
                  <span className="font-semibold text-text-primary">
                    Available Drivers ({pool.length})
                  </span>
                }
                noPadding
              >
                <Droppable droppableId="pool">
                  {(provided, snapshot) => (
                    <div
                      ref={provided.innerRef}
                      {...provided.droppableProps}
                      className={cn(
                        'max-h-72 overflow-y-auto p-3 space-y-1 transition-colors',
                        snapshot.isDraggingOver && 'bg-blue-500/5',
                      )}
                    >
                      {pool.length === 0 ? (
                        <p className="py-2 text-center text-sm text-text-muted">
                          All drivers ranked
                        </p>
                      ) : (
                        pool.map((driverId, idx) => {
                          const driver = driverMap.get(driverId)
                          return (
                            <Draggable key={driverId} draggableId={driverId} index={idx}>
                              {(drag, dragSnapshot) => (
                                <div
                                  ref={drag.innerRef}
                                  {...drag.draggableProps}
                                  {...drag.dragHandleProps}
                                  className={cn(
                                    'flex items-center gap-3 rounded-md border px-3 py-2 cursor-grab active:cursor-grabbing transition-colors',
                                    dragSnapshot.isDragging
                                      ? 'border-blue-500/60 bg-blue-500/10 shadow-md'
                                      : 'border-border bg-surface hover:bg-surface-raised',
                                  )}
                                >
                                  {driver ? (
                                    <DriverChip driver={driver} />
                                  ) : (
                                    <span className="text-text-muted text-sm font-mono">{driverId}</span>
                                  )}
                                </div>
                              )}
                            </Draggable>
                          )
                        })
                      )}
                      {provided.placeholder}
                    </div>
                  )}
                </Droppable>
              </Card>
            </div>
          </DragDropContext>

          {/* Right panel: bonus bets */}
          <div className="space-y-4">
            <Card header={<span className="font-semibold text-text-primary">Bonus Bets</span>}>
              <p id="stake-help" className="mb-4 text-sm text-text-secondary">
                A stake counts in each of your leagues, up to that league’s max stake
                {maxStake !== null ? ` (lowest: ${maxStake} pts)` : ''} and the points you
                already have there. With 0 points in a league, a bet doesn’t count there.
              </p>
              <div className="space-y-5">
                {bets.map((bet, i) => (
                  <div key={bet.type} className="space-y-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={bet.enabled}
                        onChange={(e) => {
                          const next = [...bets]
                          next[i] = { ...next[i], enabled: e.target.checked }
                          setBets(next)
                        }}
                        className="h-4 w-4 rounded border-border accent-f1-red"
                      />
                      <span className="text-sm font-medium text-text-primary">
                        {BET_LABELS[bet.type]}
                      </span>
                    </label>

                    {bet.enabled && (
                      <div className="ml-6 grid grid-cols-2 gap-2">
                        <Input
                          label="Value"
                          value={bet.value}
                          onChange={(e) => {
                            const next = [...bets]
                            next[i] = { ...next[i], value: e.target.value }
                            setBets(next)
                          }}
                          placeholder={BET_PLACEHOLDERS[bet.type]}
                          size={undefined}
                        />
                        <Input
                          label="Stake (pts)"
                          type="number"
                          min={1}
                          aria-describedby="stake-help"
                          value={bet.stake}
                          onChange={(e) => {
                            const next = [...bets]
                            next[i] = { ...next[i], stake: e.target.value }
                            setBets(next)
                          }}
                          placeholder="10"
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </Card>

            {/* Submit */}
            <Button
              variant="primary"
              size="lg"
              loading={submitting}
              disabled={deadlineExpired}
              onClick={() => void handleSubmit()}
              className="w-full"
            >
              {deadlineExpired
                ? 'Deadline passed'
                : isUpdateMode
                ? 'Update Prediction'
                : 'Submit Prediction'}
            </Button>
            {deadlineExpired && (
              <p className="text-center text-xs text-text-muted">
                The prediction deadline has passed.
              </p>
            )}
          </div>
        </div>
      )}

      {toast && <Toast message={toast.message} type={toast.type} />}
    </div>
  )
}

export default PredictPage
