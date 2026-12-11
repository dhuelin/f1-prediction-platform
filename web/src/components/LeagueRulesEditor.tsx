import { useEffect, useState, type FormEvent } from 'react'
import * as leaguesApi from '@/api/leagues'
import * as f1Api from '@/api/f1data'
import type { LeagueScoringConfig } from '@/api/types'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Loader } from '@/components/ui/Loader'
import { ErrorState } from '@/components/ui/StateMessage'
import { errorMessage } from '@/lib/errors'
import { useT, type MessageId } from '@/i18n'

interface Tier { offset: number; points: number }

const BETS: { key: string; label: MessageId }[] = [
  { key: 'fastestLap', label: 'rules.betFastestLap' },
  { key: 'dnfDsqDns', label: 'rules.betDnf' },
  { key: 'scDeployed', label: 'rules.betScDeployed' },
  { key: 'scCount', label: 'rules.betScCount' },
]

function parseTiers(json: string): Tier[] {
  try {
    const raw = JSON.parse(json) as Tier[]
    return Array.isArray(raw) ? raw.filter((t) => Number.isFinite(t.offset) && Number.isFinite(t.points)) : []
  } catch { return [] }
}

function parseBets(json: string): Record<string, boolean> {
  try { return JSON.parse(json || '{}') as Record<string, boolean> } catch { return {} }
}

/** Whole number from a text field, or null when it isn't one in range. */
function int(text: string, min: number, max: number): number | null {
  if (!/^\d+$/.test(text.trim())) return null
  const n = Number.parseInt(text, 10)
  return n >= min && n <= max ? n : null
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-2 py-1">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 rounded border-border accent-brand-fill"
      />
      <span className="text-sm text-text-primary">
        {label}
        {hint && <span className="block text-xs text-text-secondary">{hint}</span>}
      </span>
    </label>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-3 rounded-md border border-border p-4">
      <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-text-muted">{title}</legend>
      {children}
    </fieldset>
  )
}

/**
 * League admin on the web: change the scoring rules from the next race that
 * hasn't locked (#292, same as mobile's LeagueSettingsScreen, #221). Races
 * already predicted keep their rules; the server enforces the same.
 */
