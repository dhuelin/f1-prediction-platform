import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import * as leaguesApi from '@/api/leagues'
import * as f1Api from '@/api/f1data'
import { hasLocked } from '@/lib/weekend'
import type { LeagueScoringConfig, Race } from '@/api/types'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Loader } from '@/components/ui/Loader'
import { ErrorState } from '@/components/ui/StateMessage'
import { errorMessage, httpStatus } from '@/lib/errors'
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
  try {
    const v: unknown = JSON.parse(json || '{}')
    return v && typeof v === 'object' ? (v as Record<string, boolean>) : {}
  } catch { return {} }
}

type Field = 'depth' | 'exact' | 'inRange' | 'multiplier' | 'maxStake' | 'seasonPoints' | `tier${number}`

/** Whole number from a text field, or null when it isn't one in range. */
function int(text: string, min: number, max: number): number | null {
  if (!/^\d+$/.test(text.trim())) return null
  const n = Number.parseInt(text, 10)
  return n >= min && n <= max ? n : null
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  const hintId = useId()
  return (
    <div className="flex items-start gap-2 py-1">
      <input
        id={`${hintId}-box`}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        aria-describedby={hint ? hintId : undefined}
        className="mt-0.5 h-4 w-4 cursor-pointer rounded border-border accent-brand-fill"
      />
      <div className="text-sm text-text-primary">
        <label htmlFor={`${hintId}-box`} className="cursor-pointer">{label}</label>
        {hint && <p id={hintId} className="text-xs text-text-secondary">{hint}</p>}
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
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
 * The form starts from `config`; the parent remounts it (key) after a save.
 */
export function LeagueRulesEditor({
  leagueId,
  config,
  onSaved,
  savedNote,
  onEdit,
}: {
  leagueId: string
  config: LeagueScoringConfig
  onSaved: (config: LeagueScoringConfig, note: string) => void
  /** "Rules saved…", kept by the parent so it survives the remount. */
  savedNote: string | null
  onEdit: () => void
}) {
  const t = useT()
  const formId = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const [calendarState, setCalendarState] = useState<'loading' | 'error' | 'ready'>('loading')
  const [calendarReload, setCalendarReload] = useState(0)
  // null = every race this season has locked.
  const [nextRace, setNextRace] = useState<{ round: number; name: string } | null>(null)

  const [depth, setDepth] = useState(() => String(config.predictionDepth))
  const [exact, setExact] = useState(() => String(config.exactPositionPoints))
  const [inRange, setInRange] = useState(() => String(config.inRangePoints))
  const [tiers, setTiers] = useState(() =>
    parseTiers(config.offsetTiers).map((x) => ({ offset: x.offset, points: String(x.points) })))
  const [multiplier, setMultiplier] = useState(() => String(config.betMultiplier))
  const [bets, setBets] = useState(() => parseBets(config.activeBets))
  const [sprints, setSprints] = useState(config.sprintScoringEnabled)
  const [maxStake, setMaxStake] = useState(() => (config.maxStakePerBet == null ? '' : String(config.maxStakePerBet)))
  const [seasonPicks, setSeasonPicks] = useState(config.seasonPicksEnabled ?? true)
  const [seasonPoints, setSeasonPoints] = useState(() => String(config.seasonPickPoints ?? 20))
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
  const [formError, setFormError] = useState<string | null>(null)

  /** Wraps a setter so any edit clears the "saved" note. */
  function edit<T>(set: (v: T) => void) {
    return (v: T) => { onEdit(); set(v) }
  }

  useEffect(() => {
    let cancelled = false
    setCalendarState('loading')
    // The sprint locks first on a sprint weekend. Between seasons the next open
    // race is next season's round 1, once that calendar is out (#298).
    const firstOpen = (races: Race[]) => {
      const now = Date.now()
      return [...races]
        .sort((a, b) => a.round - b.round)
        .find((r) => !hasLocked(r, r.sprintWeekend ? 'SPRINT' : 'RACE', now))
    }
    f1Api.getCalendar()
      .then(async (cal) => firstOpen(cal.races) ?? firstOpen((await f1Api.getSeasonCalendar(cal.season + 1)).races))
      .then((upcoming) => {
        if (cancelled) return
        setNextRace(upcoming ? { round: upcoming.round, name: upcoming.name } : null)
        setCalendarState('ready')
      })
      .catch(() => { if (!cancelled) setCalendarState('error') })
    return () => { cancelled = true }
  }, [calendarReload])

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!nextRace) return setFormError(t('rules.allLocked'))
    const d = int(depth, 1, 20)
    const ex = int(exact, 0, 100)
    const r = int(inRange, 0, 100)
    const tierPoints = tiers.map((x) => int(x.points, 0, 100))
    const mText = multiplier.trim().replace(',', '.')
    const m = /^\d+(\.\d)?$/.test(mText) ? Number.parseFloat(mText) : Number.NaN
    const stake = maxStake.trim() === '' ? null : int(maxStake, 1, 1_000_000)
    const sp = seasonPicks ? int(seasonPoints, 0, 100) : null

    const found: Partial<Record<Field, string>> = {}
    if (d === null) found.depth = t('rules.errorDepth')
    if (ex === null) found.exact = t('rules.errorPoints')
    tierPoints.forEach((p, i) => { if (p === null) found[`tier${i}`] = t('rules.errorPoints') })
    if (r === null) found.inRange = t('rules.errorPoints')
    if (!Number.isFinite(m) || m < 1 || m > 10) found.multiplier = t('rules.errorMultiplier')
    if (maxStake.trim() !== '' && stake === null) found.maxStake = t('rules.errorStake')
    if (seasonPicks && sp === null) found.seasonPoints = t('rules.errorPoints')
    setErrors(found)
    setFormError(null)
    const first = Object.keys(found)[0]
    if (first) {
      formRef.current?.querySelector<HTMLInputElement>(`#${CSS.escape(`${formId}-${first}`)}`)?.focus()
      return
    }

    setSaving(true)
    try {
      const saved = await leaguesApi.updateConfig(leagueId, nextRace.round, {
        predictionDepth: d!,
        exactPositionPoints: ex!,
        inRangePoints: r!,
        offsetTiers: JSON.stringify(tiers.map((x, i) => ({ offset: x.offset, points: tierPoints[i] }))),
        betMultiplier: m,
        // A missing key counts as on server-side, so read it that way here too.
        activeBets: JSON.stringify(Object.fromEntries(BETS.map((b) => [b.key, bets[b.key] !== false]))),
        sprintScoringEnabled: sprints,
        maxStakePerBet: stake,
        seasonPicksEnabled: seasonPicks,
        // null keeps the stored value while season picks are off.
        seasonPickPoints: sp ?? undefined,
      })
      onSaved(saved, t('rules.saved', { round: nextRace.round, race: nextRace.name }))
    } catch (err: unknown) {
      if (httpStatus(err) === 422) {
        // The race locked meanwhile: work out the next one again, keep the edits.
        setFormError(t('rules.raceLocked'))
        setCalendarReload((n) => n + 1)
      } else {
        setFormError(t('rules.saveError', {
          reason: errorMessage(err, { 403: t('rules.onlyAdmin'), 404: t('league.notFound') }),
        }))
      }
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

  const field = (name: Field) => ({ id: `${formId}-${name}`, error: errors[name] })
  const depthNow = int(depth, 1, 20) ?? config.predictionDepth

  return (
    <form ref={formRef} className="space-y-4" onSubmit={(e) => void save(e)} noValidate>
      <p className="text-sm text-text-secondary">
        {nextRace ? t('rules.appliesFrom', { round: nextRace.round, race: nextRace.name }) : t('rules.allLocked')}
      </p>

      <Section title={t('rules.sectionRanking')}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input {...field('depth')} label={t('rules.depth')} inputMode="numeric" value={depth} onChange={(e) => edit(setDepth)(e.target.value)} />
          <Input {...field('exact')} label={t('rules.exact')} inputMode="numeric" value={exact} onChange={(e) => edit(setExact)(e.target.value)} />
          {tiers.map((x, i) => (
            <Input
              key={x.offset}
              {...field(`tier${i}`)}
              label={t('rules.offBy', { places: x.offset })}
              inputMode="numeric"
              value={x.points}
              onChange={(e) => {
                const v = e.target.value
                onEdit()
                setTiers((prev) => prev.map((y, j) => (j === i ? { ...y, points: v } : y)))
              }}
            />
          ))}
          <Input
            {...field('inRange')}
            label={t('rules.inRange', { depth: depthNow })}
            inputMode="numeric"
            value={inRange}
            onChange={(e) => edit(setInRange)(e.target.value)}
          />
        </div>
        <Toggle label={t('rules.sprints')} hint={t('rules.sprintsHint')} checked={sprints} onChange={edit(setSprints)} />
      </Section>

      <Section title={t('rules.sectionBets')}>
        {BETS.map((b) => (
          <Toggle
            key={b.key}
            label={t(b.label)}
            checked={bets[b.key] !== false}
            onChange={(v) => { onEdit(); setBets((prev) => ({ ...prev, [b.key]: v })) }}
          />
        ))}
        <div className="grid gap-3 sm:grid-cols-2">
          <Input {...field('multiplier')} label={t('rules.multiplier')} inputMode="decimal" value={multiplier} onChange={(e) => edit(setMultiplier)(e.target.value)} />
          <Input
            {...field('maxStake')}
            label={t('rules.maxStake')}
            hint={t('rules.maxStakeHint')}
            inputMode="numeric"
            value={maxStake}
            onChange={(e) => edit(setMaxStake)(e.target.value)}
          />
        </div>
      </Section>

      <Section title={t('rules.sectionSeason')}>
        <Toggle label={t('rules.seasonPicks')} hint={t('rules.seasonPicksHint')} checked={seasonPicks} onChange={edit(setSeasonPicks)} />
        {seasonPicks && (
          <Input
            {...field('seasonPoints')}
            label={t('rules.seasonPoints')}
            hint={t('rules.seasonPointsHint')}
            inputMode="numeric"
            value={seasonPoints}
            onChange={(e) => edit(setSeasonPoints)(e.target.value)}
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
