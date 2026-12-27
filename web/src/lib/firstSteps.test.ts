import { describe, expect, it } from 'vitest'
import type { League, Race, SeasonPicks } from '@/api/types'
import { firstSteps } from './firstSteps'

const race = { id: '2027-01', qualifyingDateTime: '2999-03-13T16:00:00Z' } as Race
const season = { drivers: [], locked: false, driverOptions: [{ code: 'VER', name: 'Max Verstappen', team: 'Red Bull' }] } as unknown as SeasonPicks
const everyone = { id: 'g', global: true, memberCount: 500 } as League
const mine = { id: 'l1', memberCount: 1 } as League
const fresh = { race, predicted: false, season, leagues: [everyone], played: false }
const open = (steps: ReturnType<typeof firstSteps>) => steps?.filter((s) => !s.done).map((s) => s.id)

describe('firstSteps', () => {
  it('asks a new player for everything; the global league is not their own', () => {
    expect(open(firstSteps(fresh))).toEqual(['predict', 'season', 'league', 'invite'])
  })

  it('ticks steps off and disappears when all are done', () => {
    expect(open(firstSteps({ ...fresh, predicted: true, leagues: [everyone, mine] }))).toEqual(['season', 'invite'])
    expect(firstSteps({
      ...fresh, predicted: true, season: { ...season, drivers: ['VER', 'NOR', 'LEC'] }, leagues: [{ ...mine, memberCount: 2 }],
    })).toBeNull()
  })

  it('leaves out what cannot be done now', () => {
    expect(open(firstSteps({ ...fresh, race: null, season: { ...season, locked: true } }))).toEqual(['league', 'invite'])
    expect(open(firstSteps({ ...fresh, season: null }))).not.toContain('season')
  })

  it('leaves players with a scored race alone, also between seasons', () => {
    expect(firstSteps({ ...fresh, played: true })).toBeNull()
  })

  it('does not come back for round 2 while the opener is being scored', () => {
    expect(firstSteps({ ...fresh, season: { ...season, locked: true }, leagues: [{ ...mine, memberCount: 2 }] })).toBeNull()
  })
})
