import type { LeagueScoringConfig } from '@/api/types'
import type { MessageId } from '@/i18n'

/**
 * How a league scores a prediction, for the "How points work" sheet (#217).
 * Mirrors ProximityScoreEngine and BonusBetScoreEngine in pitwall-api; the
 * worked example below is pinned by ProximityScoreEngineTest.howPointsWorkExample.
 * Assumes the stored JSON is valid (the apps only write valid JSON); with
 * unreadable JSON the server falls back to the default rules altogether.
 */

export interface OffsetTier { offset: number; points: number }

export function offsetTiers(config: LeagueScoringConfig): OffsetTier[] {
  try {
    const raw = JSON.parse(config.offsetTiers) as OffsetTier[]
    return Array.isArray(raw)
      ? raw.filter((t) => Number.isFinite(t.offset) && Number.isFinite(t.points)).sort((a, b) => a.offset - b.offset)
      : []
  } catch {
    return []
  }
}

/** Points for one pick, as ProximityScoreEngine.scoreTopN gives them. actualPos null = not classified. */
export function pickPoints(predictedPos: number, actualPos: number | null, config: LeagueScoringConfig): number {
  if (actualPos === null) return 0
  if (actualPos === predictedPos) return config.exactPositionPoints
  const off = Math.abs(actualPos - predictedPos)
  // The tightest tier that covers the offset.
  const tier = offsetTiers(config).find((t) => off <= t.offset)
  if (tier) return tier.points
  return actualPos <= config.predictionDepth ? config.inRangePoints : 0
}

export interface ExampleRow {
  driver: string
  predicted: number
  /** null = did not finish */
  actual: number | null
  points: number
  /** Why it scored: a message and its values, for the sheet to translate. */
  why: { id: MessageId; values?: Record<string, number> }
}

/** The example race: the same picks and result as ProximityScoreEngineTest.howPointsWorkExample. */
export const EXAMPLE_PICKS = ['VER', 'NOR', 'HAM', 'LEC', 'ALO']
export const EXAMPLE_RESULT = ['NOR', 'VER', 'HAM', 'PIA', 'RUS', 'LEC'] // ALO did not finish

export function workedExample(config: LeagueScoringConfig): { rows: ExampleRow[]; total: number } {
  const picks = EXAMPLE_PICKS.slice(0, Math.max(1, config.predictionDepth))
  const rows = picks.map((driver, i) => {
    const predicted = i + 1
    const idx = EXAMPLE_RESULT.indexOf(driver)
    const actual = idx >= 0 ? idx + 1 : null
    const points = pickPoints(predicted, actual, config)
    let why: ExampleRow['why']
    if (actual === null) why = { id: 'howPoints.whyDnf' }
    else if (actual === predicted) why = { id: 'howPoints.whyExact' }
    else {
      const off = Math.abs(actual - predicted)
      const tiered = offsetTiers(config).some((t) => off <= t.offset)
      const depth = config.predictionDepth
      why = tiered ? { id: 'howPoints.whyOff', values: { count: off } }
        : actual <= depth ? { id: 'howPoints.whyOffInTop', values: { count: off, depth } }
        : { id: 'howPoints.whyOffOutside', values: { count: off, depth } }
    }
    return { driver, predicted, actual, points, why }
  })
  return { rows, total: rows.reduce((sum, r) => sum + r.points, 0) }
}

export const BET_RULE_KEYS = [
  { key: 'fastestLap', label: 'rules.betFastestLap', hint: 'howPoints.betFastestLapHint' },
  { key: 'dnfDsqDns', label: 'rules.betDnf', hint: 'howPoints.betDnfHint' },
  { key: 'scDeployed', label: 'rules.betScDeployed', hint: 'howPoints.betScDeployedHint' },
  { key: 'scCount', label: 'rules.betScCount', hint: 'howPoints.betScCountHint' },
] as const satisfies readonly { key: string; label: MessageId; hint: MessageId }[]

/** Bet types the league scores. A missing key counts as on, as on the server. */
export function activeBetRules(config: LeagueScoringConfig) {
  let active: Record<string, unknown> = {}
  try {
    const parsed: unknown = JSON.parse(config.activeBets || '{}')
    if (parsed && typeof parsed === 'object') active = parsed as Record<string, unknown>
  } catch { /* none */ }
  return BET_RULE_KEYS.filter((b) => active[b.key] !== false)
}

export function hasSafetyCarBets(config: LeagueScoringConfig): boolean {
  return activeBetRules(config).some((b) => b.key === 'scDeployed' || b.key === 'scCount')
}

/**
 * The facts that make leagues differ, for the one-line comparison on the
 * Predict screen (#293): the same picks, scored by each league's rules.
 */
export function ruleFacts(config: LeagueScoringConfig) {
  const bets = activeBetRules(config).length > 0
  return {
    depth: config.predictionDepth,
    bets: bets ? 'on' : 'off',
    // Only matters while bets count; leagues with bets off don't differ by it.
    multiplier: bets ? Number(config.betMultiplier) : null,
    sprints: config.sprintScoringEnabled ? 'on' : 'off',
    example: workedExample(config).total,
  }
}
