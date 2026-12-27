import { describe, expect, it } from 'vitest'
import type { LeagueScoringConfig } from '@/api/types'
import { activeBetRules, pickPoints, workedExample } from './scoring'

// The rules of ProximityScoreEngine in pitwall-api, with the example race of its
// test: what the app explains has to be what the server scores.
const config = {
  predictionDepth: 10,
  exactPositionPoints: 10,
  offsetTiers: '[{"offset":2,"points":2},{"offset":1,"points":7}]',
  inRangePoints: 1,
  activeBets: '{"scCount":false}',
} as LeagueScoringConfig

describe('points for a pick', () => {
  it.each([
    [1, 1, 10], // exact
    [1, 2, 7], // one off, either way
    [2, 1, 7],
    [1, 3, 2], // two off
    [1, 5, 1], // outside the tiers, still in the top 10
    [9, 12, 0], // outside the top 10
    [10, 11, 7], // a tier counts beyond the top 10 too
    [1, null, 0], // not classified
  ])('predicted P%s, finished P%s: %s', (predicted, actual, points) => {
    expect(pickPoints(predicted, actual, config)).toBe(points)
  })

  it('adds up to the server’s example race', () => {
    const { rows, total } = workedExample(config)
    expect(rows.map((r) => r.points)).toEqual([7, 7, 10, 2, 0])
    expect(total).toBe(26)
  })
})

it('counts a bet type the league does not mention as on', () => {
  expect(activeBetRules(config).map((b) => b.key)).toEqual(['fastestLap', 'dnfDsqDns', 'scDeployed'])
})