export function LeagueRulesEditor({
  leagueId,
  config,
  onSaved,
}: {
  leagueId: string
  config: LeagueScoringConfig
  onSaved: (config: LeagueScoringConfig) => void
}) {
  const t = useT()
  const [calendarState, setCalendarState] = useState<'loading' | 'error' | 'ready'>('loading')
  const [calendarReload, setCalendarReload] = useState(0)
  // null = every race this season has locked.
  const [nextRace, setNextRace] = useState<{ round: number; name: string } | null>(null)

  const [depth, setDepth] = useState('')
  const [exact, setExact] = useState('')
  const [inRange, setInRange] = useState('')
  const [tiers, setTiers] = useState<{ offset: number; points: string }[]>([])
  const [multiplier, setMultiplier] = useState('')
  const [bets, setBets] = useState<Record<string, boolean>>({})
  const [sprints, setSprints] = useState(true)
  const [maxStake, setMaxStake] = useState('')
  const [seasonPicks, setSeasonPicks] = useState(true)
  const [seasonPoints, setSeasonPoints] = useState('20')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [savedNote, setSavedNote] = useState<string | null>(null)

  useEffect(() => {
    setDepth(String(config.predictionDepth))
    setExact(String(config.exactPositionPoints))
    setInRange(String(config.inRangePoints))
    setTiers(parseTiers(config.offsetTiers).map((x) => ({ offset: x.offset, points: String(x.points) })))
    setMultiplier(String(config.betMultiplier))
    setBets(parseBets(config.activeBets))
    setSprints(config.sprintScoringEnabled)
    setMaxStake(config.maxStakePerBet == null ? '' : String(config.maxStakePerBet))
    setSeasonPicks(config.seasonPicksEnabled ?? true)
    setSeasonPoints(String(config.seasonPickPoints ?? 20))
  }, [config])

  useEffect(() => {
    let cancelled = false
    setCalendarState('loading')
    f1Api.getCalendar()
      .then((cal) => {
        if (cancelled) return
        // The sprint locks first on a sprint weekend.
        const now = Date.now()
        const upcoming = [...cal.races]
          .sort((a, b) => a.round - b.round)
          .find((r) => new Date(r.sprintLockDateTime ?? r.qualifyingDateTime).getTime() > now)
        setNextRace(upcoming ? { round: upcoming.round, name: upcoming.name } : null)
        setCalendarState('ready')
      })
      .catch(() => { if (!cancelled) setCalendarState('error') })
    return () => { cancelled = true }
  }, [calendarReload])

  async function save(e: FormEvent) {
    e.preventDefault()
    setSavedNote(null)
    if (!nextRace) return setFormError(t('rules.allLocked'))
    const d = int(depth, 1, 20)
    const ex = int(exact, 0, 100)
    const r = int(inRange, 0, 100)
    const tierPoints = tiers.map((x) => int(x.points, 0, 100))
    const mText = multiplier.trim().replace(',', '.')
    const m = /^\d+(\.\d+)?$/.test(mText) ? Number.parseFloat(mText) : Number.NaN
    const stake = maxStake.trim() === '' ? null : int(maxStake, 1, 10000)
    const sp = int(seasonPoints, 0, 100)
    if (d === null) return setFormError(t('rules.errorDepth'))
    if (ex === null || r === null || sp === null || tierPoints.some((p) => p === null)) return setFormError(t('rules.errorPoints'))
    if (!Number.isFinite(m) || m < 1 || m > 10) return setFormError(t('rules.errorMultiplier'))
    if (maxStake.trim() !== '' && stake === null) return setFormError(t('rules.errorStake'))
    setFormError(null)
    setSaving(true)
    try {
      const saved = await leaguesApi.updateConfig(leagueId, nextRace.round, {
        predictionDepth: d,
        exactPositionPoints: ex,
        inRangePoints: r,
        offsetTiers: JSON.stringify(tiers.map((x, i) => ({ offset: x.offset, points: tierPoints[i] }))),
        betMultiplier: Math.round(m * 10) / 10,
        // A missing key counts as on server-side, so read it that way here too.
        activeBets: JSON.stringify(Object.fromEntries(BETS.map((b) => [b.key, bets[b.key] !== false]))),
        sprintScoringEnabled: sprints,
        maxStakePerBet: stake,
        seasonPicksEnabled: seasonPicks,
        seasonPickPoints: sp,
      })
      onSaved(saved)
      setSavedNote(t('rules.saved', { round: nextRace.round, race: nextRace.name }))
    } catch (err: unknown) {
      setFormError(t('rules.saveError', {
        reason: errorMessage(err, { 403: t('rules.onlyAdmin'), 422: t('rules.raceLocked') }),
      }))
    } finally {
      setSaving(false)
    }
  }

  if (calendarState === 'loading') {
    return <div className="flex justify-center py-8"><Loader label={t('rules.loading')} /></div>
  }
  if (calendarState === 'error') {
    return <ErrorState message={t('rules.calendarError')} onRetry={() => setCalendarReload((n) => n + 1)} />
  }

  return (
    <form className="space-y-4" onSubmit={(e) => void save(e)} noValidate>
      <p className="text-sm text-text-secondary">
        {nextRace ? t('rules.appliesFrom', { round: nextRace.round, race: nextRace.name }) : t('rules.allLocked')}
      </p>

      <Section title={t('rules.sectionRanking')}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label={t('rules.depth')} inputMode="numeric" value={depth} onChange={(e) => setDepth(e.target.value)} />
          <Input label={t('rules.exact')} inputMode="numeric" value={exact} onChange={(e) => setExact(e.target.value)} />
          {tiers.map((x, i) => (
            <Input
              key={x.offset}
              id={`rules-tier-${x.offset}`}
              label={t('rules.offBy', { places: x.offset })}
              inputMode="numeric"
              value={x.points}
              onChange={(e) => {
                const v = e.target.value
                setTiers((prev) => prev.map((y, j) => (j === i ? { ...y, points: v } : y)))
              }}
            />
          ))}
          <Input label={t('rules.inRange')} inputMode="numeric" value={inRange} onChange={(e) => setInRange(e.target.value)} />
        </div>
        <Toggle label={t('rules.sprints')} hint={t('rules.sprintsHint')} checked={sprints} onChange={setSprints} />
      </Section>

      <Section title={t('rules.sectionBets')}>
        {BETS.map((b) => (
          <Toggle
            key={b.key}
            label={t(b.label)}
            checked={bets[b.key] !== false}
            onChange={(v) => setBets((prev) => ({ ...prev, [b.key]: v }))}
          />
        ))}
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label={t('rules.multiplier')} inputMode="decimal" value={multiplier} onChange={(e) => setMultiplier(e.target.value)} />
          <Input
            label={t('rules.maxStake')}
            hint={t('rules.maxStakeHint')}
            inputMode="numeric"
            value={maxStake}
            onChange={(e) => setMaxStake(e.target.value)}
          />
        </div>
      </Section>

      <Section title={t('rules.sectionSeason')}>
        <Toggle label={t('rules.seasonPicks')} hint={t('rules.seasonPicksHint')} checked={seasonPicks} onChange={setSeasonPicks} />
        {seasonPicks && (
          <Input
            label={t('rules.seasonPoints')}
            hint={t('rules.seasonPointsHint')}
            inputMode="numeric"
            value={seasonPoints}
            onChange={(e) => setSeasonPoints(e.target.value)}
          />
        )}
      </Section>

      {formError && (
        <div role="alert" className="rounded-md border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-danger">
          {formError}
        </div>
      )}
      <p role="status" aria-live="polite" className="text-sm text-success">{savedNote}</p>
      <div className="flex justify-end">
        <Button type="submit" loading={saving} disabled={!nextRace}>{t('rules.save')}</Button>
      </div>
    </form>
  )
}
